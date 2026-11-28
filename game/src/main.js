// Boot and the loop. The world is generated from a seed, the title orbits it, BEGIN starts a run, and
// the same loop paints play, failure, victory and the staged screenshot scenes.

import { World, CX, CZ } from './world.js';
import { Player } from './player.js';
import { DriftGame } from './game.js';
import { createRenderer } from './renderer.js';
import { createInput } from './input.js';
import { initHud } from './hud.js';
import { IsleAudio } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : shot ? 7 : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const world = new World(seed);
world.generate();

const player = new Player(world);
player.spawn();

const game = new DriftGame(world, player);
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const hud = initHud(game);
const audio = new IsleAudio();

let elapsed = 0;
let last = performance.now();
let shotMode = Boolean(shot);
let stagedCamera = null;
let shotFrames = 0;

function startRun() {
  game.start();
  hud.showPlay();
  input.clearLook();
  audio.start();
  last = performance.now();
}

game.onEnd = (kind) => {
  hud.showEnd(kind);
  input.release();
  if (kind === 'win') audio.win();
  else audio.fail();
};

hud.onBegin = startRun;
hud.onRestart = startRun;

window.addEventListener('keydown', (event) => {
  if (event.code === 'Enter' && game.mode === 'title') startRun();
});

if (shot) {
  stagedCamera = stageShot(shot, game, hud);
}

function orbit(time) {
  const a = 0.72 + time * 0.035;
  return {
    eye: [CX + Math.cos(a) * 45, 38, CZ + Math.sin(a) * 45],
    target: [CX - 20, 29, CZ - 9],
    fov: 68,
  };
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  elapsed += dt;

  let camera;
  if (shotMode) {
    camera = stagedCamera;
    shotFrames += 1;
    if (shotFrames === 4) window.__shotReady = true;
  } else {
    if (input.consumeRestart()) {
      startRun();
    } else {
      const slot = input.consumeSlot();
      if (slot >= 0 && game.mode === 'play') game.selected = slot;
    }

    if (game.mode === 'play') {
      game.update(dt, input, audio);
      hud.update();
    }

    if (game.mode === 'title') camera = orbit(elapsed);
    else if (game.mode === 'play') {
      const eye = player.eye();
      camera = { eye: [eye.x, eye.y, eye.z], yaw: player.yaw, pitch: player.pitch, fov: 72 };
    } else camera = orbit(elapsed * 0.45 + 8);
  }

  renderer.draw(world, camera, elapsed, game.particles, shotMode ? null : game.target);
}

window.__driftbloom = {
  game,
  world,
  player,
  start: startRun,
  state: () => ({
    mode: game.mode,
    blooms: game.blooms,
    heartlight: game.heartlight,
    mined: game.stats.mined,
    placed: game.stats.placed,
    fused: world.fused.size,
    shoreR: world.shoreR,
    bloomsInWorld: game.bloomKeys.size,
    carrying: game.inventory.bloom,
    selected: game.selected,
    target: game.target ? { x: game.target.x, y: game.target.y, z: game.target.z, id: game.target.id } : null,
    pos: { x: player.x, y: player.y, z: player.z },
    time: game.time,
  }),
  teleport: (x, y, z, yaw = player.yaw, pitch = player.pitch) => {
    player.x = x;
    player.y = y;
    player.z = z;
    player.yaw = yaw;
    player.pitch = pitch;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
  },
  give: (block, n) => {
    game.inventory.bloom += n;
    const slot = game.hotbar.find((h) => h.id === block);
    if (slot) slot.count += n;
  },
};

requestAnimationFrame(frame);
