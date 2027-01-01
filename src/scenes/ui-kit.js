// ui-kit.js - the look and the small parts shared by the menu and the HUD.
import { sfx } from '../fx/sfx.js';

import { RES } from '../config.js';

export const DISPLAY = "Impact, Haettenschweiler, Anton, 'Arial Black', sans-serif";
export const BODY = "'Trebuchet MS', 'Segoe UI', Arial, sans-serif";
export const INK = 0x0b0910;
export const COL = {
  yellow: 0xffd23f, red: 0xff4b3e, blue: 0x2f8cff, white: 0xffffff,
  panel: 0x17131f, card: 0x241e32, grey: 0x4a4260, off: 0x2e293b
};

export const css = (colour, fallback = '#ffffff') => {
  if (typeof colour === 'number') return `#${colour.toString(16).padStart(6, '0')}`;
  return typeof colour === 'string' && colour ? colour : fallback;
};

export function label(scene, x, y, text, size, options = {}) {
  const { colour = '#ffffff', font = DISPLAY, stroke = 0, originX = 0.5, originY = 0.5, wrap, lines, align = 'left', spacing } = options;
  const style = { fontFamily: font, fontSize: `${size}px`, color: colour, align };
  if (wrap) style.wordWrap = { width: wrap };
  if (lines) style.maxLines = lines;
  const t = scene.add.text(x, y, text, style).setOrigin(originX, originY);
  if (stroke) t.setStroke('#0b0910', stroke);
  if (spacing) t.setLetterSpacing(spacing);
  return t;
}

// shrink a line of text until it fits
export const fit = (text, width) => {
  if (text.width > width) text.setScale(width / text.width);
  return text;
};

// a slanted block: the shape everything clickable is made of
export function slab(g, x, y, w, h, skew, fill, { alpha = 1, outline = INK, line = 4 } = {}) {
  const points = [{ x: x + skew, y }, { x: x + w + skew, y }, { x: x + w - skew, y: y + h }, { x: x - skew, y: y + h }];
  g.fillStyle(fill, alpha).fillPoints(points, true);
  if (line) g.lineStyle(line, outline, 1).strokePoints(points, true, true);
}

// options: fill, colour, size, skew, soon, sound, onClick, intercept(pointer) -> true to swallow
export function button(scene, x, y, w, h, text, options = {}) {
  const { fill = COL.grey, colour = '#ffffff', size = 28, skew = 8, soon = false, sound = 'ui-click', onClick, intercept } = options;
  const box = scene.add.container(x, y);
  const g = scene.add.graphics();
  const t = fit(label(scene, 0, 0, text, size, { colour: soon ? '#8f87a3' : colour }), w - 24);
  const zone = scene.add.zone(0, 0, w + skew, h).setInteractive({ useHandCursor: true });
  box.add([g, t]);
  if (soon) {
    const tag = scene.add.graphics();
    slab(tag, w / 2 - 44, -h / 2 - 10, 46, 18, 4, COL.red, { line: 3 });
    box.add([tag, label(scene, w / 2 - 21, -h / 2 - 1, 'SOON', 12, { spacing: 1 })]);
  }
  box.add(zone);
  let hover = false, selected = false, armed = false;
  const paint = () => {
    g.clear();
    slab(g, -w / 2 + 4, -h / 2 + 6, w, h, skew, INK, { line: 0, alpha: 0.65 });
    const face = soon ? COL.off : selected ? COL.yellow : fill;
    slab(g, -w / 2, -h / 2, w, h, skew, face, { outline: hover || selected ? COL.white : INK });
    if (hover && !soon) slab(g, -w / 2, -h / 2, w, h, skew, COL.white, { alpha: 0.18, line: 0 });
    if (!soon) t.setColor(selected ? '#14101c' : colour);
  };
  zone.on('pointerover', () => { hover = true; sfx.play('ui-hover'); box.setScale(soon ? 1 : 1.04); paint(); });
  zone.on('pointerout', () => { hover = false; armed = false; box.setScale(1); paint(); });
  zone.on('pointerdown', () => { armed = true; box.setScale(0.96); });
  zone.on('pointerup', (pointer) => {
    if (intercept?.(pointer) || !armed) return;
    armed = false;
    box.setScale(1.04);
    sfx.play(sound);
    onClick?.(pointer);
  });
  paint();
  box.select = (value) => { selected = value; paint(); return box; };
  return box;
}

// a picture of the shape to draw, with a dot where to start and an arrow where to end
export function gesture(g, kind, cx, cy, size, colour = COL.white, width = 4) {
  let shape = [];
  if (kind === 'line') shape = [[-0.48, 0.36], [0.48, -0.36]];
  else if (kind === 'zigzag') shape = [[-0.5, 0.36], [-0.18, -0.4], [0.14, 0.36], [0.46, -0.4]];
  else if (kind === 'circle') {
    for (let i = 0; i <= 26; i++) {
      const a = -Math.PI / 2 + (i / 26) * Math.PI * 1.8;
      shape.push([Math.cos(a) * 0.45, Math.sin(a) * 0.45]);
    }
  } else {
    for (let i = 0; i <= 44; i++) {
      const k = i / 44, a = k * Math.PI * 4.4, r = 0.05 + 0.46 * k;
      shape.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  }
  const points = shape.map(([x, y]) => ({ x: cx + x * size, y: cy + y * size }));
  const end = points[points.length - 1], before = points[points.length - 2];
  const angle = Math.atan2(end.y - before.y, end.x - before.x);
  const wing = (turn) => ({ x: end.x - Math.cos(angle + turn) * width * 2.4, y: end.y - Math.sin(angle + turn) * width * 2.4 });
  for (const [w, c] of [[width + 3, INK], [width, colour]]) {
    g.lineStyle(w, c, 1).strokePoints(points);
    g.strokePoints([wing(0.6), end, wing(-0.6)]);
  }
  g.fillStyle(colour, 1).fillCircle(points[0].x, points[0].y, width);
}

// the one visual rule, drawn small: the same cues as drawFrame in themes/kit.js
export function platformKey(scene, x, y) {
  const box = scene.add.container(x, y);
  const g = scene.add.graphics();
  slab(g, -270, -24, 540, 48, 8, 0x56607d, { alpha: 0.94, line: 3 });
  g.fillStyle(0x2a2533, 1).fillRoundedRect(-250, -13, 62, 26, 5);
  g.lineStyle(5, 0x07080c, 1).strokeRoundedRect(-250, -13, 62, 26, 5);
  g.lineStyle(2, COL.white, 0.6).lineBetween(-243, -9, -195, -9);
  g.fillStyle(COL.white, 0.22).fillRect(14, -10, 62, 18);
  g.fillStyle(COL.white, 1).fillRect(14, -11, 62, 5);
  g.lineStyle(3, COL.white, 0.75);
  for (let dx = 18; dx < 70; dx += 18) g.lineBetween(dx, 10, dx + 9, 10);
  box.add([g,
    label(scene, -176, 0, 'SOLID: stops spells', 18, { originX: 0 }),
    label(scene, 88, 0, 'DASHED: jump through', 18, { originX: 0 })]);
  return box;
}

// -- remembered choices ------------------------------------------------------
const KEY = 'spellcraft.menu';
let memory = {};
export function loadPrefs() {
  try { memory = { ...memory, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* private window */ }
  return memory;
}
export function savePrefs(patch) {
  memory = { ...loadPrefs(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* keep it in memory only */ }
}

// -- mute --------------------------------------------------------------------
// The Arena also toggles mute (M), so note the answer whoever asks.
let muted = false;
try {
  const toggle = sfx.toggleMute.bind(sfx);
  sfx.toggleMute = () => (muted = Boolean(toggle()));
} catch { /* sfx is read-only: the label follows sfx.muted if there is one */ }
export const isMuted = () => (typeof sfx.muted === 'boolean' ? sfx.muted : muted);

// -- themes, read defensively ------------------------------------------------
export function themeInfo(theme) {
  return {
    id: String(theme?.id ?? 'arena'),
    name: String(theme?.name || theme?.id || 'Arena').toUpperCase(),
    tagline: typeof theme?.tagline === 'string' ? theme.tagline : '',
    features: Array.isArray(theme?.features) ? theme.features.slice(0, 4).map(String) : [],
    sky: css(theme?.colors?.sky, '#3a3f55'),
    accent: css(theme?.colors?.accent, '#ffd23f')
  };
}

function plainPreview(ctx, w, h, info) {
  ctx.fillStyle = info.sky;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = info.accent;
  ctx.fillRect(0, h * 0.8, w, h * 0.2);
}

// a texture of the theme's own thumbnail, painted once
export function previewKey(scene, theme, w, h) {
  const info = themeInfo(theme);
  const key = `ui-preview-${info.id}-${w}x${h}`;
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, w * RES, h * RES);
  const ctx = texture.getContext();
  ctx.scale(RES, RES);
  plainPreview(ctx, w, h, info);
  ctx.save();
  try {
    theme.drawPreview?.(ctx, w, h);
    ctx.restore();
  } catch (error) {
    console.warn(`preview for ${info.id} failed`, error);
    ctx.restore();
    plainPreview(ctx, w, h, info);
  }
  texture.refresh();
  return key;
}
