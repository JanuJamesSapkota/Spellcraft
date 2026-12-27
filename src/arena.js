// arena.js - builds a new random layout each round. Plain data, no Phaser.
// Rules come from Janu's whiteboard. All numbers are game pixels.
const ARENA_W = 2400, FLOOR_Y = 620, WALL = 40;
const MAX_OBSTACLES = 8, GAP = 100, REACH_ACROSS = 180;
const SPAWNS = [300, 1900], SPAWN_CLEAR = 200;
export const MOVE_RANGE = 150; // moving platforms slide this far each way
const PLATFORM_H = 32, SPIKE = 14;

const BLOCKS = { crate: [80, 80], bigBlock: [160, 80] };
const PILLAR = [60, 180]; // too tall to jump from the floor

// the space an obstacle takes up (moving platforms sweep sideways)
const footprint = (o) => {
  const sweep = o.type === 'moving' ? MOVE_RANGE : 0;
  return { x1: o.x - sweep, x2: o.x + o.w + sweep, y1: o.y, y2: o.y + o.h };
};
const gapX = (a, b) => Math.max(0, a.x1 - b.x2, b.x1 - a.x2);
const gapY = (a, b) => Math.max(0, a.y1 - b.y2, b.y1 - a.y2);

function fits(o, placed) {
  const f = footprint(o);
  if (f.x1 < WALL || f.x2 > ARENA_W - WALL) return false;
  if (SPAWNS.some((s) => f.x2 > s - SPAWN_CLEAR && f.x1 < s + SPAWN_CLEAR)) return false;
  return placed.every((p) => Math.hypot(gapX(f, footprint(p)), gapY(f, footprint(p))) >= GAP);
}

function platform(type, x, level, w) {
  return { type, x, y: FLOOR_Y - level * 100, w, h: PLATFORM_H, level };
}

// keep trying until the arena is busy enough
export function generateArena(random = Math.random) {
  const plan = [];
  if (random() < 0.6) plan.push('moving'); // first, because it needs the most room
  plan.push('platform', 'platform'); // steps, so higher pieces can be reached
  if (random() < 0.6) plan.push('breakable');
  if (random() < 0.3) plan.unshift('pillar');

  let best = [];
  for (let i = 0; i < 60 && best.length < 6; i++) {
    const layout = buildLayout(random, plan);
    if (layout.length > best.length) best = layout;
  }
  return best;
}

function buildLayout(random, plan) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const randomX = () => Math.round(WALL + random() * (ARENA_W - WALL * 2));
  const placed = [];
  const target = 6 + Math.floor(random() * 3); // 6 to 8

  let step = 0, fails = 0; // which planned piece we're on
  for (let tries = 0; tries < 3000 && placed.length < target; tries++) {
    // give each planned piece a few tries, then fill the rest at random
    if (fails > 60) { step++; fails = 0; }
    const wanted = plan[step];
    const type = wanted || pick(['platform', 'platform', 'platform', 'platform', 'breakable', 'moving', 'crate', 'bigBlock']);
    const before = placed.length;
    if (wanted) fails++;
    const x = randomX();

    if (type === 'pillar') {
      // A pillar always gets a step on both sides so nobody can be trapped.
      if (placed.length + 3 > MAX_OBSTACLES || placed.some((p) => p.type === 'pillar')) continue;
      const left = platform('platform', x, 1, 200);
      const pillar = { type, x: x + 300, y: FLOOR_Y - PILLAR[1], w: PILLAR[0], h: PILLAR[1] };
      const right = platform('platform', x + 460, 1, 200);
      const group = [left, pillar, right];
      if (group.every((o) => fits(o, placed))) {
        left.step = right.step = true; // steps never get spikes
        placed.push(...group);
      }
    } else if (BLOCKS[type]) {
      const [w, h] = BLOCKS[type];
      const block = { type, x, y: FLOOR_Y - h, w, h };
      if (fits(block, placed)) placed.push(block);
    } else {
      // the planned steps and moving platform are low; the breakable one is a level up
      const level = wanted === 'breakable' ? 2 : wanted ? 1 : pick([1, 2, 2, 3, 3]);
      const w = type === 'platform' ? pick([200, 360]) : 200;
      const o = platform(type, x, level, w);
      // put higher pieces beside a step, within jumping distance of it
      const steps = placed.filter((p) => p.type === 'platform' && p.level === level - 1);
      if (level > 1 && steps.length) {
        const step = pick(steps);
        const distance = 75 + random() * (REACH_ACROSS - 75) + (type === 'moving' ? MOVE_RANGE : 0);
        o.x = Math.round(random() < 0.5 ? step.x - distance - w : step.x + step.w + distance);
      }
      // higher platforms need a solid step one level down, close enough to jump from
      const reachable = level === 1 || placed.some((p) =>
        p.type === 'platform' && p.level === level - 1 && gapX(footprint(o), footprint(p)) <= REACH_ACROSS);
      if (reachable && fits(o, placed)) placed.push(o);
    }
    if (wanted && placed.length > before) { step++; fails = 0; }
  }

  // spikes are stuck to a platform: top, bottom or a side
  for (const o of placed) {
    if (o.type !== 'platform' || o.step || random() > 0.35) continue;
    // low platforms only get top spikes, or they'd hit people walking underneath
    const face = o.level === 1 ? 'top' : pick(['top', 'bottom', 'left', 'right']);
    const end = random() < 0.5 ? o.x : o.x + o.w - 70;
    o.spikes = {
      top: { face, x: end, y: o.y - SPIKE, w: 70, h: SPIKE },
      bottom: { face, x: end, y: o.y + o.h, w: 70, h: SPIKE },
      left: { face, x: o.x - SPIKE, y: o.y, w: SPIKE, h: o.h },
      right: { face, x: o.x + o.w, y: o.y, w: SPIKE, h: o.h }
    }[face];
  }
  return placed;
}
