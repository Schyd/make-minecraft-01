// The run: heartlight ticks down, the rim eats itself on a 5-10 second clock, and every driftbloom
// pressed into the heart pushes the shore back out and seeds another bloom. Placed blocks with no
// natural ground somewhere below them get an 11 second fuse; when a support is mined, anything that was
// standing on it is re-checked and starts to fray.

import {
  AIR,
  BLOCK_COLOR,
  BLOCK_LABEL,
  DRIFT,
  HEART,
  KIND_IDS,
  KIND_LABELS,
  LUMEN,
  STONE,
  TURF,
  keyOf,
  CX,
  CZ,
  WX,
  WY,
  WZ,
} from './world.js';

export const FUSE_SECONDS = 11;
const DRAIN = 0.45;
const DEPOSIT_LIGHT = 9;
const DEPOSIT_SHORE = 2.4;
const DIG_COOLDOWN = 0.20;
const PLACE_COOLDOWN = 0.22;

export class DriftGame {
  constructor(world, player) {
    this.world = world;
    this.player = player;
    this.mode = 'title';
    this.onEnd = null;
    this.reset();
  }

  reset() {
    this.world.generate();
    this.player.spawn();
    this.time = 0;
    this.heartlight = 100;
    this.blooms = 0;
    this.inventory = { bloom: 0 };
    this.hotbar = [
      { id: TURF, label: KIND_LABELS[0], count: 40 },
      { id: KIND_IDS[1], label: KIND_LABELS[1], count: 30 },
      { id: KIND_IDS[2], label: KIND_LABELS[2], count: 24 },
      { id: KIND_IDS[3], label: KIND_LABELS[3], count: 16 },
      { id: KIND_IDS[4], label: KIND_LABELS[4], count: 10 },
    ];
    this.selected = 0;
    this.stats = { mined: 0, placed: 0 };
    this.particles = [];
    this.target = null;
    this.erodeIn = 7;
    this.erodeCount = 0;
    this.digCooldown = 0;
    this.placeCooldown = 0;
    this.message = null;
    this.heartPulse = 0;
    this.bloomKeys = new Set();
    this.heartPos = null;
    this.outcome = null;
    this.findHeart();
    this.collectBlooms();
    this.say('THE RIM IS ALREADY LEAVING', 3.4);
  }

  start() {
    this.reset();
    this.mode = 'play';
    this.say('MINE A DRIFTBLOOM AT THE SHORE', 3.2);
  }

  findHeart() {
    for (let y = 0; y < WY; y += 1) {
      for (let z = 0; z < WZ; z += 1) {
        for (let x = 0; x < WX; x += 1) {
          if (this.world.get(x, y, z) === HEART) {
            this.heartPos = { x, y, z };
            return;
          }
        }
      }
    }
  }

  collectBlooms() {
    this.bloomKeys.clear();
    for (let y = 0; y < WY; y += 1) {
      for (let z = 0; z < WZ; z += 1) {
        for (let x = 0; x < WX; x += 1) {
          if (this.world.get(x, y, z) === DRIFT) this.bloomKeys.add(keyOf(x, y, z));
        }
      }
    }
  }

  say(text, seconds = 2.6) {
    this.message = { text, until: this.time + seconds };
  }

  nearestBloom() {
    let best = null;
    let dist = Infinity;
    const p = this.player;
    for (const key of this.bloomKeys) {
      const [x, y, z] = key.split(',').map(Number);
      const d = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y - 0.9, z + 0.5 - p.z);
      if (d < dist) {
        dist = d;
        best = { x, y, z };
      }
    }
    return best ? { ...best, dist } : null;
  }

  shoreDistance() {
    const p = this.player;
    const dx = p.x - CX;
    const dz = p.z - CZ;
    const r = Math.hypot(dx, dz);
    const edge = this.world.edgeRadius(Math.atan2(dz, dx));
    return Math.max(0, edge - r);
  }

  fuseInfo() {
    let count = 0;
    let soonest = Infinity;
    for (const end of this.world.fused.values()) {
      count += 1;
      soonest = Math.min(soonest, end - this.time);
    }
    return { count, remaining: Number.isFinite(soonest) ? Math.max(0, soonest) : 0 };
  }

  spawnBurst(x, y, z, color, count, power = 2.6, up = 27) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.random() * power;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 0.7,
        y: y + Math.random() * 0.6,
        z: z + (Math.random() - 0.5) * 0.7,
        vx: Math.cos(a) * s,
        vy: Math.random() * 1.8 + 0.4,
        vz: Math.sin(a) * s,
        life: 0.5 + Math.random() * 0.9,
        maxLife: 1.4,
        size: 0.07 + Math.random() * 0.13,
        color,
      });
    }
    if (this.particles.length > 1800) this.particles.splice(0, this.particles.length - 1800);
  }

  stepParticles(dt) {
    const keep = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= 22 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      keep.push(p);
    }
    this.particles = keep;
  }

  update(dt, input, audio) {
    if (this.mode !== 'play') return;
    this.time += dt;
    this.digCooldown = Math.max(0, this.digCooldown - dt);
    this.placeCooldown = Math.max(0, this.placeCooldown - dt);

    const look = input.consumeLook();
    this.player.look(look.x, look.y);
    this.player.update(dt, input);

    this.stepParticles(dt);

    this.heartlight = Math.max(0, this.heartlight - DRAIN * dt);
    this.erodeIn -= dt;
    if (this.erodeIn <= 0) {
      this.erode(audio);
      this.erodeIn = 5.2 + Math.random() * 4.3;
    }

    this.heartPulse += dt;

    const eye = this.player.eye();
    const fwd = this.player.forward();
    this.target = this.world.raycast(eye.x, eye.y, eye.z, fwd.x, fwd.y, fwd.z, 6.4);

    if (input.leftDown && this.digCooldown <= 0) {
      input.consumeDig();
      this.mine(audio);
      this.digCooldown = DIG_COOLDOWN;
    } else if (input.consumeDig() > 0 && this.digCooldown <= 0) {
      this.mine(audio);
      this.digCooldown = DIG_COOLDOWN;
    }
    if (input.rightDown && this.placeCooldown <= 0) {
      input.consumePlace();
      this.place(audio);
      this.placeCooldown = PLACE_COOLDOWN;
    } else if (input.consumePlace() > 0 && this.placeCooldown <= 0) {
      this.place(audio);
      this.placeCooldown = PLACE_COOLDOWN;
    }

    const gone = this.world.expireFuses(this.time);
    for (const block of gone) {
      this.spawnBurst(block.x + 0.5, block.y + 0.5, block.z + 0.5, [1.0, 0.42, 0.12], 16, 2.4);
      this.recheckAbove(block.x, block.y, block.z);
      audio.drop();
      this.say('A BLOCK FRAYED AWAY', 1.7);
    }

    if (this.player.y < 0.4) this.end('void');
    else if (this.heartlight <= 0) this.end('heart');
    else if (this.blooms >= 12) this.end('win');
  }

  erode(audio) {
    const removed = this.world.erode(0.85);
    this.erodeCount += 1;
    if (removed > 0) {
      for (let i = 0; i < 7; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const r = this.world.edgeRadius(a) + 0.6;
        const x = Math.floor(CX + Math.cos(a) * r);
        const z = Math.floor(CZ + Math.sin(a) * r);
        this.spawnBurst(x + 0.5, 25 + Math.random() * 4, z + 0.5, BLOCK_COLOR[STONE], 6, 2.2);
      }
      this.say('THE RIM EATS ANOTHER RING');
      audio.erode();
    }
    const gone = this.world.expireFuses(this.time);
    for (const block of gone) this.spawnBurst(block.x + 0.5, block.y + 0.5, block.z + 0.5, [1, 0.4, 0.1], 12, 2);
  }

  mine(audio) {
    const hit = this.target;
    if (!hit) return;
    if (hit.id === HEART) {
      this.say('THE HEART WILL NOT YIELD', 2.2);
      return;
    }
    const key = keyOf(hit.x, hit.y, hit.z);
    const wasFused = this.world.fused.has(key);
    this.world.set(hit.x, hit.y, hit.z, AIR);
    this.world.placed.delete(key);
    this.world.fused.delete(key);
    this.stats.mined += 1;
    const color = BLOCK_COLOR[hit.id] ?? [0.8, 0.8, 0.8];
    this.spawnBurst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, color, 14, 2.8);
    audio.mine();

    if (hit.id === DRIFT) {
      this.bloomKeys.delete(key);
      this.inventory.bloom += 1;
      this.spawnBurst(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, BLOCK_COLOR[DRIFT], 10, 2.2);
      this.say(`DRIFTBLOOM +1 · CARRYING ${this.inventory.bloom}`, 2.2);
      audio.bloom();
    } else {
      const slot = this.hotbar.find((h) => h.id === hit.id);
      if (slot) slot.count = Math.min(999, slot.count + 1);
    }

    if (!wasFused) this.recheckAbove(hit.x, hit.y, hit.z);
  }

  place(audio) {
    const hit = this.target;
    if (!hit) return;
    if (hit.id === HEART) {
      this.deposit(audio);
      return;
    }
    const slot = this.hotbar[this.selected];
    if (!slot || slot.count <= 0) {
      this.say('NO BLOCKS LEFT IN THAT SLOT', 1.8);
      return;
    }
    const x = hit.x + hit.nx;
    const y = hit.y + hit.ny;
    const z = hit.z + hit.nz;
    if (x < 0 || x >= WX || y < 0 || y >= WY || z < 0 || z >= WZ) return;
    if (this.world.get(x, y, z) !== AIR) return;
    if (this.player.intersectsBlock(x, y, z)) return;
    this.placeBlock(x, y, z, slot.id, audio);
    slot.count -= 1;
  }

  placeBlock(x, y, z, id, audio, fuseSeconds = FUSE_SECONDS) {
    this.world.set(x, y, z, id);
    this.world.placed.set(keyOf(x, y, z), this.time);
    this.stats.placed += 1;
    this.spawnBurst(x + 0.5, y + 0.5, z + 0.5, BLOCK_COLOR[id], 4, 1.2);
    if (this.world.hasSupport(x, y, z)) {
      audio.place();
    } else {
      this.world.addFuse(x, y, z, this.time + fuseSeconds);
      audio.fuse();
      this.say('NOTHING HOLDS IT — 11 SECOND FUSE', 2.4);
    }
  }

  forcePlace(x, y, z, id, fuseSeconds) {
    if (this.world.get(x, y, z) !== AIR) return false;
    this.world.set(x, y, z, id);
    this.world.placed.set(keyOf(x, y, z), this.time);
    if (!this.world.hasSupport(x, y, z)) {
      this.world.addFuse(x, y, z, this.time + fuseSeconds);
    }
    return true;
  }

  recheckAbove(x, y, z) {
    for (const [k] of this.world.placed) {
      const [px, py, pz] = k.split(',').map(Number);
      if (px !== x || pz !== z || py <= y) continue;
      if (this.world.fused.has(k)) continue;
      if (!this.world.hasSupport(px, py, pz)) {
        this.world.addFuse(px, py, pz, this.time + FUSE_SECONDS);
        this.say('THE BRIDGE IS FRAYING', 2.2);
      }
    }
  }

  deposit(audio) {
    if (this.inventory.bloom <= 0) {
      this.say('YOU CARRY NO DRIFTBLOOM', 2.2);
      return;
    }
    this.inventory.bloom -= 1;
    this.blooms += 1;
    this.heartlight = Math.min(100, this.heartlight + DEPOSIT_LIGHT);
    this.world.regrow(DEPOSIT_SHORE);

    let seeded = null;
    for (let attempt = 0; attempt < 8 && !seeded; attempt += 1) {
      seeded = this.world.seedBloom(Math.random() * Math.PI * 2);
    }
    if (seeded) this.bloomKeys.add(keyOf(seeded.x, seeded.y, seeded.z));
    if (this.heartPos) {
      const h = this.heartPos;
      this.spawnBurst(h.x + 0.5, h.y + 0.8, h.z + 0.5, [1.0, 0.72, 0.34], 30, 3.4);
      this.spawnBurst(h.x + 0.5, h.y + 0.8, h.z + 0.5, [0.98, 0.45, 0.82], 18, 2.2);
    }
    this.say(`BLOOM BANKED ${this.blooms}/12 · SHORE +2.4 · NEW BLOOM SEEDED`, 3.2);
    audio.deposit();
  }

  end(kind) {
    if (this.mode !== 'play') return;
    this.mode = kind === 'win' ? 'win' : 'fail';
    this.outcome = kind;
    if (this.onEnd) this.onEnd(kind);
  }

  elapsedLabel() {
    const total = Math.floor(this.time);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }

  targetLabel() {
    if (!this.target) return '';
    return BLOCK_LABEL[this.target.id];
  }
}
