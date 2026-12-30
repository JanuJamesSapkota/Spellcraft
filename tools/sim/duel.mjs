// duel.mjs - runs real Spellcraft matches headless: a scripted "human" against the AI.
//
//   node tools/sim/duel.mjs --player novice --ai hard --matches 100 [--theme sky]
//
// Needs Playwright with Chromium available (not a game dependency). The game code
// runs unchanged in the browser; frames are stepped by hand, so it is much
// faster than real time. Match N always uses seed N, so two AI versions can be
// compared on the same arenas.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require('/usr/lib/node_modules/playwright'); }

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean)
  .map((part) => { const [k, v] = part.trim().split(/\s+/); return [k, v ?? true]; }));
const player = args.player || 'novice';
const ai = args.ai || 'hard';
const matches = Number(args.matches || 50);
const firstSeed = Number(args.seed || 1);
const theme = args.theme || 'random';
const trace = Number(args.trace || 0); // sample positions every N seconds (use with --verbose)
const root = fileURLToPath(new URL('../..', import.meta.url));

// hand the Phaser game to the rig without touching the game source
import { expose } from './expose.mjs';

// nothing is allowed to hang: give up after a hard limit
const limit = setTimeout(() => { console.error('duel rig: time limit hit'); process.exit(2); },
  Number(args.limit || 540) * 1000);

const server = await createServer({
  root, logLevel: 'error', plugins: [expose], cacheDir: `${root}.vite-cache`,
  server: { port: 0, hmr: false, watch: null, fs: { strict: false } }
});
let browser;
try {
  await server.listen();
  browser = await playwright.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.spellcraft?.scene?.isActive('Home'), null, { timeout: 30000 });

  const results = [];
  for (let seed = firstSeed; seed < firstSeed + matches; seed++) {
    results.push(await page.evaluate(async ({ seed, player, ai, theme, trace }) => {
      const { runMatch } = await import('/tools/sim/match.js');
      return runMatch(window.spellcraft, { seed, player, ai, theme, trace });
    }, { seed, player, ai, theme, trace }));
    if (errors.length) throw new Error(`page error in seed ${seed}: ${errors[0]}`);
  }
  report(results);
  if (args.verbose) for (const r of results) console.log(JSON.stringify(r));
} finally {
  await browser?.close();
  await server.close();
  clearTimeout(limit);
}

function report(results) {
  const n = results.length;
  const count = (w) => results.filter((r) => r.winner === w).length;
  const mean = (f) => (results.reduce((s, r) => s + f(r), 0) / n).toFixed(1);
  const sum = (key, side) => {
    const out = {};
    for (const r of results) for (const [k, v] of Object.entries(r[side][key])) out[k] = (out[k] || 0) + v;
    return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, +(v / n).toFixed(1)]));
  };
  console.log(`${ai} AI vs ${player}: AI won ${count('ai')}/${n}, player won ${count('player')}/${n}, timeouts ${count('none')}`);
  console.log(`  mean length ${mean((r) => r.seconds)}s, AI hp left ${mean((r) => r.ai.hp)}, player hp left ${mean((r) => r.player.hp)}`);
  console.log('  AI casts/match    ', JSON.stringify(sum('casts', 'ai')));
  console.log('  AI damage taken   ', JSON.stringify(sum('taken', 'ai')));
  console.log('  player damage taken', JSON.stringify(sum('taken', 'player')));
  const themes = [...new Set(results.map((r) => r.theme))].sort();
  console.log('  AI wins by arena  ', themes.map((t) => {
    const here = results.filter((r) => r.theme === t);
    return `${t} ${here.filter((r) => r.winner === 'ai').length}/${here.length}`;
  }).join(', '));
  const ends = {};
  for (const r of results) if (r.end === 'void') ends[r.winner === 'ai' ? 'player fell' : 'AI fell'] = (ends[r.winner === 'ai' ? 'player fell' : 'AI fell'] || 0) + 1;
  console.log('  falls             ', JSON.stringify(ends));
  const lost = results.filter((r) => r.winner !== 'ai').map((r) => r.seed);
  if (lost.length && lost.length <= 25) console.log('  seeds the AI did not win:', lost.join(' '));
}
