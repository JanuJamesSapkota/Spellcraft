// smoke.mjs - plays the real game with a real mouse and keyboard, in real time.
// The duel rig skips input, so this is what checks that a person can play.
//
//   node tools/smoke.mjs [--dpr 2] [--shots /some/folder]
//
// If the menu is laid out differently, change MENU below.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { expose } from './sim/expose.mjs';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require('/usr/lib/node_modules/playwright'); }

// screen clicks that lead from the title screen to a Hard match
const MENU = [[640, 364], [182, 266], [182, 646]]; // PLAY, HARD, FIGHT!

const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const root = fileURLToPath(new URL('..', import.meta.url));
const limit = setTimeout(() => { console.error('smoke: time limit hit'); process.exit(2); }, 280000);

const server = await createServer({
  root, logLevel: 'error', plugins: [expose], cacheDir: `${root}.vite-cache`,
  server: { port: 0, hmr: false, watch: null, fs: { strict: false } }
});
let browser, failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `  (${detail})` : ''}`);
};

try {
  await server.listen();
  browser = await playwright.chromium.launch();
  // --dpr 2 tests a sharp screen, where the canvas has more pixels than game units
  const dpr = process.argv.includes('--dpr') ? Number(process.argv[process.argv.indexOf('--dpr') + 1]) : 1;
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: dpr });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.spellcraft?.scene?.isActive('Home'), null, { timeout: 30000 });
  const wait = (ms) => page.waitForTimeout(ms);
  const shot = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
  const click = async ([x, y]) => { await page.mouse.move(x, y); await wait(150); await page.mouse.down(); await wait(80); await page.mouse.up(); await wait(400); };
  const arena = (fn, arg) => page.evaluate(([src, arg]) => new Function('s', 'arg', `return (${src})(s, arg)`)(window.spellcraft.scene.getScene('Arena'), arg), [fn.toString(), arg]);

  await wait(500);
  await shot('1-title');
  for (const spot of MENU) await click(spot);
  const active = await page.evaluate(() => window.spellcraft.scene.isActive('Arena'));
  check(active, 'menu clicks start a match');
  if (!active) throw new Error('no match to test');
  check(await arena((s) => s.difficulty) === 'hard', 'it is a Hard match', await arena((s) => `${s.difficulty}, ${s.theme.id}`));
  // software rendering can run slowly, so wait for game time, not a fixed delay
  await page.waitForFunction(() => window.spellcraft.scene.getScene('Arena').intro <= 0, null, { timeout: 30000 });
  await wait(500);
  console.log(`     frame rate here: ${Math.round(await page.evaluate(() => window.spellcraft.loop.actualFps))} fps`);
  await shot('2-match');

  // keep the AI out of the way while the controls are tested
  await arena((s) => {
    s.brain = { update: () => ({ move: 0, jump: false, drop: false, fastFall: false, attack: null }) };
    s.log = [];
    s.fx.on('cast', (e) => { if (e.fighter === s.player) s.log.push(e.spell); });
  });

  const before = await arena((s) => s.player.cx);
  // random arenas: a block right beside the spawn is not an input failure
  const press = async (key, side) => {
    await page.keyboard.down(key); await wait(600);
    const walled = await arena((s, side) => s.player.body.blocked[side], side);
    await page.keyboard.up(key);
    return walled;
  };
  const walledRight = await press('d', 'right');
  const after = await arena((s) => s.player.cx);
  check(after > before + 40 || walledRight, 'D moves right', `${Math.round(before)} -> ${Math.round(after)}${walledRight ? ', against a block' : ''}`);
  const walledLeft = await press('a', 'left');
  check(await arena((s) => s.player.cx) < after - 40 || walledLeft, 'A moves left');

  await wait(400);
  const ground = await arena((s) => s.player.cy);
  await page.keyboard.down('w'); await wait(250); await page.keyboard.up('w');
  const air = await arena((s) => s.player.cy);
  check(air < ground - 30, 'W jumps', `${Math.round(ground)} -> ${Math.round(air)}`);
  await wait(900);

  // where the player is on screen, so gestures can be drawn relative to it
  const where = () => arena((s) => {
    const cam = s.cameras.main;
    return { x: (s.player.cx - cam.worldView.x) * cam.zoom, y: (s.player.cy - cam.worldView.y) * cam.zoom };
  });
  const draw = async (points) => {
    await page.mouse.move(points[0].x, points[0].y);
    await page.mouse.down();
    for (const p of points.slice(1)) await page.mouse.move(p.x, p.y, { steps: 2 });
    await page.mouse.up();
  };
  const loop = (cx, cy, from, to, turns, n) => Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2 * turns, r = from + (to - from) * (i / n);
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  });
  const clampY = (y) => Math.max(120, Math.min(560, y));
  const gestures = {
    line: (p) => [{ x: p.x + 90, y: p.y - 60 }, { x: p.x + 150, y: p.y - 60 }, { x: p.x + 240, y: p.y - 60 }],
    circle: (p) => loop(p.x + 190, clampY(p.y - 130), 55, 55, 1, 28),
    zigzag: (p) => [[0, 0], [45, -70], [90, 0], [135, -70], [180, 0]].map(([x, y]) => ({ x: p.x + 90 + x, y: clampY(p.y - 60) + y })),
    spiral: (p) => loop(p.x + 200, clampY(p.y - 150), 8, 80, 2.4, 60),
    aegis: (p) => loop(p.x, p.y, 75, 75, 1, 32)
  };
  const expected = { line: 'line', circle: 'circle', zigzag: 'zigzag', spiral: 'spiral', aegis: 'aegis' };
  for (const [name, shape] of Object.entries(gestures)) {
    await arena((s) => { s.log.length = 0; s.player.casting = null; });
    await draw(shape(await where()));
    // cast times are game time, which runs slow without a graphics card
    await page.waitForFunction(() => window.spellcraft.scene.getScene('Arena').log.length, null, { timeout: 20000 }).catch(() => {});
    await wait(300);
    const cast = await arena((s) => s.log.join(','));
    check(cast === expected[name], `drawing ${name} casts it`, cast || 'nothing cast');
    if (name === 'spiral') await shot('3-blackhole');
    await wait(400);
  }

  await arena((s) => { s.damage(s.opponentOf(s.player), 999, { source: 'bolt', by: s.player }); });
  await page.waitForFunction(() => window.spellcraft.scene.getScene('Arena').gameOver, null, { timeout: 20000 }).catch(() => {});
  await wait(3500);
  await shot('4-end');
  check(await arena((s) => s.gameOver && s.result === 'VICTORY'), 'knocking out the AI wins the round');
  await click([640, 380]); // PLAY AGAIN
  await wait(800);
  check(await arena((s) => !s.gameOver && s.player.hp === 100), 'PLAY AGAIN starts a fresh match');
  await page.keyboard.down('Escape'); await wait(300); await page.keyboard.up('Escape'); // held like a real key
  await wait(800);
  check(await page.evaluate(() => window.spellcraft.scene.isActive('Home') && !window.spellcraft.scene.isActive('Arena')), 'Escape returns to the menu');
  check(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '));
} finally {
  await browser?.close();
  await server.close();
  clearTimeout(limit);
  console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
  if (failures) process.exitCode = 1;
}
