import Phaser from 'phaser';
import { classify } from './spells.js';
import { createAIController, updateAIController, createSpellGesture } from './ai.js';
import { createObstacles, updateObstacles, obstacleAt, breakPlatform, surfaceAt, isGrounded, surfacesFor, sawsFor } from './obstacles.js';
import { control } from './aiMove.js';

const VIEW_W = 1280, VIEW_H = 720;
const ARENA_W = 2400, FLOOR_Y = 620, WALL = 40;
const SPEED = 350, JUMP = 700, GRAVITY = 1800;
const BOLT_SPEED = 900, FIREBALL_SPEED = 250;
const KNOCK_FADE = 3; // how quickly a launch loses sideways speed in the air
const BOLT_KNOCKBACK = 140; // deliberately light push from a Magic Bolt hit
const LIGHTNING_RANGE = 600;
const SPHERE_TIME = 3, PULL_SPEED = 250, PULL_RANGE = 450;
const MIN_PULL_SPEED = 45; // weaker than this and the black hole lets go
// Furthest distance that still pulls: where the falloff curve drops to MIN_PULL_SPEED.
const PULL_REACH = PULL_RANGE * (1 - Math.pow(MIN_PULL_SPEED / (PULL_SPEED * 2), 1 / 1.5));
const PULL_ACCEL = 1000; // gradual steering force; avoids overwriting collision response
const MAX_HP = 100, RESPAWN_MS = 2000;
// Slightly softer Fireball launch after playtesting: shorter forward travel
// and a marginally lower arc, while keeping the hit feeling impactful.
const KNOCKBACK = 450; // horizontal launch speed from a fireball hit
const KNOCKUP = 600; // upward launch speed; negative y is upwards
// A landing only hurts when a figure hits the floor with enough downward speed.
const FALL_DAMAGE_THRESHOLD = 950; // above a normal jump (lands at 700); only big falls hurt
const FALL_DAMAGE_SCALE = 0.04; // damage per px/s above the threshold
const MAX_FALL_DAMAGE = 40; // keep even extreme falls from instantly defeating a full-health figure
const DUMMY_GROUND_DRAG = 1200; // friction applied only after a dummy lands
const DAMAGE = { bolt: 12, fireball: 24, lightning: 9 }; // Fireball remains powerful, but no longer overwhelms the other spells
const BOLT_COOLDOWN = 0.5; // stops easy-to-draw Magic Bolts being fired continuously
// Delivery types and gameplay roles are separate: defensive spells still use
// the shared gesture recogniser, but context determines which spell is cast.
const SPELL_TYPES = {
  line: 'projectile', circle: 'projectile', zigzag: 'projectile',
  spiral: 'control', aegis: 'control'
};
const SPELL_CATEGORIES = {
  line: 'offensive', circle: 'offensive', zigzag: 'offensive',
  spiral: 'control', aegis: 'defensive', repel: 'defensive'
};
// Casts are interruptible. Black Hole's wind-up is slightly shorter; Aegis has a 0.4s defensive wind-up.
const CAST_TIME = { line: 0, zigzag: 0, spiral: 1.0, circle: 0, aegis: 0.4 };
const AEGIS_TIME = 2.5, AEGIS_RADIUS = 76, AEGIS_HITS = 3; // absorbs up to three hostile projectiles

// Home is the first scene players see. It keeps the menu deliberately simple
// while giving each planned game mode a clear place in the navigation.
class Home extends Phaser.Scene {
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
          this.scene.start('Arena', { mode: 'testing' });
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
          this.scene.start('Arena', { mode: 'ai', difficulty: 'normal' });
        } else {
          this.showPlaceholder(`${label.toUpperCase()} AI`);
        }
      });
      this.playPopup.add([button, text]);
    };

    makeLevel(255, 'Easy', false);
    makeLevel(325, 'Normal', true);
    makeLevel(395, 'Hard', false);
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

class Arena extends Phaser.Scene {
  constructor() { super('Arena'); }

  create(data) {
    // Phaser reuses the Scene instance on restart, so reset the match state here.
    this.gameOver = false;
    this.aiEnabled = data?.mode === 'ai';

    this.cameras.main.setBackgroundColor('#c9ccd1');

    // floor and walls
    this.add.rectangle(ARENA_W / 2, FLOOR_Y + 50, ARENA_W, 100, 0x555555);
    this.add.rectangle(WALL / 2, FLOOR_Y / 2, WALL, FLOOR_Y, 0x888888);
    this.add.rectangle(ARENA_W - WALL / 2, FLOOR_Y / 2, WALL, FLOOR_Y, 0x888888);

    this.player = this.makeStickFigure(300, 0x1f4fbf);
    this.player.homeX = 300; // used if the AI defeats the player and they respawn

    // Arcade Physics now owns movement and gravity for the player and dummies.
    // Invisible physics zones sit behind the stick figures so the existing art
    // and health bars can stay unchanged while bodies handle real velocity.
    this.physics.world.setBounds(WALL, 0, ARENA_W - WALL * 2, FLOOR_Y);
    this.physics.world.gravity.y = GRAVITY;
    this.player.physicsZone = this.createPhysicsZone(300, FLOOR_Y - 48);

    // A separate opponent is added alongside the original test dummies. Its
    // controller lives in ai.js; this scene remains responsible for physics/art.
    this.ai = this.makeStickFigure(1900, 0xa32c2c);
    this.ai.homeX = 1900;
    this.ai.physicsZone = this.createPhysicsZone(1900, FLOOR_Y - 48);
    this.aiController = createAIController();
    // Keep Dummy Testing unchanged: the opponent is only active in Play vs AI.
    this.ai.setVisible(this.aiEnabled);
    if (!this.aiEnabled) this.ai.physicsZone.body.setEnable(false);

    this.obstacles = createObstacles(this); // new layout every round

    // Keep the grey practice dummies in Dummy Testing only; AI matches are
    // strictly one player versus one opponent.
    this.dummies = (this.aiEnabled ? [] : [700, 1000, 1400]).map((x) => {
      const dummy = this.makeStickFigure(x, 0x5b5f66);
      dummy.homeX = x;
      dummy.homeY = surfaceAt(this, x, FLOOR_Y) - 48;
      dummy.physicsZone = this.createPhysicsZone(x, dummy.homeY);
      // Track the strongest downward speed during each fall for landing damage.
      dummy.wasGrounded = true;
      dummy.maxFallSpeed = 0;
      return dummy;
    });
    this.combatants = [this.player, ...(this.aiEnabled ? [this.ai] : []), ...this.dummies];
    for (const f of this.combatants) {
      this.addHealthBar(f);
      // Every non-player fighter needs fall tracking because black-hole pulls
      // can lift the AI as well as the practice dummies.
      if (f !== this.player) {
        f.wasGrounded = true;
        f.maxFallSpeed = 0;
      }
    }

    // Solid Arcade colliders stop the player and living dummies passing through
    // one another. Dummy pairs also collide, so all figures share solid bodies.
    for (const dummy of this.dummies) {
      this.physics.add.collider(this.player.physicsZone, dummy.physicsZone);
    }
    if (this.aiEnabled) this.physics.add.collider(this.player.physicsZone, this.ai.physicsZone);
    for (let i = 0; i < this.dummies.length; i++) {
      for (let j = i + 1; j < this.dummies.length; j++) {
        this.physics.add.collider(this.dummies[i].physicsZone, this.dummies[j].physicsZone);
      }
    }

    const zones = this.obstacles.map((o) => o.zone);
    for (const f of this.combatants) this.physics.add.collider(f.physicsZone, zones);

    this.keys = this.input.keyboard.addKeys('W,A,D');
    // Escape returns to the home screen from the test arena.
    this.escapeKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.cameras.main.setBounds(0, 0, ARENA_W, VIEW_H);
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);

    // spells
    this.facing = 1; // 1 = right, -1 = left
    this.projectiles = []; // bolts and fireballs
    this.spheres = [];
    this.aegisFields = []; // temporary defensive fields, one per caster
    this.stroke = null; // mouse points while drawing
    this.casting = null; // player's spell that is charging up
    this.aiCasting = null; // opponent has its own cast so both sides can act independently
    this.castBar = this.add.rectangle(0, 0, 50, 5, 0xef9f27).setOrigin(0, 0.5).setVisible(false);
    // The AI uses the same single-bar setup as the player; only the tracked fighter differs.
    this.aiCastBar = this.add.rectangle(0, 0, 50, 5, 0xef9f27)
      .setOrigin(0, 0.5).setVisible(false);
    // setScrollFactor(0) keeps these fixed on screen when the camera moves
    this.strokeLine = this.add.graphics().setScrollFactor(0);
    this.message = this.add.text(20, 20,
      'Line: Bolt / Repel a shot  •  Circle: Fireball / Aegis around yourself  •  Zigzag: Lightning  •  Spiral: Black Hole',
      { fontSize: '17px', color: '#1b1d22' }).setScrollFactor(0);

    this.input.on('pointerdown', (ptr) => {
      this.stroke = [{ x: ptr.x, y: ptr.y }];
    });
    this.input.on('pointermove', (ptr) => {
      if (!this.stroke) return;
      this.stroke.push({ x: ptr.x, y: ptr.y });
      const last = this.stroke[this.stroke.length - 2];
      this.strokeLine.lineStyle(4, 0xaaaaaa).lineBetween(last.x, last.y, ptr.x, ptr.y);
    });
    const finish = (ptr = this.input.activePointer) => {
      if (!this.stroke) return;
      const shape = classify(this.stroke);
      // Capture the cursor direction at release, separately from the gesture shape.
      // This lets directional spells be drawn in one direction but aimed another.
      this.startCast(shape, this.stroke, this.player, this.getCursorDirection(this.player, ptr));
      this.stroke = null;
      this.strokeLine.clear();
    };
    this.input.on('pointerup', finish);
    this.input.on('pointerupoutside', finish);
  }

  // Create an invisible Arcade body. Its centre is 48px above the figure's feet,
  // matching the 96px-tall collision box used for both the player and dummies.
  createPhysicsZone(x, centreY) {
    const zone = this.add.zone(x, centreY).setSize(44, 96);
    this.physics.add.existing(zone);
    zone.body.setSize(44, 96);
    zone.body.setCollideWorldBounds(true);
    zone.body.setBounce(0);
    return zone;
  }

  // Keep the visible stick figure aligned with its invisible physics body.
  syncFigureToPhysics(figure) {
    figure.setPosition(figure.physicsZone.x, figure.physicsZone.y + 48);
  }

  // a stick figure (0,0 is between the feet)
  makeStickFigure(x, colour) {
    const g = this.add.graphics();
    g.lineStyle(6, colour);
    g.strokeCircle(0, -80, 16);
    g.lineBetween(0, -64, 0, -28);
    g.lineBetween(-22, -48, 22, -48);
    g.lineBetween(0, -28, -18, 0);
    g.lineBetween(0, -28, 18, 0);
    return this.add.container(x, FLOOR_Y, [g]);
  }

  // a red bar with a green bar on top, above the head
  addHealthBar(figure) {
    const back = this.add.rectangle(0, -112, 50, 7, 0x883333);
    figure.bar = this.add.rectangle(-25, -112, 50, 7, 0x44cc55).setOrigin(0, 0.5);
    figure.add([back, figure.bar]);
    figure.hp = MAX_HP;
  }

  damage(figure, amount) {
    if (figure.hp <= 0) return;
    figure.hp = Math.max(0, figure.hp - amount);
    figure.bar.scaleX = figure.hp / MAX_HP;
    // getting hit cancels your spell
    if (figure === this.player && this.casting) {
      this.casting = null;
      this.message.setText('Interrupted!');
    } else if (figure === this.ai && this.aiCasting) {
      // Taking a hit interrupts the opponent's current spell as well.
      this.aiCasting = null;
    }
    if (figure.hp === 0) {
      // In a versus-AI match, either fighter's defeat ends the round immediately.
      // Practice dummies in Dummy Testing keep their existing timed respawn.
      if (this.aiEnabled && (figure === this.player || figure === this.ai)) {
        this.showEndScreen(figure === this.player ? 'DEFEAT' : 'VICTORY');
        return;
      }

      // A defeated practice dummy should stop colliding or moving until respawn.
      if (figure.physicsZone) figure.physicsZone.body.setEnable(false);
      figure.setVisible(false);
      this.time.delayedCall(RESPAWN_MS, () => {
        figure.hp = MAX_HP;
        figure.bar.scaleX = 1;
        // Reset the Arcade body as well as the art when the dummy respawns.
        figure.physicsZone.setPosition(figure.homeX, figure.homeY);
        figure.physicsZone.body.reset(figure.homeX, figure.homeY);
        figure.physicsZone.body.setVelocity(0, 0);
        figure.physicsZone.body.setAcceleration(0, 0);
        // A respawn starts safely on the floor, not carrying a previous fall.
        figure.wasGrounded = true;
        figure.maxFallSpeed = 0;
        figure.physicsZone.body.setEnable(true);
        this.syncFigureToPhysics(figure);
        figure.setVisible(true);
      });
    }
  }

  // Freeze the match and show its result. The overlay uses screen coordinates,
  // so it stays centred even while the arena camera follows the player.
  showEndScreen(result) {
    if (this.gameOver) return;
    this.gameOver = true;
    this.casting = null;
    this.aiCasting = null;
    this.stroke = null;
    this.castBar.setVisible(false);
    this.aiCastBar.setVisible(false);

    // Stop both fighters and prevent any further physics movement during the result screen.
    for (const fighter of [this.player, this.ai]) {
      if (fighter.physicsZone?.body) {
        fighter.physicsZone.body.setVelocity(0, 0);
        fighter.physicsZone.body.setAcceleration(0, 0);
        fighter.physicsZone.body.setEnable(false);
      }
    }

    this.endScreen = this.add.container(0, 0).setDepth(1000).setScrollFactor(0);
    const shade = this.add.rectangle(
      VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x080a10, 0.78
    ).setInteractive();
    const panel = this.add.rectangle(
      VIEW_W / 2, VIEW_H / 2, 540, 350, 0x292e39, 1
    ).setStrokeStyle(2, result === 'VICTORY' ? 0x70c9a0 : 0x9a7185, 0.95);
    const heading = this.add.text(VIEW_W / 2, 255, result, {
      fontFamily: 'Georgia, Times New Roman, serif',
      fontSize: '52px',
      fontStyle: 'bold',
      color: result === 'VICTORY' ? '#9be7bd' : '#f0a4a4',
      shadow: { offsetX: 0, offsetY: 0, color: result === 'VICTORY' ? '#398d69' : '#9b4545', blur: 18, fill: true }
    }).setOrigin(0.5);

    const makeEndButton = (y, label, action) => {
      const button = this.add.rectangle(VIEW_W / 2, y, 340, 58, 0x454b59, 1)
        .setStrokeStyle(1, 0x777f91, 0.9)
        .setInteractive({ useHandCursor: true });
      const text = this.add.text(VIEW_W / 2, y, label, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '20px',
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
      button.on('pointerdown', action);
      this.endScreen.add([button, text]);
    };

    this.endScreen.add([shade, panel, heading]);
    makeEndButton(390, 'PLAY AGAIN', () => this.scene.restart({ mode: 'ai' }));
    makeEndButton(465, 'BACK TO MAIN MENU', () => this.scene.start('Home'));
    // The container's scroll factor isn't used for clicks, so pin each piece too.
    // Without this the buttons stop responding once the camera has moved.
    this.endScreen.each((piece) => piece.setScrollFactor(0));
  }

  // begin charging a spell. You can't start another until it fires
  startCast(shape, stroke, caster = this.player, aim = null, pointsAreWorld = false) {
    const currentCast = caster === this.player ? this.casting : this.aiCasting;
    if (currentCast) return;
    // Circle and line gestures are context-sensitive: circle around yourself
    // becomes Aegis; a line touching an incoming projectile becomes Repel.
    if (!shape) {
      if (caster === this.player) this.message.setText('Not recognised');
      return;
    }
    // Human strokes arrive in screen coordinates; AI-generated strokes are
    // already world coordinates but still pass through the same classifier.
    const points = pointsAreWorld
      ? stroke.map((p) => ({ x: p.x, y: p.y }))
      : stroke.map((p) => ({ x: p.x + this.cameras.main.scrollX, y: p.y + this.cameras.main.scrollY }));

    let spell = shape;
    if (shape === 'circle' && this.circleSurroundsCaster(points, caster)) {
      spell = 'aegis';
      if (this.aegisFields.some((field) => field.owner === caster)) {
        if (caster === this.player) this.message.setText('Aegis already active');
        return;
      }
    }
    if (shape === 'spiral' && this.spheres.some((sphere) => sphere.owner === caster)) {
      if (caster === this.player) this.message.setText('Black hole still active');
      return;
    }
    if (shape === 'line' && this.tryRepel(points, caster)) {
      if (caster === this.player) this.message.setText('Repel!');
      return;
    }
    // Repel bypasses the Magic Bolt firing cooldown; ordinary lines still obey it.
    if (spell === 'line' && this.time.now < (caster.nextBoltAt || 0)) return;
    if (spell === 'line') caster.nextBoltAt = this.time.now + BOLT_COOLDOWN * 1000;
    const castState = {
      shape, spell, points, time: 0, type: SPELL_TYPES[spell] || SPELL_TYPES[shape],
      category: SPELL_CATEGORIES[spell], caster, aim
    };
    if (caster === this.player) {
      this.casting = castState;
      this.message.setText(spell === 'aegis' ? 'Casting Aegis...' : 'Casting...');
    } else {
      this.aiCasting = castState;
    }
  }

  updateCast(dt, caster = this.player) {
    const c = caster === this.player ? this.casting : this.aiCasting;
    if (!c) {
      if (caster === this.player) {
        this.castBar.setVisible(false);
      } else {
        this.aiCastBar.setVisible(false);
      }
      return;
    }
    c.time += dt;
    const needed = CAST_TIME[c.spell];
    if (c.time >= needed) {
      if (caster === this.player) {
        this.casting = null;
        this.castBar.setVisible(false);
      } else {
        this.aiCasting = null;
        this.aiCastBar.setVisible(false);
      }
      this.cast(c.spell, c.points, caster, c.aim);
      return;
    }
    if (caster === this.player) {
      this.castBar.setPosition(this.player.x - 25, this.player.y - 124).setVisible(true);
      this.castBar.scaleX = c.time / needed;
    } else {
      // Mirror the player's bar exactly: same anchor, position offset and fill scaling.
      this.aiCastBar.setPosition(caster.x - 25, caster.y - 124).setVisible(true);
      this.aiCastBar.scaleX = c.time / needed;
    }
  }

  // Read the cursor in world coordinates so aiming stays correct while the camera scrolls.
  getCursorDirection(caster = this.player, pointer = this.input.activePointer) {
    const cursor = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const originX = caster.x;
    const originY = caster.y - 48;
    const dx = cursor.x - originX;
    const dy = cursor.y - originY;
    const length = Math.hypot(dx, dy) || 1;
    return { x: dx / length, y: dy / length };
  }

  cast(spell, stroke, caster = this.player, suppliedAim = null) {
    // Directional spells use captured aim; control spells use their gesture position.
    const aim = SPELL_TYPES[spell] === 'projectile'
      ? (suppliedAim || this.getCursorDirection(caster))
      : null;
    // Only your own spells are announced, so the AI can't overwrite your messages.
    const announce = (text) => { if (caster === this.player) this.message.setText(text); };
    if (spell === 'aegis') {
      this.createAegis(caster);
      announce('Aegis!');
    } else if (spell === 'line') {
      this.shoot(this.add.rectangle(0, 0, 40, 6, 0x378add), BOLT_SPEED, DAMAGE.bolt, 20, aim, caster);
      this.projectiles[this.projectiles.length - 1].knockback = 'bolt';
      announce('Magic bolt!');
    } else if (spell === 'circle') {
      this.shoot(this.add.circle(0, 0, 26, 0xd85a30), FIREBALL_SPEED, DAMAGE.fireball, 26, aim, caster);
      this.projectiles[this.projectiles.length - 1].knockback = 'fireball';
      announce('Fireball!');
    } else if (spell === 'zigzag') {
      this.lightning(aim, caster);
      announce('Lightning!');
    } else if (spell === 'spiral') {
      // Each black hole remembers its caster so it can pull opponents without affecting its owner.
      this.pullSphere(stroke, caster);
      announce('Black hole!');
    }
  }

  // Aegis has two blocks and a fixed lifetime. A caster cannot refresh it
  // while it is active, so the field always has a vulnerability window.
  createAegis(owner) {
    const visual = this.add.circle(owner.x, owner.y - 48, AEGIS_RADIUS, 0x45a9ff, 0.16)
      .setStrokeStyle(4, 0x69c4ff, 0.95)
      .setDepth(2);
    this.aegisFields.push({ owner, visual, timeLeft: AEGIS_TIME, hitsRemaining: AEGIS_HITS });
  }

  // A circle becomes Aegis only when it is centred around the caster.
  // Circles drawn elsewhere keep their original Fireball behaviour.
  circleSurroundsCaster(points, caster) {
    if (points.length < 8) return false;
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const centreX = (Math.min(...xs) + Math.max(...xs)) / 2;
    const centreY = (Math.min(...ys) + Math.max(...ys)) / 2;
    const radius = (Math.max(...xs) - Math.min(...xs) +
      Math.max(...ys) - Math.min(...ys)) / 4;
    return radius >= 24 && radius <= 115 &&
      Math.hypot(centreX - caster.x, centreY - (caster.y - 48)) <= radius * 0.55;
  }

  // A line gesture becomes Repel only when it physically crosses a hostile
  // projectile. The stroke's start-to-end direction controls the deflection.
  tryRepel(points, caster) {
    if (points.length < 2) return false;
    const first = points[0], last = points[points.length - 1];
    const dx = last.x - first.x, dy = last.y - first.y;
    const length = Math.hypot(dx, dy);
    if (length < 20) return false;
    const direction = { x: dx / length, y: dy / length };

    for (const projectile of this.projectiles) {
      if (projectile.owner === caster) continue;
      let crossed = false;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const sx = b.x - a.x, sy = b.y - a.y;
        const segmentLengthSq = sx * sx + sy * sy || 1;
        const t = Phaser.Math.Clamp(
          ((projectile.x - a.x) * sx + (projectile.y - a.y) * sy) / segmentLengthSq,
          0, 1
        );
        const nearestX = a.x + sx * t, nearestY = a.y + sy * t;
        if (Math.hypot(projectile.x - nearestX, projectile.y - nearestY) <= projectile.size + 18) {
          crossed = true;
          break;
        }
      }
      if (!crossed) continue;

      const speed = Math.hypot(projectile.vx, projectile.vy) || BOLT_SPEED;
      projectile.vx = direction.x * speed;
      projectile.vy = direction.y * speed;
      projectile.directionX = direction.x;
      projectile.directionY = direction.y;
      projectile.owner = caster;
      projectile.setFillStyle(0x398cff);
      return true;
    }
    return false;
  }

  // Launch a projectile along its captured cursor direction, not player facing.
  shoot(thing, speed, damage, size, direction, owner = this.player) {
    thing.setPosition(
      owner.x + direction.x * 40,
      owner.y - 48 + direction.y * 40
    );
    thing.owner = owner;
    thing.vx = direction.x * speed;
    thing.vy = direction.y * speed;
    thing.rotation = Math.atan2(direction.y, direction.x);
    thing.damage = damage;
    thing.size = size; // collision radius used when checking the target
    thing.directionX = direction.x; // also used for directional knockback
    thing.directionY = direction.y;
    this.projectiles.push(thing);
  }

  // Lightning is a fast directional strike along the cursor's aim ray.
  lightning(direction, caster = this.player) {
    const startX = caster.x + direction.x * 30;
    const startY = caster.y - 48 + direction.y * 30;
    // Clip a downward strike where it meets the floor. The same shortened
    // distance is used for drawing and hit detection, so Lightning cannot
    // visually or mechanically continue through the arena ground.
    const floorDistance = direction.y > 0
      ? Math.max(0, (FLOOR_Y - startY) / direction.y)
      : LIGHTNING_RANGE;
    let strikeRange = Math.min(LIGHTNING_RANGE, floorDistance);
    // stop at the first black block or breakable platform on the way
    for (let d = 0; d < strikeRange; d += 8) {
      const wall = obstacleAt(this, startX + direction.x * d, startY + direction.y * d, 6);
      if (!wall) continue;
      if (wall.type === 'breakable') breakPlatform(this, wall);
      strikeRange = d;
    }
    // An opposing Aegis bubble stops the strike where it first touches the edge.
    let blocker = null, blockX = 0, blockY = 0;
    for (const field of this.aegisFields) {
      if (field.owner === caster) continue;
      const cx = field.owner.physicsZone.x, cy = field.owner.physicsZone.y;
      const t = (cx - startX) * direction.x + (cy - startY) * direction.y;
      const px = startX + direction.x * t, py = startY + direction.y * t;
      const gap = Math.hypot(cx - px, cy - py);
      if (t <= 0 || gap >= AEGIS_RADIUS) continue;
      const entry = t - Math.sqrt(AEGIS_RADIUS * AEGIS_RADIUS - gap * gap);
      if (entry < strikeRange && entry >= 0) {
        strikeRange = entry;
        blocker = field;
      }
    }
    if (blocker) {
      blockX = startX + direction.x * strikeRange;
      blockY = startY + direction.y * strikeRange;
      blocker.hitsRemaining -= 1;
      // Flash the bubble and spark where the bolt stops.
      this.tweens.add({ targets: blocker.visual, alpha: 0.6, duration: 90, yoyo: true });
      const spark = this.add.circle(blockX, blockY, 14, 0xffffff, 0.9).setDepth(3);
      this.tweens.add({ targets: spark, scale: 2.2, alpha: 0, duration: 260, onComplete: () => spark.destroy() });
      if (blocker.hitsRemaining <= 0) {
        blocker.visual.destroy();
        this.aegisFields = this.aegisFields.filter((field) => field !== blocker);
      }
    }

    const g = this.add.graphics();
    g.lineStyle(5, 0xef9f27);
    g.beginPath();
    g.moveTo(startX, startY);
    // Draw a jagged bolt around the aimed line while keeping the hit path readable.
    for (let i = 1; i <= 10; i++) {
      const t = i / 10;
      const offset = (i === 10 ? 0 : (i % 2 ? -18 : 18));
      g.lineTo(
        startX + direction.x * strikeRange * t - direction.y * offset,
        startY + direction.y * strikeRange * t + direction.x * offset
      );
    }
    g.strokePath();

    // Damage dummies only along the floor-clipped line segment.
    for (const d of this.combatants) {
      if (d === caster || d.hp <= 0) continue;
      const targetX = d.physicsZone.x;
      const targetY = d.physicsZone.y;
      const relX = targetX - startX;
      const relY = targetY - startY;
      const along = Phaser.Math.Clamp(relX * direction.x + relY * direction.y, 0, strikeRange);
      const nearestX = startX + direction.x * along;
      const nearestY = startY + direction.y * along;
      if (Math.hypot(targetX - nearestX, targetY - nearestY) < 55) {
        this.damage(d, DAMAGE.lightning);
      }
    }
    this.tweens.add({ targets: g, alpha: 0, duration: 400, onComplete: () => g.destroy() });
  }

  // appears where you drew the spiral
  pullSphere(stroke, caster = this.player) {
    const x = stroke.reduce((sum, p) => sum + p.x, 0) / stroke.length;
    const y = stroke.reduce((sum, p) => sum + p.y, 0) / stroke.length;
    const sphere = this.add.circle(x, y, 45, 0x7f77dd, 0.35).setStrokeStyle(3, 0x7f77dd);
    sphere.owner = caster; // the caster is immune to their own black hole
    sphere.timeLeft = SPHERE_TIME;
    this.spheres.push(sphere);
  }

  // A black hole takes priority over all fighter input and AI movement.
  // Directly set velocity while inside its radius so movement controllers,
  // gravity, and existing momentum cannot cancel the attraction.
  moveAffectedCombatants() {
    this.pulledCombatants = new Set();

    for (const fighter of this.combatants) {
      const body = fighter.physicsZone.body;
      if (!body.enable || fighter.hp <= 0) continue;

      let pulled = false;
      let nearestSphere = null;
      let nearestDistance = Infinity;

      for (const sphere of this.spheres) {
        // A black hole only attracts opposing combatants, never the fighter who created it.
        if (sphere.owner === fighter) continue;
        const dx = sphere.x - fighter.physicsZone.x;
        const dy = sphere.y - fighter.physicsZone.y;
        const distance = Math.hypot(dx, dy);
        if (distance > 0 && distance <= PULL_REACH && distance < nearestDistance) {
          nearestSphere = sphere;
          nearestDistance = distance;
        }
      }

      if (nearestSphere) {
        const dx = nearestSphere.x - fighter.physicsZone.x;
        const dy = nearestSphere.y - fighter.physicsZone.y;
        const distance = Math.hypot(dx, dy);

        // Pull strength falls off smoothly with distance: close targets are
        // pulled strongly, while fighters near the field edge can escape more easily.
        const falloff = Math.max(0, 1 - distance / PULL_RANGE);
        const pullSpeed = PULL_SPEED * 2 * Math.pow(falloff, 1.5);

        pulled = true;
        this.pulledCombatants.add(fighter);
        fighter.kbX = 0; // the black hole cancels any launch in progress
        body.setAllowGravity(false);
        body.setAcceleration(0, 0);
        body.setMaxVelocity(PULL_SPEED * 2, PULL_SPEED * 2);
        body.setVelocity(dx / distance * pullSpeed, dy / distance * pullSpeed);
      } else {
        // Restore ordinary movement physics once the fighter exits the field.
        body.setAcceleration(0, 0);
        body.setMaxVelocity(10000, 10000);
        body.setAllowGravity(true);
      }

      const grounded = body.blocked.down || body.touching.down;
      if (!grounded) {
        fighter.maxFallSpeed = Math.max(fighter.maxFallSpeed || 0, body.velocity.y);
      } else if (!fighter.wasGrounded) {
        const impactSpeed = fighter.maxFallSpeed || 0;
        if (impactSpeed > FALL_DAMAGE_THRESHOLD) {
          const impactDamage = Math.min(
            MAX_FALL_DAMAGE,
            Math.ceil((impactSpeed - FALL_DAMAGE_THRESHOLD) * FALL_DAMAGE_SCALE)
          );
          this.damage(fighter, impactDamage);
        }
        fighter.maxFallSpeed = 0;
      }
      fighter.wasGrounded = grounded;
      body.setDragX(!pulled && grounded ? DUMMY_GROUND_DRAG : 0);
      this.syncFigureToPhysics(fighter);
    }
  }

  // Walking sets horizontal speed every frame, so a launch is stored separately
  // and added on top. It fades in the air and stops quickly after landing.
  fadeKnockback(figure, dt) {
    const body = figure.physicsZone.body;
    const landed = isGrounded(body) && body.velocity.y >= 0;
    figure.kbX = (figure.kbX || 0) * Math.exp(-(landed ? 15 : KNOCK_FADE) * dt);
    if (Math.abs(figure.kbX) < 5) figure.kbX = 0;
  }

  update(time, delta) {
    // The result overlay owns input once a match has ended.
    if (this.gameOver) return;

    // Keep a simple route back to the menu while testing spells.
    if (Phaser.Input.Keyboard.JustDown(this.escapeKey)) {
      this.scene.start('Home');
      return;
    }
    const dt = Math.min(delta, 50) / 1000;
    const p = this.player;
    const playerBody = p.physicsZone.body;
    const dir = this.keys.D.isDown - this.keys.A.isDown;
    if (dir !== 0) this.facing = dir;

    // Player movement and jumping now use the same Arcade gravity as the dummies.
    this.fadeKnockback(p, dt);
    playerBody.setVelocityX(dir * SPEED + p.kbX);
    if (this.keys.W.isDown && isGrounded(playerBody)) {
      playerBody.setVelocityY(-JUMP);
    }
    this.syncFigureToPhysics(p);
    for (const d of this.dummies) this.syncFigureToPhysics(d);

    this.updateCast(dt, this.player);
    if (this.aiEnabled) this.updateCast(dt, this.ai);

    // Keep each Aegis field attached to its caster and expire it independently.
    this.aegisFields = this.aegisFields.filter((field) => {
      field.timeLeft -= dt;
      field.visual.setPosition(field.owner.x, field.owner.y - 48);
      if (field.timeLeft <= 0 || field.owner.hp <= 0) {
        field.visual.destroy();
        return false;
      }
      return true;
    });

    // Cursor-aimed projectiles travel on both axes and are removed outside the arena.
    for (const thing of this.projectiles) {
      thing.x += thing.vx * dt;
      thing.y += thing.vy * dt;
    }
    this.projectiles = this.projectiles.filter((thing) => {
      // Aegis absorbs hostile projectiles before fighter hit detection.
      const shield = this.aegisFields.find((field) => field.owner !== thing.owner &&
        Math.hypot(thing.x - field.owner.physicsZone.x, thing.y - field.owner.physicsZone.y) < AEGIS_RADIUS + thing.size);
      if (shield) {
        shield.hitsRemaining -= 1;
        thing.destroy();
        if (shield.hitsRemaining <= 0) {
          shield.visual.destroy();
          this.aegisFields = this.aegisFields.filter((field) => field !== shield);
        }
        return false;
      }

      // Check distance to each dummy's body centre so diagonal shots hit reliably.
      const hit = this.combatants.find((figure) => figure !== thing.owner && figure.hp > 0 &&
        Math.hypot(thing.x - figure.physicsZone.x, thing.y - figure.physicsZone.y) < thing.size + 55);
      if (hit) {
        this.damage(hit, thing.damage);
        if (thing.knockback === 'fireball') {
          // Fireball knockback follows the shot direction, with an added upward launch.
          // Push away from where the fireball struck, ready for an explosion later.
          hit.kbX = (Math.sign(hit.physicsZone.x - thing.x) || Math.sign(thing.directionX)) * KNOCKBACK;
          hit.physicsZone.body.setVelocity(
            hit.kbX,
            thing.vy < 0 ? thing.vy * 0.35 - KNOCKUP : -KNOCKUP
          );
        } else if (thing.knockback === 'bolt') {
          // Magic Bolt gives only a small directional nudge, unlike the heavy Fireball launch.
          hit.kbX = thing.directionX * BOLT_KNOCKBACK;
          hit.physicsZone.body.setVelocity(
            hit.kbX,
            thing.directionY * BOLT_KNOCKBACK
          );
        }
      }
      // The floor surface is at FLOOR_Y; remove a projectile as soon as
      // its lower edge reaches it, rather than letting it pass through the floor.
      const hitsGround = thing.y + thing.size >= FLOOR_Y;
      const wall = !hit && obstacleAt(this, thing.x, thing.y, thing.size / 2);
      if (wall?.type === 'breakable') breakPlatform(this, wall);
      const alive = !hit && !wall && !hitsGround && thing.x > WALL && thing.x < ARENA_W - WALL &&
        thing.y > -thing.size;
      if (!alive) thing.destroy();
      return alive;
    });

    updateObstacles(this, dt);

    // count down spheres, remove them after 3 seconds
    this.spheres = this.spheres.filter((s) => {
      s.timeLeft -= dt;
      if (s.timeLeft <= 0) s.destroy();
      return s.timeLeft > 0;
    });
    // Run the rule-based opponent after physics positions have been synchronised.
    // Its decisions are independent of rendering and can later be replaced by a
    // trained policy without changing how the Arena executes movement or spells.
    const aiBody = this.ai.physicsZone.body;
    if (this.aiEnabled && this.ai.hp > 0 && aiBody.enable) {
      const decision = updateAIController(this.aiController, {
        x: this.ai.physicsZone.x,
        y: this.ai.physicsZone.y,
        playerX: this.player.physicsZone.x,
        playerY: this.player.physicsZone.y,
        playerVelocityX: this.player.physicsZone.body.velocity.x,
        playerVelocityY: this.player.physicsZone.body.velocity.y,
        playerCasting: Boolean(this.casting),
        blackHoleActive: this.spheres.some((sphere) => sphere.owner === this.ai),
        // Hazard centres the AI can pull the player into with a black hole.
        hazards: [
          ...sawsFor(this).map((saw) => ({ x: saw.x, y: saw.y })),
          ...this.obstacles.filter((o) => o.spikes && !o.broken)
            .map((o) => ({ x: o.spikes.x + o.spikes.w / 2, y: o.spikes.y + o.spikes.h / 2 }))
        ],
        aiHp: this.ai.hp,
        playerHp: this.player.hp,
        // True when the player is inside a black hole the AI cast (within the pull range).
        playerInAISphere: this.spheres.some((sphere) => sphere.owner === this.ai &&
          Phaser.Math.Distance.Between(sphere.x, sphere.y, this.player.physicsZone.x, this.player.physicsZone.y) <= PULL_REACH),
        grounded: aiBody.blocked.down || aiBody.touching.down,
        casting: Boolean(this.aiCasting),
        projectiles: this.projectiles
          .filter((projectile) => projectile.owner === this.player)
          .map((projectile) => ({
            x: projectile.x, y: projectile.y, vx: projectile.vx, vy: projectile.vy
          }))
      }, dt);
      // Do not let normal AI movement overwrite the pull force. The black hole
      // temporarily owns both axes while the opponent is inside its attraction.
      if (!this.pulledCombatants?.has(this.ai)) {
        this.fadeKnockback(this.ai, dt);
        // route to the player, dodging saws; aiMove.js rehearses each jump first
        const step = control(this.aiController, {
          surfaces: surfacesFor(this, FLOOR_Y, WALL, ARENA_W - WALL),
          saws: sawsFor(this),
          x: aiBody.center.x,
          feet: aiBody.bottom,
          grounded: isGrounded(aiBody) && aiBody.velocity.y >= 0,
          playerX: this.player.physicsZone.body.center.x,
          playerFeet: this.player.physicsZone.body.bottom
        }, decision.move);
        aiBody.setVelocityX(step.move * SPEED + this.ai.kbX);
        if (step.jump) aiBody.setVelocityY(-JUMP);
      }
      this.syncFigureToPhysics(this.ai);

      if (decision.attack && !this.aiCasting) {
        // Generate the gesture for the chosen spell, then run it through the
        // same classifier used for player input. Black Hole's spiral is centred
        // on the predicted target point; directional spells use the chosen aim.
        const gesture = createSpellGesture(
          decision.spell,
          this.ai.x,
          this.ai.y - 48,
          decision.aim,
          decision.targetPoint
        );
        this.startCast(classify(gesture), gesture, this.ai, decision.aim, true);
      }
    }

    // Apply black-hole control after both player and AI movement decisions,
    // ensuring neither controller can overwrite the attraction this frame.
    this.moveAffectedCombatants();
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  width: VIEW_W,
  height: VIEW_H,
  backgroundColor: '#222222',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  // Arcade Physics is built into Phaser 4; no Matter.js dependency is needed.
  physics: {
    default: 'arcade',
    arcade: { debug: false }
  },
  scene: [Home, Arena]
});
