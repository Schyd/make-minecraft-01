// The island itself: a seeded 72 x 56 x 72 block grid with one circular, noise-cut floating island.
// Every column is generated from the same deterministic functions, so trimming the rim and growing it
// back never invents new terrain: the shore radius is the only living variable.
//
// The twist lives here too: `hasSupport` walks straight down through solid blocks and reports whether
// the chain ends in natural ground or in air, `addFuse` marks a placed block with an 11-second end time,
// and `erode` / `regrow` move the shore one ring at a time.

export const WX = 72;
export const WY = 56;
export const WZ = 72;
export const CX = WX / 2;
export const CZ = WZ / 2;

export const AIR = 0;
export const TURF = 1;
export const SOIL = 2;
export const STONE = 3;
export const REED = 4;
export const LUMEN = 5;
export const DRIFT = 6;
export const HEART = 7;

export const BLOCK_LABEL = ['AIR', 'TURF', 'SOIL', 'STONE', 'REED', 'LUMEN', 'DRIFT', 'HEART'];

export const KIND_IDS = [TURF, SOIL, STONE, REED, LUMEN];
export const KIND_LABELS = ['TURF', 'SOIL', 'STONE', 'REED', 'LUMEN'];

export const BLOCK_COLOR = {
  [TURF]: [0.40, 0.63, 0.38],
  [SOIL]: [0.47, 0.35, 0.29],
  [STONE]: [0.47, 0.45, 0.57],
  [REED]: [0.78, 0.72, 0.38],
  [LUMEN]: [0.45, 0.95, 0.90],
  [DRIFT]: [0.96, 0.40, 0.80],
  [HEART]: [1.00, 0.70, 0.32],
};

export const CHUNK = 24;
export const CHUNKS_X = Math.ceil(WX / CHUNK);
export const CHUNKS_Z = Math.ceil(WZ / CHUNK);

function mix(a, b, t) {
  return a + (b - a) * t;
}

function hash2(x, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x, z, seed) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const tx = x - xi;
  const tz = z - zi;
  const sx = tx * tx * (3 - 2 * tx);
  const sz = tz * tz * (3 - 2 * tz);
  const a = hash2(xi, zi, seed);
  const b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed);
  const d = hash2(xi + 1, zi + 1, seed);
  return mix(mix(a, b, sx), mix(c, d, sx), sz);
}

function fbm(x, z, seed) {
  return valueNoise(x, z, seed) * 0.58 + valueNoise(x * 2.07, z * 2.07, seed + 11) * 0.28 + valueNoise(x * 4.31, z * 4.31, seed + 29) * 0.14;
}

export function keyOf(x, y, z) {
  return `${x},${y},${z}`;
}

export class World {
  constructor(seed) {
    this.seed = seed | 0;
    this.data = new Uint8Array(WX * WY * WZ);
    this.placed = new Map();
    this.fused = new Map();
    this.shoreR = 26;
    this.dirty = new Set();
    this.allDirty = true;
    this.bloomSites = [];
  }

  idx(x, y, z) {
    return x + WX * (z + WZ * y);
  }

  get(x, y, z) {
    if (x < 0 || x >= WX || y < 0 || y >= WY || z < 0 || z >= WZ) return AIR;
    return this.data[this.idx(x, y, z)];
  }

  set(x, y, z, block) {
    if (x < 0 || x >= WX || y < 0 || y >= WY || z < 0 || z >= WZ) return;
    this.data[this.idx(x, y, z)] = block;
    this.dirty.add(`${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`);
  }

  isSolid(x, y, z) {
    return this.get(x, y, z) !== AIR;
  }

  // The silhouette is a slow three-lobed circle: stable per angle, so erosion shaves a ring evenly.
  edgeRadius(angle) {
    return this.shoreR + 1.9 * Math.sin(angle * 3 + 1.3) + 1.05 * Math.sin(angle * 7 + 0.2) + 0.55 * Math.sin(angle * 11 + 2.4);
  }

  inside(x, z, extra = 0) {
    const dx = x + 0.5 - CX;
    const dz = z + 0.5 - CZ;
    const r = Math.hypot(dx, dz);
    if (r > this.shoreR + 4) return false;
    return r <= this.edgeRadius(Math.atan2(dz, dx)) + extra;
  }

  columnTop(x, z) {
    if (!this.inside(x, z)) return -1;
    const dx = x + 0.5 - CX;
    const dz = z + 0.5 - CZ;
    const r = Math.hypot(dx, dz);
    const n = fbm(x * 0.055 + 11, z * 0.055 + 3, this.seed);
    const detail = fbm(x * 0.17 + 31, z * 0.17 + 9, this.seed + 13);
    const bump = 3.6 * Math.exp(-(r * r) / 300);
    const edgeFall = 4.2 * Math.pow(Math.min(1, r / this.shoreR), 3);
    const top = 22.2 + 7.4 * n + 2.0 * detail + bump - edgeFall;
    return Math.max(21, Math.min(35, Math.round(top)));
  }

  columnBottom(top, x, z) {
    const dx = x + 0.5 - CX;
    const dz = z + 0.5 - CZ;
    const r = Math.hypot(dx, dz);
    const thick = 7 + 13 * Math.max(0, 1 - r / (this.shoreR + 1));
    const bottom = top - Math.round(thick + 1.5 * fbm(x * 0.13, z * 0.13, this.seed + 5));
    return Math.max(6, bottom);
  }

  fillColumn(x, z) {
    const top = this.columnTop(x, z);
    if (top < 0) return false;
    const bottom = this.columnBottom(top, x, z);
    for (let y = bottom; y <= top; y += 1) {
      let block = STONE;
      if (y === top) block = TURF;
      else if (y >= top - 2) block = SOIL;
      if (y < top - 2 && y > bottom + 1 && hash2(x * 7 + y, z * 5 - y, this.seed + 17) > 0.986) block = LUMEN;
      this.data[this.idx(x, y, z)] = block;
    }
    return true;
  }

  generate() {
    this.data.fill(AIR);
    this.placed.clear();
    this.fused.clear();
    this.dirty.clear();
    this.allDirty = true;
    this.shoreR = 26;
    this.bloomSites = [];

    for (let z = 0; z < WZ; z += 1) {
      for (let x = 0; x < WX; x += 1) {
        if (this.inside(x, z)) this.fillColumn(x, z);
      }
    }

    // Exposed stone on the steep shoulders, so the island reads as layered rock under the turf.
    for (let z = 1; z < WZ - 1; z += 1) {
      for (let x = 1; x < WX - 1; x += 1) {
        const top = this.columnTop(x, z);
        if (top < 0) continue;
        let lowest = top;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const near = this.columnTop(x + dx, z + dz);
          if (near >= 0) lowest = Math.min(lowest, near);
        }
        if (top - lowest >= 2) this.data[this.idx(x, top, z)] = STONE;
      }
    }

    // A flat plateau around the heart, cut into the tallest ground so the landmark is visible from the rim.
    const cx = Math.floor(CX);
    const cz = Math.floor(CZ);
    const ht = this.columnTop(cx, cz);
    for (let dz = -7; dz <= 7; dz += 1) {
      for (let dx = -7; dx <= 7; dx += 1) {
        if (dx * dx + dz * dz > 21) continue;
        const x = cx + dx;
        const z = cz + dz;
        if (x < 0 || x >= WX || z < 0 || z >= WZ) continue;
        for (let y = ht + 1; y <= Math.min(WY - 1, ht + 8); y += 1) this.data[this.idx(x, y, z)] = AIR;
        for (let y = Math.max(0, ht - 5); y <= ht; y += 1) {
          if (this.get(x, y, z) === AIR) this.data[this.idx(x, y, z)] = STONE;
        }
        this.data[this.idx(x, ht, z)] = STONE;
      }
    }
    for (let dz = -7; dz <= 7; dz += 1) {
      for (let dx = -7; dx <= 7; dx += 1) {
        const d = dx * dx + dz * dz;
        if (d <= 21 && d > 8.6) this.data[this.idx(cx + dx, ht, cz + dz)] = TURF;
      }
    }

    // Heart plinth: a flush stone dais with four lumen pylons, two blocks tall.
    for (let dz = -3; dz <= 3; dz += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        if (dx * dx + dz * dz > 8.6) continue;
        const x = cx + dx;
        const z = cz + dz;
        this.set(x, ht, z, STONE);
        for (let y = ht + 1; y < ht + 4; y += 1) if (this.get(x, y, z) !== AIR) this.set(x, y, z, AIR);
      }
    }
    this.set(cx, ht + 1, cz, HEART);
    this.set(cx, ht + 2, cz, HEART);
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      this.set(cx + dx, ht + 1, cz + dz, LUMEN);
      this.set(cx + dx, ht + 2, cz + dz, LUMEN);
      for (let y = ht + 3; y < ht + 4; y += 1) this.set(cx + dx, y, cz + dz, AIR);
    }

    // Reed tufts: clusters on the inland flats, nothing solid, just silhouette.
    for (let z = 2; z < WZ - 2; z += 1) {
      for (let x = 2; x < WX - 2; x += 1) {
        if (!this.inside(x, z, -7)) continue;
        if (hash2(x, z, this.seed + 71) < 0.958) continue;
        const top = this.columnTop(x, z);
        if (top < 0 || this.get(x, top + 1, z) !== AIR) continue;
        if (this.get(x, top, z) !== TURF && this.get(x, top, z) !== SOIL) continue;
        if (Math.hypot(x - cx, z - cz) < 6) continue;
        this.set(x, top + 1, z, REED);
      }
    }

    // Four blooms at the rim to start the loop.
    for (const a of [0.35, 1.95, 3.35, 5.05]) this.seedBloom(a);
  }

  seedBloom(angle) {
    for (let step = 0; step < 12; step += 1) {
      const r = this.edgeRadius(angle) - 1.7 - step * 0.8;
      const x = Math.floor(CX + Math.cos(angle) * r);
      const z = Math.floor(CZ + Math.sin(angle) * r);
      if (x < 1 || x >= WX - 1 || z < 1 || z >= WZ - 1) continue;
      const top = this.columnTop(x, z);
      if (top < 0) continue;
      if (this.get(x, top, z) === AIR) continue;
      if (this.get(x, top + 1, z) !== AIR) continue;
      this.set(x, top + 1, z, DRIFT);
      this.bloomSites.push({ x, y: top + 1, z });
      return { x, y: top + 1, z };
    }
    return null;
  }

  spawnPoint() {
    const cx = Math.floor(CX);
    const cz = Math.floor(CZ);
    for (let ring = 3; ring < 12; ring += 1) {
      for (const [dx, dz] of [[ring, 1], [1, ring], [-ring, 1], [1, -ring], [ring, ring], [-ring, ring]]) {
        const x = cx + dx;
        const z = cz + dz;
        const top = this.columnTop(x, z);
        if (top < 0) continue;
        if (this.get(x, top + 1, z) !== AIR || this.get(x, top + 2, z) !== AIR) continue;
        return { x: x + 0.5, y: top + 1.02, z: z + 0.5 };
      }
    }
    return { x: CX + 0.5, y: 34, z: CZ + 0.5 };
  }

  // Straight down through solid blocks: natural ground anchors, air does not.
  hasSupport(x, y, z) {
    for (let yy = y - 1; yy >= 0; yy -= 1) {
      const b = this.get(x, yy, z);
      if (b === AIR) return false;
      if (!this.placed.has(keyOf(x, yy, z))) return true;
    }
    return false;
  }

  addFuse(x, y, z, end) {
    this.set(x, y, z, this.get(x, y, z));
    this.fused.set(keyOf(x, y, z), end);
    this.dirty.add(`${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`);
  }

  clearFuse(x, y, z) {
    this.fused.delete(keyOf(x, y, z));
  }

  expireFuses(now) {
    const gone = [];
    for (const [k, end] of this.fused) {
      if (end > now) continue;
      const [x, y, z] = k.split(',').map(Number);
      const id = this.get(x, y, z);
      this.fused.delete(k);
      this.placed.delete(k);
      if (id !== AIR) {
        this.set(x, y, z, AIR);
        gone.push({ x, y, z, id });
      }
    }
    return gone;
  }

  // One ring of natural ground leaves the isle; player-placed blocks and driftbloom stay put.
  erode(amount) {
    this.shoreR = Math.max(13.5, this.shoreR - amount);
    let removed = 0;
    for (let z = 0; z < WZ; z += 1) {
      for (let x = 0; x < WX; x += 1) {
        if (this.inside(x, z)) continue;
        const top = this.columnTop(x, z);
        const from = top < 0 ? WY - 1 : Math.min(WY - 1, top + 2);
        for (let y = from; y >= 4; y -= 1) {
          const b = this.get(x, y, z);
          if (b === AIR || b === HEART || b === DRIFT) continue;
          if (this.placed.has(keyOf(x, y, z))) continue;
          this.set(x, y, z, AIR);
          removed += 1;
        }
      }
    }
    this.allDirty = true;
    return removed;
  }

  // The offering grows the shore by whole blocks; only fully empty columns get terrain back.
  regrow(amount) {
    this.shoreR = Math.min(33, this.shoreR + amount);
    const before = this.shoreR;
    let grown = 0;
    for (let z = 0; z < WZ; z += 1) {
      for (let x = 0; x < WX; x += 1) {
        if (!this.inside(x, z)) continue;
        if (!this.columnEmpty(x, z)) continue;
        if (this.fillColumn(x, z)) grown += 1;
      }
    }
    this.allDirty = true;
    return { grown, shoreR: before };
  }

  columnEmpty(x, z) {
    for (let y = 3; y < WY; y += 1) if (this.get(x, y, z) !== AIR) return false;
    return true;
  }

  raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    let x = Math.floor(ox);
    let y = Math.floor(oy);
    let z = Math.floor(oz);
    const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
    const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
    const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
    const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
    const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
    const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);
    let tMaxX = stepX === 0 ? Infinity : ((stepX > 0 ? x + 1 - ox : ox - x) / Math.abs(dx));
    let tMaxY = stepY === 0 ? Infinity : ((stepY > 0 ? y + 1 - oy : oy - y) / Math.abs(dy));
    let tMaxZ = stepZ === 0 ? Infinity : ((stepZ > 0 ? z + 1 - oz : oz - z) / Math.abs(dz));
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let travelled = 0;
    for (let i = 0; i < 48; i += 1) {
      const here = this.get(x, y, z);
      if (here !== AIR) return { x, y, z, id: here, nx, ny, nz, dist: travelled };
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        travelled = tMaxX;
        tMaxX += tDeltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        travelled = tMaxY;
        tMaxY += tDeltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        travelled = tMaxZ;
        tMaxZ += tDeltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
      if (travelled > maxDist) return null;
      if (y < 0 || y >= WY) return null;
    }
    return null;
  }

  consumeDirty() {
    if (this.allDirty) {
      this.allDirty = false;
      this.dirty.clear();
      return null;
    }
    const list = Array.from(this.dirty);
    this.dirty.clear();
    return list;
  }

  nearestBloom(x, y, z) {
    let best = null;
    let bestDist = Infinity;
    for (let yy = 0; yy < WY; yy += 1) {
      for (let zz = 0; zz < WZ; zz += 1) {
        for (let xx = 0; xx < WX; xx += 1) {
          if (this.data[this.idx(xx, yy, zz)] !== DRIFT) continue;
          const d = Math.hypot(xx + 0.5 - x, yy + 0.5 - y, zz + 0.5 - z);
          if (d < bestDist) {
            bestDist = d;
            best = { x: xx, y: yy, z: zz };
          }
        }
      }
    }
    return best ? { ...best, dist: bestDist } : null;
  }
}
