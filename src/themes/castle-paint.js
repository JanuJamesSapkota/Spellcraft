// castle-paint.js - baked art for the Castle Keep. Clean shapes and soft
// gradients only (no speckle). No Phaser import.
import { roundRect, seeded } from './kit.js';
import { TAU, puff, disc, poly } from './sky-paint.js';

export const down = (ctx, y1, y2, ...colours) => {
  const g = ctx.createLinearGradient(0, y1, 0, y2);
  colours.forEach((c, i) => g.addColorStop(i / (colours.length - 1), c));
  return g;
};

// ---------- pieces ----------
const GREY = [['#929abc', '#646b92'], ['#848caf', '#596086'], ['#9ea5c3', '#6e759b']];
const OCHRE = [['#e0a964', '#b9793f'], ['#d29757', '#a86a36'], ['#eab877', '#c48a4e']];

export function masonry(ctx, w, h, rng, { course = 24, block = 48, palette = GREY, mortar = '#343a59' } = {}) {
  ctx.save();
  roundRect(ctx, 0, 0, w, h, 4);
  ctx.clip();
  ctx.fillStyle = mortar;
  ctx.fillRect(0, 0, w, h);
  for (let row = 0, y = 0; y < h; row++, y += course) {
    for (let x = -(row % 2) * block * 0.5; x < w;) {
      const bw = block * (0.8 + rng() * 0.4);
      const [hi, lo] = palette[Math.floor(rng() * palette.length)];
      ctx.fillStyle = down(ctx, y, y + course, hi, lo);
      roundRect(ctx, x + 1.5, y + 1.5, bw - 3, course - 3, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(x + 4, y + 3, bw - 8, 2);
      x += bw;
    }
  }
  ctx.restore();
}

export function paintGround(ctx, w, h, rng) {
  masonry(ctx, w, h, rng, { course: 34, block: 74 });
  ctx.fillStyle = down(ctx, 0, h, 'rgba(20,22,48,0)', 'rgba(20,22,48,0.45)');
  ctx.fillRect(0, 0, w, h);
  // flagstones
  ctx.fillStyle = '#343a59';
  ctx.fillRect(0, 0, w, 19);
  for (let x = 0; x < w;) {
    const fw = 56 + rng() * 44;
    ctx.fillStyle = down(ctx, 0, 17, '#dfe3f0', '#9ba3c0');
    roundRect(ctx, x + 1, 1, Math.min(fw, w - x) - 2, 16, 4);
    ctx.fill();
    if (rng() < 0.3) for (let i = 0; i < 4; i++) disc(ctx, x + 8 + i * 6, 18 + rng() * 4, 3 + rng() * 3, '#6fae55');
    x += fw;
  }
}

export function paintCrate(ctx, w, h) {
  ctx.fillStyle = down(ctx, 0, h, '#b8743a', '#6f3f1e');
  ctx.fillRect(0, 0, w, h);
  const b = Math.max(7, w * 0.13);
  ctx.strokeStyle = '#8f5528';
  ctx.lineWidth = b;
  ctx.strokeRect(b / 2, b / 2, w - b, h - b);
  ctx.beginPath();
  ctx.moveTo(b, h - b);
  ctx.lineTo(w - b, b);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,214,150,0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(b, b, w - b * 2, h - b * 2);
  for (const [x, y] of [[0, 0], [w - b, 0], [0, h - b], [w - b, h - b]]) {
    ctx.fillStyle = '#3b4160';
    ctx.fillRect(x, y, b, b);
    disc(ctx, x + b / 2, y + b / 2, 2, '#c3c9de');
  }
}

export function paintBrick(ctx, w, h, rng) {
  masonry(ctx, w, h, rng, { course: 16, block: 34, palette: OCHRE, mortar: '#6d482c' });
}

export function paintGate(ctx, w, h) {
  ctx.fillStyle = '#2c3048';
  ctx.fillRect(0, 0, w, h - 14);
  for (let x = 4; x < w - 4; x += 11) {
    const g = ctx.createLinearGradient(x, 0, x + 7, 0);
    g.addColorStop(0, '#c9cfe2');
    g.addColorStop(1, '#59607e');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 7, h - 14);
    poly(ctx, [[x - 1, h - 15], [x + 8, h - 15], [x + 3.5, h]], g);
  }
  for (let y = 12; y < h - 20; y += 38) {
    ctx.fillStyle = down(ctx, y, y + 11, '#8c93b1', '#484e6c');
    ctx.fillRect(0, y, w, 11);
    for (let x = 7; x < w; x += 11) disc(ctx, x + 0.5, y + 5.5, 2, '#e3e7f5');
  }
}

export function paintPlank(ctx, w, h, rng) {
  ctx.globalAlpha = 0.42;
  for (const [x, s] of [[14, 1], [w - 14, -1]]) {
    poly(ctx, [[x, 14], [x + 34 * s, 14], [x, 44]], '#7a4a22');
    poly(ctx, [[x + 5 * s, 18], [x + 22 * s, 18], [x + 5 * s, 34]], '#ffe6b8');
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = down(ctx, 0, 18, '#ffd58a', '#e09a45', '#a86428');
  roundRect(ctx, 0, 0, w, 18, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(130,70,25,0.6)';
  ctx.lineWidth = 1.5;
  for (let x = 10; x < w - 20; x += 22 + rng() * 26) {
    ctx.beginPath();
    ctx.moveTo(x, 9 + rng() * 5);
    ctx.lineTo(x + 10 + rng() * 14, 9 + rng() * 5);
    ctx.stroke();
  }
  for (let x = 46; x < w - 20; x += 52 + rng() * 14) {
    ctx.fillStyle = '#8a5120';
    ctx.fillRect(x, 4, 2.5, 14);
    disc(ctx, x - 5, 11, 2, '#5b3a22');
    disc(ctx, x + 8, 11, 2, '#5b3a22');
  }
}

export function paintBanner(ctx, w) {
  // the cloth is faint: you fall (and shoot) straight through it
  ctx.globalAlpha = 0.46;
  const x0 = 16, x1 = w - 16, points = [[x0, 10], [x1, 10], [x1, 52]];
  const n = Math.max(3, Math.round((x1 - x0) / 44));
  for (let i = n - 1; i >= 0; i--) points.push([x0 + (x1 - x0) * (i + 0.5) / n, 68], [x0 + (x1 - x0) * i / n, 52]);
  poly(ctx, points, '#8d4fd6');
  ctx.fillStyle = '#ffd766';
  ctx.fillRect(x0, 43, x1 - x0, 5);
  poly(ctx, [[w / 2, 17], [w / 2 + 11, 29], [w / 2, 41], [w / 2 - 11, 29]], '#ffe9a6');
  ctx.globalAlpha = 1;
  ctx.fillStyle = down(ctx, 0, 14, '#fff0ac', '#f2bb3c', '#a86f17');
  roundRect(ctx, 0, 1, w, 13, 6);
  ctx.fill();
  for (const x of [8, w - 8]) {
    disc(ctx, x, 8, 8, '#c58a1e');
    disc(ctx, x - 2, 5, 3, '#fff4bd');
  }
}

export const candleXs = (w) => [12, w * 0.3, w * 0.5, w * 0.7, w - 12];

export function paintChandelier(ctx, w) {
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = '#d9992a';
  ctx.lineWidth = 4;
  for (const [a, b] of [[14, 0.5], [w - 14, 0.5]]) {
    ctx.beginPath();
    ctx.moveTo(a, 10);
    ctx.quadraticCurveTo(a, 42, w * b, 34);
    ctx.stroke();
  }
  for (let x = 26; x < w - 14; x += 24) {
    const y = 22 + Math.sin((x / w) * Math.PI) * 14;
    poly(ctx, [[x, y - 7], [x + 5, y], [x, y + 9], [x - 5, y]], '#bfeaff');
  }
  ctx.globalAlpha = 1;
  for (const x of candleXs(w)) {
    ctx.fillStyle = '#fff6df';
    ctx.fillRect(x - 3, -11, 6, 12);
  }
  ctx.fillStyle = down(ctx, 0, 13, '#fff1a8', '#f4b93a', '#9c6512');
  roundRect(ctx, 0, 0, w, 13, 6);
  ctx.fill();
  for (let x = 14; x < w - 6; x += 20) disc(ctx, x, 7.5, 2.6, '#8f57d9');
}

export function paintCannon(ctx) {
  ctx.fillStyle = down(ctx, 26, 50, '#b8743a', '#6f3f1e');
  roundRect(ctx, 4, 26, 42, 18, 5);
  ctx.fill();
  ctx.fillStyle = down(ctx, 2, 34, '#8f97b8', '#363c58', '#1d2136');
  roundRect(ctx, 0, 4, 62, 30, 13);
  ctx.fill();
  ctx.fillStyle = '#555c7c';
  roundRect(ctx, 54, 1, 12, 36, 4);
  ctx.fill();
  disc(ctx, 24, 44, 13, '#5c3418');
  disc(ctx, 24, 44, 5, '#c3c9de');
}

export function paintAxe(ctx, r) {
  const c = r + 4;
  for (const s of [-1, 1]) {
    const g = ctx.createLinearGradient(c, 0, c + s * r, 0);
    g.addColorStop(0, '#59607e');
    g.addColorStop(0.7, '#aeb6d2');
    g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#1c1f36';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(c, c - 10);
    ctx.quadraticCurveTo(c + s * r * 0.6, c - r * 0.25, c + s * r * 0.72, c - r * 0.8);
    ctx.quadraticCurveTo(c + s * r * 1.25, c, c + s * r * 0.72, c + r * 0.8);
    ctx.quadraticCurveTo(c + s * r * 0.6, c + r * 0.25, c, c + 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  disc(ctx, c, c, 12, '#c88a22');
  disc(ctx, c - 3, c - 3, 4, '#fff0ac');
}

// ---------- scenery ----------
export function tower(ctx, x, base, w, h, { light, shade, roof, roofShade, glass }) {
  const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  g.addColorStop(0, light);
  g.addColorStop(1, shade);
  ctx.fillStyle = g;
  ctx.fillRect(x - w / 2, base - h, w, h);
  ctx.fillRect(x - w * 0.6, base - h - w * 0.18, w * 1.2, w * 0.18);
  for (let i = 0; i < 4; i++) ctx.fillRect(x - w * 0.6 + i * w * 0.34, base - h - w * 0.34, w * 0.18, w * 0.18);
  const top = base - h - w * 0.34;
  poly(ctx, [[x - w * 0.52, top], [x, top - w * 1.15], [x, top]], roof);
  poly(ctx, [[x, top], [x, top - w * 1.15], [x + w * 0.52, top]], roofShade);
  ctx.fillStyle = glass;
  for (let y = base - h + w * 0.35; y < base - w * 0.8; y += w * 1.1) {
    roundRect(ctx, x - w * 0.09, y, w * 0.18, w * 0.36, w * 0.09);
    ctx.fill();
  }
}

export const FAR = { light: '#d9d4f2', shade: '#b4aede', roof: '#f0a895', roofShade: '#d68a86', glass: '#8f8ac4' };
const NEAR = { light: '#f6e6c8', shade: '#d2b78f', roof: '#a492d4', roofShade: '#8774b8', glass: '#a98f72' };

export function hills(ctx, rng, y, amp, colour, x0 = -500, x1 = 2900) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x0, 1000);
  ctx.lineTo(x0, y);
  for (let x = x0; x < x1; x += 260) ctx.quadraticCurveTo(x + 130, y - amp * (0.3 + rng()), x + 260, y + (rng() - 0.5) * amp * 0.5);
  ctx.lineTo(x1, 1000);
  ctx.fill();
}

export function farCastle(ctx, rng, cx, base) {
  ctx.fillStyle = FAR.shade;
  ctx.fillRect(cx - 190, base - 110, 380, 160);
  for (let x = cx - 190; x < cx + 180; x += 34) ctx.fillRect(x, base - 128, 20, 20);
  for (const [dx, w, h] of [[-190, 66, 200], [-92, 46, 260], [8, 92, 300], [112, 48, 230], [196, 62, 180]]) {
    tower(ctx, cx + dx, base + 40, w, h + rng() * 30, FAR);
  }
}

export const ARCH_STEP = 330;

// the courtyard wall: pale, warm and quiet, so the fight reads in front of it
export function curtainWall(ctx, rng, offset) {
  const top = 392;
  ctx.fillStyle = down(ctx, top, 720, '#f7e8ca', '#d9bf96');
  ctx.fillRect(-500, top, 3400, 400);
  for (let x = -500; x < 2900; x += 56) ctx.fillRect(x, top - 26, 32, 28);
  ctx.fillStyle = '#c9ad84';
  ctx.fillRect(-500, top + 14, 3400, 9);
  ctx.strokeStyle = 'rgba(160,126,90,0.22)';
  ctx.lineWidth = 2;
  for (let row = 0, y = top + 48; y < 720; row++, y += 30) {
    for (let x = -500 + (row % 2) * 40 + rng() * 30; x < 2900; x += 90 + rng() * 120) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 40 + rng() * 30, y);
      ctx.stroke();
    }
  }
  for (let x = -400 + offset; x < 2900; x += ARCH_STEP) {
    const arch = (r) => {
      ctx.beginPath();
      ctx.moveTo(x - r, 760);
      ctx.lineTo(x - r, 520);
      ctx.arc(x, 520, r, Math.PI, TAU);
      ctx.lineTo(x + r, 760);
      ctx.fill();
    };
    ctx.fillStyle = '#c5a77e';
    arch(74);
    ctx.fillStyle = down(ctx, 460, 720, '#a9d8f6', '#d6ecf2', '#c9d8b8');
    arch(58);
    // a glimpse of garden through the arch
    ctx.fillStyle = '#b4d59e';
    for (let i = 0; i < 5; i++) disc(ctx, x - 40 + i * 20, 650 + rng() * 20, 22 + rng() * 10, '#b4d59e');
    // banner between arches
    const bx = x + ARCH_STEP / 2, colour = rng() < 0.5 ? '#6fb5a6' : '#b18acb';
    poly(ctx, [[bx - 30, top + 30], [bx + 30, top + 30], [bx + 30, top + 150], [bx, top + 128], [bx - 30, top + 150]], colour);
    ctx.fillStyle = '#f6dc8c';
    ctx.fillRect(bx - 36, top + 26, 72, 7);
    disc(ctx, bx, top + 76, 13, '#f6dc8c');
    disc(ctx, bx, top + 76, 7, colour);
  }
  for (const x of [-180, 760, 1700, 2620]) tower(ctx, x + rng() * 120, 760, 112, 500 + rng() * 60, NEAR);
}

export function drawPreview(ctx, w, h) {
  const rng = seeded(4);
  ctx.fillStyle = down(ctx, 0, h, '#4aa3f6', '#bfe4ff', '#ffedc8');
  ctx.fillRect(0, 0, w, h);
  puff(ctx, w * 0.82, h * 0.18, h * 0.5, '255,244,200', 0.9, 0.2);
  ctx.save();
  ctx.translate(w * 0.28, h * 0.88);
  ctx.scale(0.24, 0.24);
  farCastle(ctx, rng, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(0, -h * 0.12);
  ctx.scale(0.22, 0.22);
  curtainWall(ctx, seeded(8), 120);
  ctx.restore();
  // floor, plank, block
  const at = (x, y, paint) => { ctx.save(); ctx.translate(x, y); paint(); ctx.restore(); };
  at(0, h * 0.8, () => { ctx.scale(0.5, 0.5); paintGround(ctx, w * 2, h * 0.4, seeded(2)); });
  at(w * 0.07, h * 0.5, () => paintPlank(ctx, 66, 20, seeded(3)));
  at(w * 0.55, h * 0.57, () => { ctx.scale(0.5, 0.5); paintCrate(ctx, 44, 44); });
  at(w * 0.72, h * 0.41, () => { ctx.scale(0.55, 0.55); paintChandelier(ctx, 110); });
  ctx.strokeStyle = '#4a506e';
  ctx.lineWidth = 2;
  for (const [x1, y1, x2, y2] of [[0.83, 0, 0.83, 0.41], [0.5, -0.05, 0.43, 0.3]]) {
    ctx.beginPath();
    ctx.moveTo(w * x1, h * y1);
    ctx.lineTo(w * x2, h * y2);
    ctx.stroke();
  }
  at(w * 0.43 - 20, h * 0.32 - 20, () => { ctx.scale(0.6, 0.6); paintAxe(ctx, 30); });
  for (const [colour, s] of [['#ff4d1a', 1], ['#ff9a1f', 0.68], ['#ffe56b', 0.38]]) {
    const cx = w * 0.3, base = h * 0.81;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(cx - 13 * s, base);
    ctx.quadraticCurveTo(cx - 18 * s, base - 24 * s, cx + 2, base - 46 * s);
    ctx.quadraticCurveTo(cx + 2, base - 26 * s, cx + 16 * s, base - 22 * s);
    ctx.quadraticCurveTo(cx + 18 * s, base - 8 * s, cx + 13 * s, base);
    ctx.fill();
  }
}
