// kit.js - helpers shared by every theme. See docs/ENGINE.md.
import { RES } from '../config.js';

let bakeCount = 0;

// Paint once with the 2D canvas API (gradients, glows, curves) and get a texture key
// back. Baked textures are freed automatically when the match ends.
export function bake(scene, width, height, paint, res = 1) {
  const key = `baked-${++bakeCount}`;
  const texture = scene.textures.createCanvas(key, Math.max(1, Math.ceil(width * res)), Math.max(1, Math.ceil(height * res)));
  texture.getContext().scale(res, res);
  paint(texture.getContext(), width, height);
  texture.refresh();
  scene.events.once('shutdown', () => scene.textures.remove(key));
  return key;
}

// A baked image whose (0,0) is the top-left of the box being painted, with `pad`
// pixels of spare room on every side for things that stick out. It comes back already
// scaled to stay sharp, so don't call setScale on it.
export function bakedImage(scene, x, y, width, height, paint, pad = 0) {
  const key = bake(scene, width + pad * 2, height + pad * 2, (ctx) => {
    ctx.translate(pad, pad);
    paint(ctx, width, height);
  }, RES);
  return scene.add.image(x - pad, y - pad, key).setOrigin(0, 0).setScale(1 / RES);
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

// deterministic noise for textures, so a redraw looks the same
export function seeded(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// The one visual language every arena shares. The engine draws this over each
// theme's own art, so players can always tell at a glance:
//   thick dark outline all round = SOLID (blocks you and spells)
//   bright top lip, dashed underside = JUMP-THROUGH (spells pass)
export function drawFrame(scene, piece, theme) {
  const g = scene.add.graphics();
  const { w, h } = piece;
  const style = theme.frame || {};
  const corner = Math.min(piece.corner ?? style.corner ?? 6, w / 2, h / 2);
  if (piece.type === 'platform') {
    g.fillStyle(style.lip ?? 0xffffff, 0.95).fillRoundedRect(0, 0, w, 5, 2);
    g.lineStyle(2, 0x000000, 0.3).lineBetween(1, 6, w - 1, 6);
    const bottom = Math.min(h, 30);
    g.lineStyle(3, style.lip ?? 0xffffff, 0.4);
    for (let x = 4; x < w - 8; x += 22) g.lineBetween(x, bottom, x + 10, bottom);
  } else {
    g.lineStyle(6, style.outline ?? 0x07080c, 1).strokeRoundedRect(0, 0, w, h, corner);
    g.lineStyle(3, style.shine ?? 0xffffff, 0.55).lineBetween(corner + 2, 4, w - corner - 2, 4);
    if (piece.type === 'breakable') {
      g.lineStyle(3, 0xffb020, 0.95);
      for (let x = w * 0.22; x < w - 10; x += w * 0.28) {
        g.beginPath();
        g.moveTo(x, 3);
        g.lineTo(x + 9, h * 0.4);
        g.lineTo(x - 4, h * 0.62);
        g.lineTo(x + 6, h - 3);
        g.strokePath();
      }
    }
  }
  return g;
}
