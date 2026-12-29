// check-layouts.mjs - generates many random arenas per theme and checks them.
//   node tools/check-layouts.mjs [--theme sky] [--count 60]
import { THEMES } from '../src/themes/index.js';
import { firstStep, surfaceUnder, touchesDanger } from '../src/aiMove.js';
import { ARENA_W, FLOOR_Y, WALL, CEILING_Y } from '../src/config.js';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const count = Number(arg('count', 60));
const only = arg('theme');
setTimeout(() => { console.error('check-layouts: time limit hit'); process.exit(2); }, 280000).unref();

function seeded(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let failed = false;
for (const theme of THEMES.filter((t) => !only || t.id === only)) {
  const problems = {};
  const note = (what, seed) => { (problems[what] ||= []).push(seed); };
  let surfacesTotal = 0, unreachable = 0, pieces = 0, hazards = 0;
  for (let seed = 1; seed <= count; seed++) {
    let layout;
    try { layout = theme.generate(seeded(seed)); } catch (e) { note(`generate threw ${e.message}`, seed); continue; }
    const walls = ['left', 'right'].filter((s) => layout.walls?.[s]).map((s) => ({
      type: 'solid', skin: 'boundary', x: s === 'left' ? 0 : ARENA_W - WALL, y: CEILING_Y, w: WALL, h: FLOOR_Y - CEILING_Y
    }));
    const all = [...walls, ...layout.pieces];
    const surfaces = all.map((p, i) => ({
      id: i + 1, x1: p.x, x2: p.x + p.w, y: p.y, bottom: p.y + p.h, solid: p.type !== 'platform', type: p.type,
      wall: p.skin === 'boundary', spikes: p.spikes || null, moving: false, crumbles: p.crumble?.after || 0
    }));
    const dangers = (layout.hazards || []).filter((h) => !h.cycle).map((h) => ({ ...h, state: 'active' }));
    pieces += layout.pieces.length;
    hazards += (layout.hazards || []).length;
    const stand = (spot) => {
      const s = surfaceUnder(surfaces, spot.x, spot.y);
      return s && Math.abs(s.y - spot.y) < 2 && !touchesDanger(dangers, spot.x, spot.y, 0) ? s : null;
    };
    if (layout.spawns?.length !== 2) { note('needs 2 spawns', seed); continue; }
    if (layout.dummySpawns?.length !== 3) note('needs 3 dummySpawns', seed);
    const [a, b] = layout.spawns.map(stand);
    if (!a || !b) { note('spawn not on safe ground', seed); continue; }
    if ((layout.dummySpawns || []).some((d) => !stand(d))) note('dummy not on safe ground', seed);
    const world = { surfaces, dangers, wind: 0 };
    const memory = { clock: 0 };
    const reaches = (from, to) => from === to || Boolean(firstStep(memory, world, from, to));
    if (!reaches(a, b) || !reaches(b, a)) note('spawns cannot reach each other', seed);
    for (const s of surfaces) {
      if (s.wall || s === a) continue;
      surfacesTotal++;
      if (!reaches(a, s)) unreachable++;
    }
  }
  const share = surfacesTotal ? unreachable / surfacesTotal : 0;
  const bad = Object.entries(problems).map(([k, v]) => `${k} x${v.length} (seeds ${v.slice(0, 5).join(',')})`);
  if (share > 0.08) bad.push('too many unreachable surfaces');
  if (bad.length) failed = true;
  console.log(`${theme.id.padEnd(9)} pieces ${(pieces / count).toFixed(0)}, hazards ${(hazards / count).toFixed(1)}, unreachable ${(share * 100).toFixed(1)}%  ${bad.length ? 'FAIL: ' + bad.join('; ') : 'ok'}`);
}
process.exitCode = failed ? 1 : 0;
