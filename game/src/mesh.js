// Turns the voxel grid into one triangle mesh: every face of every solid block that touches air, with the
// face's own shade, baked corner ambient occlusion and a per-block speckle. Rebuilt only when the grid
// actually changed. Blocks on a fuse are tinted hot and pulse, so a bridge tells you it is about to go.

import { AIR, BLOCKS } from './blocks.js';
import { SX, SY, SZ } from './world.js';
import { hash3 } from './noise.js';

/** Floats per vertex: x,y,z, r,g,b, glow, u,v. */
export const VERTEX_FLOATS = 9;

// Each face: outward normal, the two in-plane axes, the corner the quad starts at, and how much light it gets.
const FACES = [
  { n: [1, 0, 0], a: [0, 0, 1], b: [0, 1, 0], o: [1, 0, 0], shade: 0.78 },
  { n: [-1, 0, 0], a: [0, 0, 1], b: [0, 1, 0], o: [0, 0, 0], shade: 0.64 },
  { n: [0, 1, 0], a: [1, 0, 0], b: [0, 0, 1], o: [0, 1, 0], shade: 1.0 },
  { n: [0, -1, 0], a: [1, 0, 0], b: [0, 0, 1], o: [0, 0, 0], shade: 0.40 },
  { n: [0, 0, 1], a: [1, 0, 0], b: [0, 1, 0], o: [0, 0, 1], shade: 0.88 },
  { n: [0, 0, -1], a: [1, 0, 0], b: [0, 1, 0], o: [0, 0, 0], shade: 0.56 },
];

const CORNERS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

/** How much light survives 0, 1, 2 or 3 occluding neighbours around a vertex. */
const AO = [1.0, 0.79, 0.63, 0.47];

/** A growable Float32Array, so the mesher never allocates per rebuild. */
class FloatBuf {
  constructor(size) {
    this.items = new Float32Array(size);
    this.length = 0;
  }
  reset() {
    this.length = 0;
  }
  need(n) {
    if (this.length + n <= this.items.length) return;
    let cap = this.items.length;
    while (cap < this.length + n) cap *= 2;
    const next = new Float32Array(cap);
    next.set(this.items.subarray(0, this.length));
    this.items = next;
  }
  /** A view of exactly the written part. */
  view() {
    return this.items.subarray(0, this.length);
  }
}

const verts = new FloatBuf(1 << 16);
/** The triangle list, grown as it fills; it lives in an object so it can be replaced in place. */
const indices = { buf: new Uint32Array(1 << 15), count: 0 };

/** Appends the two triangles of one quad whose first vertex is v0. */
function pushIndex(v0) {
  if (indices.count + 6 > indices.buf.length) {
    const next = new Uint32Array(indices.buf.length * 2);
    next.set(indices.buf.subarray(0, indices.count));
    indices.buf = next;
  }
  const b = indices.buf;
  let c = indices.count;
  b[c++] = v0;
  b[c++] = v0 + 1;
  b[c++] = v0 + 2;
  b[c++] = v0;
  b[c++] = v0 + 2;
  b[c++] = v0 + 3;
  indices.count = c;
}

/**
 * The whole isle as triangles for the current grid, `now` being the game clock the fuse pulse reads.
 * Returns the vertex data, the index data and how many triangles it holds.
 */
export function buildMesh(world, now) {
  const data = world.data;
  const placed = world.placed;
  const fuse = world.fuse;
  verts.reset();
  indices.count = 0;

  const solidAt = (x, y, z) => {
    if (x < 0 || x >= SX || y < 0 || y >= SY || z < 0 || z >= SZ) return 0;
    return data[(y * SZ + z) * SX + x] === AIR ? 0 : 1;
  };

  for (let y = 0; y < SY; y++) {
    for (let z = 0; z < SZ; z++) {
      for (let x = 0; x < SX; x++) {
        const index = (y * SZ + z) * SX + x;
        const id = data[index];
        if (id === AIR) continue;
        const block = BLOCKS[id];
        if (block === undefined) continue;

        // The block's own colour, speckled, and hot if the block is on a fuse.
        let r = block.color[0];
        let g = block.color[1];
        let b = block.color[2];
        const speckle = 0.93 + hash3(x, y, z, 77) * 0.14;
        r *= speckle;
        g *= speckle;
        b *= speckle;
        let glow = block.glow;
        if (placed[index] === 1 && fuse.has(index)) {
          const pulse = 0.5 + 0.5 * Math.sin(now * 9 + (x + z) * 0.7);
          const k = 0.58 + 0.32 * pulse;
          r = r * (1 - k) + 1.0 * k;
          g = g * (1 - k) + 0.20 * k;
          b = b * (1 - k) + 0.10 * k;
          glow = Math.max(glow, 0.30 + 0.45 * pulse);
        }

        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const nx = x + face.n[0];
          const ny = y + face.n[1];
          const nz = z + face.n[2];
          if (solidAt(nx, ny, nz)) continue;

          const base = verts.length / VERTEX_FLOATS;
          for (let c = 0; c < 4; c++) {
            const ca = CORNERS[c][0];
            const cb = CORNERS[c][1];
            const px = x + face.o[0] + face.a[0] * ca + face.b[0] * cb;
            const py = y + face.o[1] + face.a[1] * ca + face.b[1] * cb;
            const pz = z + face.o[2] + face.a[2] * ca + face.b[2] * cb;

            // Corner occlusion: the two edge neighbours and the diagonal one, on the far side of the face.
            const sa = ca === 1 ? 1 : -1;
            const sb = cb === 1 ? 1 : -1;
            const s1 = solidAt(nx + face.a[0] * sa, ny + face.a[1] * sa, nz + face.a[2] * sa);
            const s2 = solidAt(nx + face.b[0] * sb, ny + face.b[1] * sb, nz + face.b[2] * sb);
            const sc = solidAt(
              nx + face.a[0] * sa + face.b[0] * sb,
              ny + face.a[1] * sa + face.b[1] * sb,
              nz + face.a[2] * sa + face.b[2] * sb,
            );
            const occ = s1 && s2 ? 3 : s1 + s2 + sc;
            const light = face.shade * AO[occ];

            verts.need(VERTEX_FLOATS);
            const v = verts.items;
            let w = verts.length;
            v[w++] = px;
            v[w++] = py;
            v[w++] = pz;
            v[w++] = r * light;
            v[w++] = g * light;
            v[w++] = b * light;
            v[w++] = glow;
            v[w++] = ca;
            v[w++] = cb;
            verts.length = w;
          }
          pushIndex(base);
        }
      }
    }
  }

  return {
    verts: verts.view(),
    indices: indices.buf.subarray(0, indices.count),
    triangles: indices.count / 3,
  };
}
