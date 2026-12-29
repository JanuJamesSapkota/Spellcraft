// world.js - runs one arena: pieces you stand on, things that hurt, and the
// theme's own mechanics. Themes only talk to the game through this object.
import * as C from '../config.js';
import { drawFrame } from '../themes/kit.js';

const MOVE_SPEED = 110;
const overlapRect = (body, r) => body.right > r.x && body.left < r.x + r.w && body.bottom > r.y && body.top < r.y + r.h;
const overlapCircle = (body, x, y, radius) =>
  Math.hypot(x - Math.max(body.left, Math.min(x, body.right)), y - Math.max(body.top, Math.min(y, body.bottom))) < radius;

export class World {
  constructor(arena, theme, layout) {
    this.arena = arena;
    this.theme = theme;
    this.layout = layout;
    this.time = 0;
    this.wind = 0; // sideways drift in px/s, set by theme mechanics
    this.pieces = [];
    this.colliders = []; // the zones fighters bump into (live array)
    this.hazards = [];
    this.shots = [];
    this.blasts = [];
    this.zones = [];
    this.nextId = 1;
    for (const side of ['left', 'right']) {
      if (!layout.walls?.[side]) continue;
      this.addPiece({ type: 'solid', skin: 'boundary', x: side === 'left' ? 0 : C.ARENA_W - C.WALL, y: C.CEILING_Y, w: C.WALL, h: C.FLOOR_Y - C.CEILING_Y });
    }
    for (const piece of layout.pieces) this.addPiece(piece);
    for (const hazard of layout.hazards || []) this.addHazard(hazard);
    this.mechanics = theme.createMechanics?.(this) || null;
  }

  // ---------- what themes can use ----------
  get scene() { return this.arena; }
  get fx() { return this.arena.fx; }
  get fighters() { return this.arena.fighters; }
  get projectiles() { return this.arena.magic.projectiles; }
  get spheres() { return this.arena.magic.spheres; }
  random() { return Math.random(); }
  hurt(fighter, amount, info = {}) { this.arena.damage(fighter, amount, info); }
  launch(fighter, vx, vy) { this.arena.launch(fighter, vx, vy); }
  kill(fighter, source) { this.arena.ko(fighter, source); }
  // tell effects and sound that something themed happened
  signal(name, data = {}) { this.fx.emit('theme', { name, ...data }); }

  addPiece(piece) {
    const scene = this.arena;
    piece.id = this.nextId++;
    piece.alive = true;
    piece.stood = 0;
    piece.homeX = piece.x;
    piece.homeY = piece.y;
    piece.moveDir = 1;
    if (piece.type === 'breakable' && !piece.crumble) piece.crumble = { after: 2 };
    const zone = scene.add.zone(piece.x + piece.w / 2, piece.y + piece.h / 2, piece.w, piece.h);
    scene.physics.add.existing(zone, !piece.move);
    zone.piece = piece;
    const body = zone.body;
    if (piece.move) {
      body.setAllowGravity(false).setImmovable(true);
      body.setVelocity(piece.move.axis === 'x' ? (piece.move.speed || MOVE_SPEED) : 0,
        piece.move.axis === 'y' ? (piece.move.speed || MOVE_SPEED) : 0);
    }
    // jump-through platforms can be entered from below and the sides
    if (piece.type === 'platform') body.checkCollision.down = body.checkCollision.left = body.checkCollision.right = false;
    piece.zone = zone;
    piece.art = scene.add.container(piece.x, piece.y).setDepth(piece.type === 'ground' ? -1 : 0);
    const skin = this.theme.skinPiece?.(scene, piece);
    if (skin) piece.art.add(skin);
    piece.art.add(drawFrame(scene, piece, this.theme));
    this.pieces.push(piece);
    this.colliders.push(zone);
    return piece;
  }

  // reposition a piece by hand (it won't carry riders; use `move` for that)
  movePiece(piece, x, y) {
    piece.x = x;
    piece.y = y;
    piece.zone.body.reset(x + piece.w / 2, y + piece.h / 2);
    piece.art.setPosition(x, y);
  }

  breakPiece(piece, cause = 'weight') {
    if (!piece.alive) return;
    piece.alive = false;
    piece.zone.body.enable = false;
    this.fx.emit('break', { piece, cause });
    this.arena.tweens.add({ targets: piece.art, y: piece.y + 220, alpha: 0, duration: 700, ease: 'Quad.easeIn' });
    if (piece.crumble?.respawn) piece.respawnAt = this.time + piece.crumble.respawn;
  }

  restorePiece(piece) {
    // never reappear inside someone
    if (this.fighters.some((f) => f.alive && overlapRect(f.body, piece))) return;
    piece.alive = true;
    piece.stood = 0;
    piece.respawnAt = 0;
    piece.zone.body.enable = true;
    this.arena.tweens.killTweensOf(piece.art);
    piece.art.setPosition(piece.x, piece.y).setAlpha(1);
    this.fx.emit('restore', { piece });
  }

  addHazard(hazard) {
    hazard.id = this.nextId++;
    hazard.homeX = hazard.x;
    hazard.homeY = hazard.y;
    hazard.state = hazard.cycle ? 'idle' : 'active';
    hazard.activeIn = 0;
    hazard.art = this.theme.skinHazard?.(this.arena, hazard) || defaultHazardArt(this.arena, hazard);
    this.hazards.push(hazard);
    return hazard;
  }

  removeHazard(hazard) {
    hazard.art?.destroy?.();
    this.hazards = this.hazards.filter((h) => h !== hazard);
  }

  // a flying or rolling trap: darts, rocks, boulders, icicles...
  shoot(spec) {
    const shot = {
      vx: 0, vy: 0, r: 12, damage: 10, knockX: 220, knockY: -260, gravity: 0, life: 6,
      kind: 'rock', rolls: false, stopsAtSolid: true, pierces: false, ...spec,
      id: this.nextId++, hit: new Set()
    };
    shot.art = this.theme.skinShot?.(this.arena, shot) || this.arena.add.circle(shot.x, shot.y, shot.r, 0x33363d).setStrokeStyle(3, 0x07080c);
    shot.art.setPosition(shot.x, shot.y).setDepth(15);
    this.shots.push(shot);
    this.fx.emit('shot', { shot });
    return shot;
  }

  // a flashing marker: "something bad is about to happen here"
  warn(x, y, w, h, seconds, kind = 'danger') {
    this.fx.emit('warn', { x, y, w, h, seconds, kind });
  }

  // a telegraphed strike on an area: lightning, eruptions, crushers...
  blast(spec) {
    const blast = { delay: 0.8, damage: 14, knockX: 0, knockY: -300, kind: 'blast', ...spec, id: this.nextId++ };
    blast.timeLeft = blast.delay;
    this.blasts.push(blast);
    this.warn(blast.x, blast.y, blast.w, blast.h, blast.delay, blast.kind);
    return blast;
  }

  // an area that lifts or drags fighters inside it (updrafts, currents)
  addZone(zone) {
    this.zones.push(zone);
    return zone;
  }

  // ---------- questions ----------
  // the solid thing (blocks spells) at this point, if any
  solidAt(x, y, radius) {
    return this.pieces.find((p) => p.alive && p.type !== 'platform' &&
      Math.hypot(x - Math.max(p.x, Math.min(x, p.x + p.w)), y - Math.max(p.y, Math.min(y, p.y + p.h))) < radius);
  }

  standingOn(fighter) {
    const b = fighter.body;
    let found = null;
    for (const p of this.pieces) {
      if (!p.alive || b.right <= p.x || b.left >= p.x + p.w || Math.abs(b.bottom - p.y) > 8) continue;
      // prefer the solid one when straddling two
      if (!found || p.type !== 'platform') found = p;
    }
    return found;
  }

  // everything the AI can stand on or bump into right now
  surfaces() {
    return this.pieces.filter((p) => p.alive).map((p) => ({
      id: p.id, x1: p.x, x2: p.x + p.w, y: p.y, bottom: p.y + p.h,
      solid: p.type !== 'platform', type: p.type, wall: p.skin === 'boundary',
      spikes: p.spikes || null, moving: Boolean(p.move), ice: Boolean(p.ice),
      conveyor: p.conveyor || 0, bounce: p.bounce || 0, crumbles: p.crumble?.after || 0
    }));
  }

  // everything that can hurt, including things still warming up
  dangers() {
    return [
      ...this.hazards.map((h) => ({
        shape: h.shape, x: h.x, y: h.y, w: h.w, h: h.h, r: h.r, damage: h.damage, kind: h.kind,
        state: h.state, activeIn: h.activeIn, lethal: Boolean(h.lethal)
      })),
      ...this.shots.map((s) => ({
        shape: 'circle', x: s.x, y: s.y, r: s.r, vx: s.vx, vy: s.vy, gravity: s.gravity, rolls: s.rolls,
        damage: s.damage, kind: s.kind, state: 'active', activeIn: 0, moving: true
      })),
      ...this.blasts.map((b) => ({
        shape: 'rect', x: b.x, y: b.y, w: b.w, h: b.h, damage: b.damage, kind: b.kind,
        state: 'warn', activeIn: b.timeLeft
      }))
    ];
  }

  // ---------- per frame ----------
  update(dt) {
    this.time += dt;
    for (const piece of this.pieces) this.updatePiece(piece, dt);
    for (const hazard of this.hazards) this.updateHazard(hazard, dt);
    this.updateShots(dt);
    this.updateBlasts(dt);
    for (const zone of this.zones) {
      for (const f of this.fighters) {
        if (!f.alive || !overlapRect(f.body, zone)) continue;
        if (zone.lift) {
          f.body.velocity.y = Math.max(-zone.lift, f.body.velocity.y - (zone.lift * 6 + C.GRAVITY) * dt);
          f.airJumps = C.AIR_JUMPS;
          f.maxFall = 0;
        }
        if (zone.drift) f.body.velocity.x += zone.drift;
      }
    }
    this.mechanics?.update?.(dt);
  }

  updatePiece(p, dt) {
    if (p.move) {
      const body = p.zone.body;
      const { axis, range, speed = MOVE_SPEED } = p.move;
      const home = axis === 'x' ? p.homeX : p.homeY;
      const at = axis === 'x' ? body.x : body.y;
      const set = (v) => (axis === 'x' ? body.setVelocityX(v) : body.setVelocityY(v));
      if (at >= home + range) set(-speed);
      if (at <= home - range) set(speed);
      p.x = body.x;
      p.y = body.y;
      if (p.alive) p.art.setPosition(p.x, p.y);
    }
    if (!p.alive) {
      if (p.respawnAt && this.time >= p.respawnAt) this.restorePiece(p);
      return;
    }
    if (!p.crumble?.after) return;
    const stoodOn = this.fighters.some((f) => f.alive && f.grounded && f.standing === p);
    const before = p.stood;
    p.stood = stoodOn ? p.stood + dt : Math.max(0, p.stood - dt * 2);
    if (stoodOn && !before) this.fx.emit('crumble-warn', { piece: p });
    // flicker just before it goes
    p.art.alpha = p.stood > p.crumble.after / 2 && Math.floor(p.stood * 12) % 2 ? 0.55 : 1;
    if (p.stood >= p.crumble.after) this.breakPiece(p, 'weight');
  }

  updateHazard(h, dt) {
    if (h.cycle) {
      const { on, off, warn = 0.8, offset = 0 } = h.cycle;
      const phase = (this.time + offset) % (on + off);
      const state = phase >= off ? 'active' : phase >= off - warn ? 'warn' : 'idle';
      h.activeIn = state === 'active' ? 0 : off - phase;
      if (state !== h.state) {
        h.state = state;
        if (state !== 'idle') this.fx.emit(state === 'warn' ? 'hazard-warn' : 'hazard-on', { hazard: h });
      }
    }
    h.art?.update?.(h, this.time, dt);
    if (h.state !== 'active') return;
    for (const f of this.fighters) {
      if (!f.alive || this.time < (f.safeUntil.get(h.id) || 0)) continue;
      const touching = h.shape === 'circle' ? overlapCircle(f.body, h.x, h.y, h.r - 4) : overlapRect(f.body, h);
      if (!touching) continue;
      f.safeUntil.set(h.id, this.time + C.HAZARD_GRACE);
      if (h.lethal) { this.kill(f, h.kind); continue; }
      this.hurt(f, h.damage ?? 15, { source: h.kind });
      if (f.alive && (h.knockX || h.knockY)) {
        const side = Math.sign(f.cx - (h.shape === 'circle' ? h.x : h.x + h.w / 2)) || 1;
        this.launch(f, side * (h.knockX || 0), h.knockY || 0);
      }
    }
  }

  updateShots(dt) {
    const shields = this.arena.magic.fields;
    this.shots = this.shots.filter((s) => {
      const gone = (reason) => {
        this.fx.emit('shot-end', { shot: s, reason, x: s.x, y: s.y });
        s.art.destroy();
        return false;
      };
      s.life -= dt;
      if (s.life <= 0) return gone('expire');
      const previousBottom = s.y + s.r;
      s.vy += s.gravity * dt;
      s.x += (s.vx + this.wind * 0.3) * dt;
      s.y += s.vy * dt;
      if (s.rolls) {
        // rest on whatever is underneath, and keep going
        for (const p of this.pieces) {
          if (p.alive && s.vy >= 0 && s.x > p.x && s.x < p.x + p.w && previousBottom <= p.y + 6 && s.y + s.r >= p.y) {
            s.y = p.y - s.r;
            s.vy = 0;
          }
        }
        s.art.rotation += s.vx * dt / s.r;
        const ahead = this.solidAt(s.x + Math.sign(s.vx) * s.r, s.y - 4, 2);
        if (ahead) return gone('wall');
      } else {
        if (s.vx || s.vy) s.art.rotation = Math.atan2(s.vy, s.vx);
        const wall = s.stopsAtSolid && this.solidAt(s.x, s.y, s.r * 0.7);
        if (wall) {
          if (s.breaks && wall.type === 'breakable') this.breakPiece(wall, 'trap');
          return gone('wall');
        }
      }
      s.art.setPosition(s.x, s.y);
      const shield = shields.find((f) => Math.hypot(s.x - f.owner.cx, s.y - f.owner.cy) < C.AEGIS_RADIUS + s.r);
      if (shield) {
        this.arena.magic.absorb(shield, s.x, s.y);
        return gone('shield');
      }
      for (const f of this.fighters) {
        if (!f.alive || s.hit.has(f) || !overlapCircle(f.body, s.x, s.y, s.r)) continue;
        s.hit.add(f);
        const side = Math.sign(s.vx) || Math.sign(f.cx - s.x) || 1;
        this.hurt(f, s.damage, { source: s.kind, x: s.x, y: s.y, dirX: side });
        if (f.alive) this.launch(f, side * s.knockX, s.knockY);
        if (!s.pierces) return gone('hit');
      }
      if (s.x < -200 || s.x > C.ARENA_W + 200 || s.y > C.KILL_Y || s.y < C.CEILING_Y - 100) return gone('expire');
      return true;
    });
  }

  updateBlasts(dt) {
    this.blasts = this.blasts.filter((b) => {
      b.timeLeft -= dt;
      if (b.timeLeft > 0) return true;
      this.fx.emit('blast', { blast: b, kind: b.kind, x: b.x, y: b.y, w: b.w, h: b.h });
      this.theme.skinBlast?.(this.arena, b);
      for (const f of this.fighters) {
        if (!f.alive || !overlapRect(f.body, b)) continue;
        const field = this.arena.magic.fieldOf(f);
        if (field) { this.arena.magic.absorb(field, f.cx, f.cy - 60); continue; }
        this.hurt(f, b.damage, { source: b.kind });
        if (f.alive) this.launch(f, (Math.sign(f.cx - (b.x + b.w / 2)) || 1) * b.knockX, b.knockY);
      }
      b.onFire?.(this);
      return false;
    });
  }

  destroy() {
    this.mechanics?.destroy?.();
  }
}

// plain art for hazards a theme doesn't skin itself
function defaultHazardArt(scene, h) {
  const g = scene.add.graphics().setDepth(1);
  if (h.kind === 'saw') {
    const outline = [];
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2, r = i % 2 ? h.r * 0.72 : h.r;
      outline.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    g.fillStyle(0x9aa0a8).lineStyle(3, 0x07080c).fillPoints(outline, true).strokePoints(outline, true);
    g.fillStyle(0xc0392b).fillCircle(0, 0, 8);
    g.setPosition(h.x, h.y);
    return { update(hz, t) { g.setPosition(hz.x, hz.y); g.rotation = t * 7; }, destroy: () => g.destroy() };
  }
  const draw = (hz) => {
    g.clear();
    if (hz.kind === 'spikes') {
      g.fillStyle(0xc0392b);
      const flat = hz.face === 'top' || hz.face === 'bottom';
      const count = flat ? Math.max(1, Math.floor(hz.w / 26)) : 2;
      const step = (flat ? hz.w : hz.h) / count, base = step * 0.7;
      for (let i = 0; i < count; i++) {
        const x = hz.x + (flat ? i * step + (step - base) / 2 : 0);
        const y = hz.y + (flat ? 0 : i * step + (step - base) / 2);
        if (hz.face === 'bottom') g.fillTriangle(x, y, x + base, y, x + base / 2, y + hz.h);
        else if (hz.face === 'left') g.fillTriangle(x + hz.w, y, x + hz.w, y + base, x, y + base / 2);
        else if (hz.face === 'right') g.fillTriangle(x, y, x, y + base, x + hz.w, y + base / 2);
        else g.fillTriangle(x, y + hz.h, x + base, y + hz.h, x + base / 2, y);
      }
    } else if (hz.state !== 'idle') {
      g.fillStyle(hz.state === 'active' ? 0xff5722 : 0xffc107, hz.state === 'active' ? 0.75 : 0.25);
      if (hz.shape === 'circle') g.fillCircle(hz.x, hz.y, hz.r);
      else g.fillRect(hz.x, hz.y, hz.w, hz.h);
    }
  };
  draw(h);
  return { update: draw, destroy: () => g.destroy() };
}
