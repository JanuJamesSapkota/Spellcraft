// Hud.js - screen-space overlay above the Arena (never zooms or shakes).
// The middle of the screen stays clear while the fight is on.
import Phaser from 'phaser';
import { VIEW_W, VIEW_H, MAX_HP } from '../config.js';
import { createStrokeTrail } from '../fx/vfx.js';
import { THEMES } from '../themes/index.js';
import { BODY, COL, INK, button, css, fit, gesture, isMuted, label, platformKey, slab, themeInfo } from './ui-kit.js';

const BAR_W = 420;
const GUIDE = [
  { shape: 'line', name: 'BOLT', note: 'across a shot: REPEL', colour: 0x8fd8ff },
  { shape: 'circle', name: 'FIREBALL', note: 'around you: AEGIS', colour: 0xff8a2a },
  { shape: 'zigzag', name: 'LIGHTNING', note: 'instant strike', colour: 0xffd23f },
  { shape: 'spiral', name: 'BLACK HOLE', note: '1s cast, pulls them in', colour: 0xb79bff }
];

// a big bar whose pale trail shows what was just lost
function healthBar(scene, x, name, colour, mirrored) {
  const g = scene.add.graphics();
  label(scene, mirrored ? x + BAR_W : x, 22, name, 28, { originX: mirrored ? 1 : 0, stroke: 7, colour: css(colour) });
  const value = label(scene, mirrored ? x : x + BAR_W, 22, String(MAX_HP), 26, { originX: mirrored ? 0 : 1, stroke: 7 });
  let last = MAX_HP, ghost = MAX_HP, wait = 0, shake = 0, clock = 0;
  return {
    update(hp, dt) {
      clock += dt;
      if (hp < last) { wait = 0.55; shake = 0.3; }
      if (hp >= ghost) ghost = hp; // respawned
      last = hp;
      if (wait > 0) wait -= dt;
      else ghost = Math.max(hp, ghost - 55 * dt);
      shake = Math.max(0, shake - dt);
      const left = x + Math.sin(shake * 90) * shake * 24;
      const part = (amount, fill) => {
        if (amount <= 0) return;
        const w = BAR_W * Math.min(1, amount / MAX_HP);
        slab(g, mirrored ? left + BAR_W - w : left, 42, w, 24, 9, fill, { line: 0 });
      };
      g.clear();
      slab(g, left + 4, 47, BAR_W, 24, 9, INK, { line: 0, alpha: 0.5 });
      slab(g, left, 42, BAR_W, 24, 9, 0x2b2538, { line: 0 });
      part(ghost, 0xfff0b8);
      part(hp, hp <= 30 && Math.sin(clock * 12) > 0 ? COL.white : colour);
      g.fillStyle(COL.white, 0.2).fillRect(left + 10, 45, BAR_W - 20, 5);
      slab(g, left, 42, BAR_W, 24, 9, INK, { alpha: 0, line: 5 });
      value.setText(String(Math.ceil(hp)));
    }
  };
}

export default class Hud extends Phaser.Scene {
  constructor() { super('Hud'); }

  create({ arena }) {
    // Phaser reuses the Scene instance on every rematch
    this.arena = arena;
    this.ended = false;
    this.leaving = false;
    this.toastBox = null;
    this.countText = null;
    this.stats = { total: 0, combo: 0, comboDamage: 0, last: 0, at: -Infinity };
    const testing = arena.mode === 'testing';
    const info = themeInfo(arena.theme);
    const aiName = `${String(arena.difficulty).toUpperCase()} AI`;

    this.playerBar = healthBar(this, 30, 'YOU', COL.blue, false);
    this.aiBar = testing ? null : healthBar(this, VIEW_W - 30 - BAR_W, aiName, COL.red, true);
    fit(label(this, VIEW_W / 2, 30, info.name, 24, { colour: info.accent, stroke: 6 }), 320);
    this.mutedTag = label(this, VIEW_W - 16, VIEW_H - 18, 'MUTED (M)', 18, { originX: 1, stroke: 5 });

    this.buildGuide();
    if (testing) this.buildTraining();
    this.showBanner(info);
    this.trail = createStrokeTrail(this);
    if (arena.intro > 0) this.announce('READY', '#ffffff', 0);

    // arena.events outlives a restart, so every listener must come off again
    const offs = [];
    const onArena = (name, fn) => { arena.events.on(name, fn); offs.push(() => arena.events.off(name, fn)); };
    const onFx = (name, fn) => offs.push(arena.fx.on(name, fn));
    this.events.once('shutdown', () => offs.forEach((off) => off()));
    onArena('hud-message', (text) => this.toast(text));
    onArena('match-over', ({ result }) => this.showEnd(result));
    onArena('stroke-end', ({ shape }) => this.flashGuide(shape));
    onFx('countdown', ({ text }) => this.announce(text, '#ffffff', 0));
    onFx('fight', () => this.announce('FIGHT!', '#ffd23f', 500));
    onFx('hit', (hit) => testing && this.countHit(hit));
    onFx('ko', ({ fighter, source }) => this.knockout(fighter, source));

    // keyboard shortcuts; the scene's keyboard plugin drops these on shutdown
    const key = (name, fn) => this.input.keyboard.on(`keydown-${name}`, (event) => { if (!event.repeat) fn(); });
    key('R', () => (testing || this.ended) && this.leave(() => arena.restartMatch()));
    key('ENTER', () => this.ended && this.leave(() => arena.restartMatch()));
    key('N', () => (testing ? this.nextArena() : this.ended && this.randomArena()));
  }

  // -- in play ---------------------------------------------------------------

  buildGuide() {
    this.cards = {};
    const guide = this.add.container(0, 0);
    GUIDE.forEach((spell, i) => {
      const card = this.add.container(343 + i * 198, 657);
      const g = this.add.graphics();
      slab(g, -94, -25, 188, 50, 7, COL.panel, { alpha: 0.82, line: 3 });
      gesture(g, spell.shape, -66, 0, 34, spell.colour, 3);
      const lit = this.add.graphics().setAlpha(0);
      slab(lit, -94, -25, 188, 50, 7, spell.colour, { alpha: 0.28, outline: spell.colour, line: 4 });
      card.add([g, lit,
        label(this, -40, -9, spell.name, 19, { originX: 0 }),
        fit(label(this, -40, 12, spell.note, 12, { font: BODY, colour: '#cfc8de', originX: 0 }), 124)]);
      this.cards[spell.shape] = { card, lit };
      guide.add(card);
    });
    guide.add(label(this, VIEW_W / 2, 701,
      'Draw, release where you aim   •   A/D move   •   W jump + double jump   •   S drop / fast-fall   •   M mute   •   Esc menu',
      13, { font: BODY, stroke: 4 }));
    this.tweens.add({ targets: guide, alpha: 0.78, delay: 9000, duration: 800 });
  }

  flashGuide(shape) {
    const entry = this.cards[shape];
    if (!entry) return;
    this.tweens.killTweensOf([entry.card, entry.lit]);
    entry.lit.setAlpha(1);
    entry.card.setScale(1.14);
    this.tweens.add({ targets: entry.card, scale: 1, duration: 260, ease: 'Back.easeOut' });
    this.tweens.add({ targets: entry.lit, alpha: 0, delay: 200, duration: 350 });
  }

  // arena name and the platform key, only while the round starts
  showBanner(info) {
    const banner = this.add.container(VIEW_W / 2, -90);
    const g = this.add.graphics();
    slab(g, -270, -40, 540, 80, 18, COL.panel, { alpha: 0.94, outline: Phaser.Display.Color.HexStringToColor(info.accent).color });
    banner.add([g,
      fit(label(this, 0, info.tagline ? -10 : 0, info.name, 46, { stroke: 8 }), 500),
      fit(label(this, 0, 24, info.tagline, 15, { font: BODY, colour: '#e4def0' }), 500)]);
    this.tweens.add({ targets: banner, y: 134, duration: 420, ease: 'Back.easeOut' });
    this.tweens.add({ targets: banner, y: -90, delay: 2800, duration: 300, ease: 'Back.easeIn', onComplete: () => banner.destroy(true) });
    const legend = platformKey(this, VIEW_W / 2, 214).setAlpha(0);
    this.tweens.add({ targets: legend, alpha: 1, delay: 250, duration: 250 });
    this.tweens.add({ targets: legend, alpha: 0, delay: 5500, duration: 500, onComplete: () => legend.destroy(true) });
  }

  // READY / FIGHT!; hold 0 = stays until the next one
  announce(text, colour, hold) {
    this.countText?.destroy();
    const words = label(this, VIEW_W / 2, 340, text, 150, { colour, stroke: 18 }).setAngle(-4).setScale(2.2).setAlpha(0);
    this.countText = words;
    this.tweens.add({ targets: words, scale: 1, alpha: 1, duration: 180, ease: 'Cubic.easeIn' });
    if (hold) this.tweens.add({ targets: words, scale: 1.5, alpha: 0, delay: 180 + hold, duration: 220, onComplete: () => words.destroy() });
  }

  toast(text) {
    this.toastBox?.destroy();
    const words = label(this, VIEW_W / 2, 96, text, 28, { stroke: 7 }).setScale(0.6);
    this.toastBox = words;
    this.tweens.add({ targets: words, scale: 1, duration: 160, ease: 'Back.easeOut' });
    this.tweens.add({ targets: words, alpha: 0, y: 84, delay: 1100, duration: 300 });
  }

  knockout(fighter, source) {
    const text = source === 'void' ? 'RING OUT!' : 'K.O.!';
    if (this.arena.mode === 'testing') {
      this.toast(`${text} ${fighter === this.arena.player ? 'You' : 'The dummy'} will be back`);
      return;
    }
    this.countText?.destroy();
    const words = label(this, VIEW_W / 2, 220, text, 140, { colour: '#ff4b3e', stroke: 18 }).setAngle(-7).setScale(3);
    this.countText = words;
    this.cameras.main.flash(130, 255, 255, 255);
    this.tweens.add({ targets: words, scale: 1, duration: 200, ease: 'Cubic.easeIn' });
    this.tweens.add({ targets: words, alpha: 0, delay: 900, duration: 200 });
  }

  // -- dummy testing ---------------------------------------------------------

  buildTraining() {
    label(this, VIEW_W - 28, 22, 'DUMMY TESTING', 28, { originX: 1, stroke: 7, colour: '#ffd23f' });
    this.statText = label(this, VIEW_W - 28, 49, 'Hit a dummy to see your damage', 15, { font: BODY, originX: 1, stroke: 4 });
    // a spell stroke that ends on a button must still reach the Arena, not click it
    const intercept = (pointer) => {
      if (!this.arena.stroke) return false;
      this.arena.input.emit('pointerup', pointer);
      return true;
    };
    const small = (i, text, onClick) => button(this, 908 + i * 106, 82, 96, 32, text, { size: 16, skew: 5, onClick, intercept });
    small(0, 'NEW LAYOUT', () => this.leave(() => this.arena.restartMatch()));
    small(1, 'NEXT ARENA', () => this.nextArena());
    small(2, 'PICK ARENA', () => this.leave(() => this.arena.toMenu('testing')));
    small(3, 'MENU', () => this.leave(() => this.arena.toMenu()));
    label(this, VIEW_W - 28, 109, 'R new layout   •   N next arena', 12, { font: BODY, originX: 1, stroke: 4 });
  }

  countHit({ fighter, amount }) {
    if (fighter === this.arena.player) return;
    const s = this.stats, chain = this.time.now - s.at < 1600;
    s.at = this.time.now;
    s.last = amount;
    s.total += amount;
    s.combo = chain ? s.combo + 1 : 1;
    s.comboDamage = chain ? s.comboDamage + amount : amount;
    this.statText.setText(`Last ${Math.round(s.last)}   •   Combo x${s.combo} (${Math.round(s.comboDamage)})   •   Total ${Math.round(s.total)}`);
  }

  // -- leaving ----------------------------------------------------------------

  // one way out per Hud, however many clicks or keys arrive
  leave(action) {
    if (this.leaving) return;
    this.leaving = true;
    action();
  }

  randomArena() {
    const others = THEMES.filter((t) => t.id !== this.arena.theme.id);
    const next = others[Math.floor(Math.random() * others.length)] || this.arena.theme;
    this.leave(() => this.arena.restartMatch({ theme: next.id }));
  }

  nextArena() {
    const i = THEMES.findIndex((t) => t.id === this.arena.theme.id);
    this.leave(() => this.arena.restartMatch({ theme: THEMES[(i + 1) % THEMES.length].id }));
  }

  showEnd(result) {
    if (this.ended) return;
    this.ended = true;
    const { arena } = this;
    const won = result === 'VICTORY';
    const ai = `${String(arena.difficulty).toUpperCase()} AI`;
    this.toastBox?.destroy();
    this.countText?.destroy();

    const shade = this.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, INK, 0.76).setAlpha(0);
    this.tweens.add({ targets: shade, alpha: 1, duration: 220 });
    const band = this.add.graphics();
    slab(band, -40, 110, VIEW_W + 80, 140, 40, won ? COL.blue : COL.red, { alpha: 0.9, line: 6 });
    const title = label(this, VIEW_W / 2, 178, result, 130, { colour: won ? '#ffd23f' : '#ffffff', stroke: 18 }).setAngle(-3).setScale(2.6);
    this.tweens.add({ targets: title, scale: 1, duration: 260, ease: 'Cubic.easeIn' });
    label(this, VIEW_W / 2, 282, `${won ? `You beat the ${ai}` : `The ${ai} wins`}   •   ${themeInfo(arena.theme).name}   •   ${Math.round(arena.clock)}s`,
      20, { font: BODY, stroke: 5 });

    const choice = (y, w, h, text, fill, size, onClick, colour) =>
      button(this, VIEW_W / 2, y, w, h, text, { fill, size, colour, skew: 12, onClick });
    choice(358, 420, 78, 'REMATCH', COL.yellow, 48, () => this.leave(() => arena.restartMatch()), '#14101c');
    choice(450, 420, 58, 'NEW RANDOM ARENA', COL.blue, 30, () => this.randomArena());
    choice(522, 420, 52, 'CHANGE ARENA', COL.grey, 28, () => this.leave(() => arena.toMenu('play')));
    choice(588, 420, 52, 'MAIN MENU', COL.grey, 28, () => this.leave(() => arena.toMenu()));
    label(this, VIEW_W / 2, 650, 'Enter / R rematch   •   N new arena   •   Esc menu', 14, { font: BODY, colour: '#cfc8de', stroke: 4 });
  }

  update(time, delta) {
    const dt = Math.min(delta, 50) / 1000;
    this.trail.update(dt, this.arena.stroke);
    this.playerBar.update(this.arena.player.hp, dt);
    this.aiBar?.update(this.arena.ai.hp, dt);
    this.mutedTag.setVisible(isMuted());
  }
}
