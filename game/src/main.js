// Driftbloom Isle: boot, the game loop, input and the rules that glue the world, the drifter and the twist
// together. Everything else lives in a module of its own.

import { AIR, BLOCKS, BLOOM, HEART, HOTBAR, STONE } from './blocks.js';
import { World, CX, CZ } from './world.js';
import { Player } from './player.js';
import { Renderer } from './renderer.js';
import { buildMesh } from './mesh.js';
import { Twist } from './twist.js';
import { BloomCycle } from './driftbloom.js';
import { Hud, showFatal } from './hud.js';
import { Audio } from './audio.js';
import { makeRandom } from './noise.js';
import { shotName, applyShot } from './shots.js';

const SEED = 7;
const REACH = 6;

const canvas = document.getElementById('view');
const hud = new Hud();
const audio = new Audio();

let renderer = null;
try {
  renderer = new Renderer(canvas);
} catch (err) {
  showFatal(err.message);
  throw err;
}

const keys = Object.create(null);
const shot = shotName();
const shotMode = shot !== null;

const game = {
  state: 'title',
  frozen: false,
  clock: 0,
  selected: 3,
  lastRevision: -2,
  meshTimer: 0,
  cameraOverride: null,
  target: null,
  hint: null,
  hintTimer: 0,
  stats: { mined: 0, elapsed: 0 },
  world: null,
  player: null,
  twist: null,
  bloom: null,
};

/** Builds a fresh isle and everything that lives on it, without touching the screens. */
function buildRun() {
  const world = new World(SEED);
  const random = makeRandom(SEED * 31 + 7);
  const player = new Player(world);
  player.placeAt(world.spawn.x, world.spawn.y, world.spawn.z, -Math.PI / 2);
  game.world = world;
  game.player = player;
  game.twist = new Twist(world, random);
  game.bloom = new BloomCycle(world, random);
  game.stats = { mined: 0, elapsed: 0 };
  game.lastRevision = -1;
  game.target = null;
  game.hint = null;
  game.selected = 3;
  hud.setSelected(3);
}

/** Starts or restarts a run. */
function startRun(options = {}) {
  buildRun();
  game.state = 'playing';
  game.frozen = false;
  game.cameraOverride = null;
  hud.showTitle(false);
  hud.showHud(true);
  hud.showOver(false);
  hud.showResume(false);
  if (options.pointerLock !== false) {
    audio.awake();
    requestLock();
  }
}

/** Ends the run: the end screen, with what it cost. */
function endRun(kind) {
  if (game.state === 'over') return;
  game.state = 'over';
  hud.showEnd(kind, {
    banked: game.bloom.banked,
    mined: game.stats.mined,
    time: game.stats.elapsed,
    rim: Math.round(game.twist.rim),
  });
  if (kind === 'win') audio.win();
  else audio.lose();
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

game.startRun = startRun;
game.endRun = endRun;

function requestLock() {
  try {
    const pending = canvas.requestPointerLock();
    if (pending !== undefined && typeof pending.catch === 'function') pending.catch(() => {});
  } catch {
    /* the browser refused; the hint asks for another click */
  }
}

// ---------------------------------------------------------------- targeting

/** The block under the crosshair: the ray the camera looks along, six blocks deep. */
function pickBlock() {
  const player = game.player;
  const eye = player.eye();
  const cx = Math.cos(player.pitch);
  const dx = Math.sin(player.yaw) * cx;
  const dy = Math.sin(player.pitch);
  const dz = -Math.cos(player.yaw) * cx;
  return game.world.raycast(eye.x, eye.y, eye.z, dx, dy, dz, REACH);
}

function mine() {
  const hit = game.target;
  if (hit === null) return;
  const world = game.world;
  const id = world.get(hit.x, hit.y, hit.z);
  if (id === AIR) return;
  if (id === HEART) {
    hud.toast('The Heart will not break');
    audio.mine('stone');
    return;
  }
  const color = BLOCKS[id].color;
  if (id === BLOOM) {
    game.bloom.mine(hit.x, hit.y, hit.z);
    game.twist.puff(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, color, 16, 3.2);
    audio.collect();
    hud.toast('Driftbloom in hand — carry it back to the Heart');
  } else {
    world.set(hit.x, hit.y, hit.z, AIR);
    game.twist.puff(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, color, 9, 2.4);
    audio.mine(id === STONE ? 'stone' : 'soil');
    game.stats.mined++;
  }
  world.reanchorColumn(hit.x, hit.z, game.twist.time);
  world.revision++;
  game.target = pickBlock();
}

function place() {
  const hit = game.target;
  if (hit === null) return;
  const world = game.world;
  const px = hit.x + hit.nx;
  const py = hit.y + hit.ny;
  const pz = hit.z + hit.nz;
  if (!world.inside(px, py, pz)) return;
  if (world.get(px, py, pz) !== AIR) return;
  if (game.player.blocksCell(px, py, pz)) return;
  world.setByPlayer(px, py, pz, HOTBAR[game.selected]);
  world.reanchorColumn(px, pz, game.twist.time);
  world.revision++;
  audio.place();
  if (world.fuse.has(world.idx(px, py, pz))) {
    hud.toast('Nothing under it — that block frays away in eleven seconds', 2.6);
  }
}

// ---------------------------------------------------------------- the loop

function wishFromKeys() {
  return {
    forward: (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0),
    strafe: (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0),
    jump: keys.Space === true,
    sprint: keys.ShiftLeft === true || keys.ShiftRight === true,
  };
}

function updatePlaying(dt) {
  game.stats.elapsed += dt;
  game.player.update(dt, wishFromKeys());
  game.twist.update(dt, game.bloom.banked, game.bloom.goal, audio);

  const given = game.bloom.update(dt, game.player, game.twist, audio);
  if (given > 0) {
    hud.toast(`+${given} driftbloom — the Heart grows the isle back`, 2.8);
    game.lastRevision = -1;
  }

  game.target = pickBlock();

  // The compass line to the nearest bloom, refreshed a few times a second.
  game.hintTimer -= dt;
  if (game.hintTimer <= 0) {
    game.hintTimer = 0.25;
    game.hint = game.bloom.nearestBloom(game.player);
  }

  publishHud();

  if (game.player.inVoid) {
    endRun('void');
  } else if (game.twist.heartlight <= 0) {
    endRun('heart');
  } else if (game.bloom.won) {
    endRun('win');
  }
}

/** Writes the current run's numbers into the HUD. */
function publishHud() {
  hud.update({
    heartlight: game.twist.heartlight,
    banked: game.bloom.banked,
    goal: game.bloom.goal,
    rim: game.twist.rim,
    carried: game.bloom.carried,
    fuseLeft: game.twist.shortestFuse(),
    bloomDist: game.hint === null ? null : game.hint.dist,
    arrow: arrowTo(game.hint),
  });
}

/** Which of eight arrows points from where the drifter faces to a bloom. */
function arrowTo(hint) {
  if (hint === null) return 0;
  const bearing = Math.atan2(hint.x - game.player.x, -(hint.z - game.player.z));
  const rel = bearing - game.player.yaw;
  const index = Math.round(rel / (Math.PI / 4)) % 8;
  return (index + 8) % 8;
}

/** Keeps the GPU's copy of the isle in step with the grid. */
function syncMesh(dt) {
  const world = game.world;
  if (world.revision !== game.lastRevision) {
    game.lastRevision = world.revision;
    renderer.uploadMesh(buildMesh(world, game.twist.time));
    return;
  }
  if (world.fuse.size > 0) {
    game.meshTimer -= dt;
    if (game.meshTimer <= 0) {
      game.meshTimer = 0.22;
      renderer.uploadMesh(buildMesh(world, game.twist.time));
    }
  }
}

/** A camera looking from a point at another point. */
function cameraLookingAt(pos, look) {
  const dx = look[0] - pos.x;
  const dy = look[1] - pos.y;
  const dz = look[2] - pos.z;
  return {
    x: pos.x,
    y: pos.y,
    z: pos.z,
    yaw: Math.atan2(dx, -dz),
    pitch: Math.atan2(dy, Math.hypot(dx, dz)),
  };
}

/** The slow orbit the title screen shows the isle from. */
function titleCamera() {
  const a = game.clock * 0.06 + 1.1;
  const pos = { x: CX + Math.cos(a) * 36, y: 43, z: CZ + Math.sin(a) * 36 };
  return cameraLookingAt(pos, [CX, 27, CZ]);
}

function render(dt) {
  syncMesh(dt);
  let camera;
  if (game.cameraOverride !== null) {
    camera = cameraLookingAt(game.cameraOverride, game.cameraOverride.look);
  } else if (game.state === 'playing' || game.state === 'over') {
    const eye = game.player.eye();
    camera = { x: eye.x, y: eye.y, z: eye.z, yaw: game.player.yaw, pitch: game.player.pitch };
  } else {
    camera = titleCamera();
  }
  renderer.uploadParticles(game.twist.particles);
  renderer.draw({
    camera,
    time: game.clock,
    selection: game.state === 'playing' && !game.frozen ? game.target : null,
    fog: [0.66, 0.45, 0.46],
  });
}

let last = 0;
let shotDone = false;

function frame(nowMs) {
  const now = nowMs / 1000;
  let dt = last === 0 ? 1 / 60 : now - last;
  last = now;
  dt = Math.min(0.05, Math.max(0, dt));
  if (!game.frozen) game.clock += dt;

  if (game.state === 'playing' && !game.frozen) {
    const locked = document.pointerLockElement === canvas || shotMode;
    if (locked) {
      updatePlaying(dt);
    } else {
      hud.showResume(true);
    }
  }

  render(game.frozen ? 0 : dt);

  if (shotMode && !shotDone) {
    shotDone = true;
    window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- input

function selectSlot(index) {
  game.selected = Math.max(0, Math.min(HOTBAR.length - 1, index));
  hud.setSelected(game.selected);
}

document.addEventListener('keydown', (event) => {
  if (event.repeat) {
    keys[event.code] = true;
    return;
  }
  keys[event.code] = true;
  if (event.code === 'Digit1' || event.code === 'Digit2' || event.code === 'Digit3' || event.code === 'Digit4' || event.code === 'Digit5') {
    selectSlot(Number(event.code.slice(5)) - 1);
  }
  if (event.code === 'Enter' && game.state === 'title') {
    startRun();
  }
  if (event.code === 'KeyR' && (game.state === 'playing' || game.state === 'over')) {
    startRun();
  }
  if (event.code === 'Escape' && game.state === 'playing' && document.pointerLockElement === canvas) {
    document.exitPointerLock();
  }
});

document.addEventListener('keyup', (event) => {
  keys[event.code] = false;
});

window.addEventListener('blur', () => {
  for (const code of Object.keys(keys)) keys[code] = false;
});

document.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement !== canvas) return;
  if (game.state !== 'playing') return;
  game.player.look(event.movementX || 0, event.movementY || 0);
});

canvas.addEventListener('mousedown', (event) => {
  if (game.state !== 'playing') return;
  if (document.pointerLockElement !== canvas) {
    requestLock();
    audio.awake();
    return;
  }
  if (event.button === 0) mine();
  else if (event.button === 2) place();
});

canvas.addEventListener('contextmenu', (event) => event.preventDefault());
document.addEventListener('contextmenu', (event) => {
  if (event.target === canvas) event.preventDefault();
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  hud.showResume(!locked && game.state === 'playing');
});

document.getElementById('startBtn').addEventListener('click', () => startRun());
document.getElementById('againBtn').addEventListener('click', () => startRun());

// ---------------------------------------------------------------- boot

buildRun();

game.state = 'title';
hud.showTitle(true);
hud.showHud(false);
hud.showOver(false);

if (shotMode) {
  const override = applyShot(game, shot);
  game.frozen = true;
  if (override !== null) game.cameraOverride = override;
  if (game.state === 'playing') {
    game.hint = game.bloom.nearestBloom(game.player);
    publishHud();
  }
}

hud.setSelected(3);
window.__driftbloom = game;
requestAnimationFrame(frame);
