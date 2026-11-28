// The twist: the isle comes apart at its edge. The rim takes a ring of ground every few seconds, and every
// block the player builds with nothing but air under it frays away on an eleven-second fuse. Building out is
// always a loan: what you make at the edge is worth less the further from the Heart it stands.

import { BLOCKS } from './blocks.js';
import { START_RIM } from './world.js';

const MAX_PARTICLES = 600;
const DRAIN = 1.2;

export class Twist {
  constructor(world, random) {
    this.world = world;
    this.random = random;
    this.particles = [];
    /** What the HUD should say this frame (drained by the game loop). */
    this.events = [];
    this.reset();
  }

  reset() {
    this.time = 0;
    this.rim = START_RIM;
    this.heartlight = 100;
    this.ringTimer = 8;
    this.rings = 0;
    this.particles.length = 0;
    this.events.length = 0;
    this.world.rim = START_RIM;
    this.world.refreshColumns();
  }

  /** How often the rim takes another ring, from stately at the start to relentless near the end. */
  ringInterval(banked, goal) {
    const progress = Math.min(1, banked / goal);
    return 10.5 - 5.2 * progress;
  }

  /** A puff of coloured debris at a point. */
  puff(x, y, z, color, count = 10, spread = 2.6) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) return;
      const a = this.random() * Math.PI * 2;
      const s = spread * (0.3 + this.random());
      this.particles.push({
        x: x + (this.random() - 0.5) * 0.8,
        y: y + this.random() * 0.8,
        z: z + (this.random() - 0.5) * 0.8,
        vx: Math.cos(a) * s,
        vy: 1.5 + this.random() * 2.4,
        vz: Math.sin(a) * s,
        life: 0,
        max: 0.7 + this.random() * 0.8,
        r: color[0],
        g: color[1],
        b: color[2],
        size: 0.16 + this.random() * 0.16,
      });
    }
  }

  /** Turns a list of blocks that just went away into falling debris. */
  debris(blocks, sample = 90) {
    const step = Math.max(1, Math.floor(blocks.length / sample));
    for (let i = 0; i < blocks.length; i += step) {
      const b = blocks[i];
      const color = BLOCKS[b.id]?.color ?? [0.6, 0.5, 0.4];
      this.puff(b.x + 0.5, b.y + 0.5, b.z + 0.5, color, 1, 1.4);
    }
  }

  /** A ring of the isle falls away. */
  takeRing() {
    if (this.rim <= 5) return false;
    this.rim = Math.max(5, this.rim - 1);
    const fell = this.world.carveRim(this.rim);
    this.debris(fell);
    this.rings++;
    this.events.push('rim');
    return true;
  }

  /** The Heart is fed: the isle grows back out and the heartlight comes up. */
  feed() {
    this.rim = Math.min(START_RIM, this.rim + 2.4);
    this.world.regrowTo(this.rim);
    this.heartlight = Math.min(100, this.heartlight + 30);
    this.events.push('feed');
    this.puff(this.world.heart.x, this.world.heart.y, this.world.heart.z, [1.0, 0.35, 0.6], 40, 5);
  }

  update(dt, banked, goal, audio) {
    this.time += dt;

    // The heartlight burns down; feeding it is what keeps the isle alive.
    this.heartlight = Math.max(0, this.heartlight - DRAIN * dt);

    // The rim.
    this.ringTimer -= dt;
    if (this.ringTimer <= 0) {
      this.ringTimer = this.ringInterval(banked, goal);
      if (this.takeRing()) {
        audio?.rumble();
      }
    }

    // Placed blocks whose fuse has run out.
    const gone = this.world.expireFuses(this.time);
    if (gone.length > 0) {
      for (const b of gone) {
        const color = BLOCKS[b.id]?.color ?? [0.7, 0.6, 0.5];
        this.puff(b.x + 0.5, b.y + 0.5, b.z + 0.5, color, 3, 2.2);
      }
      audio?.crumble();
    }

    // Debris.
    const list = this.particles;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life += dt;
      if (p.life >= p.max) {
        list.splice(i, 1);
        continue;
      }
      p.vy -= 20 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= 1 - 1.4 * dt;
      p.vz *= 1 - 1.4 * dt;
    }
  }

  /** The seconds left on the newest fuse a block carries, for the HUD's warning line. */
  shortestFuse() {
    let best = Infinity;
    const now = this.time;
    for (const at of this.world.fuse.values()) {
      const left = at - now;
      if (left < best) best = left;
    }
    return best === Infinity ? -1 : Math.max(0, best);
  }
}
