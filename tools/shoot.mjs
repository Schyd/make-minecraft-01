// Local screenshot helper (not part of the game). Serves game/ separately and renders each staged scene
// in headless Chrome at 1280x720, saving JPEGs into screenshots/.
import { chromium } from '/home/hatch/node_modules/playwright-core/index.mjs';
import { mkdirSync } from 'node:fs';

const base = process.env.GAME_URL ?? 'http://127.0.0.1:8080';
const out = process.env.SHOT_DIR ?? 'screenshots';
const only = process.argv[2];
const scenes = [
  ['1-title.jpg', '?shot=title&seed=7'],
  ['2-play.jpg', '?shot=play&seed=7'],
  ['3-fray.jpg', '?shot=fray&seed=7'],
  ['4-fail.jpg', '?shot=fail&seed=7'],
];
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

for (const [file, query] of scenes) {
  if (only && !file.includes(only)) continue;
  await page.goto(`${base}/${query}`, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.__shotReady === true, { timeout: 20000 });
    await page.screenshot({ path: `${out}/${file}`, type: 'jpeg', quality: 88 });
    console.log('saved', file);
  } catch (error) {
    console.log('FAILED', file, error.message);
  }
}
console.log(logs.slice(0, 40).join('\n'));
await browser.close();
