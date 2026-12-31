// test.mjs - measures recognition against the simulated player.
//
//   node tools/gesture/test.mjs [--n 2000] [--fail circle]
//
// TUNE is what thresholds were chosen on; HELD OUT has new seeds and a sloppier
// player. Exits non-zero if a reported case, an AI gesture or a target fails.
import { classify as before } from './old.js';
import { classify, recognise } from '../../src/spells.js';
import { createSpellGesture } from '../../src/ai.js';
import { draw, NORMAL, HARSH, SHAPES, JUNK } from './human.mjs';
import cases from './cases.mjs';

const arg = (name, or) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : or);
const N = Number(arg('--n', 2000));
const COLUMNS = [...SHAPES, null];
let failed = 0;

function measure(name, fn, level, firstSeed) {
  console.log(`\n${name} (${N} per row, % of strokes)`);
  console.log(`${'drawn'.padEnd(10)}${COLUMNS.map((c) => String(c ?? 'nothing').padStart(9)).join('')}`);
  let right = 0, wrong = 0, bolts = 0;
  for (const shape of [...SHAPES, ...JUNK]) {
    const got = new Map();
    for (let i = 0; i < N; i++) {
      const result = fn(draw(shape, firstSeed + i * 7 + shape.length * 100003, level).points);
      got.set(result, (got.get(result) || 0) + 1);
    }
    console.log(`${shape.padEnd(10)}${COLUMNS.map((c) => (100 * (got.get(c) || 0) / N).toFixed(1).padStart(9)).join('')}`);
    if (SHAPES.includes(shape)) {
      right += got.get(shape) || 0;
      wrong += N - (got.get(shape) || 0) - (got.get(null) || 0);
      if (shape !== 'zigzag') bolts += got.get('zigzag') || 0;
    }
  }
  const total = N * SHAPES.length;
  const summary = { right: 100 * right / total, wrong: 100 * wrong / total, bolts: 100 * bolts / (N * 3) };
  console.log(`spells: ${summary.right.toFixed(1)}% right, ${summary.wrong.toFixed(1)}% wrong spell, ${(100 - summary.right - summary.wrong).toFixed(1)}% nothing; accidental lightning ${summary.bolts.toFixed(2)}%`);
  return summary;
}

for (const [set, level, seed] of [['TUNE', NORMAL, 1000], ['HELD OUT', HARSH, 90000000]]) {
  measure(`${set} - old classifier`, before, level, seed);
  measure(`${set} - new classifier`, classify, level, seed);
}

// Aegis and the black hole are placed from the shape: how far off is its middle?
console.log('\nhow far the placed middle is from the intended one, % of shape size (median / 90th)');
for (const shape of ['circle', 'spiral']) {
  const middle = (p) => {
    if (shape === 'spiral') return { x: p.reduce((t, q) => t + q.x, 0) / p.length, y: p.reduce((t, q) => t + q.y, 0) / p.length };
    const xs = p.map((q) => q.x), ys = p.map((q) => q.y);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  };
  const whole = [], core = [];
  for (let i = 0; i < N; i++) {
    const s = draw(shape, 90000000 + i * 7, HARSH), found = recognise(s.points);
    if (found.shape !== shape) continue;
    const off = (p) => 100 * Math.hypot(middle(p).x - s.centre.x, middle(p).y - s.centre.y) / s.size;
    whole.push(off(s.points)); core.push(off(found.core));
  }
  const at = (list, share) => list.sort((a, b) => a - b)[Math.floor(list.length * share)].toFixed(0);
  console.log(`${shape.padEnd(8)} whole stroke ${at(whole, 0.5)} / ${at(whole, 0.9)}   shape only ${at(core, 0.5)} / ${at(core, 0.9)}`);
}

console.log('\nreported cases');
for (const [name, want, points] of cases) {
  const got = classify(points);
  if (got !== want) failed++;
  console.log(`${got === want ? 'ok  ' : 'FAIL'} ${name}: ${got} (old: ${before(points)})`);
}

console.log('\nAI gestures');
const misread = new Set();
for (let a = 0; a < 360; a += 3) {
  const aim = { x: Math.cos(a * Math.PI / 180), y: Math.sin(a * Math.PI / 180) };
  for (const [spell, want] of [['line', 'line'], ['repel', 'line'], ['circle', 'circle'], ['aegis', 'circle'], ['zigzag', 'zigzag'], ['spiral', 'spiral']]) {
    for (const reach of [10, 60, 400]) {
      const got = classify(createSpellGesture(spell, 640, 360, aim, { x: 640 + aim.x * reach, y: 360 + aim.y * reach }));
      if (got !== want) misread.add(`${spell} read as ${got}`);
    }
  }
}
failed += misread.size;
console.log(misread.size ? `FAIL ${[...misread].join(', ')}` : 'ok   every AI gesture is recognised');

// time per stroke
const strokes = Array.from({ length: 800 }, (_, i) => draw(SHAPES[i % 4], 5 + i, HARSH).points);
const t = performance.now();
for (const s of strokes) classify(s);
console.log(`ok   ${((performance.now() - t) / strokes.length).toFixed(2)} ms per stroke`);

// show a few misses of one shape: --fail circle
const show = arg('--fail');
if (show) {
  for (let i = 0, shown = 0; i < 4000 && shown < 6; i++) {
    const { points } = draw(show, 1000 + i * 7 + show.length * 100003);
    const got = classify(points);
    if (got !== show) { shown++; console.log(got, points.map((p) => `${p.x},${p.y}`).join(' ')); }
  }
}
if (failed) process.exitCode = 1;
