// shot.mjs - screenshots of the real game, so changes can be looked at.
//
//   node tools/shot.mjs --theme sky --out /path/sky.png                 a match, 3s in
//   node tools/shot.mjs --theme castle --mode testing --seconds 1 ...
//   node tools/shot.mjs --scene Home --out home.png                     the menu
//   node tools/shot.mjs --scene Home --click 480,665 --out popup.png    after clicking
//   node tools/shot.mjs --theme sky --frames 6 --every 0.1 --out a.png  a film strip: a-1.png ...
//   node tools/shot.mjs --theme sky --eval "s.magic.startCast(...)" ... run code in the Arena (s = scene) first
//
// --seed N picks the layout. Errors thrown by the page are printed and fail the run.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { expose } from './sim/expose.mjs';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require('/usr/lib/node_modules/playwright'); }

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  if (!process.argv[i].startsWith('--')) continue;
  const next = process.argv[i + 1];
  args[process.argv[i].slice(2)] = next && !next.startsWith('--') ? next : true;
}
const out = args.out || 'shot.png';
const root = fileURLToPath(new URL('..', import.meta.url));
const limit = setTimeout(() => { console.error('shot: time limit hit'); process.exit(2); }, Number(args.limit || 120) * 1000);

const server = await createServer({
  root, logLevel: 'error', plugins: [expose], cacheDir: `${root}.vite-cache`,
  server: { port: 0, hmr: false, watch: null, fs: { strict: false } }
});
let browser, failed = false;
try {
  await server.listen();
  browser = await playwright.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => { failed = true; console.error('page error:', e.message, e.stack?.split('\n')[1] || ''); });
  page.on('console', (m) => { if (m.type() === 'error' || args.log) console.log('console:', m.text()); });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.spellcraft?.scene?.isActive('Home'), null, { timeout: 30000 });

  const run = (seconds) => page.evaluate((seconds) => window.rig.run(seconds), seconds);
  await page.evaluate(async (a) => {
    const game = window.spellcraft;
    game.loop.stop();
    let clock = performance.now();
    const step = (render) => { clock += 1000 / 60; (render ? game.step : game.headlessStep).call(game, clock, 1000 / 60); };
    window.rig = { run(seconds) { const n = Math.max(1, Math.round(seconds * 60)); for (let i = 0; i < n; i++) step(i >= n - 3); } };
    let seed = Number(a.seed || 7);
    Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    if (a.scene === 'Home') { game.scene.stop('Home'); step(); game.scene.start('Home', { popup: a.popup }); step(true); return; }
    game.scene.stop('Home');
    step();
    game.scene.start('Arena', { mode: a.mode || 'ai', difficulty: a.difficulty || 'normal', theme: a.theme || 'random', skipIntro: !a.intro });
    step();
    const s = game.scene.getScene('Arena');
    if ((a.mode || 'ai') === 'ai' && !a.idle) {
      const { createBot } = await import('/tools/sim/players.js');
      s.playerBrain = createBot('skilled', Math.random);
    }
    if (a.eval) await new Function('s', 'game', `return (async () => { ${a.eval} })()`)(s, game);
  }, args);

  if (args.click) {
    for (const spot of String(args.click).split(';')) {
      const [x, y] = spot.split(',').map(Number);
      await page.mouse.move(x, y); await run(0.1);
      await page.mouse.down(); await run(0.05);
      await page.mouse.up(); await run(0.4);
    }
  }
  const frames = Number(args.frames || 1);
  await run(Number(args.seconds ?? (args.scene === 'Home' ? 1 : 3)));
  for (let i = 1; i <= frames; i++) {
    const path = frames > 1 ? out.replace(/(\.\w+)?$/, `-${i}$1`) : out;
    await page.screenshot({ path });
    console.log('saved', path);
    if (i < frames) await run(Number(args.every || 0.1));
  }
} finally {
  await browser?.close();
  await server.close();
  clearTimeout(limit);
  if (failed) process.exitCode = 1;
}
