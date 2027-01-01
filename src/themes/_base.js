// _base.js - a plain arena. Unfinished themes borrow it; it is also the
// smallest possible example of the theme contract (docs/ENGINE.md).
import { VIEW_W, VIEW_H, ARENA_W, FLOOR_Y } from '../config.js';
import { buildLayout } from '../world/layout.js';
import { bakedImage, roundRect } from './kit.js';

export default {
  id: 'base',
  name: 'Plain',
  tagline: 'A bare room.',
  colors: { sky: '#c9ccd1', accent: '#555555' },
  music: { tempo: 140, root: 110, scale: 'minor' },
  ambient: null,
  generate: (random) => buildLayout(random, { saws: [1, 2], spikeChance: 0.45 }),
  createBackground(scene) {
    scene.add.rectangle(VIEW_W / 2, VIEW_H / 2, 4200, 2400, 0x8fd3ff).setScrollFactor(0).setDepth(-100);
    // soft hills so it isn't one flat colour
    for (const [colour, depth, sway, base] of [[0xb9e6c9, -99, 0.15, 640], [0x86cfa0, -98, 0.35, 700]]) {
      const hills = scene.add.graphics().setScrollFactor(sway).setDepth(depth).fillStyle(colour, 1);
      for (let x = -600; x < 3200; x += 420) hills.fillEllipse(x + (base % 300), base + 60, 620, 340);
      hills.fillRect(-900, base + 60, 4600, 900);
    }
    // dark earth under the floor, so the spell bar stays readable
    scene.add.rectangle(ARENA_W / 2, FLOOR_Y + 620, ARENA_W + 2400, 1200, 0x2b3350).setDepth(-90);
    return { update() {} };
  },
  skinPiece(scene, piece) {
    return bakedImage(scene, 0, 0, piece.w, piece.h, (ctx, w, h) => {
      ctx.fillStyle = piece.type === 'platform' ? 'rgba(38,166,154,0.85)' : '#24272e';
      roundRect(ctx, 0, 0, w, piece.type === 'platform' ? Math.min(h, 18) : h, 6);
      ctx.fill();
    });
  },
  drawPreview(ctx, w, h) {
    ctx.fillStyle = this.colors.sky;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = this.colors.accent;
    ctx.fillRect(0, h * 0.82, w, h * 0.18);
  }
};
