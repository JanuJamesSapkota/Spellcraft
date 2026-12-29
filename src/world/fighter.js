// fighter.js - one stick figure: physics body, movement rules and health.
// The player, the AI and the dummies all obey exactly the same rules.
import * as C from '../config.js';
import { createStickman } from '../fx/stickman.js';

const approach = (v, target, step) => (v < target ? Math.min(v + step, target) : Math.max(v - step, target));

export const IDLE = Object.freeze({ move: 0, jump: false, jumpHeld: false, drop: false, fastFall: false });

export class Fighter {
  constructor(arena, { x, y, colour, kind, facing = 1 }) {
    this.arena = arena;
    this.kind = kind; // 'player' | 'ai' | 'dummy'
    this.colour = colour;
    this.home = { x, y };
    this.zone = arena.add.zone(x, y - C.BODY_H / 2).setSize(C.BODY_W, C.BODY_H);
    this.zone.fighter = this;
    arena.physics.add.existing(this.zone);
    this.zone.body.setSize(C.BODY_W, C.BODY_H);
    this.zone.body.setCollideWorldBounds(true);
    this.zone.body.setBounce(0);
    this.rig = createStickman(arena, { colour });
    this.startFacing = facing;
    this.reset(x, y);
  }

  reset(x, y) {
    const body = this.zone.body;
    body.enable = true;
    body.reset(x, y - C.BODY_H / 2);
    body.setAllowGravity(true);
    body.setMaxVelocity(5000, C.MAX_FALL);
    this.hp = C.MAX_HP;
    this.alive = true;
    this.facing = this.startFacing;
    this.aim = { x: this.facing, y: 0 };
    this.casting = null;
    this.kbX = 0;
    this.moveX = 0;
    this.nextBoltAt = 0;
    this.airJumps = C.AIR_JUMPS;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.dropTimer = 0;
    this.maxFall = 0;
    this.wasGrounded = true;
    this.standing = null;
    this.pulled = false;
    this.safeUntil = new Map(); // grace period per hazard
    this.respawnAt = 0;
  }

  get body() { return this.zone.body; }
  get x() { return this.zone.body.center.x; }
  get y() { return this.zone.body.bottom; }      // feet
  get cx() { return this.zone.body.center.x; }
  get cy() { return this.zone.body.center.y; }
  get vx() { return this.zone.body.velocity.x; }
  get vy() { return this.zone.body.velocity.y; }
  get grounded() {
    const b = this.zone.body;
    return (b.blocked.down || b.touching.down) && b.velocity.y >= -1;
  }

  // turn a command (keyboard or AI) into velocity
  control(cmd, dt) {
    const { arena } = this;
    const body = this.body;
    const grounded = this.grounded;
    const under = grounded ? this.standing : null;

    this.dropTimer = Math.max(0, this.dropTimer - dt);
    if (grounded) {
      this.coyote = C.COYOTE;
      this.airJumps = C.AIR_JUMPS;
    } else {
      this.coyote -= dt;
    }
    this.jumpBuffer = cmd.jump ? C.JUMP_BUFFER : this.jumpBuffer - dt;

    if (cmd.drop && under && under.type === 'platform') {
      this.dropTimer = C.DROP_TIME;
      this.coyote = 0;
      arena.fx.emit('drop', { fighter: this });
    }
    let jumped = null;
    if (this.jumpBuffer > 0 && this.coyote > 0) jumped = 'ground';
    else if (this.jumpBuffer > 0 && this.airJumps > 0 && !grounded) jumped = 'air';
    else if (cmd.jumpHeld && grounded) jumped = 'ground';
    if (jumped) {
      body.setVelocityY(jumped === 'air' ? -C.DOUBLE_JUMP : -C.JUMP);
      if (jumped === 'air') this.airJumps--;
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.maxFall = 0;
      this.rig.action(jumped === 'air' ? 'doubleJump' : 'jump');
      arena.fx.emit('jump', { fighter: this, double: jumped === 'air' });
    }
    if (cmd.fastFall && !grounded && body.velocity.y > -150) {
      body.velocity.y = Math.min(C.MAX_FALL, body.velocity.y + C.FAST_FALL * dt);
    }

    const target = cmd.move * C.SPEED;
    this.moveX = under?.ice ? approach(this.moveX, target, C.ICE_ACCEL * dt) : target;
    // a launch is stored separately from walking; it fades in the air and stops quickly on land
    this.kbX *= Math.exp(-(grounded && !jumped ? (under?.ice ? 3 : 15) : C.KNOCK_FADE) * dt);
    if (Math.abs(this.kbX) < 5) this.kbX = 0;
    const wind = arena.level.wind * (grounded ? 0.3 : 1);
    body.setVelocityX(this.moveX + this.kbX + wind + (under?.conveyor || 0));
    if (cmd.move) this.facing = Math.sign(cmd.move);
  }

  // landing, bouncing, fall damage. Runs after movement every frame.
  settle() {
    const { arena } = this;
    const grounded = this.grounded;
    if (!grounded) {
      this.maxFall = Math.max(this.maxFall, this.vy);
    } else if (!this.wasGrounded) {
      const speed = this.maxFall;
      this.maxFall = 0;
      if (this.standing?.bounce) {
        this.body.setVelocityY(-this.standing.bounce);
        this.airJumps = C.AIR_JUMPS;
        arena.fx.emit('bounce', { fighter: this, piece: this.standing });
        this.wasGrounded = false;
        return;
      }
      this.rig.action('land', { speed });
      arena.fx.emit('land', { fighter: this, speed, piece: this.standing });
      if (speed > C.FALL_DAMAGE_THRESHOLD) {
        const hurt = Math.min(C.MAX_FALL_DAMAGE, Math.ceil((speed - C.FALL_DAMAGE_THRESHOLD) * C.FALL_DAMAGE_SCALE));
        arena.damage(this, hurt, { source: 'fall', dirX: 0, dirY: -1 });
      }
    }
    this.wasGrounded = grounded;
  }

  draw(dt) {
    const c = this.casting;
    this.rig.update(dt, {
      x: this.x, y: this.y, vx: this.alive ? this.vx : 0, vy: this.alive ? this.vy : 0,
      grounded: this.grounded, facing: this.facing, aim: this.aim,
      cast: c ? { spell: c.spell, progress: c.need ? Math.min(1, c.time / c.need) : 1 } : null
    });
  }
}
