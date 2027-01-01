// sky-paint.js - painting and weather helpers shared by the Sky Realm, Mountain
// Pass and Frozen Glacier themes. No Phaser import (the layout checker runs in Node).
import { bake, roundRect } from './kit.js';

export const TAU = Math.PI * 2;
export const rand = (a, b) => a + Math.random() * (b - a);

// One parallax layer, painted once. paint() draws in the layer's own world
// coordinates. res < 1 bakes a smaller texture (fine for soft, distant art).
export function layer(scene, { x = -480, y = -360, w = 3400, h = 1360, factor = 0, depth = -100, res = 1 }, paint) {
  const key = bake(scene, w * res, h * res, (ctx) => {
    ctx.scale(res, res);
    ctx.translate(-x, -y);
    paint(ctx);
  });
  return scene.add.image(x, y, key).setOrigin(0, 0).setScale(1 / res).setScrollFactor(factor).setDepth(depth);
}

// vertical gradient behind everything, baked as a thin strip and stretched
export function backdrop(scene, stops) {
  const top = -420, height = 1480;
  const key = bake(scene, 4, height / 4, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    for (const [y, colour] of stops) g.addColorStop(Math.max(0, Math.min(1, (y - top) / height)), colour);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  return scene.add.image(-900, top, key).setOrigin(0, 0).setDisplaySize(3100, height).setScrollFactor(0).setDepth(-100);
}

// soft round blob; `rgb` is 'r,g,b'
export function puff(ctx, x, y, r, rgb, alpha, core = 0.35) {
  const g = ctx.createRadialGradient(x, y, r * core, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

export function disc(ctx, x, y, r, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

export function poly(ctx, points, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

// a jagged mountain silhouette from x0 to x1; returns the peak points
export function ridge(ctx, rng, { x0, x1, base, low, high, step, colour, bottom = 1000, snow = null }) {
  const points = [[x0, base]], peaks = [];
  for (let x = x0; x < x1;) {
    const w = step * (0.7 + rng() * 0.7);
    const top = base - (low + rng() * (high - low));
    const mid = x + w * (0.4 + rng() * 0.2);
    points.push([x + w * 0.22, base + (top - base) * (0.4 + rng() * 0.2)], [mid, top], [x + w * 0.76, base + (top - base) * (0.45 + rng() * 0.2)]);
    peaks.push({ x: mid, y: top, left: points.at(-3), right: points.at(-1), w });
    x += w;
    points.push([x, base - rng() * low * 0.35]);
  }
  poly(ctx, [...points, [x1 + step, bottom], [x0, bottom]], colour);
  if (snow) {
    for (const p of peaks) {
      const at = (end, t) => [p.x + (end[0] - p.x) * t, p.y + (end[1] - p.y) * t];
      const l = at(p.left, 0.75), r = at(p.right, 0.7);
      poly(ctx, [[p.x, p.y], r, [p.x + (r[0] - p.x) * 0.4, r[1] - 14], [p.x + 4, r[1] + 6], [p.x - (p.x - l[0]) * 0.45, l[1] - 12], l], snow);
    }
  }
  return peaks;
}

// An irregular faceted rock filling a box, lit from above.
export function facets(ctx, rng, x, y, w, h, { base, light, dark, count = 7 }) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  for (let i = 0; i < count; i++) {
    const cx = x + rng() * w, cy = y + rng() * h, s = 14 + rng() * Math.min(46, w / 3);
    const lit = rng() < 0.45;
    poly(ctx, [[cx - s, cy + rng() * s * 0.4], [cx - s * 0.2, cy - s * 0.55], [cx + s * 0.8, cy - rng() * s * 0.2], [cx + rng() * s * 0.3, cy + s * 0.5]], lit ? light : dark);
  }
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(255,255,255,0.10)');
  g.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

export { roundRect };

// ---------------------------------------------------------------------------
// Telegraphed wind. Warns with chevrons and thin streaks, then blows.
export function gustMachine(world, { first = 7, gap = [6, 9], warn = 1.6, hold = [2.6, 3.6], strength = [140, 200], tint = 0xffffff }) {
  const g = world.scene.add.graphics().setDepth(40);
  const streaks = Array.from({ length: 34 }, () => ({ x: rand(-400, 2800), y: rand(-320, 700), len: rand(50, 150), speed: rand(0.8, 1.35) }));
  let state = 'calm', left = first, dir = 1, power = 0, current = 0, clock = 0;
  return {
    update(dt) {
      clock += dt;
      left -= dt;
      if (left <= 0) {
        if (state === 'calm') {
          state = 'warn';
          left = warn;
          dir = Math.random() < 0.5 ? -1 : 1;
          power = rand(...strength);
          world.signal('gust', { dir, strength: power, warn });
        } else if (state === 'warn') {
          state = 'blow';
          left = rand(...hold);
        } else {
          state = 'calm';
          left = rand(...gap);
        }
      }
      current += ((state === 'blow' ? dir * power : 0) - current) * Math.min(1, dt * 3.5);
      world.wind = Math.abs(current) < 4 ? 0 : current;

      g.clear();
      const force = state === 'warn' ? 0.3 : Math.min(1, Math.abs(current) / Math.max(1, power));
      if (force < 0.03) return;
      const drift = (state === 'warn' ? dir * 320 : current * 6.5);
      for (const s of streaks) {
        s.x += drift * s.speed * dt;
        if (s.x > 2800) s.x -= 3200;
        if (s.x < -400) s.x += 3200;
        g.lineStyle(2, tint, 0.34 * force).lineBetween(s.x, s.y, s.x - dir * s.len * (0.3 + force), s.y);
      }
      // which way it is about to blow: chevrons high in the middle of the screen
      if (state === 'warn') {
        const view = world.scene.cameras.main.worldView;
        const k = 1 / world.scene.cameras.main.zoom;
        const x = view.x + view.width / 2, y = view.y + 150 * k;
        for (let i = -1; i <= 1; i++) {
          const lit = ((clock * 7 - (i + 1) * dir) % 3 + 3) % 3 < 1.2;
          g.lineStyle(9 * k, 0x0b0d18, 0.45).strokePoints([{ x: x + i * 46 * k - dir * 10 * k, y: y - 20 * k }, { x: x + i * 46 * k + dir * 14 * k, y }, { x: x + i * 46 * k - dir * 10 * k, y: y + 20 * k }]);
          g.lineStyle(5 * k, tint, lit ? 0.95 : 0.4).strokePoints([{ x: x + i * 46 * k - dir * 10 * k, y: y - 20 * k }, { x: x + i * 46 * k + dir * 14 * k, y }, { x: x + i * 46 * k - dir * 10 * k, y: y + 20 * k }]);
        }
      }
    }
  };
}

// sparse drifting specks in front of everything (snow, seeds, mist)
export function drifters(scene, { count = 50, size = [1.5, 3.5], colour = 0xffffff, alpha = 0.35, fall = [30, 80], sway = 20 }) {
  const g = scene.add.graphics().setDepth(40);
  const dots = Array.from({ length: count }, () => ({ x: rand(-400, 2800), y: rand(-320, 760), r: rand(...size), fall: rand(...fall), phase: rand(0, TAU) }));
  return (dt, wind, t) => {
    g.clear();
    g.fillStyle(colour, alpha);
    for (const d of dots) {
      d.y += d.fall * dt;
      d.x += (wind * 2.2 + Math.sin(t * 1.3 + d.phase) * sway) * dt;
      if (d.y > 760) { d.y = -320; d.x = rand(-400, 2800); }
      if (d.x > 2800) d.x -= 3200;
      if (d.x < -400) d.x += 3200;
      g.fillRect(d.x, d.y, d.r * (1 + Math.abs(wind) / 90), d.r);
    }
  };
}
