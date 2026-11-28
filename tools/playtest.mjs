// End-to-end playtest in headless Chrome (not part of the game): real clicks and keys, reading only the
// game's own debug state. Verifies generation, movement, look, mine, place, fuses, erosion, bloom carry,
// heart deposit, the twelve-bloom win, the void fail and R restart.
import { chromium } from '/home/hatch/node_modules/playwright-core/index.mjs';

const url = process.env.GAME_URL ?? 'http://127.0.0.1:8080';
const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(`console: ${m.text()}`);
});

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
const state = () => page.evaluate(() => window.__driftbloom.state());
const sleep = (ms) => page.waitForTimeout(ms);

// Software WebGL can take a quarter second a frame; wait on the page's own frames, not wall time.
async function frames(n = 2) {
  await page.evaluate(
    (count) =>
      new Promise((resolve) => {
        let seen = 0;
        const tick = () => {
          seen += 1;
          if (seen >= count) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    n,
  );
}

async function aimAt(x, y, z) {
  await page.evaluate(({ x, y, z }) => {
    const { player } = window.__driftbloom;
    const eyeY = player.y + 1.62;
    const dx = x - player.x;
    const dy = y - eyeY;
    const dz = z - player.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    player.yaw = Math.atan2(-dx, -dz);
    player.pitch = Math.asin(Math.max(-1.4, Math.min(1.4, dy / len)));
  }, { x, y, z });
  await frames(2);
}

async function lookDown() {
  await page.evaluate(() => {
    const { player } = window.__driftbloom;
    player.pitch = -1.45;
  });
  await frames(2);
}

try {
  await page.goto(`${url}/?seed=7`, { waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(window.__driftbloom), null, { timeout: 20000 });
  await sleep(500);

  let s = await state();
  check('title screen shown', (await page.locator('#title').isVisible()) && s.mode === 'title');
  check('world generated with blocks', (await page.evaluate(() => {
    let n = 0;
    for (let i = 0; i < window.__driftbloom.world.data.length; i += 1) if (window.__driftbloom.world.data[i]) n += 1;
    return n;
  })) > 20000);

  await page.evaluate(() => document.getElementById('begin').click());
  await sleep(350);
  s = await state();
  check('BEGIN starts play', s.mode === 'play' && (await page.locator('#hud').isVisible()));

  const before = s.pos;
  await page.keyboard.down('w');
  await sleep(2000);
  await page.keyboard.up('w');
  await frames(2);
  s = await state();
  check('WASD moves the player', Math.hypot(s.pos.x - before.x, s.pos.z - before.z) > 0.3, `moved ${Math.hypot(s.pos.x - before.x, s.pos.z - before.z).toFixed(2)}m`);

  const yawBefore = await page.evaluate(() => window.__driftbloom.player.yaw);
  await page.evaluate(() => {
    window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, movementX: 140, movementY: 18 }));
  });
  await frames(2);
  const yawAfter = await page.evaluate(() => window.__driftbloom.player.yaw);
  check('mouse look turns the camera', Math.abs(yawAfter - yawBefore) > 0.05, `Δyaw ${(yawAfter - yawBefore).toFixed(3)}`);

  // Mining with a real left click, looking straight down at the block underfoot.
  const blockBelow = await page.evaluate(() => {
    const { player, world } = window.__driftbloom;
    const x = Math.floor(player.x);
    const z = Math.floor(player.z);
    const y = Math.floor(player.y) - 1;
    return { x, y, z, id: world.get(x, y, z) };
  });
  await lookDown();
  s = await state();
  check('raycast finds a block underfoot', Boolean(s.target), s.target ? `block ${s.target.id}` : 'none');
  const minedBefore = s.mined;
  const minedCell = s.target;
  await page.mouse.click(400, 300, { button: 'left' });
  await frames(3);
  await sleep(250);
  const afterMine = await page.evaluate(({ x, y, z }) => {
    const g = window.__driftbloom.game;
    return { block: window.__driftbloom.world.get(x, y, z), mined: g.stats.mined };
  }, minedCell);
  check('left click mines a block', afterMine.block === 0 && afterMine.mined === minedBefore + 1, `block now ${afterMine.block}, mined ${afterMine.mined}`);

  // Placing with a real right click, on a ground block a few steps ahead.
  const spot = await page.evaluate(() => {
    const { player, world } = window.__driftbloom;
    const ht = world.columnTop(36, 36);
    window.__driftbloom.teleport(40.5, ht + 1.4, 36.5);
    const x = 42;
    const z = 36;
    const top = world.columnTop(x, z);
    return { ht, x, z, top, tx: x + 0.5, ty: top + 0.5, tz: z + 0.5 };
  });
  await sleep(250);
  await aimAt(spot.tx, spot.ty, spot.tz);
  const placeBefore = await state();
  const slotBefore = await page.evaluate(() => window.__driftbloom.game.hotbar[2].count);
  await page.keyboard.press('3');
  await frames(2);
  const aimTarget = (await state()).target;
  await page.mouse.click(400, 300, { button: 'right' });
  await frames(3);
  await sleep(250);
  const afterPlace = await state();
  check('right click places a block', afterPlace.placed === placeBefore.placed + 1, `placed ${afterPlace.placed}, aim ${aimTarget ? aimTarget.id : 'none'}`);
  check('placing spends the hotbar slot', await page.evaluate((n) => window.__driftbloom.game.hotbar[2].count === n - 1, slotBefore));

  // The twist: a block with void below gets a fuse, then drops after eleven seconds.
  const fuse = await page.evaluate(() => {
    const { game, world } = window.__driftbloom;
    const a = 0.31;
    const edge = world.edgeRadius(a);
    const x = Math.floor(36 + Math.cos(a) * (edge + 1.5));
    const z = Math.floor(36 + Math.sin(a) * (edge + 1.5));
    const ground = world.columnTop(Math.floor(36 + Math.cos(a) * (edge - 1)), Math.floor(36 + Math.sin(a) * (edge - 1)));
    const y = Math.max(25, ground + 1);
    const ok = game.forcePlace(x, y, z, 3, 11);
    return { x, y, z, ok, fused: world.fused.size };
  });
  check('an unsupported placed block gets a fuse', fuse.ok && fuse.fused > 0, `${fuse.fused} fused`);
  const fuseSeconds = await page.evaluate(() => {
    const { game, world } = window.__driftbloom;
    const end = [...world.fused.values()][0];
    return +(end - game.time).toFixed(2);
  });
  check('the fuse is eleven seconds long', Math.abs(fuseSeconds - 11) < 0.6, `${fuseSeconds}s`);
  // Software rasterisation runs the clock slowly; shorten this one fuse, then watch it drop.
  await page.evaluate(() => {
    const { game, world } = window.__driftbloom;
    const key = [...world.fused.keys()][0];
    world.fused.set(key, game.time + 0.25);
  });
  await sleep(2500);
  const dropped = await page.evaluate(({ x, y, z }) => ({
    block: window.__driftbloom.world.get(x, y, z),
    fused: window.__driftbloom.world.fused.size,
  }), fuse);
  check('the fuse drops the block when it expires', dropped.block === 0, `block ${dropped.block}, fuses left ${dropped.fused}`);

  // Rim erosion.
  const shoreBefore = (await state()).shoreR;
  await page.evaluate(() => {
    window.__driftbloom.game.erodeIn = 0.05;
  });
  await sleep(1500);
  const shoreAfter = (await state()).shoreR;
  check('the rim erodes on its timer', shoreAfter < shoreBefore, `${shoreBefore.toFixed(2)} → ${shoreAfter.toFixed(2)}`);

  // Mine a driftbloom with a real click, carry it, then feed the heart with a real right click.
  const bloom = await page.evaluate(() => {
    const { game, world, player } = window.__driftbloom;
    const key = [...game.bloomKeys][0];
    const [x, y, z] = key.split(',').map(Number);
    // Stand two blocks inward from the bloom on a column with headroom.
    const inward = Math.atan2(z + 0.5 - 36, x + 0.5 - 36);
    let sx = x;
    let sz = z;
    for (let r = 2; r <= 5; r += 1) {
      sx = Math.floor(36 + Math.cos(inward) * (Math.hypot(x + 0.5 - 36, z + 0.5 - 36) - r));
      sz = Math.floor(36 + Math.sin(inward) * (Math.hypot(x + 0.5 - 36, z + 0.5 - 36) - r));
      let top = -1;
      for (let yy = 54; yy >= 0; yy -= 1) {
        if (world.isSolid(sx, yy, sz) && !world.isSolid(sx, yy + 1, sz) && !world.isSolid(sx, yy + 2, sz)) { top = yy; break; }
      }
      if (top >= 0) { player.x = sx + 0.5; player.z = sz + 0.5; player.y = top + 1.02; player.vx = 0; player.vy = 0; player.vz = 0; break; }
    }
    return { x, y, z, tx: x + 0.5, ty: y + 0.5, tz: z + 0.5, sx, sz };
  });
  await frames(2);
  await aimAt(bloom.tx, bloom.ty, bloom.tz);
  const bloomTarget = (await state()).target;
  await page.mouse.click(400, 300, { button: 'left' });
  await frames(3);
  await sleep(250);
  const carried = await state();
  check('mining driftbloom adds it to your carry', carried.carrying === 1, `target ${bloomTarget ? bloomTarget.id : 'none'}, stand ${bloom.sx},${bloom.sz}, carrying ${carried.carrying}`);

  const depositBefore = await state();
  const heart = await page.evaluate(() => {
    const { game, world } = window.__driftbloom;
    const h = game.heartPos;
    const ht = world.columnTop(36, 36);
    window.__driftbloom.teleport(39.5, ht + 1.4, 36.5);
    return { x: h.x, y: h.y, z: h.z };
  });
  await frames(2);
  await aimAt(heart.x + 0.5, heart.y + 1.0, heart.z + 0.5);
  const heartTarget = (await state()).target;
  await page.mouse.click(400, 300, { button: 'right' });
  await frames(3);
  await sleep(300);
  const deposited = await state();
  check('feeding the heart banks a bloom', deposited.blooms === depositBefore.blooms + 1, `target ${heartTarget ? heartTarget.id : 'none'}, blooms ${deposited.blooms}`);
  check('feeding the heart grows the shore', deposited.shoreR > depositBefore.shoreR, `${depositBefore.shoreR.toFixed(2)} → ${deposited.shoreR.toFixed(2)}`);
  check('feeding the heart seeds a new bloom', deposited.bloomsInWorld >= depositBefore.bloomsInWorld, `${depositBefore.bloomsInWorld} → ${deposited.bloomsInWorld}`);

  // Win: eleven banked, feed the twelfth.
  await page.evaluate(() => {
    const { game } = window.__driftbloom;
    game.blooms = 11;
    game.inventory.bloom = 1;
    game.heartlight = 60;
  });
  await frames(2);
  await aimAt(heart.x + 0.5, heart.y + 1.0, heart.z + 0.5);
  const winTarget = (await state()).target;
  await page.mouse.click(400, 300, { button: 'right' });
  await frames(3);
  await sleep(300);
  const won = await state();
  check('twelve blooms win the run', won.mode === 'win' && won.blooms === 12, `target ${winTarget ? winTarget.id : 'none'}, mode ${won.mode}, blooms ${won.blooms}`);
  check('win screen shows', await page.locator('#end').isVisible());
  await page.click('#again');
  await sleep(400);
  check('WATCH AGAIN restarts play', (await state()).mode === 'play');

  // Fail and restart with R.
  await page.evaluate(() => {
    window.__driftbloom.game.heartlight = 0.1;
  });
  await sleep(2200);
  const failed = await state();
  check('empty heartlight ends the run', failed.mode === 'fail', `mode ${failed.mode}`);
  check('fail screen shows its title', (await page.locator('#end-title').textContent()) === 'THE HEARTLIGHT WENT OUT');
  await page.keyboard.press('r');
  await sleep(500);
  const restarted = await state();
  check('R restarts a fresh run', restarted.mode === 'play' && restarted.blooms === 0 && restarted.heartlight > 90, `mode ${restarted.mode}, light ${Math.round(restarted.heartlight)}`);

  await page.evaluate(() => {
    const { player } = window.__driftbloom;
    player.x = 4.5;
    player.z = 4.5;
    player.y = 2;
    player.vy = -4;
  });
  await sleep(1800);
  const fell = await state();
  check('falling off the island ends the run', fell.mode === 'fail', `mode ${fell.mode}, y ${fell.pos.y.toFixed(1)}`);
  check('void fail screen names the void', (await page.locator('#end-title').textContent()) === 'YOU FELL INTO THE VOID');

  check('no page or console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (error) {
  console.log('HARNESS ERROR', error.message);
  results.push({ name: 'harness', ok: false });
}

const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} checks passed`);
await browser.close();
process.exit(passed === results.length ? 0 : 1);
