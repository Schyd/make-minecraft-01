// Screenshot scenes built out of the real game. Each one lays actual blocks through the game's own
// placement rules, stands the player on the result and lets the HUD read the real state.

import { CX, CZ, STONE } from './world.js';

const BLOOM_ANGLES = [0.35, 1.95, 3.35, 5.05];

function orbitCamera(time, frozen = false) {
  const a = 0.72 + (frozen ? 0 : time * 0.03);
  return {
    eye: [CX + Math.cos(a) * 45, 38, CZ + Math.sin(a) * 45],
    target: [CX - 20, 29, CZ - 9],
    fov: 66,
  };
}

function lookAtPoint(player, x, y, z) {
  const dx = x - player.x;
  const dy = y - (player.y + 1.62);
  const dz = z - player.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  player.yaw = Math.atan2(-dx, -dz);
  player.pitch = Math.asin(Math.max(-1, Math.min(1, dy / len)));
}

function groundColumn(world, x, z) {
  for (let y = 54; y >= 0; y -= 1) if (world.isSolid(x, y, z)) return y;
  return -1;
}

function standOnBridge(game, angle, radius, pitch) {
  const { world, player } = game;
  const x = Math.floor(CX + Math.cos(angle) * radius);
  const z = Math.floor(CZ + Math.sin(angle) * radius);
  const top = groundColumn(world, x, z);
  player.x = x + 0.5;
  player.z = z + 0.5;
  player.y = (top < 0 ? 30 : top + 1) + 0.03;
  player.vy = 0;
  player.vx = 0;
  player.vz = 0;
  player.yaw = Math.atan2(-Math.cos(angle), -Math.sin(angle));
  player.pitch = pitch;
  player.onGround = true;
}

// A walkway flush with the turf inside the rim, then the last ground height carried out over the void.
function layBridge(game, angle) {
  const { world } = game;
  const edge = world.edgeRadius(angle);
  let y = null;
  const blocks = [];
  for (let r = edge - 2.4; r <= edge + 5.6; r += 0.8) {
    const x = Math.floor(CX + Math.cos(angle) * r);
    const z = Math.floor(CZ + Math.sin(angle) * r);
    const top = world.columnTop(x, z);
    if (y === null) y = top >= 0 ? top : 30;
    // Cut the corridor flat, then lay the deck at that one height.
    for (let yy = y + 1; yy <= y + 4; yy += 1) {
      if (world.get(x, yy, z) !== 0) world.set(x, yy, z, 0);
    }
    if (world.get(x, y, z) !== 0) {
      world.set(x, y, z, STONE);
      blocks.push({ x, y, z });
    } else if (game.forcePlace(x, y, z, STONE, 11)) {
      blocks.push({ x, y, z });
    }
  }
  return { edge, blocks, y };
}

// A watchtower of placed stone: a pillar to the ground and a 3 x 3 deck, all anchored.
function buildTower(game, x, z) {
  const { world } = game;
  const top = groundColumn(world, x, z);
  if (top < 0) return top;
  for (let y = top + 1; y <= top + 4; y += 1) {
    world.set(x, y, z, STONE);
    world.placed.set(`${x},${y},${z}`, game.time);
  }
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dz === 0) continue;
      const bx = x + dx;
      const bz = z + dz;
      const by = groundColumn(world, bx, bz);
      if (by < 0) continue;
      world.set(bx, top + 4, bz, STONE);
      world.placed.set(`${bx},${top + 4},${bz}`, game.time);
    }
  }
  return top;
}

export function stageShot(name, game, hud) {
  const { world, player } = game;
  game.start();
  game.message = null;

  if (name === 'title') {
    game.mode = 'title';
    hud.showTitle();
    game.heartlight = 100;
    return orbitCamera(0, true);
  }

  if (name === 'fail') {
    game.time = 214;
    game.stats.mined = 97;
    game.stats.placed = 41;
    game.blooms = 7;
    game.heartlight = 0;
    game.inventory.bloom = 1;
    game.mode = 'play';
    const p = world.spawnPoint();
    player.x = p.x;
    player.y = p.y;
    player.z = p.z;
    game.end('void');
    return orbitCamera(0, true);
  }

  if (name === 'play') {
    const angle = BLOOM_ANGLES[1];
    const edge = world.edgeRadius(angle);
    const standR = edge - 6.5;
    const x = Math.floor(CX + Math.cos(angle) * standR);
    const z = Math.floor(CZ + Math.sin(angle) * standR);
    buildTower(game, x, z);
    const top = groundColumn(world, x, z);
    player.x = x + 0.5;
    player.z = z + 0.5;
    player.y = top + 1 + 0.03;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;

    // A watchtower deck of placed stone beneath the player's feet.
    const heart = game.heartPos;
    if (heart) lookAtPoint(player, heart.x + 0.5, heart.y + 1.2, heart.z + 0.5);
    player.pitch -= 0.02;

    game.time = 96;
    game.heartlight = 66;
    game.blooms = 4;
    game.stats.mined = 46;
    game.stats.placed = 33;
    game.inventory.bloom = 1;
    game.hotbar[0].count = 19;
    game.hotbar[1].count = 11;
    game.hotbar[2].count = 6;
    game.hotbar[3].count = 4;
    game.hotbar[4].count = 2;
    game.selected = 0;
    game.target = null;
    game.message = { text: 'BLOOM BANKED 4/12 · SHORE +2.4', until: game.time + 3.2 };
    game.mode = 'shot';
    hud.showPlay();
    hud.update();
    const eye = player.eye();
    return { eye: [eye.x, eye.y, eye.z], yaw: player.yaw, pitch: player.pitch, fov: 72 };
  }

  // fray: watch from a two-block stone perch beside the bridge, above the rim grass.
  const angle = 2.05;
  const { edge, y } = layBridge(game, angle);
  const sideAngle = angle + 0.34;
  const sx = Math.floor(CX + Math.cos(sideAngle) * (edge - 4.2));
  const sz = Math.floor(CZ + Math.sin(sideAngle) * (edge - 4.2));
  const sTop = groundColumn(world, sx, sz);
  for (let yy = sTop + 1; yy <= sTop + 2; yy += 1) {
    world.set(sx, yy, sz, STONE);
    world.placed.set(`${sx},${yy},${sz}`, game.time);
  }
  player.x = sx + 0.5;
  player.z = sz + 0.5;
  player.y = sTop + 3.02;
  player.vx = 0;
  player.vy = 0;
  player.vz = 0;
  player.onGround = true;
  lookAtPoint(
    player,
    Math.floor(CX + Math.cos(angle) * (edge + 2.6)) + 0.5,
    y - 0.4,
    Math.floor(CZ + Math.sin(angle) * (edge + 2.6)) + 0.5,
  );
  player.pitch -= 0.02;

  game.time = 143;
  game.heartlight = 38;
  game.blooms = 5;
  game.stats.mined = 74;
  game.stats.placed = 33;
  game.inventory.bloom = 2;
  game.hotbar[0].count = 19;
  game.hotbar[1].count = 11;
  game.hotbar[2].count = 6;
  game.hotbar[3].count = 4;
  game.hotbar[4].count = 2;
  game.selected = 2;

  const live = [];
  for (const [k] of world.fused) {
    const [x, y, z] = k.split(',').map(Number);
    live.push({ x, y, z, k });
  }
  live.sort((a, b) => Math.hypot(a.x - CX, a.z - CZ) - Math.hypot(b.x - CX, b.z - CZ));
  const times = [3.1, 4.6, 6.9, 8.2, 9.9, 10.4];
  live.forEach((entry, i) => {
    world.fused.set(entry.k, game.time + (times[i] ?? 10.5));
    world.set(entry.x, entry.y, entry.z, world.get(entry.x, entry.y, entry.z));
  });
  game.target = null;
  game.message = null;
  game.mode = 'shot';
  hud.showPlay();
  hud.update();
  const eye = player.eye();
  return { eye: [eye.x, eye.y, eye.z], yaw: player.yaw, pitch: player.pitch, fov: 74 };
}
