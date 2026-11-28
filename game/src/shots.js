// Screenshot staging: `?shot=title|play|twist|fail` builds a moment of the game's own world and freezes it,
// so every screenshot is a real render of the real game. Nothing here is reachable in a normal session.

import { REED, LUMEN, TURF } from './blocks.js';
import { CX, CZ, SX } from './world.js';

/** Which shot the page asked for, or null when it is a normal session. */
export function shotName() {
  const params = new URLSearchParams(window.location.search);
  return params.get('shot');
}

/** The last column of the isle straight south of the Heart, and how high it stands. */
function southRim(world) {
  let edgeZ = CZ;
  for (let z = CZ; z < CZ + 34; z++) {
    if (world.colHas[z * SX + CX]) edgeZ = z;
    else break;
  }
  return { x: CX, z: edgeZ, top: world.topSolid(CX, edgeZ) };
}

/** Lays reedweave out from a column toward +z, one level, until it leaves the grid. */
function layBridge(world, x, z, level, length, now) {
  const out = [];
  for (let i = 1; i <= length; i++) {
    const pz = z + i;
    if (!world.inside(x, 1, pz)) break;
    const y = Math.max(level, world.topSolid(x, pz) + 1);
    world.setByPlayer(x, y, pz, REED);
    world.reanchorColumn(x, pz, now);
    out.push({ x, y, z: pz });
  }
  return out;
}

/**
 * Stages one screenshot scene on the game and hands back the camera to shoot it from, or null to use the
 * drifter's own eye.
 */
export function applyShot(game, name) {
  game.frozen = true;
  if (name === 'title') {
    return { x: CX + 43, y: 40, z: CZ + 40, look: [CX, 44, CZ] };
  }

  game.startRun({ pointerLock: false });
  const world = game.world;
  const player = game.player;
  const twist = game.twist;
  const now = twist.time;

  if (name === 'play') {
    // An isle that has been worked: lumen pillars by the Heart, bloom on the ground, a walkway to the rim.
    for (const [ox, oz] of [[-4, -4], [4, 4], [4, -4], [-4, 4]]) {
      const px = CX + ox;
      const pz = CZ + oz;
      const top = world.topSolid(px, pz);
      world.setByPlayer(px, top + 1, pz, LUMEN);
      world.setByPlayer(px, top + 2, pz, LUMEN);
      world.reanchorColumn(px, pz, now);
    }
    world.placeBloom(CX + 6, CZ - 6, 2);
    world.placeBloom(CX - 7, CZ + 4, 1);
    world.placeBloom(CX + 10, CZ + 5, 1);
    game.bloom.banked = 4;
    game.bloom.carried = 1;
    twist.heartlight = 68;
    twist.ringTimer = 5;
    game.stats.mined = 96;
    // A reedweave pillar by the east rim, climbed for the view: a build of the player's own, still holding.
    const px = CX + 17;
    const pz = CZ + 5;
    const base = world.topSolid(px, pz);
    for (let i = 1; i <= 4; i++) {
      world.setByPlayer(px, base + i, pz, i === 4 ? TURF : REED);
    }
    world.reanchorColumn(px, pz, now);
    player.placeAt(px + 0.5, base + 5.1, pz + 0.5, 0);
    player.yaw = Math.atan2(-(px - CX), (pz - CZ));
    player.pitch = -0.24;
    return null;
  }

  if (name === 'twist') {
    // A reedweave bridge out over the void, its fuses nearly spent, with the rim already giving way.
    const rim = southRim(world);
    const start = { x: rim.x, z: rim.z - 1, y: world.topSolid(rim.x, rim.z - 1) };
    const deck = layBridge(world, start.x, start.z, start.y + 1, 11, now);
    // Two blocks have already let go in the middle of the walk, and the far end is gone.
    const gone = [...deck.slice(3, 5), ...deck.slice(-2)];
    for (const b of gone) world.set(b.x, b.y, b.z, 0);
    // Every fuse is within a few seconds of running out.
    let k = 0;
    for (const [index, at] of world.fuse) {
      world.fuse.set(index, now + 9.2 - k * 0.15);
      k++;
    }
    // Debris where the far end and the rim let go.
    for (const b of gone) twist.puff(b.x + 0.5, b.y + 0.2, b.z + 0.5, [0.95, 0.5, 0.22], 22, 1.7);
    for (const p of twist.particles) p.size = 0.3;
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2;
      const rx = CX + Math.cos(ang) * (twist.rim - 1);
      const rz = CZ + Math.sin(ang) * (twist.rim - 1);
      twist.puff(rx, world.topSolid(Math.floor(rx), Math.floor(rz)) + 1, rz, [0.42, 0.71, 0.34], 2, 2.6);
    }
    twist.particles.forEach((p, i) => {
      p.life = p.max * (0.1 + ((i % 9) / 11));
    });
    twist.heartlight = 38;
    game.bloom.banked = 7;
    game.bloom.carried = 2;
    game.stats.mined = 212;
    player.placeAt(start.x + 0.85, start.y + 1.2, start.z - 0.5, 0);
    player.yaw = Math.PI + 0.09;
    player.pitch = -0.30;
    return null;
  }

  if (name === 'fail') {
    game.bloom.banked = 6;
    game.bloom.carried = 1;
    game.stats.mined = 143;
    game.stats.elapsed = 187;
    twist.rim = 17;
    twist.heartlight = 9;
    game.endRun('void');
    return { x: CX + 6, y: 6, z: CZ + 34, look: [CX, 27, CZ + 2] };
  }

  return null;
}
