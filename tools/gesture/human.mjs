// human.mjs - a simulated player drawing spells fast and badly on a 1280x720 screen.
// It covers tremor, slow wobble, sparse mouse events, rounded corners, overshoot,
// and above all aiming: lead-ins, flicks, drags and stretching towards a target.

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// NORMAL is what the recogniser is tuned on; HARSH is held out
export const NORMAL = { tremor: 1.2, wobble: 0.035, round: 0.03, leadIn: 0.45, leadOut: 0.7, drag: 0.35, reach: 0.18, squash: 0.65, speed: [500, 2600], cover: [270, 450], corner: [95, 155] };
export const HARSH = { tremor: 2, wobble: 0.055, round: 0.045, leadIn: 0.6, leadOut: 0.85, drag: 0.5, reach: 0.3, squash: 0.55, speed: [900, 4000], cover: [270, 450], corner: [88, 162] };

export const SHAPES = ['line', 'circle', 'zigzag', 'spiral'];
export const JUNK = ['scribble', 'shading', 'halfarc', 'dot'];

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const polar = (a, r) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// the path the player means to draw, centred near 0,0
function intend(shape, rand, level) {
  const between = (a, b) => a + (b - a) * rand();
  const logBetween = (a, b) => a * Math.pow(b / a, rand());
  const sign = () => (rand() < 0.5 ? -1 : 1);
  const tilt = between(0, TAU);
  const oval = (points, aspect) => points.map((p) => {
    const c = Math.cos(tilt), s = Math.sin(tilt);
    const u = p.x * c + p.y * s, v = (-p.x * s + p.y * c) * aspect;
    return { x: u * c - v * s, y: u * s + v * c };
  });
  const many = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));

  if (shape === 'circle' || shape === 'halfarc') {
    const sweep = (shape === 'circle' ? between(...level.cover) : between(130, 190)) * DEG * sign();
    const r = logBetween(28, 200), drift = between(0.85, 1.18), start = between(0, TAU);
    return { path: oval(many(72, (t) => polar(start + sweep * t, r * (1 + (drift - 1) * t))), between(level.squash, 1)), size: r * 2, turns: Math.abs(sweep) / TAU };
  }
  if (shape === 'spiral') {
    const turns = between(1.5, 3), dir = sign(), r = logBetween(40, 210), inner = between(0.08, 0.38), start = between(0, TAU), out = rand() < 0.5;
    return { path: oval(many(180, (t) => polar(start + dir * turns * TAU * t, r * (out ? inner + (1 - inner) * t : 1 - (1 - inner) * t))), between((level.squash + 1) / 2, 1)), size: r * 2, turns };
  }
  if (shape === 'zigzag') {
    const n = 3 + Math.floor(rand() * 3), step = logBetween(40, 190), heading = between(0, TAU), side = sign(), corner = between(...level.corner);
    let at = { x: 0, y: 0 };
    const path = [at];
    for (let i = 0; i < n; i++) {
      const a = heading + side * (i % 2 ? 1 : -1) * (corner + between(-10, 10)) * DEG / 2;
      at = add(at, polar(a, step * between(0.75, 1.25)));
      path.push(at);
    }
    return { path, size: step * 1.6, turns: n / 3 };
  }
  if (shape === 'line') {
    const len = logBetween(60, 480), heading = between(0, TAU), bow = between(-28, 28) * DEG;
    let at = { x: 0, y: 0 };
    const path = [at];
    for (let i = 0; i < 30; i++) { at = add(at, polar(heading + bow * (i / 29 - 0.5), len / 30)); path.push(at); }
    const hook = () => polar(heading + sign() * between(40, 150) * DEG, between(8, Math.max(10, len * 0.18)));
    if (rand() < 0.35) path.unshift(sub(path[0], hook()));
    if (rand() < 0.35) path.push(add(path.at(-1), hook()));
    return { path, size: len, turns: 0.4 };
  }
  if (shape === 'scribble') {
    const r = logBetween(30, 160);
    return { path: many(8 + Math.floor(rand() * 8), () => ({ x: between(-r, r), y: between(-r, r) })), size: r * 2, turns: 2 };
  }
  if (shape === 'shading') {
    const r = logBetween(30, 160), n = 4 + Math.floor(rand() * 4), a = between(0, TAU);
    return { path: many(n, () => 0).map((_, i) => add(polar(a, (i % 2 ? r : -r) * between(0.7, 1.2)), polar(a + Math.PI / 2, between(-6, 6)))), size: r * 2, turns: 1 };
  }
  return { path: [{ x: 0, y: 0 }, { x: between(-7, 7), y: between(-7, 7) }], size: 10, turns: 0 };
}

// even steps along a polyline
function densify(path, step = 2) {
  const out = [path[0]];
  let carry = 0;
  for (let i = 1; i < path.length; i++) {
    const d = dist(path[i - 1], path[i]);
    let t = step - carry;
    for (; t <= d; t += step) out.push({ x: path[i - 1].x + (path[i].x - path[i - 1].x) * t / d, y: path[i - 1].y + (path[i].y - path[i - 1].y) * t / d });
    carry = d - (t - step);
  }
  out.push(path.at(-1));
  return out;
}

export function draw(shape, seed, level = NORMAL) {
  const rand = random(seed);
  const between = (a, b) => a + (b - a) * rand();
  const gauss = () => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(TAU * rand());
  const { path, size, turns } = intend(shape, rand, level);
  const junk = shape === 'dot';

  const centre = { x: between(200, 1080), y: between(150, 570) };
  let target = centre;
  while (dist(target, centre) < 180) target = { x: between(60, 1220), y: between(100, 650) };
  const mid = { x: (Math.min(...path.map((p) => p.x)) + Math.max(...path.map((p) => p.x))) / 2, y: (Math.min(...path.map((p) => p.y)) + Math.max(...path.map((p) => p.y))) / 2 };
  let pts = densify(path.map((p) => add(sub(p, mid), centre)));

  // reaching for the target drags the later part of the shape that way
  const to = Math.atan2(target.y - centre.y, target.x - centre.x);
  const pull = junk ? 0 : rand() * level.reach * size, stretch = junk ? 0 : rand() * level.reach;
  pts = pts.map((p, i) => {
    const t = i / (pts.length - 1), along = (p.x - centre.x) * Math.cos(to) + (p.y - centre.y) * Math.sin(to);
    return add(p, polar(to, pull * t * t + along * stretch * t));
  });

  // lead-in from wherever the cursor was, then a flick or a long drag to aim
  const tail = (from, heading, length) => {
    const bend = between(-0.5, 0.5);
    return densify(Array.from({ length: 9 }, (_, i) => add(from, polar(heading + bend * (i / 8 - 0.5), length * i / 8))));
  };
  let lead = 0;
  if (!junk && rand() < level.leadIn) {
    // usually arrives roughly in the direction the shape starts
    const first = Math.atan2(pts[6 % pts.length].y - pts[0].y, pts[6 % pts.length].x - pts[0].x);
    const length = between(12, Math.min(220, size * 0.9));
    const back = tail(pts[0], first + Math.PI + between(-1.4, 1.4), length).reverse();
    lead = back.length;
    pts = [...back, ...pts];
  }
  if (!junk && rand() < level.leadOut) {
    const end = pts.at(-1), aim = Math.atan2(target.y - end.y, target.x - end.x) + between(-0.2, 0.2);
    const far = dist(end, target);
    const length = rand() < level.drag ? between(far * 0.5, far) : between(12, Math.min(90, size * 0.6));
    pts.push(...tail(end, aim, length));
  }

  // the hand rounds corners off
  const reach = Math.round(level.round * size * rand() / 2);
  if (reach > 0) {
    pts = pts.map((p, i) => {
      const k = Math.min(reach, i, pts.length - 1 - i);
      let x = 0, y = 0;
      for (let j = i - k; j <= i + k; j++) { x += pts[j].x; y += pts[j].y; }
      return { x: x / (2 * k + 1), y: y / (2 * k + 1) };
    });
  }

  // slow wobble
  const waves = [0, 1].map(() => [1, 2].map(() => ({ length: size * between(0.6, 2.2), phase: between(0, TAU), amp: level.wobble * size * between(0.2, 0.8) })));
  let run = 0;
  const distances = pts.map((p, i) => (run += i ? dist(p, pts[i - 1]) : 0));
  const wob = (axis, s) => waves[axis].reduce((sum, w) => sum + w.amp * Math.sin(TAU * s / w.length + w.phase), 0);
  pts = pts.map((p, i) => ({ x: p.x + wob(0, distances[i]), y: p.y + wob(1, distances[i]) }));

  // mouse events: evenly spaced in time, and the hand slows down on bends
  const time = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 4)], b = pts[i], c = pts[Math.min(pts.length - 1, i + 4)];
    let bend = Math.abs(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x));
    bend = Math.min(bend, TAU - bend);
    time.push(time[i - 1] + dist(pts[i - 1], b) * (1 + 0.9 * bend));
  }
  const duration = Math.max(0.15, Math.min(1.6, run / between(...level.speed)));
  const hz = between(60, 125);
  const count = junk ? 3 : Math.max(Math.round(duration * hz), Math.ceil(turns * 9), 10);
  const out = [];
  let j = 1;
  for (let i = 0; i < count; i++) {
    const t = time.at(-1) * Math.min(1, Math.max(0, (i + (i && i < count - 1 ? between(-0.25, 0.25) : 0)) / (count - 1)));
    while (j < pts.length - 1 && time[j] < t) j++;
    const f = (t - time[j - 1]) / ((time[j] - time[j - 1]) || 1);
    const x = pts[j - 1].x + (pts[j].x - pts[j - 1].x) * f + gauss() * level.tremor;
    const y = pts[j - 1].y + (pts[j].y - pts[j - 1].y) * f + gauss() * level.tremor;
    out.push({ x: Math.round(Math.max(0, Math.min(1279, x))), y: Math.round(Math.max(0, Math.min(719, y))) });
  }
  return { points: out, centre, size, lead, target };
}
