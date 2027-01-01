// Arena.js - one match. It owns the rules and the round flow; art, animation and
// sound live in themes/ and fx/, spells in combat/, AI in ai/.
import Phaser from 'phaser';
import * as C from '../config.js';
import { classify, recognise } from '../spells.js';
import { createSpellGesture } from '../ai.js';
import { createBrain } from '../ai/brain.js';
import { Bus } from '../fx/bus.js';
import { createVfx } from '../fx/vfx.js';
import { sfx } from '../fx/sfx.js';
import { resolveTheme } from '../themes/index.js';
import { World } from '../world/world.js';
import { Fighter, IDLE } from '../world/fighter.js';
import { Magic } from '../combat/magic.js';

const COLOURS = { player: 0x2f8cff, ai: 0xff4b3e, dummy: 0xf2c230 };
const INTRO_TIME = 1.5;
const KO_SLOW_TIME = 1.1;

export default class Arena extends Phaser.Scene {
  constructor() { super('Arena'); }

  // data: { mode: 'ai'|'testing', difficulty: 'normal'|'hard', theme: id|'random', skipIntro }
  create(data = {}) {
    // Phaser reuses the Scene instance on restart, so reset all match state here
    this.mode = data.mode === 'testing' ? 'testing' : 'ai';
    this.aiEnabled = this.mode === 'ai';
    this.difficulty = data.difficulty || 'normal';
    this.themeChoice = data.theme || 'random';
    this.theme = resolveTheme(this.themeChoice);
    this.clock = 0;
    this.gameOver = false;
    this.result = null;
    this.hitStop = 0;
    this.slowMo = 0;
    this.intro = data.skipIntro ? 0 : INTRO_TIME;
    this.stroke = null; // screen points while the player is drawing
    this.fx = new Bus();

    this.layout = this.theme.generate(Math.random);
    this.physics.world.gravity.y = C.GRAVITY;
    this.physics.world.timeScale = 1;
    this.physics.world.setBounds(C.WALL, C.CEILING_Y, C.ARENA_W - C.WALL * 2, C.KILL_Y - C.CEILING_Y + 400,
      Boolean(this.layout.walls?.left), Boolean(this.layout.walls?.right), true, false);
    this.physics.world.resume();

    this.background = this.theme.createBackground(this, this.layout);
    this.fighters = [];
    this.magic = new Magic(this);
    this.level = new World(this, this.theme, this.layout);

    const [a, b] = this.layout.spawns;
    this.player = this.addFighter({ ...a, kind: 'player', colour: COLOURS.player, facing: 1 });
    this.ai = null;
    this.dummies = [];
    if (this.aiEnabled) this.ai = this.addFighter({ ...b, kind: 'ai', colour: COLOURS.ai, facing: -1 });
    else this.dummies = this.layout.dummySpawns.map((s) => this.addFighter({ ...s, kind: 'dummy', colour: COLOURS.dummy, facing: -1 }));
    this.brain = this.aiEnabled ? createBrain(this.difficulty) : null;
    this.playerBrain = null; // the test rig plays the player through this

    this.overhead = this.add.graphics().setDepth(30);
    this.vfx = createVfx(this);
    sfx.attach(this.fx, this.theme);
    this.setupInput();

    this.view = null;
    this.updateCamera(0, true);
    this.scene.launch('Hud', { arena: this });
    this.events.once('shutdown', () => this.cleanup());
    this.fx.emit('round-start', { theme: this.theme.id });
    if (this.intro > 0) this.fx.emit('countdown', { text: 'READY' });
  }

  cleanup() {
    this.scene.stop('Hud');
    this.vfx.destroy?.();
    sfx.detach();
    this.level.destroy();
    this.fx.clear();
  }

  addFighter(options) {
    const fighter = new Fighter(this, options);
    // fighters are solid to one another and to the arena
    for (const other of this.fighters) this.physics.add.collider(fighter.zone, other.zone);
    this.physics.add.collider(fighter.zone, this.level.colliders, null, (a, b) => {
      const f = a.fighter || b.fighter, piece = a.piece || b.piece;
      return piece.alive && !(piece.type === 'platform' && f.dropTimer > 0);
    });
    this.fighters.push(fighter);
    return fighter;
  }

  opponentOf(fighter) { return fighter === this.player ? this.ai : this.player; }

  setupInput() {
    this.keys = this.input.keyboard.addKeys('W,A,S,D,M,ESC');
    this.input.on('pointerdown', (ptr) => {
      sfx.unlock();
      if (!this.gameOver) this.stroke = [{ x: ptr.x / C.RES, y: ptr.y / C.RES }];
    });
    this.input.on('pointermove', (ptr) => {
      if (this.stroke) this.stroke.push({ x: ptr.x / C.RES, y: ptr.y / C.RES });
    });
    const finish = (ptr = this.input.activePointer) => {
      if (!this.stroke) return;
      const stroke = this.stroke;
      this.stroke = null;
      if (this.gameOver || this.intro > 0 || !this.player.alive) return;
      // the release is part of the stroke, even if no move event reported it
      stroke.push({ x: ptr.x / C.RES, y: ptr.y / C.RES });
      // core is the shape itself, without the drag towards the target
      const { shape, core } = recognise(stroke);
      const camera = this.cameras.main;
      const points = core.map((p) => {
        const w = camera.getWorldPoint(p.x * C.RES, p.y * C.RES);
        return { x: w.x, y: w.y };
      });
      // aim is where the cursor is on release, separate from the gesture's shape
      const cursor = camera.getWorldPoint(ptr.x, ptr.y);
      const dx = cursor.x - this.player.cx, dy = cursor.y - this.player.cy;
      const length = Math.hypot(dx, dy) || 1;
      this.events.emit('stroke-end', { shape, stroke });
      this.magic.startCast(this.player, shape, points, { x: dx / length, y: dy / length }, camera.zoom);
    };
    this.input.on('pointerup', finish);
    this.input.on('pointerupoutside', finish);
  }

  note(fighter, text) {
    if (fighter === this.player) this.events.emit('hud-message', text);
  }

  damage(fighter, amount, info = {}) {
    if (!fighter.alive || amount <= 0 || this.gameOver) return;
    fighter.hp = Math.max(0, fighter.hp - amount);
    // getting hit cancels your spell
    if (fighter.casting) {
      fighter.casting = null;
      this.fx.emit('cast-cancel', { fighter });
      this.note(fighter, 'Interrupted!');
    }
    const dirX = info.dirX ?? -fighter.facing, dirY = info.dirY ?? 0;
    fighter.rig.action('hit', { dirX, dirY, amount });
    this.fx.emit('hit', { fighter, amount, source: info.source, by: info.by, x: info.x ?? fighter.cx, y: info.y ?? fighter.cy, dirX, dirY });
    this.hitStop = Math.max(this.hitStop, Math.min(0.11, amount * 0.0035)); // a beat of freeze sells the hit
    if (fighter.hp === 0) this.ko(fighter, info.source);
  }

  launch(fighter, vx, vy) {
    if (!fighter.alive) return;
    fighter.kbX = vx;
    fighter.body.setVelocity(vx, vy);
    fighter.maxFall = 0;
  }

  ko(fighter, source) {
    if (!fighter.alive || this.gameOver) return;
    const { x, y, vx, vy } = { x: fighter.cx, y: fighter.cy, vx: fighter.vx, vy: fighter.vy };
    fighter.alive = false;
    fighter.hp = 0;
    fighter.casting = null;
    fighter.body.enable = false;
    fighter.rig.die(vx + fighter.kbX, Math.min(vy, -150), () => this.level.surfaces());
    this.fx.emit('ko', { fighter, source, x, y });
    this.hitStop = Math.max(this.hitStop, 0.18);
    if (this.aiEnabled) this.endMatch(fighter === this.ai ? 'VICTORY' : 'DEFEAT');
    else fighter.respawnAt = this.clock + C.RESPAWN_MS / 1000;
  }

  endMatch(result) {
    this.gameOver = true;
    this.result = result;
    this.stroke = null;
    this.announced = false;
    this.slowMo = KO_SLOW_TIME;
    this.physics.world.timeScale = 3; // Arcade: bigger is slower
    for (const f of this.fighters) {
      f.casting = null;
      if (f.alive) f.body.setVelocityX(0);
    }
    this.fx.emit('round-end', { winner: result === 'VICTORY' ? this.player : this.ai, result });
  }

  restartMatch(options = {}) {
    this.scene.restart({ mode: this.mode, difficulty: this.difficulty, theme: options.theme ?? this.theme.id });
  }

  toMenu(popup) {
    this.scene.start('Home', { popup });
  }

  // what one fighter can see: the input to every AI brain (docs/ENGINE.md)
  snapshot(me) {
    const foe = this.opponentOf(me);
    const describe = (f) => {
      const field = this.magic.fieldOf(f), sphere = this.magic.sphereOf(f);
      return {
        x: f.cx, y: f.cy, feet: f.y, vx: f.vx, vy: f.vy, hp: f.hp, facing: f.facing,
        grounded: f.grounded, airJumps: f.airJumps, pulled: f.pulled, alive: f.alive,
        casting: f.casting ? { spell: f.casting.spell, time: f.casting.time, need: f.casting.need } : null,
        aegis: field ? { timeLeft: field.timeLeft, hits: field.hits } : null,
        blackHole: sphere ? { x: sphere.x, y: sphere.y, timeLeft: sphere.timeLeft } : null,
        boltReady: this.clock >= f.nextBoltAt,
        onIce: Boolean(f.standing?.ice)
      };
    };
    return {
      time: this.clock,
      me: describe(me),
      foe: describe(foe),
      projectiles: this.magic.projectiles.map((p) => ({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, size: p.size, kind: p.kind, id: p.id, hostile: p.owner !== me })),
      spheres: this.magic.spheres.map((s) => ({ x: s.x, y: s.y, timeLeft: s.timeLeft, hostile: s.owner !== me })),
      surfaces: this.level.surfaces(),
      dangers: this.level.dangers(),
      wind: this.level.wind,
      walls: this.layout.walls,
      theme: this.theme.id
    };
  }

  // run an AI brain for one fighter and carry out what it asks for
  think(brain, fighter, dt) {
    const cmd = brain.update(this.snapshot(fighter), dt) || IDLE;
    if (!fighter.pulled) {
      fighter.control({ move: cmd.move || 0, jump: cmd.jump, jumpHeld: false, drop: cmd.drop, fastFall: cmd.fastFall }, dt);
    }
    const attack = cmd.attack;
    if (attack && !fighter.casting && fighter.alive) {
      // the AI draws a real gesture, which goes through the same recogniser as yours
      const gesture = createSpellGesture(attack.spell, fighter.cx, fighter.cy, attack.aim, attack.target);
      this.magic.startCast(fighter, classify(gesture), gesture, attack.aim, 1);
    }
  }

  update(time, delta) {
    const { keys } = this;
    if (Phaser.Input.Keyboard.JustDown(keys.ESC)) { this.toMenu(); return; }
    if (Phaser.Input.Keyboard.JustDown(keys.M)) sfx.toggleMute();
    const real = Math.min(delta, 50) / 1000;

    if (this.hitStop > 0) {
      this.hitStop -= real;
      this.physics.world.pause();
      this.vfx.update(real * 0.15);
      this.updateCamera(real);
      return;
    }
    if (this.physics.world.isPaused) this.physics.world.resume();

    let dt = real;
    if (this.gameOver) {
      this.slowMo -= real;
      if (this.slowMo > 0) dt = real / 3;
      else {
        this.physics.world.timeScale = 1;
        if (!this.announced) {
          this.announced = true;
          this.events.emit('match-over', { result: this.result });
        }
      }
      for (const f of this.fighters) if (f.alive) f.settle();
      this.level.update(dt);
      this.drawWorld(dt, real);
      return;
    }

    this.clock += dt;
    if (this.intro > 0) {
      this.intro -= dt;
      if (this.intro <= 0) this.fx.emit('fight', {});
      for (const f of this.fighters) {
        f.standing = this.level.standingOn(f);
        f.control(IDLE, dt);
      }
      this.drawWorld(dt, real);
      return;
    }

    for (const f of this.fighters) f.standing = f.alive ? this.level.standingOn(f) : null;
    const p = this.player;
    if (p.alive) {
      if (this.playerBrain) {
        this.think(this.playerBrain, p, dt);
      } else if (!p.pulled) {
        p.control({
          move: keys.D.isDown - keys.A.isDown,
          jump: Phaser.Input.Keyboard.JustDown(keys.W),
          jumpHeld: keys.W.isDown,
          drop: Phaser.Input.Keyboard.JustDown(keys.S),
          fastFall: keys.S.isDown
        }, dt);
      }
    }
    if (this.ai?.alive) this.think(this.brain, this.ai, dt);
    for (const f of this.dummies) if (f.alive && !f.pulled) f.control(IDLE, dt);

    this.magic.updateCasts(dt);
    this.level.update(dt);
    this.magic.update(dt);
    this.magic.pull();

    for (const f of this.fighters) {
      if (f.alive) {
        f.settle();
        // gone over the edge
        if (f.cy > C.KILL_Y || f.cx < -200 || f.cx > C.ARENA_W + 200) this.ko(f, 'void');
      } else if (f.respawnAt && this.clock >= f.respawnAt) {
        f.reset(f.home.x, f.home.y);
        f.rig.action('respawn');
        this.fx.emit('respawn', { fighter: f });
      }
    }
    this.drawWorld(dt, real);
  }

  drawWorld(dt, real) {
    this.overhead.clear();
    for (const f of this.fighters) {
      f.draw(dt);
      if (!f.alive) continue;
      const x = f.cx - 28, y = f.y - 124;
      this.overhead.fillStyle(0x0b0d12, 0.8).fillRect(x - 2, y - 2, 60, 11);
      this.overhead.fillStyle(f.colour, 1).fillRect(x, y, 56 * (f.hp / C.MAX_HP), 7);
      if (f.casting?.need) {
        this.overhead.fillStyle(0x0b0d12, 0.8).fillRect(x - 2, y - 14, 60, 9);
        this.overhead.fillStyle(0xffc53d, 1).fillRect(x, y - 12, 56 * Math.min(1, f.casting.time / f.casting.need), 5);
      }
    }
    this.vfx.update(dt);
    this.background?.update?.(this.clock, dt);
    this.updateCamera(real);
  }

  // keeps both fighters in frame, zooming in when they close on each other
  updateCamera(dt, snap = false) {
    const camera = this.cameras.main;
    const alive = this.fighters.filter((f) => f.alive && f.cy < C.FLOOR_Y + 180);
    const watched = (this.aiEnabled ? alive : [this.player].filter((f) => f.alive));
    let target = this.view;
    if (watched.length) {
      const xs = watched.map((f) => f.cx), ys = watched.map((f) => f.cy);
      const dx = Math.max(...xs) - Math.min(...xs), dy = Math.max(...ys) - Math.min(...ys);
      const zoom = this.aiEnabled && watched.length > 1
        ? Math.max(0.6, Math.min(1.05, C.VIEW_W / (dx + 560), C.VIEW_H / (dy + 330))) : 0.85;
      const w = C.VIEW_W / zoom, h = C.VIEW_H / zoom;
      const x = Math.max(w / 2, Math.min(C.ARENA_W - w / 2, (Math.max(...xs) + Math.min(...xs)) / 2));
      // keep the ground low in the frame
      const top = -300, bottom = 730;
      const y = h >= bottom - top ? (top + bottom) / 2 : Math.max(top + h / 2, Math.min(bottom - h / 2, (Math.max(...ys) + Math.min(...ys)) / 2 - 40));
      target = { x, y, zoom };
    }
    if (!target) target = { x: C.VIEW_W / 2, y: C.VIEW_H / 2, zoom: 1 };
    const k = snap || !this.view ? 1 : 1 - Math.exp(-5 * dt);
    const from = this.view || target;
    this.view = {
      x: from.x + (target.x - from.x) * k,
      y: from.y + (target.y - from.y) * k,
      zoom: from.zoom + (target.zoom - from.zoom) * k
    };
    camera.setZoom(this.view.zoom);
    camera.setScroll(this.view.x - C.VIEW_W / 2, this.view.y - C.VIEW_H / 2);
  }
}
