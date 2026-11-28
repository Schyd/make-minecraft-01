// What the player is actually doing out there: mining driftbloom out of the isle, carrying it back, and
// pressing it into the Heart to buy the isle another minute. Twelve blooms restore it.

import { BLOOM, AIR } from './blocks.js';

export const GOAL = 12;

export class BloomCycle {
  constructor(world, random) {
    this.world = world;
    this.random = random;
    this.carried = 0;
    this.banked = 0;
    this.goal = GOAL;
    this.depositFlash = 0;
    this.lastDeposit = 0;
  }

  reset() {
    this.carried = 0;
    this.banked = 0;
    this.depositFlash = 0;
  }

  get won() {
    return this.banked >= this.goal;
  }

  /** Mines a bloom block: it comes away as one carried bloom. */
  mine(x, y, z) {
    this.world.set(x, y, z, AIR);
    this.carried++;
    return true;
  }

  /** Whether the drifter is standing close enough to the Heart to give it what they carry. */
  atHeart(player) {
    const h = this.world.heart;
    const dx = player.x - h.x;
    const dz = player.z - h.z;
    const dy = player.y + 0.9 - h.y;
    return dx * dx + dz * dz < 14.0 && Math.abs(dy) < 3.2;
  }

  /**
   * Feeds the Heart whatever is carried, in one pulse: score, regrowth and heartlight all come from here.
   * Returns the number given, 0 when there was nothing to give.
   */
  update(dt, player, twist, audio) {
    this.depositFlash = Math.max(0, this.depositFlash - dt * 2.2);
    if (this.carried === 0) return 0;
    if (!this.atHeart(player)) return 0;
    const given = this.carried;
    this.carried = 0;
    this.banked = Math.min(this.goal, this.banked + given);
    this.depositFlash = 1;
    twist.feed();
    audio?.deposit();
    // The next one waits at the edge, so there is always another trip.
    this.world.placeBloomAtRim(this.random);
    return given;
  }

  /** How far the nearest driftbloom is, for the HUD's compass line: the top few blocks of each column. */
  nearestBloom(player) {
    const world = this.world;
    let best = Infinity;
    let bx = 0;
    let bz = 0;
    for (let z = 0; z < world.colTop.length / 72; z++) {
      for (let x = 0; x < 72; x++) {
        const ci = z * 72 + x;
        if (!world.colHas[ci]) continue;
        const top = world.topSolid(x, z);
        for (let y = top; y > top - 8 && y >= 0; y--) {
          if (world.get(x, y, z) !== BLOOM) continue;
          const dx = x + 0.5 - player.x;
          const dz = z + 0.5 - player.z;
          const d = dx * dx + dz * dz;
          if (d < best) {
            best = d;
            bx = x + 0.5;
            bz = z + 0.5;
          }
          break;
        }
      }
    }
    if (best === Infinity) return null;
    return { dist: Math.sqrt(best), x: bx, z: bz };
  }
}
