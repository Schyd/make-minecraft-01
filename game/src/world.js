// The isle: a voxel grid, its seeded generator, the rim that carves it back and the regrowth that pushes
// the rim out again. Every block the game shows comes from here; nothing is loaded from disk.
//
// Coordinates: x and z run across the isle, y up. A column is one (x,z) pair; the rim is a distance from the
// isle's centre, in blocks, and it is what the twist is played against.

import { AIR, TURF, SOIL, STONE, LUMEN, BLOOM, HEART } from './blocks.js';
import { fbm2, makeRandom } from './noise.js';

export const SX = 72;
export const SY = 56;
export const SZ = 72;
export const CX = SX >> 1;
export const CZ = SZ >> 1;
export const BASE_Y = 30;
/** How far the rim starts from the centre: a little past the widest bulge of the isle. */
export const START_RIM = 26;
/** How long a placed block without support below it lasts before it frays away, in seconds. */
export const FUSE_SECONDS = 11;

export class World {
  constructor(seed = 7) {
    this.seed = seed >>> 0;
    this.data = new Uint8Array(SX * SY * SZ);
    /** 1 where the player put the block there (so the anchoring rule and the rim can tell it apart). */
    this.placed = new Uint8Array(SX * SY * SZ);
    /** 1 for a scenery rocklet: the rim never eats it. */
    this.deco = new Uint8Array(SX * SY * SZ);
    /** Voxel index -> the time its fuse runs out. Only unanchored placed blocks are in here. */
    this.fuse = new Map();
    /** The rim's current distance from the centre, in blocks. */
    this.rim = START_RIM;
    this.heart = { x: CX + 0.5, y: BASE_Y + 1, z: CZ + 0.5 };
    this.spawn = { x: CX + 7.5, y: BASE_Y + 3, z: CZ + 0.5 };
    /** Bumped whenever the block set changes, so the mesher knows to rebuild. */
    this.revision = 0;

    this.colHas = new Uint8Array(SX * SZ);
    this.colTop = new Int16Array(SX * SZ);
    this.colBottom = new Int16Array(SX * SZ);
    this.colD = new Float32Array(SX * SZ);

    this.refreshColumns();
    this.generate();
  }

  // ---------------------------------------------------------------- access

  idx(x, y, z) {
    return (y * SZ + z) * SX + x;
  }

  inside(x, y, z) {
    return x >= 0 && x < SX && y >= 0 && y < SY && z >= 0 && z < SZ;
  }

  get(x, y, z) {
    if (!this.inside(x, y, z)) return AIR;
    return this.data[this.idx(x, y, z)];
  }

  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return;
    const i = this.idx(x, y, z);
    if (this.data[i] === id) return;
    this.data[i] = id;
    if (id === AIR) {
      this.placed[i] = 0;
      this.fuse.delete(i);
    }
    this.revision++;
  }

  /** Puts a block the player placed, and drops any fuse it carried. */
  setByPlayer(x, y, z, id) {
    if (!this.inside(x, y, z)) return;
    const i = this.idx(x, y, z);
    this.data[i] = id;
    this.placed[i] = 1;
    this.fuse.delete(i);
    this.revision++;
  }

  solid(x, y, z) {
    return this.get(x, y, z) !== AIR;
  }

  // ---------------------------------------------------------------- shape

  /** The isle's outer bulge in the direction of a column: an organic radius, the same for a whole ray. */
  edgeAt(x, z) {
    const dx = x + 0.5 - CX;
    const dz = z + 0.5 - CZ;
    const a = Math.atan2(dz, dx);
    const n = fbm2(Math.cos(a) * 1.7 + 31.5, Math.sin(a) * 1.7 + 12.5, this.seed, 3);
    return 23 + (n - 0.5) * 6;
  }

  /** The height of a column's top block before anything is built on it. */
  surfaceAt(x, z) {
    const hills = fbm2(x * 0.045, z * 0.045, this.seed + 91, 4);
    const crinkle = fbm2(x * 0.115 + 40, z * 0.115 + 40, this.seed + 17, 3);
    const d = Math.hypot(x + 0.5 - CX, z + 0.5 - CZ);
    const dome = Math.max(0, 1 - d / 30) * 2.2;
    return BASE_Y + Math.round((hills - 0.45) * 10 + (crinkle - 0.5) * 3.4 + dome);
  }

  /** Recomputes the per-column shape table for the rim as it stands. */
  refreshColumns() {
    const rim = this.rim;
    for (let z = 0; z < SZ; z++) {
      for (let x = 0; x < SX; x++) {
        const ci = z * SX + x;
        const d = Math.hypot(x + 0.5 - CX, z + 0.5 - CZ);
        const edge = this.edgeAt(x, z);
        const reach = Math.min(edge, rim);
        this.colD[ci] = d;
        if (d > reach) {
          this.colHas[ci] = 0;
          this.colTop[ci] = 0;
          this.colBottom[ci] = 0;
          continue;
        }
        const top = this.surfaceAt(x, z);
        const t = Math.max(0, 1 - d / Math.max(1, rim));
        const depth = 2 + Math.round(20 * Math.pow(t, 1.3));
        this.colHas[ci] = 1;
        this.colTop[ci] = top;
        this.colBottom[ci] = top - depth;
      }
    }
  }

  /** The natural block a column holds `depthFromTop` blocks below its surface. */
  blockForDepth(depthFromTop) {
    if (depthFromTop === 0) return TURF;
    if (depthFromTop <= 2) return SOIL;
    return STONE;
  }

  // ---------------------------------------------------------------- generation

  generate() {
    const rand = makeRandom(this.seed * 7919 + 13);
    this.fillNatural();
    this.carveHeartPad();
    this.scatterVaults(rand);
    this.scatterBlooms(rand, 10);
    this.scatterBoulders(rand, 12);
    this.scatterRocklets(rand);
    this.refreshColumns();
    this.revision++;
  }

  /** Fills every column's natural blocks for the rim as it stands. */
  fillNatural() {
    for (let z = 0; z < SZ; z++) {
      for (let x = 0; x < SX; x++) {
        const ci = z * SX + x;
        if (!this.colHas[ci]) continue;
        const top = this.colTop[ci];
        for (let y = this.colBottom[ci]; y <= top; y++) {
          const i = this.idx(x, y, z);
          this.data[i] = this.blockForDepth(top - y);
        }
      }
    }
  }

  /**
   * The Heart's courtyard: a flat stone plaza, the Heart itself as a glowing 5x5 pad at its middle, and four
   * lumen pillars at the corners, so the one thing you must keep feeding is visible from the far rim.
   */
  carveHeartPad() {
    const top = this.surfaceAt(CX, CZ);
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        const x = CX + dx;
        const z = CZ + dz;
        for (let y = top + 1; y <= top + 7; y++) this.set(x, y, z, AIR);
        this.set(x, top, z, STONE);
        if (Math.abs(dx) <= 2 && Math.abs(dz) <= 2) this.set(x, top, z, HEART);
        if (Math.abs(dx) === 3 && Math.abs(dz) === 3) {
          this.set(x, top + 1, z, LUMEN);
          this.set(x, top + 2, z, LUMEN);
          this.set(x, top + 3, z, LUMEN);
        }
      }
    }
    this.heart = { x: CX + 0.5, y: top + 1.2, z: CZ + 0.5 };
    this.spawn = { x: CX + 9.5, y: top + 3, z: CZ + 0.5 };
  }

  /** A driftbloom on top of a column, standing on the turf. */
  placeBloom(x, z, height = 1) {
    const ci = z * SX + x;
    if (!this.colHas[ci]) return false;
    const top = this.topSolid(x, z);
    if (top < 0) return false;
    for (let k = 1; k <= height; k++) this.set(x, top + k, z, BLOOM);
    return true;
  }

  /** The highest solid block of a column, or -1. */
  topSolid(x, z) {
    for (let y = SY - 1; y >= 0; y--) {
      if (this.solid(x, y, z)) return y;
    }
    return -1;
  }

  /** Driftblooms out past the Heart's reach: the reason to leave the middle and bridge the rim. */
  scatterBlooms(rand, count) {
    let placed = 0;
    let guard = 0;
    while (placed < count && guard++ < 400) {
      const a = rand() * Math.PI * 2;
      const r = 10 + rand() * (this.rim - 13);
      if (r <= 9) continue;
      const x = Math.floor(CX + Math.cos(a) * r);
      const z = Math.floor(CZ + Math.sin(a) * r);
      if (!this.inside(x, 1, z)) continue;
      if (!this.placeBloom(x, z, rand() < 0.35 ? 2 : 1)) continue;
      placed++;
    }
    return placed;
  }

  /** A driftbloom near the rim's edge right now, so the next one is always a trip. */
  placeBloomAtRim(rand) {
    for (let attempt = 0; attempt < 60; attempt++) {
      const a = rand() * Math.PI * 2;
      const r = Math.max(6, this.rim - 1.5 - rand() * 3);
      const x = Math.floor(CX + Math.cos(a) * r);
      const z = Math.floor(CZ + Math.sin(a) * r);
      if (!this.inside(x, 1, z)) continue;
      const ci = z * SX + x;
      if (!this.colHas[ci]) continue;
      const top = this.topSolid(x, z);
      if (top < 0) continue;
      this.set(x, top + 1, z, BLOOM);
      return { x, y: top + 1, z };
    }
    return null;
  }

  /** Pocketed treasure in the stone: a lumen vein and a buried bloom to dig for. */
  scatterVaults(rand) {
    for (let n = 0; n < 5; n++) {
      const a = rand() * Math.PI * 2;
      const r = 6 + rand() * (this.rim - 12);
      const x = Math.floor(CX + Math.cos(a) * r);
      const z = Math.floor(CZ + Math.sin(a) * r);
      const ci = z * SX + x;
      if (!this.colHas[ci]) continue;
      const depth = 4 + Math.floor(rand() * 5);
      const y = this.colTop[ci] - depth;
      if (y <= this.colBottom[ci] + 1) continue;
      this.set(x, y, z, BLOOM);
      this.set(x + 1, y, z, LUMEN);
      this.set(x - 1, y, z, LUMEN);
      this.set(x, y + 1, z, LUMEN);
    }
  }

  /** Stone lumps breaking the turf line, so the surface is not a lawn. */
  scatterBoulders(rand, count) {
    for (let n = 0; n < count; n++) {
      const a = rand() * Math.PI * 2;
      const r = rand() * (this.rim - 4);
      const x = Math.floor(CX + Math.cos(a) * r);
      const z = Math.floor(CZ + Math.sin(a) * r);
      const ci = z * SX + x;
      if (!this.colHas[ci]) continue;
      if (Math.abs(x - CX) < 6 && Math.abs(z - CZ) < 6) continue;
      const top = this.colTop[ci];
      const size = rand() < 0.6 ? 1 : 2;
      for (let dz = 0; dz <= size; dz++) {
        for (let dx = 0; dx <= size; dx++) {
          if (rand() < 0.3) continue;
          this.set(x + dx, top + 1, z + dz, STONE);
        }
      }
    }
  }

  /** Small rocklets drifting off the isle's shoulder: scenery, and a sense of how far the drop goes. */
  scatterRocklets(rand) {
    for (let n = 0; n < 5; n++) {
      const a = rand() * Math.PI * 2;
      const r = 30 + rand() * 4;
      const cx = Math.floor(CX + Math.cos(a) * r);
      const cz = Math.floor(CZ + Math.sin(a) * r);
      const cy = 8 + Math.floor(rand() * 30);
      const size = 1 + Math.floor(rand() * 2);
      for (let dy = -size; dy <= size; dy++) {
        for (let dz = -size; dz <= size; dz++) {
          for (let dx = -size; dx <= size; dx++) {
            if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > size + 1) continue;
            if (!this.inside(cx + dx, cy + dy, cz + dz)) continue;
            const i = this.idx(cx + dx, cy + dy, cz + dz);
            this.data[i] = dy === size ? TURF : STONE;
            this.deco[i] = 1;
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- the rim

  /**
   * Cuts the isle back to a new rim: every column past it is swallowed, and the underside past the new,
   * thinner lens is trimmed, so the isle keeps its floating-island profile as it shrinks.
   * Returns a sample of the blocks that went, for debris.
   */
  carveRim(rim) {
    this.rim = rim;
    this.refreshColumns();
    const fell = [];
    const rand = makeRandom(Math.floor(rim * 1000) + this.revision);
    for (let z = 0; z < SZ; z++) {
      for (let x = 0; x < SX; x++) {
        const ci = z * SX + x;
        if (!this.colHas[ci]) {
          for (let y = 0; y < SY; y++) {
            const i = this.idx(x, y, z);
            const id = this.data[i];
            if (id === AIR || id === HEART || this.deco[i]) continue;
            if (rand() < 0.12) fell.push({ x, y, z, id });
            this.data[i] = AIR;
            this.placed[i] = 0;
            this.fuse.delete(i);
          }
          continue;
        }
        const bottom = this.colBottom[ci];
        for (let y = 0; y < bottom; y++) {
          const i = this.idx(x, y, z);
          const id = this.data[i];
          if (id === AIR || id === HEART || this.deco[i] || this.placed[i]) continue;
          if (rand() < 0.05) fell.push({ x, y, z, id });
          this.data[i] = AIR;
        }
      }
    }
    this.revision++;
    return fell;
  }

  /**
   * Pushes the rim out: every column the isle once held up to `rim` is grown back, into the air only, so a
   * player's own build is never overwritten and a dug shaft stays dug.
   */
  regrowTo(rim) {
    this.rim = rim;
    this.refreshColumns();
    let grown = 0;
    for (let z = 0; z < SZ; z++) {
      for (let x = 0; x < SX; x++) {
        const ci = z * SX + x;
        if (!this.colHas[ci]) continue;
        const top = this.colTop[ci];
        for (let y = this.colBottom[ci]; y <= top; y++) {
          const i = this.idx(x, y, z);
          if (this.data[i] !== AIR) continue;
          this.data[i] = this.blockForDepth(top - y);
          this.placed[i] = 0;
          grown++;
        }
      }
    }
    this.revision++;
    return grown;
  }

  // ---------------------------------------------------------------- anchoring and fuses

  /**
   * Re-reads one column's support chain from the ground up: a placed block is anchored only when the block
   * under it is natural ground or another anchored placed block. Anchored blocks hold; the rest carry a fuse.
   * Building a pillar up from the isle therefore holds; a bridge out over the void does not.
   */
  reanchorColumn(x, z, now) {
    let support = false;
    for (let y = 0; y < SY; y++) {
      const i = this.idx(x, y, z);
      const id = this.data[i];
      if (id === AIR) {
        support = false;
        continue;
      }
      if (id === HEART || !this.placed[i]) {
        support = true;
        continue;
      }
      if (support) {
        this.fuse.delete(i);
        support = true;
      } else {
        if (!this.fuse.has(i)) this.fuse.set(i, now + FUSE_SECONDS);
        support = false;
      }
    }
  }

  /** Re-reads every column that has a placed block in it. */
  reanchorAll(now) {
    for (let z = 0; z < SZ; z++) {
      for (let x = 0; x < SX; x++) {
        this.reanchorColumn(x, z, now);
      }
    }
    this.revision++;
  }

  /** Takes away every placed block whose fuse has run out. Returns what went. */
  expireFuses(now) {
    const gone = [];
    for (const [i, at] of this.fuse) {
      if (at > now) continue;
      const x = i % SX;
      const y = Math.floor(i / (SX * SZ));
      const z = Math.floor(i / SX) % SZ;
      const id = this.data[i];
      gone.push({ x, y, z, id });
      this.data[i] = AIR;
      this.placed[i] = 0;
      this.fuse.delete(i);
      this.reanchorColumn(x, z, now);
    }
    if (gone.length) this.revision++;
    return gone;
  }

  /** How much fuse a placed block has left, 0 when it is anchored, -1 when it is not placed at all. */
  fuseLeft(index, now) {
    const at = this.fuse.get(index);
    if (at === undefined) return 0;
    return Math.max(0, at - now);
  }

  // ---------------------------------------------------------------- raycast

  /**
   * Steps a ray through the grid (Amanatides & Woo) and returns the first solid block, with the face normal
   * it was hit through. Null when the ray reaches maxDist without hitting anything.
   */
  raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    let x = Math.floor(ox);
    let y = Math.floor(oy);
    let z = Math.floor(oz);
    const stepX = dx >= 0 ? 1 : -1;
    const stepY = dy >= 0 ? 1 : -1;
    const stepZ = dz >= 0 ? 1 : -1;
    const invX = dx === 0 ? Infinity : Math.abs(1 / dx);
    const invY = dy === 0 ? Infinity : Math.abs(1 / dy);
    const invZ = dz === 0 ? Infinity : Math.abs(1 / dz);
    let tMaxX = dx === 0 ? Infinity : ((dx > 0 ? x + 1 - ox : ox - x) * invX);
    let tMaxY = dy === 0 ? Infinity : ((dy > 0 ? y + 1 - oy : oy - y) * invY);
    let tMaxZ = dz === 0 ? Infinity : ((dz > 0 ? z + 1 - oz : oz - z) * invZ);
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let t = 0;
    for (let guard = 0; guard < 256 && t <= maxDist; guard++) {
      const id = this.get(x, y, z);
      if (id !== AIR) return { x, y, z, id, nx, ny, nz, dist: t };
      if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
        x += stepX;
        t = tMaxX;
        tMaxX += invX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tMaxY <= tMaxZ) {
        y += stepY;
        t = tMaxY;
        tMaxY += invY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        t = tMaxZ;
        tMaxZ += invZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
    }
    return null;
  }
}
