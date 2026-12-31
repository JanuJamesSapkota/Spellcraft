// old.js - the first classifier, kept only so test.mjs can compare against it

// space the points evenly, so drawing speed doesn't matter
function resample(p, n) {
  const d = [0];
  for (let i = 1; i < p.length; i++) d.push(d[i-1] + Math.hypot(p[i].x - p[i-1].x, p[i].y - p[i-1].y));
  const len = d[d.length-1], out = [];
  let j = 1;
  for (let i = 0; i < n; i++) {
    const t = len * i / (n - 1);
    while (j < p.length - 1 && d[j] < t) j++;
    const f = (t - d[j-1]) / ((d[j] - d[j-1]) || 1);
    out.push({ x: p[j-1].x + (p[j].x - p[j-1].x) * f, y: p[j-1].y + (p[j].y - p[j-1].y) * f });
  }
  return { out, len };
}

// how sharply the path turns at point b
function angle(a, b, c) {
  let t = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
  while (t > Math.PI) t -= 2 * Math.PI;
  while (t < -Math.PI) t += 2 * Math.PI;
  return t;
}

export function classify(p) {
  if (p.length < 2) return null;
  const { out: q, len } = resample(p, 96);
  const xs = q.map(a => a.x), ys = q.map(a => a.y);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const size = Math.max(w, h);
  if (size < 20) return null;
  const endGap = Math.hypot(q[95].x - q[0].x, q[95].y - q[0].y);

  let turning = 0;
  for (let i = 6; i < 96; i += 3) turning += angle(q[i-6], q[i-3], q[i]);
  let corners = 0, lastCorner = -99;
  for (let i = 4; i < 92; i++) {
    if (Math.abs(angle(q[i-4], q[i], q[i+4])) > 0.8 && i - lastCorner > 5) { corners++; lastCorner = i; }
  }

  // spiral: lots of turning, or about one turn where one end is much nearer the middle
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const radius = part => part.reduce((s, c) => s + Math.hypot(c.x - cx, c.y - cy), 0) / part.length;
  const r0 = radius(q.slice(0, 8)), r1 = radius(q.slice(-8));
  const shrink = Math.min(r0, r1) / Math.max(r0, r1, 1);
  if (Math.abs(turning) > 2.8 * Math.PI || (Math.abs(turning) > 1.6 * Math.PI && shrink < 0.6)) return 'spiral';

  if (Math.abs(turning) > 1.3 * Math.PI && endGap < size * 0.65 && Math.min(w, h) / size > 0.45) return 'circle';
  if (corners >= 2) return 'zigzag';

  const a = q[0], b = q[95];
  const off = Math.max(...q.map(c => Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / (endGap || 1)));
  if (endGap / len > 0.85 && off < endGap * 0.15) return 'line';
  return null;
}