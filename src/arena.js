// arena.js - builds a new random layout each round. Plain data, no Phaser.
// The field is split into low, middle and high bands, each with its own limit.
const ARENA_W = 2400, FLOOR_Y = 620, WALL = 40;
const GAP = 100, REACH_ACROSS = 180;
const SPAWNS = [300, 1900], SPAWN_CLEAR = 200;
export const MOVE_RANGE = 150; // moving platforms slide this far each way
export const SAW_RADIUS = 36;
const PLATFORM_H = 32, SPIKE = 20;

// level 1 is just above the floor, level 5 is near the top of the screen
export const BANDS = {
  low: { levels: [1, 2], max: 7 },
  mid: { levels: [3, 4], max: 5 },
  high: { levels: [5], max: 2 }
};
export const bandOf = (level) => (level <= 2 ? 'low' : level <= 4 ? 'mid' : 'high');

const BLOCKS = { crate: [80, 80], wall: [44, 96] }; // wall is player-sized
const TOP_BLOCK = 48; // small block that sits on a platform
const PILLAR = [60, 180]; // too tall to jump from the floor

// the space an obstacle takes up (moving platforms sweep sideways)
const footprint = (o) => {
  const sweep = o.type === 'moving' ? MOVE_RANGE : 0;
  return { x1: o.x - sweep, x2: o.x + o.w + sweep, y1: o.y, y2: o.y + o.h };
};
const gapX = (a, b) => Math.max(0, a.x1 - b.x2, b.x1 - a.x2);
const gapY = (a, b) => Math.max(0, a.y1 - b.y2, b.y1 - a.y2);

export function generateArena(random = Math.random) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const between = (a, b) => Math.round(a + random() * (b - a));
  const placed = [];
  const count = { low: 0, mid: 0, high: 0 };

  const fits = (o) => {
    if (count[bandOf(o.level)] >= BANDS[bandOf(o.level)].max) return false;
    const f = footprint(o);
    if (f.x1 < WALL || f.x2 > ARENA_W - WALL) return false;
    // only floor-level pieces need to stay clear of the spawn points
    if (o.level === 1 && SPAWNS.some((s) => f.x2 > s - SPAWN_CLEAR && f.x1 < s + SPAWN_CLEAR)) return false;
    return placed.every((p) => Math.hypot(gapX(f, footprint(p)), gapY(f, footprint(p))) >= GAP);
  };
  const add = (o) => {
    if (!fits(o)) return null;
    placed.push(o);
    count[bandOf(o.level)]++;
    return o;
  };
  const platform = (type, x, level, w) => ({ type, x, y: FLOOR_Y - level * 100, w, h: PLATFORM_H, level });

  // try to add a platform-like piece at this level, within jumping distance of the level below
  const addAt = (type, level, support) => {
    for (let tries = 0; tries < 40; tries++) {
      const w = type === 'platform' ? pick([200, 280]) : 200;
      const under = support || (level > 1 &&
        pick(placed.filter((p) => p.type === 'platform' && p.level === level - 1)));
      if (level > 1 && !under) return null;
      let x = between(WALL, ARENA_W - WALL - w);
      if (under) {
        const distance = between(75, REACH_ACROSS) + (type === 'moving' ? MOVE_RANGE : 0);
        x = random() < 0.5 ? under.x - distance - w : under.x + under.w + distance;
      }
      const o = add(platform(type, x, level, w));
      if (o) {
        if (under) under.step = true; // something is climbed from it, so keep it clear
        return o;
      }
    }
    return null;
  };

  // A pillar is too tall to jump, so it only spawns with a step on BOTH sides.
  if (random() < 0.35) {
    for (let tries = 0; tries < 60; tries++) {
      const x = between(WALL + 300, ARENA_W - WALL - 360);
      const before = placed.length, lowBefore = count.low;
      const left = add(platform('platform', x - 300, 1, 200));
      const pillar = left && add({ type: 'pillar', x, y: FLOOR_Y - PILLAR[1], w: PILLAR[0], h: PILLAR[1], level: 1 });
      const right = pillar && add(platform('platform', x + PILLAR[0] + 100, 1, 200));
      if (right) {
        left.step = right.step = true; // no spikes on the steps
        break;
      }
      placed.length = before; // didn't all fit, so take them back
      count.low = lowBefore;
    }
  }
  // 1. a staircase from the floor to the top, so there is always a way up
  for (let attempt = 0; attempt < 30 && !placed.some((p) => p.level === 5); attempt++) {
    const before = placed.length, saved = { ...count };
    let under = null;
    for (let level = 1; level <= 5; level++) {
      under = addAt('platform', level, under);
      if (!under) break;
    }
    if (!under) { // didn't reach the top: remove the half-built stairs and retry
      placed.length = before;
      Object.assign(count, saved);
    }
  }
  // bulky pieces go next, while there is still room for them
  if (random() < 0.6) {
    // one jump above the staircase, or just above the floor
    if (!addAt('moving', pick([2, 3, 4]))) addAt('moving', 1);
  }

  // 2. a second, shorter route on the other side of the arena
  let under = null;
  for (let level = 1; level <= between(2, 3); level++) {
    under = addAt('platform', level, under);
    if (!under) break;
  }

  // 3. special pieces, each in the bands where it suits
  for (let i = between(1, 2); i > 0; i--) addAt('breakable', pick([2, 3, 4, 4, 5]));

  // saws float between platforms, high enough to walk under
  let saws = between(1, 2);
  for (let tries = 0; tries < 80 && saws > 0; tries++) {
    const level = pick([1, 2, 3]);
    const size = SAW_RADIUS * 2;
    const centre = FLOOR_Y - level * 100 - 50;
    if (add({ type: 'saw', x: between(WALL, ARENA_W - WALL - size), y: centre - SAW_RADIUS, w: size, h: size, level })) saws--;
  }

  // ground blocks for cover
  let blocks = between(1, 3);
  for (let tries = 0; tries < 80 && blocks > 0; tries++) {
    const type = pick(['crate', 'wall']);
    const [w, h] = BLOCKS[type];
    if (add({ type, x: between(WALL, ARENA_W - WALL - w), y: FLOOR_Y - h, w, h, level: 1 })) blocks--;
  }

  // Some platforms are solid black. Never ones you need for climbing, and never
  // floor-level ones, so you can always still walk underneath.
  for (const o of placed) {
    // not if it hangs over another platform, or you'd hit your head jumping from it
    const overhangs = placed.some((p) => p !== o && p.y > o.y && p.y - o.y <= 200 &&
      gapX(footprint(o), footprint(p)) < 60);
    if (o.type === 'platform' && !o.step && o.level >= 2 && !overhangs && random() < 0.6) o.type = 'solidPlatform';
  }

  // small blocks on top of some platforms, at one end. Pillars never go up here.
  let onTop = between(1, 3);
  for (const host of [...placed]) {
    if (!onTop || !['platform', 'solidPlatform'].includes(host.type) || host.step) continue;
    if (host.level > 4 || random() > 0.6) continue;
    const x = random() < 0.5 ? host.x : host.x + host.w - TOP_BLOCK;
    const block = { type: 'topBlock', x, y: host.y - TOP_BLOCK, w: TOP_BLOCK, h: TOP_BLOCK, level: host.level };
    const clear = placed.every((p) => p === host ||
      Math.hypot(gapX(footprint(block), footprint(p)), gapY(footprint(block), footprint(p))) >= GAP);
    if (!clear) continue;
    host.hasBlock = true;
    placed.push(block);
    onTop--;
  }

  // spikes are stuck to a platform, spread along most of one face
  for (const o of placed) {
    if (!['platform', 'solidPlatform'].includes(o.type) || o.step || o.hasBlock || random() > 0.45) continue;
    // low platforms only get top spikes, or they'd hit people walking underneath
    const face = o.level === 1 ? 'top' : pick(['top', 'bottom', 'left', 'right']);
    const span = Math.round(o.w * 0.55); // leaves room to stand on the rest
    const end = random() < 0.5 ? o.x : o.x + o.w - span;
    o.spikes = {
      top: { face, x: end, y: o.y - SPIKE, w: span, h: SPIKE },
      bottom: { face, x: end, y: o.y + o.h, w: span, h: SPIKE },
      left: { face, x: o.x - SPIKE, y: o.y, w: SPIKE, h: o.h },
      right: { face, x: o.x + o.w, y: o.y, w: SPIKE, h: o.h }
    }[face];
  }
  return placed;
}
