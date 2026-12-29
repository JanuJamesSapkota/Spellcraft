// _base.js - a plain arena. Unfinished themes borrow it; it is also the
// smallest possible example of the theme contract (docs/ENGINE.md).
import { VIEW_W, VIEW_H } from '../config.js';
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
    scene.add.rectangle(VIEW_W / 2, VIEW_H / 2, 4200, 2400, 0x8b919c).setScrollFactor(0).setDepth(-100);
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
