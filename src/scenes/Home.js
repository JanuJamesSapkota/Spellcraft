// Home.js - main menu.
import Phaser from 'phaser';
import { VIEW_W, VIEW_H } from '../config.js';

// Home is the first scene players see. It keeps the menu deliberately simple
// while giving each planned game mode a clear place in the navigation.
export default class Home extends Phaser.Scene {
  constructor() { super('Home'); }

  create() {
    const width = VIEW_W;
    const height = VIEW_H;
    this.cameras.main.setBackgroundColor('#17191f');

    // Subtle arena-like backdrop: a floor line, distant pillars and soft magic rings.
    const backdrop = this.add.graphics();
    backdrop.fillStyle(0x20242d, 1);
    backdrop.fillRect(0, 0, width, height);
    backdrop.fillStyle(0x292e39, 0.55);
    for (let i = 0; i < 8; i++) {
      const x = 90 + i * 165;
      backdrop.fillRect(x, 340 + (i % 3) * 22, 48, 210);
    }
    backdrop.lineStyle(2, 0x6874a8, 0.16);
    backdrop.strokeCircle(width / 2, 265, 170);
    backdrop.strokeCircle(width / 2, 265, 205);
    backdrop.lineStyle(1, 0x9c83e8, 0.12);
    backdrop.beginPath();
    backdrop.moveTo(0, 555);
    backdrop.lineTo(width, 555);
    backdrop.strokePath();

    // A few slow, low-contrast particles add atmosphere without distracting from the title.
    for (let i = 0; i < 28; i++) {
      const dot = this.add.circle(
        Phaser.Math.Between(20, width - 20),
        Phaser.Math.Between(70, 550),
        Phaser.Math.Between(1, 3),
        i % 2 ? 0x8e82df : 0x75b9d5,
        Phaser.Math.FloatBetween(0.15, 0.45)
      );
      this.tweens.add({
        targets: dot,
        y: dot.y - Phaser.Math.Between(15, 55),
        alpha: 0.08,
        duration: Phaser.Math.Between(1800, 3600),
        yoyo: true,
        repeat: -1,
        delay: Phaser.Math.Between(0, 1800)
      });
    }

    // Layered text and a restrained glow make the wordmark the main focal point.
    this.add.text(width / 2, 205, 'SPELLCRAFT', {
      fontFamily: 'Georgia, Times New Roman, serif',
      fontSize: '86px',
      fontStyle: 'bold',
      color: '#f1efff',
      stroke: '#5e5791',
      strokeThickness: 5,
      shadow: { offsetX: 0, offsetY: 0, color: '#8c72ff', blur: 24, fill: true }
    }).setOrigin(0.5);
    this.add.text(width / 2, 275, 'DRAW YOUR MAGIC', {
      fontFamily: 'Arial, sans-serif',
      fontSize: '15px',
      color: '#aeb3c2',
      letterSpacing: 7
    }).setOrigin(0.5);

    // The bottom navigation stays fixed and spans the full game width.
    const barY = 610;
    this.add.rectangle(width / 2, barY + 55, width, 110, 0x777b84).setStrokeStyle(1, 0x969aa2, 0.7);
    const tabs = [
      { label: 'DUMMY TESTING', action: 'testing' },
      { label: 'PLAY', action: 'play' },
      { label: 'STORY MODE', action: 'placeholder' },
      { label: 'SPELL CREATOR', action: 'placeholder' }
    ];
    const tabWidth = width / tabs.length;
    tabs.forEach((tab, index) => {
      const x = tabWidth * index + tabWidth / 2;
      const hitArea = this.add.rectangle(x, barY + 55, tabWidth - 8, 94, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      const label = this.add.text(x, barY + 55, tab.label, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '17px',
        fontStyle: 'bold',
        color: '#e7e8ec'
      }).setOrigin(0.5);
      hitArea.on('pointerover', () => {
        label.setColor('#ffffff');
        label.setScale(1.06);
      });
      hitArea.on('pointerout', () => {
        label.setColor('#e7e8ec');
        label.setScale(1);
      });
      hitArea.on('pointerdown', () => {
        if (tab.action === 'testing') {
          this.scene.start('Arena', { mode: 'testing', theme: 'random' });
        } else if (tab.action === 'play') {
          this.showPlayPopup();
        } else {
          this.showPlaceholder(tab.label);
        }
      });
    });
  }

  // The Play menu launches the local AI mode; online play remains a placeholder.
  showPlayPopup() {
    if (this.playPopup) this.playPopup.destroy(true);

    this.playPopup = this.add.container(0, 0).setDepth(100);
    const overlay = this.add.rectangle(
      VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x080a10, 0.72
    ).setInteractive();
    this.playPopup.add(overlay);

    const panel = this.add.rectangle(
      VIEW_W / 2, VIEW_H / 2, 520, 330, 0x292e39, 1
    ).setStrokeStyle(2, 0x7771a8, 0.9);
    this.playPopup.add(panel);

    const heading = this.add.text(VIEW_W / 2, 250, 'PLAY', {
      fontFamily: 'Georgia, Times New Roman, serif',
      fontSize: '42px',
      fontStyle: 'bold',
      color: '#f1efff',
      shadow: { offsetX: 0, offsetY: 0, color: '#8c72ff', blur: 14, fill: true }
    }).setOrigin(0.5);
    this.playPopup.add(heading);

    // Close control sits in the panel's upper-right corner.
    const closeHit = this.add.rectangle(VIEW_W / 2 + 220, 218, 48, 48, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    const closeText = this.add.text(VIEW_W / 2 + 220, 218, '×', {
      fontFamily: 'Arial, sans-serif',
      fontSize: '38px',
      color: '#d9dbe3'
    }).setOrigin(0.5);
    closeHit.on('pointerover', () => closeText.setColor('#ffffff'));
    closeHit.on('pointerout', () => closeText.setColor('#d9dbe3'));
    closeHit.on('pointerdown', () => this.closePlayPopup());
    this.playPopup.add([closeHit, closeText]);

    const makeChoice = (y, label) => {
      const button = this.add.rectangle(VIEW_W / 2, y, 340, 62, 0x454b59, 1)
        .setStrokeStyle(1, 0x777f91, 0.9)
        .setInteractive({ useHandCursor: true });
      const text = this.add.text(VIEW_W / 2, y, label, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '21px',
        fontStyle: 'bold',
        color: '#f0f1f5'
      }).setOrigin(0.5);
      button.on('pointerover', () => {
        button.setFillStyle(0x596174, 1);
        text.setColor('#ffffff');
      });
      button.on('pointerout', () => {
        button.setFillStyle(0x454b59, 1);
        text.setColor('#f0f1f5');
      });
      // Play vs AI launches the new opponent mode; online remains a placeholder.
      button.on('pointerdown', () => {
        if (label === 'Play vs AI') {
          this.showDifficultyPopup();
        } else {
          this.showPlaceholder(label.toUpperCase());
        }
      });
      this.playPopup.add([button, text]);
    };

    makeChoice(365, 'Play vs AI');
    makeChoice(445, 'Play Online');
  }

  // Pick an AI difficulty before the match. Normal is the current AI; the
  // other levels are placeholders until their behaviour is written.
  showDifficultyPopup() {
    this.closePlayPopup();
    this.playPopup = this.add.container(0, 0).setDepth(100);
    const overlay = this.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x080a10, 0.72).setInteractive();
    const panel = this.add.rectangle(VIEW_W / 2, VIEW_H / 2, 520, 480, 0x292e39, 1)
      .setStrokeStyle(2, 0x7771a8, 0.9);
    const heading = this.add.text(VIEW_W / 2, 170, 'DIFFICULTY', {
      fontFamily: 'Georgia, Times New Roman, serif',
      fontSize: '36px',
      fontStyle: 'bold',
      color: '#f1efff',
      shadow: { offsetX: 0, offsetY: 0, color: '#8c72ff', blur: 14, fill: true }
    }).setOrigin(0.5);
    this.playPopup.add([overlay, panel, heading]);

    const makeLevel = (y, label, playable) => {
      const button = this.add.rectangle(VIEW_W / 2, y, 340, 56, 0x454b59, 1)
        .setStrokeStyle(1, 0x777f91, 0.9)
        .setInteractive({ useHandCursor: true });
      const text = this.add.text(VIEW_W / 2, y, label, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '21px',
        fontStyle: 'bold',
        color: playable ? '#f0f1f5' : '#8a8f9e'
      }).setOrigin(0.5);
      button.on('pointerover', () => button.setFillStyle(0x596174, 1));
      button.on('pointerout', () => button.setFillStyle(0x454b59, 1));
      button.on('pointerdown', () => {
        if (playable) {
          this.closePlayPopup();
          this.scene.start('Arena', { mode: 'ai', difficulty: label.toLowerCase(), theme: 'random' });
        } else {
          this.showPlaceholder(`${label.toUpperCase()} AI`);
        }
      });
      this.playPopup.add([button, text]);
    };

    makeLevel(255, 'Easy', false);
    makeLevel(325, 'Normal', true);
    makeLevel(395, 'Hard', true);
    makeLevel(465, 'Inhuman', false);

    const back = this.add.text(VIEW_W / 2, 540, '← Back', {
      fontFamily: 'Arial, sans-serif', fontSize: '20px', color: '#d9dbe3'
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    back.on('pointerdown', () => this.showPlayPopup());
    this.playPopup.add(back);
  }

  // Remove the complete modal so the home screen is usable again.
  closePlayPopup() {
    if (!this.playPopup) return;
    this.playPopup.destroy(true);
    this.playPopup = null;
  }

  // Placeholder tabs acknowledge the click without pretending those modes exist yet.
  showPlaceholder(label) {
    if (this.notice) this.notice.destroy();
    this.notice = this.add.text(VIEW_W / 2, 475, `${label} — COMING SOON`, {
      fontFamily: 'Arial, sans-serif',
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#d5d0ff',
      backgroundColor: '#292d38',
      padding: { x: 18, y: 12 }
    }).setOrigin(0.5);
    this.time.delayedCall(1800, () => {
      if (this.notice) this.notice.destroy();
      this.notice = null;
    });
  }
}
