// Hud.js - screen-space overlay above the Arena (never zooms or shakes).
import Phaser from 'phaser';
import { VIEW_W, VIEW_H } from '../config.js';
import { createStrokeTrail } from '../fx/vfx.js';

export default class Hud extends Phaser.Scene {
  constructor() { super('Hud'); }

  create({ arena }) {
    this.arena = arena;
    this.trail = createStrokeTrail(this);
    this.message = this.add.text(20, 20, 'Line: Bolt / Repel  •  Circle: Fireball / Aegis  •  Zigzag: Lightning  •  Spiral: Black Hole',
      { fontSize: '16px', color: '#ffffff', stroke: '#000000', strokeThickness: 4 });
    const say = (text) => this.message.setText(text);
    const over = ({ result }) => this.showEnd(result);
    arena.events.on('hud-message', say);
    arena.events.on('match-over', over);
    this.events.once('shutdown', () => {
      arena.events.off('hud-message', say);
      arena.events.off('match-over', over);
    });
  }

  showEnd(result) {
    this.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x080a10, 0.7);
    this.add.text(VIEW_W / 2, 250, result, { fontSize: '52px', color: '#ffffff' }).setOrigin(0.5);
    const button = (y, label, action) => this.add.text(VIEW_W / 2, y, label, { fontSize: '24px', color: '#ffffff', backgroundColor: '#454b59', padding: { x: 20, y: 12 } })
      .setOrigin(0.5).setInteractive({ useHandCursor: true }).on('pointerdown', action);
    button(380, 'PLAY AGAIN', () => this.arena.restartMatch());
    button(450, 'MENU', () => this.arena.toMenu('play'));
  }

  update(time, delta) {
    this.trail.update(delta / 1000, this.arena.stroke);
  }
}
