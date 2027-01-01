// ui-picker.js - the big popup: difficulty (or training notes) and the arena grid.
import { VIEW_W, VIEW_H, RES } from '../config.js';
import { THEMES, themeById } from '../themes/index.js';
import { sfx } from '../fx/sfx.js';
import { BODY, COL, INK, button, fit, label, loadPrefs, previewKey, savePrefs, slab, themeInfo } from './ui-kit.js';

const TW = 288, TH = 192, GAP_X = 14, GAP_Y = 10, GRID_X = 344, GRID_Y = 94;
const THUMB_W = 276, THUMB_H = 96;
const LEVELS = [['easy', 'EASY', false], ['normal', 'NORMAL', true], ['hard', 'HARD', true], ['inhuman', 'INHUMAN', false]];

// a strip of every arena, with a question mark over it
function randomKey(scene) {
  const key = 'ui-preview-random';
  if (scene.textures.exists(key)) return key;
  const sources = THEMES.map((t) => scene.textures.get(previewKey(scene, t, THUMB_W, THUMB_H)).getSourceImage());
  const texture = scene.textures.createCanvas(key, THUMB_W * RES, THUMB_H * RES);
  const ctx = texture.getContext();
  ctx.scale(RES, RES);
  const step = THUMB_W / sources.length;
  sources.forEach((image, i) => ctx.drawImage(image, i * step * RES, 0, (step + 1) * RES, THUMB_H * RES, i * step, 0, step + 1, THUMB_H));
  ctx.fillStyle = 'rgba(11,9,16,0.45)';
  ctx.fillRect(0, 0, THUMB_W, THUMB_H);
  ctx.font = "80px Impact, Anton, 'Arial Black', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#0b0910';
  ctx.strokeText('?', THUMB_W / 2, THUMB_H / 2);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('?', THUMB_W / 2, THUMB_H / 2);
  texture.refresh();
  return key;
}

// options: testing, onStart({ difficulty, theme }), onClose(), onSoon(text)
export function createPicker(scene, { testing, onStart, onClose, onSoon }) {
  const prefs = loadPrefs();
  const slot = testing ? 'testTheme' : 'theme';
  let chosen = themeById(prefs[slot]) ? prefs[slot] : 'random';
  let difficulty = prefs.difficulty === 'hard' ? 'hard' : 'normal';
  let started = false;

  const root = scene.add.container(0, 0).setDepth(100);
  const shade = scene.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, INK, 0.55).setInteractive();
  const back = scene.add.graphics();
  back.fillStyle(COL.panel, 0.98).fillRoundedRect(22, 14, 1236, 692, 16);
  back.lineStyle(6, INK, 1).strokeRoundedRect(22, 14, 1236, 692, 16);
  slab(back, 40, 26, testing ? 300 : 150, 52, 12, testing ? COL.blue : COL.red);
  root.add([shade, back, label(scene, testing ? 190 : 115, 52, testing ? 'DUMMY TESTING' : 'PLAY', 38, { stroke: 6 })]);
  root.add(button(scene, 1220, 52, 46, 44, '✕', { fill: COL.red, size: 26, sound: 'ui-back', onClick: onClose }));

  if (!testing) {
    root.add(button(scene, 444, 52, 170, 40, 'PLAY VS AI', { size: 22 }).select(true));
    root.add(button(scene, 640, 52, 180, 40, 'PLAY ONLINE', {
      size: 22, soon: true, onClick: () => onSoon('ONLINE PLAY IS COMING SOON: ARENAS WILL BE RANDOM')
    }));
  }

  // left column
  const levels = {};
  if (testing) {
    root.add(label(scene, 182, 118, 'TRAIN ANYWHERE', 26, { colour: '#ffd23f' }));
    root.add(label(scene, 182, 146, 'Three dummies, no timer, no AI.\nPick any arena and practise\nyour spells and movement.', 14,
      { font: BODY, colour: '#cfc8de', originY: 0, align: 'center' }));
  } else {
    root.add(label(scene, 182, 106, 'DIFFICULTY', 24, { colour: '#ffd23f', spacing: 2 }));
    LEVELS.forEach(([id, text, playable], i) => {
      levels[id] = button(scene, 182, 150 + i * 58, 240, 44, text, {
        size: 26, soon: !playable,
        onClick: () => {
          if (!playable) { onSoon(`${text} AI IS COMING SOON`); return; }
          difficulty = id;
          savePrefs({ difficulty });
          refresh();
        }
      });
      root.add(levels[id]);
    });
  }
  const chosenName = label(scene, 182, 440, '', 34, { stroke: 6 });
  const chosenFeatures = label(scene, 182, 466, '', 15, { font: BODY, colour: '#cfc8de', originY: 0, align: 'center', wrap: 270 });
  root.add([label(scene, 182, 406, 'ARENA', 18, { colour: '#8f87a3', spacing: 4 }), chosenName, chosenFeatures,
    label(scene, 182, 588, 'A new layout every match', 13, { font: BODY, colour: '#8f87a3' })]);

  const start = () => {
    if (started) return;
    started = true;
    savePrefs({ [slot]: chosen, difficulty });
    onStart({ difficulty, theme: chosen });
  };
  root.add(button(scene, 182, 646, 248, 76, testing ? 'START TESTING' : 'FIGHT!', {
    fill: COL.red, size: testing ? 32 : 50, skew: 12, onClick: start
  }));

  // the arena grid
  const entries = [...THEMES.map((theme) => ({ ...themeInfo(theme), theme })), {
    id: 'random', name: 'RANDOM', tagline: 'Any theme, any layout. Surprise me.', features: ['All eight arenas'], accent: '#ffd23f'
  }];
  const tiles = {};
  entries.forEach((entry, i) => {
    const tile = scene.add.container(GRID_X + (i % 3) * (TW + GAP_X) + TW / 2, GRID_Y + Math.floor(i / 3) * (TH + GAP_Y) + TH / 2);
    const g = scene.add.graphics(), top = scene.add.graphics();
    const key = entry.theme ? previewKey(scene, entry.theme, THUMB_W, THUMB_H) : randomKey(scene);
    const thumb = scene.add.image(0, -TH / 2 + 6 + THUMB_H / 2, key).setScale(1 / RES);
    const name = fit(label(scene, -TW / 2 + 10, 20, entry.name, 24, { originX: 0 }), TW - 20);
    const tagline = label(scene, -TW / 2 + 10, 35, entry.tagline, 12, { font: BODY, colour: '#cfc8de', originX: 0, originY: 0, wrap: TW - 20, lines: 2 });
    const features = fit(label(scene, -TW / 2 + 10, TH / 2 - 13, entry.features.join('  •  '), 12,
      { font: BODY, colour: entry.accent, originX: 0 }), TW - 20);
    const zone = scene.add.zone(0, 0, TW, TH).setInteractive({ useHandCursor: true });
    tile.add([g, thumb, name, tagline, features, top, zone]);
    let hover = false;
    const paint = () => {
      const on = chosen === entry.id;
      g.clear();
      g.fillStyle(hover ? 0x372e4c : COL.card, 1).fillRoundedRect(-TW / 2, -TH / 2, TW, TH, 9);
      top.clear();
      top.lineStyle(3, INK, 1).strokeRect(-THUMB_W / 2, -TH / 2 + 6, THUMB_W, THUMB_H);
      top.lineStyle(on ? 6 : 3, on ? COL.yellow : hover ? COL.white : INK, 1).strokeRoundedRect(-TW / 2, -TH / 2, TW, TH, 9);
      if (on) {
        // the tick
        const x = TW / 2 - 22, y = -TH / 2 + 22;
        top.fillStyle(COL.yellow, 1).fillCircle(x, y, 17);
        top.lineStyle(3, INK, 1).strokeCircle(x, y, 17);
        top.lineStyle(5, INK, 1).strokePoints([{ x: x - 8, y }, { x: x - 2, y: y + 7 }, { x: x + 9, y: y - 7 }]);
      }
    };
    zone.on('pointerover', () => { hover = true; sfx.play('ui-hover'); paint(); });
    zone.on('pointerout', () => { hover = false; paint(); });
    zone.on('pointerdown', () => {
      chosen = entry.id;
      sfx.play('ui-click');
      savePrefs({ [slot]: chosen });
      refresh();
    });
    tiles[entry.id] = paint;
    root.add(tile);
  });

  function refresh() {
    for (const [id, level] of Object.entries(levels)) level.select(id === difficulty);
    for (const paint of Object.values(tiles)) paint();
    const entry = entries.find((e) => e.id === chosen);
    chosenName.setScale(1).setText(entry.name).setColor(entry.accent);
    fit(chosenName, 270);
    chosenFeatures.setText(entry.features.join('\n') || entry.tagline);
  }
  refresh();

  return { start, destroy: () => root.destroy(true) };
}
