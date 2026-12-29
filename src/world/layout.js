// layout.js - builds a new random layout each round. Plain data, no Phaser.
// Themes call buildLayout() with their own options, then add their own extras.
import { ARENA_W, FLOOR_Y, WALL } from '../config.js';

const GAP = 100, REACH_ACROSS = 180, SPIKE = 20, PLATFORM_H = 32;
export const SAW_RADIUS = 36;
const SPAWN_X = [450, 1950], SPAWN_CLEAR = 190;
const DUMMY_X = [800, 1200, 1600];

// level 1 is just above the floor, level 5 is near the top of the screen
const BANDS = { low: 7, mid: 5, high: 2 };
const bandOf = (level) => (level <= 2 ? 'low' : level <= 4 ? 'mid' : 'high');

const DEFAULTS = {
  floor: 'full',          // 'full' | 'gaps' | 'islands' (separate base platforms) | 'none'
  gapCount: [1, 2], gapWidth: [150, 210],          // for floor: 'gaps'
  islandWidth: [220, 360], islandGap: [120, 200],  // for floor: 'islands'
  islandSolidChance: 0.35,
  walls: true,            // side walls; false means you can be knocked off the sides
  movingChance: 0.6,
  breakables: [1, 2],
  saws: [0, 0],
  blocks: [1, 3], blockKinds: [{ skin: 'crate', w: 80, h: 80 }, { skin: 'wall', w: 44, h: 96 }],
  topBlocks: [1, 3],
  solidChance: 0.6,       // share of spare platforms that become solid
  spikeChance: 0,         // share of spare platforms with spikes on one face
  pillarChance: 0.35
};

// the space a piece takes up (moving pieces sweep a wider area)
export function footprint(o) {
  const sx = o.move?.axis === 'x' ? o.move.range : 0;
  const sy = o.move?.axis === 'y' ? o.move.range : 0;
  return { x1: o.x - sx, x2: o.x + o.w + sx, y1: o.y - sy, y2: o.y + o.h + sy };
}
const gapX = (a, b) => Math.max(0, a.x1 - b.x2, b.x1 - a.x2);
const gapY = (a, b) => Math.max(0, a.y1 - b.y2, b.y1 - a.y2);

// is there room for this piece, with `gap` pixels of space all round?
export function fits(pieces, o, gap = GAP) {
  const f = footprint(o);
  return pieces.every((p) => p.type === 'ground' ||
    Math.hypot(gapX(f, footprint(p)), gapY(f, footprint(p))) >= gap);
}

// the highest thing you can stand on at x, at or below height `from`
export function topAt(pieces, x, from = -Infinity) {
  let best = null;
  for (const p of pieces) {
    if (x + 22 <= p.x || x - 22 >= p.x + p.w || p.y < from) continue;
    if (!best || p.y < best.y) best = p;
  }
  return best;
}

export function buildLayout(random, options = {}) {
  const opt = { ...DEFAULTS, ...options };
  const pick = (list) => list[Math.floor(random() * list.length)];
  const between = (a, b) => Math.round(a + random() * (b - a));
  const range = (r) => between(r[0], r[1]);
  const placed = [], hazards = [];
  const count = { low: 0, mid: 0, high: 0 };
  const edge = opt.walls ? WALL : 0;

  const fitsHere = (o) => {
    if (count[bandOf(o.level)] >= BANDS[bandOf(o.level)]) return false;
    const f = footprint(o);
    if (f.x1 < WALL || f.x2 > ARENA_W - WALL) return false;
    // only floor-level pieces need to stay clear of the spawn points
    if (o.level === 1 && SPAWN_X.some((s) => f.x2 > s - SPAWN_CLEAR && f.x1 < s + SPAWN_CLEAR)) return false;
    return fits(placed, o);
  };
  const add = (o) => {
    if (!fitsHere(o)) return null;
    placed.push(o);
    count[bandOf(o.level)]++;
    return o;
  };

  // ---------- the ground ----------
  const slab = (x1, x2) => ({ type: 'ground', skin: 'ground', x: x1, y: FLOOR_Y, w: x2 - x1, h: 120, level: 0 });
  if (opt.floor === 'full') {
    placed.push(slab(edge, ARENA_W - edge));
  } else if (opt.floor === 'gaps') {
    const holes = [];
    for (let tries = 0, want = range(opt.gapCount); tries < 60 && holes.length < want; tries++) {
      const w = range(opt.gapWidth), x = between(650, ARENA_W - 650 - w);
      if (holes.every((h) => x > h.x + h.w + 300 || x + w < h.x - 300)) holes.push({ x, w });
    }
    let from = edge;
    for (const hole of holes.sort((a, b) => a.x - b.x)) {
      placed.push(slab(from, hole.x));
      from = hole.x + hole.w;
    }
    placed.push(slab(from, ARENA_W - edge));
  } else if (opt.floor === 'islands') {
    let x = between(60, 140);
    while (x < ARENA_W - 200) {
      let w = range(opt.islandWidth);
      if (x + w > ARENA_W - 60) w = Math.max(160, ARENA_W - 60 - x);
      // spawn islands stay jump-through so nobody starts boxed in
      const spawnIsland = SPAWN_X.some((s) => s > x - 60 && s < x + w + 60);
      const type = !spawnIsland && random() < opt.islandSolidChance ? 'solid' : 'platform';
      placed.push({ type, skin: 'island', x, y: FLOOR_Y, w, h: PLATFORM_H + 8, level: 0, step: true });
      x += w + range(opt.islandGap);
    }
  }

  const platform = (x, level, w) => ({ type: 'platform', skin: 'ledge', x, y: FLOOR_Y - level * 100, w, h: PLATFORM_H, level });

  // try to add a platform at this level, within jumping distance of the level below
  const addAt = (level, support, extra = {}) => {
    for (let tries = 0; tries < 40; tries++) {
      const w = extra.w || pick([200, 280]);
      const under = support || (level > 1 &&
        pick(placed.filter((p) => p.type === 'platform' && p.level === level - 1)));
      if (level > 1 && !under) return null;
      let x = between(WALL, ARENA_W - WALL - w);
      if (under) {
        const sweep = extra.move?.axis === 'x' ? extra.move.range : 0;
        const distance = between(75, REACH_ACROSS) + sweep;
        x = random() < 0.5 ? under.x - distance - w : under.x + under.w + distance;
      }
      const o = add({ ...platform(x, level, w), ...extra });
      if (o) {
        if (under) under.step = true; // something is climbed from it, so keep it clear
        return o;
      }
    }
    return null;
  };

  // A pillar is too tall to jump, so it only spawns with a step on BOTH sides.
  if (opt.floor === 'full' && random() < opt.pillarChance) {
    for (let tries = 0; tries < 60; tries++) {
      const x = between(WALL + 300, ARENA_W - WALL - 360);
      const before = placed.length, lowBefore = count.low;
      const left = add(platform(x - 300, 1, 200));
      const pillar = left && add({ type: 'solid', skin: 'pillar', x, y: FLOOR_Y - 180, w: 60, h: 180, level: 1 });
      const right = pillar && add(platform(x + 160, 1, 200));
      if (right) {
        left.step = right.step = true;
        break;
      }
      placed.length = before;
      count.low = lowBefore;
    }
  }
  // 1. a staircase from the floor to the top, so there is always a way up
  for (let attempt = 0; attempt < 30 && !placed.some((p) => p.level === 5); attempt++) {
    const before = placed.length, saved = { ...count };
    let under = null;
    for (let level = 1; level <= 5; level++) {
      under = addAt(level, under);
      if (!under) break;
    }
    if (!under) { // didn't reach the top: remove the half-built stairs and retry
      placed.length = before;
      Object.assign(count, saved);
    }
  }
  if (random() < opt.movingChance) {
    const move = { axis: 'x', range: 150, speed: 110 };
    if (!addAt(pick([2, 3, 4]), null, { w: 200, move })) addAt(1, null, { w: 200, move });
  }
  // 2. a second, shorter route
  let under = null;
  for (let level = 1, top = between(2, 3); level <= top; level++) {
    under = addAt(level, under);
    if (!under) break;
  }
  // 3. breakables
  for (let i = range(opt.breakables); i > 0; i--) {
    addAt(pick([2, 3, 4, 4, 5]), null, { type: 'breakable', w: 200 });
  }
  // saws float between platforms, high enough to walk under
  for (let tries = 0, saws = range(opt.saws); tries < 80 && saws > 0; tries++) {
    const level = pick([1, 2, 3]);
    const size = SAW_RADIUS * 2;
    const x = between(WALL, ARENA_W - WALL - size), y = FLOOR_Y - level * 100 - 50 - SAW_RADIUS;
    const space = { type: 'space', x, y, w: size, h: size, level };
    if (!fitsHere(space)) continue;
    placed.push(space);
    hazards.push({ kind: 'saw', shape: 'circle', x: x + SAW_RADIUS, y: y + SAW_RADIUS, r: SAW_RADIUS });
    saws--;
  }
  // blocks on the ground, for cover
  for (let tries = 0, blocks = range(opt.blocks); tries < 80 && blocks > 0; tries++) {
    const kind = pick(opt.blockKinds);
    const x = between(WALL, ARENA_W - WALL - kind.w);
    const floor = placed.find((p) => p.type === 'ground' && x >= p.x && x + kind.w <= p.x + p.w) ||
      (opt.floor === 'islands' && placed.find((p) => p.level === 0 && x >= p.x + 40 && x + kind.w <= p.x + p.w - 40));
    if (!floor) continue;
    const block = { type: 'solid', skin: kind.skin, x, y: FLOOR_Y - kind.h, w: kind.w, h: kind.h, level: 1 };
    // the island under a block is not "in the way" of it
    if (SPAWN_X.some((s) => x + kind.w > s - SPAWN_CLEAR && x < s + SPAWN_CLEAR)) continue;
    if (count.low >= BANDS.low || !fits(placed.filter((p) => p !== floor), block)) continue;
    placed.push(block);
    count.low++;
    blocks--;
  }

  const overlapsOwn = (a, b) => gapX(footprint(a), footprint(b)) < 60;
  // Some platforms are solid. Never ones you need for climbing, and never
  // ones that hang over another platform (you'd hit your head jumping from it).
  for (const o of placed) {
    if (o.type !== 'platform' || o.step || o.move || o.level < 2) continue;
    const overhangs = placed.some((p) => p !== o && p.type !== 'ground' && p.y > o.y && p.y - o.y <= 200 && overlapsOwn(o, p));
    if (!overhangs && random() < opt.solidChance) o.type = 'solid';
  }
  // small blocks on top of some platforms, at one end
  let onTop = range(opt.topBlocks);
  for (const host of [...placed]) {
    if (!onTop || host.skin !== 'ledge' || !['platform', 'solid'].includes(host.type) || host.step || host.move) continue;
    if (host.level > 4 || random() > 0.6) continue;
    const x = random() < 0.5 ? host.x : host.x + host.w - 48;
    const block = { type: 'solid', skin: 'block', x, y: host.y - 48, w: 48, h: 48, level: host.level };
    if (!fits(placed.filter((p) => p !== host), block)) continue;
    host.hasBlock = true;
    placed.push(block);
    onTop--;
  }
  // spikes are stuck to a platform, along most of one face
  for (const o of placed) {
    if (o.skin !== 'ledge' || !['platform', 'solid'].includes(o.type) || o.step || o.hasBlock || o.move) continue;
    if (random() > opt.spikeChance) continue;
    const face = o.level === 1 ? 'top' : pick(['top', 'bottom', 'left', 'right']);
    const span = Math.round(o.w * 0.55);
    const end = random() < 0.5 ? o.x : o.x + o.w - span;
    const rect = {
      top: { x: end, y: o.y - SPIKE, w: span, h: SPIKE },
      bottom: { x: end, y: o.y + o.h, w: span, h: SPIKE },
      left: { x: o.x - SPIKE, y: o.y, w: SPIKE, h: o.h },
      right: { x: o.x + o.w, y: o.y, w: SPIKE, h: o.h }
    }[face];
    if (face === 'top') o.spikes = [rect.x, rect.x + rect.w];
    hazards.push({ kind: 'spikes', shape: 'rect', face, ...rect });
  }

  const pieces = placed.filter((p) => p.type !== 'space');
  return finishLayout({ pieces, hazards, walls: { left: opt.walls, right: opt.walls } });
}

// spawn points for the fighters and dummies, on whatever is there to stand on
export function finishLayout(layout) {
  const floorish = layout.pieces.filter((p) => p.y >= FLOOR_Y - 200 && !p.move && p.type !== 'breakable' && !p.crumble);
  const standAt = (want) => {
    for (let off = 0; off < 700; off += 20) {
      for (const x of off ? [want - off, want + off] : [want]) {
        const under = topAt(floorish.filter((p) => p.y >= FLOOR_Y - 1), x);
        if (!under || x - 22 < under.x || x + 22 > under.x + under.w) continue;
        // not inside a block and not on a hazard
        if (floorish.some((p) => p.y < under.y && x + 30 > p.x && x - 30 < p.x + p.w && p.y + p.h > under.y - 100)) continue;
        if (layout.hazards.some((h) => h.shape === 'rect' && x + 60 > h.x && x - 60 < h.x + h.w && h.y < under.y && h.y + h.h > under.y - 100)) continue;
        return { x, y: under.y };
      }
    }
    return { x: want, y: FLOOR_Y - 300 };
  };
  layout.spawns = layout.spawns || SPAWN_X.map(standAt);
  layout.dummySpawns = layout.dummySpawns || DUMMY_X.map(standAt);
  return layout;
}
