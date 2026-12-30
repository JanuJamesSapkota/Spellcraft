// Home.js - title screen and menu.
import Phaser from 'phaser';
import { VIEW_W } from '../config.js';
import { sfx } from '../fx/sfx.js';
import { BODY, COL, button, fit, isMuted, label, slab } from './ui-kit.js';
import { createTitleBackdrop } from './ui-title.js';
import { createPicker } from './ui-picker.js';

export default class Home extends Phaser.Scene {
  constructor() { super('Home'); }

  // data: { popup: 'play' | 'testing' }
  create(data = {}) {
    // Phaser reuses the Scene instance, so reset everything that pointed at old objects
    this.picker = null;
    this.toast = null;
    this.backdrop = createTitleBackdrop(this);
    this.wordmark();

    button(this, VIEW_W / 2, 364, 400, 92, 'PLAY', {
      fill: COL.yellow, colour: '#14101c', size: 62, skew: 16, onClick: () => this.openPicker(false)
    });
    button(this, VIEW_W / 2, 466, 360, 64, 'DUMMY TESTING', { fill: COL.blue, size: 34, skew: 12, onClick: () => this.openPicker(true) });
    button(this, VIEW_W / 2 - 112, 548, 200, 48, 'STORY MODE', { size: 24, soon: true, onClick: () => this.say('STORY MODE IS COMING SOON') });
    button(this, VIEW_W / 2 + 112, 548, 200, 48, 'SPELL CREATOR', { size: 24, soon: true, onClick: () => this.say('SPELL CREATOR IS COMING SOON') });

    this.muteButton = null;
    this.paintMute();
    label(this, VIEW_W / 2, 694, 'Draw shapes to cast   •   M mute   •   Esc close', 14, { font: BODY, colour: '#a79fbb' });

    sfx.menu();
    this.input.once('pointerdown', () => { sfx.unlock(); sfx.menu(); });
    // the scene's input plugins drop these on shutdown
    this.input.keyboard.on('keydown-ESC', () => this.closePicker());
    this.input.keyboard.on('keydown-ENTER', () => this.picker?.start());
    this.input.keyboard.on('keydown-M', () => { sfx.toggleMute(); this.paintMute(); });

    this.cameras.main.fadeIn(220);
    if (data.popup === 'play' || data.popup === 'testing') this.openPicker(data.popup === 'testing');
  }

  wordmark() {
    const mark = this.add.container(VIEW_W / 2, 158).setAngle(-3);
    // stacked copies make a chunky extruded side
    for (let i = 12; i > 0; i -= 2) mark.add(label(this, i, i, 'SPELLCRAFT', 140, { colour: i > 8 ? '#0b0910' : '#a3222f', stroke: 14 }));
    const face = label(this, 0, 0, 'SPELLCRAFT', 140, { stroke: 12 });
    const fill = face.context.createLinearGradient(0, 20, 0, face.height - 20);
    fill.addColorStop(0, '#ffffff');
    fill.addColorStop(0.45, '#fff0a6');
    fill.addColorStop(0.55, '#ffd23f');
    fill.addColorStop(1, '#ff8a2a');
    face.setFill(fill);
    mark.add(face);
    this.tweens.add({ targets: mark, scale: 1.035, angle: -2, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    mark.setScale(1);

    const tape = this.add.graphics();
    slab(tape, VIEW_W / 2 - 170, 250, 340, 38, 14, COL.red);
    label(this, VIEW_W / 2, 269, 'DRAW YOUR MAGIC', 26, { spacing: 6 });
  }

  paintMute() {
    this.muteButton?.destroy(true);
    this.muteButton = button(this, 1190, 36, 130, 36, isMuted() ? 'SOUND OFF' : 'SOUND ON', {
      size: 19, onClick: () => { sfx.toggleMute(); this.paintMute(); }
    }).setDepth(150);
  }

  openPicker(testing) {
    this.closePicker(true);
    this.picker = createPicker(this, {
      testing,
      onClose: () => this.closePicker(),
      onSoon: (text) => this.say(text),
      onStart: ({ difficulty, theme }) => this.scene.start('Arena',
        testing ? { mode: 'testing', theme } : { mode: 'ai', difficulty, theme })
    });
    this.muteButton.setVisible(false); // the popup's own close button sits there
  }

  closePicker(silent) {
    if (!this.picker) return;
    this.picker.destroy();
    this.picker = null;
    this.muteButton.setVisible(true);
    if (!silent) sfx.play('ui-back');
  }

  say(text) {
    this.toast?.destroy(true);
    const toast = this.add.container(VIEW_W / 2, this.picker ? 360 : 624).setDepth(200);
    const words = fit(label(this, 0, 0, text, 26), 900);
    const g = this.add.graphics();
    const w = words.displayWidth + 56;
    slab(g, -w / 2, -26, w, 52, 10, COL.panel, { outline: COL.yellow });
    toast.add([g, words]);
    toast.setScale(0.6);
    this.tweens.add({ targets: toast, scale: 1, duration: 180, ease: 'Back.easeOut' });
    this.tweens.add({ targets: toast, alpha: 0, delay: 1500, duration: 300, onComplete: () => toast.destroy(true) });
    this.toast = toast;
  }

  update(time, delta) {
    this.backdrop.update(Math.min(delta, 50) / 1000, Boolean(this.picker));
  }
}
