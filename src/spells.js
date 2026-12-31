// spells.js - works out which shape was drawn.
// Players draw fast and then drag towards the opponent to aim, so everything here
// reads the direction of travel: straight tails add no turning, and the shape
// itself is picked out of the middle of the stroke. When in doubt, cast nothing.

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const wrap = (a) => a - TAU * Math.round(a / TAU);

// space the points evenly, so drawing speed doesn't matter, then take out the shakes
function prepare(p) {
  const d = [0];
  for (let i = 1; i < p.length; i++) d.push(d[i-1] + dist(p[i-1], p[i]));
  const len = d[d.length-1], n = Math.max(12, Math.min(160, Math.round(len / 4)));
  let q = [], j = 1;
  for (let i = 0; i < n; i++) {
    const t = len * i / (n - 1);
    while (j < p.length - 1 && d[j] < t) j++;
    const f = (t - d[j-1]) / ((d[j] - d[j-1]) || 1);
    q.push({ x: p[j-1].x + (p[j].x - p[j-1].x) * f, y: p[j-1].y + (p[j].y - p[j-1].y) * f });
  }
  for (let pass = 0; pass < 2; pass++) {
    q = q.map((c, i) => (i && i < n - 1 ? { x: (q[i-1].x + 2 * c.x + q[i+1].x) / 4, y: (q[i-1].y + 2 * c.y + q[i+1].y) / 4 } : c));
  }
  return { q, len, step: len / (n - 1) };
}

// direction of travel along the path, never jumping by a whole turn
function headings(q) {
  const h = [];
  for (let i = 1; i < q.length; i++) {
    const a = Math.atan2(q[i].y - q[i-1].y, q[i].x - q[i-1].x);
    h.push(i > 1 ? h[i-2] + wrap(a - h[i-2]) : a);
  }
  return h;
}

// the longest run of turning one way (small wobbles back are allowed)
function biggestTurn(h) {
  let best = { turn: 0, from: 0, to: 0 };
  for (const way of [1, -1]) {
    let low = 0;
    for (let i = 1; i < h.length; i++) {
      if (way * h[i] < way * h[low]) low = i;
      const turn = way * (h[i] - h[low]);
      if (turn > best.turn) best = { turn, from: low, to: i, way };
    }
  }
  // straight run-up and run-out are not part of it
  const { from, to } = best;
  for (let i = from; i < to; i++) if (Math.abs(h[i] - h[from]) < 18 * DEG) best.from = i;
  for (let i = to; i > best.from; i--) if (Math.abs(h[i] - h[to]) < 18 * DEG) best.to = i;
  return best;
}

// split the path where the turning changes side: each swing is one corner or bend
function swings(h, slack) {
  const pivots = [0];
  let way = 0, far = 0, low = 0, high = 0;
  for (let i = 1; i < h.length; i++) {
    if (!way) {
      if (h[i] < h[low]) low = i;
      if (h[i] > h[high]) high = i;
      if (h[high] - h[low] > slack) {
        way = high > low ? 1 : -1;
        far = way > 0 ? high : low;
        const first = way > 0 ? low : high;
        if (first) pivots[0] = first;
      }
    } else if (way * (h[i] - h[far]) > 0) far = i;
    else if (way * (h[far] - h[i]) > slack) { pivots.push(far); way = -way; far = i; }
  }
  if (way) pivots.push(far);
  return pivots.slice(1).map((to, k) => {
    const from = pivots[k], turn = h[to] - h[from];
    let at = from;
    while (at < to && Math.abs(h[at] - h[from]) < Math.abs(turn) / 2) at++;
    return { from, to, at, turn };
  });
}

// how spread out the points are: 1 is round, 0 is a straight stroke
function roundness(q) {
  const mx = q.reduce((s, p) => s + p.x, 0) / q.length, my = q.reduce((s, p) => s + p.y, 0) / q.length;
  let xx = 0, yy = 0, xy = 0;
  for (const p of q) { xx += (p.x - mx) ** 2; yy += (p.y - my) ** 2; xy += (p.x - mx) * (p.y - my); }
  const mid = (xx + yy) / 2, gap = Math.hypot((xx - yy) / 2, xy);
  return { ratio: Math.sqrt(Math.max(0, mid - gap) / (mid + gap || 1)), radius: Math.sqrt((xx + yy) / q.length) };
}

// longest stretch that keeps roughly one direction, as a share of the whole
function straightest(h) {
  let best = 0;
  for (let i = 0; i < h.length; i++) {
    let low = h[i], high = h[i], j = i;
    for (; j < h.length; j++) {
      low = Math.min(low, h[j]); high = Math.max(high, h[j]);
      if (high - low > 45 * DEG) break;
    }
    best = Math.max(best, j - i);
  }
  return best / (h.length || 1);
}

// a spiral comes round again somewhere else; an overshot circle retraces itself.
// Returns how far the second time round typically is from the first.
function drift(q, h, loop, radius) {
  const gaps = [];
  for (let j = loop.from; j <= loop.to; j++) {
    if (loop.way * (h[j] - h[loop.from]) < TAU) continue;
    let near = Infinity;
    for (let i = loop.from; i < j; i++) {
      if (loop.way * (h[j] - h[i]) > 200 * DEG) near = Math.min(near, dist(q[i], q[j]));
    }
    if (near < Infinity) gaps.push(near / radius);
  }
  gaps.sort((a, b) => a - b);
  return gaps.length ? Math.min(1, gaps[gaps.length >> 1]) : 0;
}

// where the path crosses itself, the part in between is the loop that was meant
function crossedLoop(q, h, loop) {
  let best = null, most = 0;
  for (let i = 1; i < q.length; i++) {
    for (let j = q.length - 1; j > i + 4; j--) {
      const a = q[i-1], b = q[i], c = q[j-1], d = q[j];
      const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
      if (!den) continue;
      const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den;
      const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const turn = Math.abs(h[j-1] - h[i-1]);
      if (turn > 240 * DEG && turn < 450 * DEG && j - i > most) { most = j - i; best = q.slice(i - 1, j + 1); }
    }
  }
  return best && most > (loop.to - loop.from) * 0.6 ? best : null;
}

// two sharp corners, opposite ways, with real strokes either side: a Z
function isZigzag(q, corners, step) {
  const ends = [q[0], ...corners.map((c) => q[c.at]), q[q.length-1]];
  for (let k = 0; k + 1 < corners.length; k++) {
    const sharp = (c) => Math.abs(c.turn) > 68 * DEG && Math.abs(c.turn) < 235 * DEG;
    if (!sharp(corners[k]) || !sharp(corners[k+1])) continue;
    const [a, b, c, d] = ends.slice(k, k + 4);
    const first = dist(a, b), middle = dist(b, c), last = dist(c, d);
    const arc = (corners[k+1].at - corners[k].at) * step;
    if (middle < 14 || middle < arc * 0.72 || first < middle * 0.3 || last < middle * 0.3) continue;
    // the outer strokes of a Z run nearly side by side
    const side = ((b.x - a.x) * (d.x - c.x) + (b.y - a.y) * (d.y - c.y)) / (first * last);
    if (side > 0.45) return true;
  }
  return false;
}

// drop the little hooks a mouse leaves at either end of a line
function unhook(q, corners) {
  const cuts = [0, ...corners.map((c) => c.at), q.length - 1];
  const sizes = cuts.slice(1).map((c, i) => dist(q[cuts[i]], q[c]));
  const long = Math.max(...sizes) * 0.3;
  let a = 0, b = sizes.length - 1;
  while (a < b && sizes[a] < long) a++;
  while (b > a && sizes[b] < long) b--;
  return q.slice(cuts[a], cuts[b+1] + 1);
}

// shape: 'line' | 'circle' | 'zigzag' | 'spiral' | null. core: the points that
// make up that shape, with any aiming tail cut off.
export function recognise(points) {
  const none = { shape: null, core: points };
  if (points.length < 2) return none;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  if (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < 20) return none;
  const { q, step } = prepare(points);
  const h = headings(q);

  // loops: circle and spiral
  const loop = biggestTurn(h);
  if (loop.turn > 228 * DEG) {
    const part = q.slice(loop.from, loop.to + 2);
    const { ratio, radius } = roundness(part);
    const bends = h.slice(loop.from, loop.to + 1);
    const jerks = bends.filter((a, i) => i && Math.abs(a - bends[i-1]) > 40 * DEG).length / bends.length;
    // a loop is smooth and open; scribbles jerk about, hooked lines are mostly straight
    if (ratio > 0.27 && radius > 8 && jerks < 0.035 && straightest(bends) < 0.55) {
      const turns = loop.turn / TAU, crossed = crossedLoop(q, h, loop);
      // weights fitted on the simulated player: more turns and a second pass that
      // misses the first mean spiral; a path that crosses itself means circle
      const spiral = 10 * turns + 3.8 * drift(q, h, loop, radius) - (crossed ? 1.6 : 0) > 17.3;
      return spiral ? { shape: 'spiral', core: part } : { shape: 'circle', core: crossed || part };
    }
  }

  const corners = swings(h, 50 * DEG).filter((s) => Math.abs(s.turn) > 50 * DEG);
  if (isZigzag(q, corners, step)) return { shape: 'zigzag', core: q };

  // a line is mostly one straight stroke; anything else is left alone
  if (loop.turn < 228 * DEG && corners.length <= 3 && straightest(h) > 0.46) return { shape: 'line', core: unhook(q, corners) };
  return none;
}

export const classify = (points) => recognise(points).shape;
