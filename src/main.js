import Phaser from 'phaser';
import { classify } from './spells.js';

const VIEW_W = 1280, VIEW_H = 720;
const ARENA_W = 2400, FLOOR_Y = 620, WALL = 40;
const SPEED = 350, JUMP = 700, GRAVITY = 1800;
const BOLT_SPEED = 900, FIREBALL_SPEED = 250;
const LIGHTNING_RANGE = 600;
const SPHERE_TIME = 3, PULL_SPEED = 250, PULL_RANGE = 450;
const MAX_HP = 100, RESPAWN_MS = 2000;
const KNOCKBACK = 500; // horizontal launch speed from a fireball hit
const KNOCKUP = 650; // upward launch speed; negative y is upwards
const DAMAGE = { bolt: 10, fireball: 30, lightning: 6 }; // change these to balance
const CAST_TIME = { line: 0, zigzag: 0.2, spiral: 0.5, circle: 0.8 }; // seconds

class Arena extends Phaser.Scene {
  create() {
    // floor and walls
    this.add.rectangle(ARENA_W / 2, FLOOR_Y + 50, ARENA_W, 100, 0x555555);
    this.add.rectangle(WALL / 2, FLOOR_Y / 2, WALL, FLOOR_Y, 0x888888);
    this.add.rectangle(ARENA_W - WALL / 2, FLOOR_Y / 2, WALL, FLOOR_Y, 0x888888);

    this.player = this.makeStickFigure(300, 0xffffff);

    // grey dummies to test spells on
    this.dummies = [700, 1000, 1400].map((x) => {
      const dummy = this.makeStickFigure(x, 0x888888);
      dummy.homeX = x;
      return dummy;
    });
    this.vy = 0;
    for (const f of [this.player, ...this.dummies]) this.addHealthBar(f);

    this.keys = this.input.keyboard.addKeys('W,A,D');
    this.cameras.main.setBounds(0, 0, ARENA_W, VIEW_H);
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);

    // spells
    this.facing = 1; // 1 = right, -1 = left
    this.projectiles = []; // bolts and fireballs
    this.spheres = [];
    this.stroke = null; // mouse points while drawing
    this.casting = null; // spell that is charging up
    this.castBar = this.add.rectangle(0, 0, 50, 5, 0xef9f27).setOrigin(0, 0.5).setVisible(false);
    // setScrollFactor(0) keeps these fixed on screen when the camera moves
    this.strokeLine = this.add.graphics().setScrollFactor(0);
    this.message = this.add.text(20, 20, 'Draw a line, circle, zigzag or spiral', { fontSize: '24px' }).setScrollFactor(0);

    this.input.on('pointerdown', (ptr) => {
      this.stroke = [{ x: ptr.x, y: ptr.y }];
    });
    this.input.on('pointermove', (ptr) => {
      if (!this.stroke) return;
      this.stroke.push({ x: ptr.x, y: ptr.y });
      const last = this.stroke[this.stroke.length - 2];
      this.strokeLine.lineStyle(4, 0xaaaaaa).lineBetween(last.x, last.y, ptr.x, ptr.y);
    });
    const finish = () => {
      if (!this.stroke) return;
      this.startCast(classify(this.stroke), this.stroke);
      this.stroke = null;
      this.strokeLine.clear();
    };
    this.input.on('pointerup', finish);
    this.input.on('pointerupoutside', finish);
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
    }
    if (figure.hp === 0) {
      figure.setVisible(false);
      this.time.delayedCall(RESPAWN_MS, () => {
        figure.hp = MAX_HP;
        figure.bar.scaleX = 1;
        figure.kbVx = 0;
        figure.kbVy = 0;
        figure.setPosition(figure.homeX, FLOOR_Y).setVisible(true);
      });
    }
  }

  // begin charging a spell. You can't start another until it fires
  startCast(shape, stroke) {
    if (this.casting) return;
    if (!shape) {
      this.message.setText('Not recognised');
      return;
    }
    // store world positions now, in case the camera moves while charging
    const points = stroke.map((p) => ({ x: p.x + this.cameras.main.scrollX, y: p.y + this.cameras.main.scrollY }));
    this.casting = { shape, points, time: 0 };
    this.message.setText('Casting...');
  }

  updateCast(dt) {
    const c = this.casting;
    if (!c) {
      this.castBar.setVisible(false);
      return;
    }
    c.time += dt;
    const needed = CAST_TIME[c.shape];
    if (c.time >= needed) {
      this.casting = null;
      this.castBar.setVisible(false);
      this.cast(c.shape, c.points);
      return;
    }
    this.castBar.setPosition(this.player.x - 25, this.player.y - 124).setVisible(true);
    this.castBar.scaleX = c.time / needed;
  }

  cast(shape, stroke) {
    if (shape === 'line') {
      this.shoot(this.add.rectangle(0, 0, 40, 6, 0x378add), BOLT_SPEED, DAMAGE.bolt, 20);
      this.message.setText('Magic bolt!');
    } else if (shape === 'circle') {
      this.shoot(this.add.circle(0, 0, 26, 0xd85a30), FIREBALL_SPEED, DAMAGE.fireball, 26);
      this.projectiles[this.projectiles.length - 1].knockback = true;
      this.message.setText('Fireball!');
    } else if (shape === 'zigzag') {
      this.lightning();
      this.message.setText('Lightning!');
    } else if (shape === 'spiral') {
      this.pullSphere(stroke);
      this.message.setText('Pull sphere!');
    }
  }

  // send a bolt or fireball the way the player is facing
  shoot(thing, speed, damage, size) {
    thing.setPosition(this.player.x + this.facing * 40, this.player.y - 48);
    thing.vx = this.facing * speed;
    thing.damage = damage;
    thing.size = size; // half its width, used for hits
    this.projectiles.push(thing);
  }

  // appears instantly, then fades out
  lightning() {
    const g = this.add.graphics();
    g.lineStyle(5, 0xef9f27);
    g.beginPath();
    let x = this.player.x + this.facing * 30;
    const y = this.player.y - 48;
    g.moveTo(x, y);
    for (let i = 1; i <= 10; i++) {
      x = Phaser.Math.Clamp(x + this.facing * LIGHTNING_RANGE / 10, WALL, ARENA_W - WALL);
      g.lineTo(x, y + (i % 2 ? -25 : 25));
    }
    g.strokePath();

    // hit every dummy in front of you, within range and at the same height
    for (const d of this.dummies) {
      const ahead = (d.x - this.player.x) * this.facing;
      if (ahead > 0 && ahead < LIGHTNING_RANGE + 30 && Math.abs(d.y - this.player.y) < 96) {
        this.damage(d, DAMAGE.lightning);
      }
    }
    this.tweens.add({ targets: g, alpha: 0, duration: 400, onComplete: () => g.destroy() });
  }

  // appears where you drew the spiral
  pullSphere(stroke) {
    const x = stroke.reduce((sum, p) => sum + p.x, 0) / stroke.length;
    const y = stroke.reduce((sum, p) => sum + p.y, 0) / stroke.length;
    const sphere = this.add.circle(x, y, 45, 0x7f77dd, 0.35).setStrokeStyle(3, 0x7f77dd);
    sphere.timeLeft = SPHERE_TIME;
    this.spheres.push(sphere);
  }

  // pulls the dummies (never the player), then they drift home
  moveDummies(dt) {
    for (const d of this.dummies) {
      // Fireball knockback launches the dummy sideways and upwards.
      if (d.kbVx || d.kbVy) {
        d.x = Phaser.Math.Clamp(d.x + (d.kbVx || 0) * dt, WALL + 22, ARENA_W - WALL - 22);
        d.kbVx = (d.kbVx || 0) * Math.exp(-6 * dt);
        if (Math.abs(d.kbVx) < 5) d.kbVx = 0;

        d.kbVy = (d.kbVy || 0) + GRAVITY * dt;
        d.y += d.kbVy * dt;
        if (d.y >= FLOOR_Y) {
          d.y = FLOOR_Y;
          d.kbVy = 0;
        }
      }
      const airborne = d.y < FLOOR_Y || d.kbVy !== 0;
      let pulled = false;
      for (const s of this.spheres) {
        const dx = s.x - d.x, dy = s.y - (d.y - 48);
        const dist = Math.hypot(dx, dy);
        if (dist > PULL_RANGE) continue;
        pulled = true;
        const step = Math.min(PULL_SPEED * dt, dist);
        if (dist > 0) {
          d.x += dx / dist * step;
          d.y = Math.min(FLOOR_Y, d.y + dy / dist * step);
        }
      }
      if (!pulled && !airborne) {
        d.x += (d.homeX - d.x) * Math.min(1, 2 * dt);
        d.y += (FLOOR_Y - d.y) * Math.min(1, 5 * dt);
      }
    }
  }

  update(time, delta) {
    const dt = Math.min(delta, 50) / 1000;
    const p = this.player;
    const dir = this.keys.D.isDown - this.keys.A.isDown;
    if (dir !== 0) this.facing = dir;
    p.x = Phaser.Math.Clamp(p.x + dir * SPEED * dt, WALL + 22, ARENA_W - WALL - 22);

    if (this.keys.W.isDown && p.y >= FLOOR_Y) this.vy = -JUMP;
    this.vy += GRAVITY * dt;
    p.y += this.vy * dt;
    if (p.y >= FLOOR_Y) {
      p.y = FLOOR_Y;
      this.vy = 0;
    }

    this.updateCast(dt);

    // move bolts and fireballs, remove them when they reach a wall
    for (const thing of this.projectiles) thing.x += thing.vx * dt;
    this.projectiles = this.projectiles.filter((thing) => {
      // first living dummy it is touching
      const hit = this.dummies.find((d) => d.hp > 0 &&
        Math.abs(thing.x - d.x) < thing.size + 18 &&
        thing.y > d.y - 96 - thing.size && thing.y < d.y + thing.size);
      if (hit) {
        this.damage(hit, thing.damage);
        if (thing.knockback) {
          hit.kbVx = Math.sign(thing.vx) * KNOCKBACK;
          hit.kbVy = -KNOCKUP;
        }
      }
      const alive = !hit && thing.x > WALL && thing.x < ARENA_W - WALL;
      if (!alive) thing.destroy();
      return alive;
    });

    // count down spheres, remove them after 3 seconds
    this.spheres = this.spheres.filter((s) => {
      s.timeLeft -= dt;
      if (s.timeLeft <= 0) s.destroy();
      return s.timeLeft > 0;
    });
    this.moveDummies(dt);
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  width: VIEW_W,
  height: VIEW_H,
  backgroundColor: '#222222',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: Arena
});