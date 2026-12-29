// magic.js - the rules of every spell. No art here: vfx.js draws what it finds.
import * as C from '../config.js';

export class Magic {
  constructor(arena) {
    this.arena = arena;
    this.projectiles = []; // { id, kind: 'bolt'|'fireball', x, y, vx, vy, size, damage, owner }
    this.spheres = [];     // { id, x, y, timeLeft, owner }
    this.fields = [];      // { id, owner, timeLeft, hits }
    this.nextId = 1;
  }

  fieldOf(fighter) { return this.fields.find((f) => f.owner === fighter); }
  sphereOf(fighter) { return this.spheres.find((s) => s.owner === fighter); }

  // begin a spell from a recognised stroke (points are world coordinates)
  startCast(fighter, shape, points, aim, zoom = 1) {
    const { arena } = this;
    if (!fighter.alive || fighter.casting) return false;
    const note = (text) => arena.note(fighter, text);
    if (!shape) { note('Not recognised'); return false; }
    // Circle and line gestures are context-sensitive: a circle around yourself
    // becomes Aegis; a line crossing a hostile projectile becomes Repel.
    let spell = shape;
    if (shape === 'circle' && circleSurrounds(points, fighter, zoom)) {
      spell = 'aegis';
      if (this.fieldOf(fighter)) { note('Aegis already active'); return false; }
    }
    if (spell === 'spiral' && this.sphereOf(fighter)) { note('Black hole still active'); return false; }
    if (shape === 'line' && this.tryRepel(fighter, points)) { note('Repel!'); return true; }
    if (spell === 'line') {
      if (arena.clock < fighter.nextBoltAt) return false;
      fighter.nextBoltAt = arena.clock + C.BOLT_COOLDOWN;
    }
    const direction = aim || { x: fighter.facing, y: 0 };
    fighter.aim = direction;
    if (Math.abs(direction.x) > 0.2) fighter.facing = Math.sign(direction.x);
    fighter.casting = { spell, points, time: 0, need: C.CAST_TIME[spell], aim: direction };
    arena.fx.emit('cast-start', { fighter, spell, duration: C.CAST_TIME[spell], points });
    note(spell === 'aegis' ? 'Casting Aegis...' : 'Casting...');
    return true;
  }

  updateCasts(dt) {
    for (const fighter of this.arena.fighters) {
      const c = fighter.casting;
      if (!c || !fighter.alive) continue;
      c.time += dt;
      if (c.time < c.need) continue;
      fighter.casting = null;
      this.cast(fighter, c.spell, c.points, c.aim);
    }
  }

  cast(fighter, spell, points, aim) {
    const { arena } = this;
    let x = fighter.cx, y = fighter.cy;
    fighter.rig.action('cast', { spell, aim });
    if (spell === 'aegis') {
      const field = { id: this.nextId++, owner: fighter, timeLeft: C.AEGIS_TIME, hits: C.AEGIS_HITS };
      this.fields.push(field);
      arena.fx.emit('aegis-start', { field });
    } else if (spell === 'line') {
      this.shoot(fighter, 'bolt', aim, C.BOLT_SPEED, C.DAMAGE.bolt, 20);
    } else if (spell === 'circle') {
      this.shoot(fighter, 'fireball', aim, C.FIREBALL_SPEED, C.DAMAGE.fireball, 26);
    } else if (spell === 'zigzag') {
      this.lightning(fighter, aim);
    } else if (spell === 'spiral') {
      // Black Hole sits where the spiral was drawn
      x = points.reduce((s, p) => s + p.x, 0) / points.length;
      y = points.reduce((s, p) => s + p.y, 0) / points.length;
      const sphere = { id: this.nextId++, x, y, timeLeft: C.SPHERE_TIME, owner: fighter };
      this.spheres.push(sphere);
      arena.fx.emit('blackhole-start', { sphere });
    }
    arena.note(fighter, { aegis: 'Aegis!', line: 'Magic bolt!', circle: 'Fireball!', zigzag: 'Lightning!', spiral: 'Black hole!' }[spell]);
    arena.fx.emit('cast', { fighter, spell, x, y, aim });
  }

  shoot(owner, kind, direction, speed, damage, size) {
    const p = {
      id: this.nextId++, kind, owner, damage, size,
      x: owner.cx + direction.x * 40, y: owner.cy + direction.y * 40,
      vx: direction.x * speed, vy: direction.y * speed
    };
    this.projectiles.push(p);
    this.arena.fx.emit('projectile-spawn', { p });
  }

  // a shield soaks one hit; it pops after AEGIS_HITS
  absorb(field, x, y) {
    field.hits -= 1;
    this.arena.fx.emit('aegis-hit', { field, x, y });
    if (field.hits <= 0) {
      this.fields = this.fields.filter((f) => f !== field);
      this.arena.fx.emit('aegis-end', { field, broken: true });
    }
  }

  lightning(caster, direction) {
    const { arena } = this;
    const startX = caster.cx + direction.x * 30;
    const startY = caster.cy + direction.y * 30;
    let range = C.LIGHTNING_RANGE;
    // stop at the first solid thing on the way, shattering breakables
    for (let d = 0; d < range; d += 8) {
      const wall = arena.level.solidAt(startX + direction.x * d, startY + direction.y * d, 6);
      if (!wall) continue;
      if (wall.type === 'breakable') arena.level.breakPiece(wall, 'spell');
      range = d;
    }
    // an opposing Aegis bubble stops the strike where it first touches the edge
    let blocker = null;
    for (const field of this.fields) {
      if (field.owner === caster) continue;
      const cx = field.owner.cx, cy = field.owner.cy;
      const t = (cx - startX) * direction.x + (cy - startY) * direction.y;
      const gap = Math.hypot(cx - (startX + direction.x * t), cy - (startY + direction.y * t));
      if (t <= 0 || gap >= C.AEGIS_RADIUS) continue;
      const entry = t - Math.sqrt(C.AEGIS_RADIUS ** 2 - gap ** 2);
      if (entry < range && entry >= 0) {
        range = entry;
        blocker = field;
      }
    }
    const endX = startX + direction.x * range, endY = startY + direction.y * range;
    arena.fx.emit('lightning', { x1: startX, y1: startY, x2: endX, y2: endY, owner: caster, blocked: Boolean(blocker) });
    if (blocker) this.absorb(blocker, endX, endY);
    for (const f of arena.fighters) {
      if (f === caster || !f.alive) continue;
      const along = Math.max(0, Math.min(range, (f.cx - startX) * direction.x + (f.cy - startY) * direction.y));
      if (Math.hypot(f.cx - (startX + direction.x * along), f.cy - (startY + direction.y * along)) < 55) {
        arena.damage(f, C.DAMAGE.lightning, { source: 'lightning', by: caster, dirX: direction.x, dirY: direction.y });
        if (f.alive) arena.launch(f, direction.x * C.LIGHTNING_KNOCKBACK, -180);
      }
    }
  }

  // A line gesture becomes Repel only when it crosses a hostile projectile.
  // The stroke's start-to-end direction decides where it flies.
  tryRepel(caster, points) {
    if (points.length < 2) return false;
    const first = points[0], last = points[points.length - 1];
    const length = Math.hypot(last.x - first.x, last.y - first.y);
    if (length < 20) return false;
    const direction = { x: (last.x - first.x) / length, y: (last.y - first.y) / length };
    for (const p of this.projectiles) {
      if (p.owner === caster) continue;
      const crossed = points.some((b, i) => {
        if (!i) return false;
        const a = points[i - 1], sx = b.x - a.x, sy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * sx + (p.y - a.y) * sy) / (sx * sx + sy * sy || 1)));
        return Math.hypot(p.x - (a.x + sx * t), p.y - (a.y + sy * t)) <= p.size + 18;
      });
      if (!crossed) continue;
      const speed = Math.hypot(p.vx, p.vy) || C.BOLT_SPEED;
      p.vx = direction.x * speed;
      p.vy = direction.y * speed;
      p.owner = caster;
      this.arena.fx.emit('repel', { p, fighter: caster, x: p.x, y: p.y });
      return true;
    }
    return false;
  }

  update(dt) {
    const { arena } = this;
    for (const field of [...this.fields]) {
      field.timeLeft -= dt;
      if (field.timeLeft <= 0 || !field.owner.alive) {
        this.fields = this.fields.filter((f) => f !== field);
        arena.fx.emit('aegis-end', { field, broken: false });
      }
    }

    this.projectiles = this.projectiles.filter((p) => {
      p.x += (p.vx + arena.level.wind * 0.35) * dt;
      p.y += p.vy * dt;
      const end = (reason) => { arena.fx.emit('projectile-end', { p, reason, x: p.x, y: p.y }); return false; };
      // Aegis absorbs hostile projectiles before fighter hit detection
      const shield = this.fields.find((f) => f.owner !== p.owner &&
        Math.hypot(p.x - f.owner.cx, p.y - f.owner.cy) < C.AEGIS_RADIUS + p.size);
      if (shield) {
        this.absorb(shield, p.x, p.y);
        return end('shield');
      }
      const hit = arena.fighters.find((f) => f !== p.owner && f.alive &&
        Math.hypot(p.x - f.cx, p.y - f.cy) < p.size + 55);
      if (hit) {
        this.strike(p, hit);
        return end('hit');
      }
      const wall = arena.level.solidAt(p.x, p.y, p.size / 2);
      if (wall) {
        if (wall.type === 'breakable') arena.level.breakPiece(wall, 'spell');
        return end('wall');
      }
      if (p.x < -250 || p.x > C.ARENA_W + 250 || p.y < C.CEILING_Y || p.y > C.KILL_Y) return end('expire');
      return true;
    });

    for (const sphere of [...this.spheres]) {
      sphere.timeLeft -= dt;
      if (sphere.timeLeft <= 0) {
        this.spheres = this.spheres.filter((s) => s !== sphere);
        arena.fx.emit('blackhole-end', { sphere });
      }
    }
  }

  // damage and knockback from a projectile
  strike(p, hit) {
    const speed = Math.hypot(p.vx, p.vy) || 1;
    const dirX = p.vx / speed, dirY = p.vy / speed;
    this.arena.damage(hit, p.damage, { source: p.kind, by: p.owner, x: p.x, y: p.y, dirX, dirY });
    if (!hit.alive) {
      hit.rig.action('blow', { vx: dirX * 500, vy: -350 });
      return;
    }
    if (p.kind === 'fireball') {
      // push away from where the fireball struck, with an upward launch
      const side = Math.sign(hit.cx - p.x) || Math.sign(dirX) || 1;
      this.arena.launch(hit, side * C.KNOCKBACK, p.vy < 0 ? p.vy * 0.35 - C.KNOCKUP : -C.KNOCKUP);
    } else {
      this.arena.launch(hit, dirX * C.BOLT_KNOCKBACK, dirY * C.BOLT_KNOCKBACK - 120);
    }
  }

  // A black hole takes priority over input and AI movement: velocity is set
  // directly, so nothing else can cancel the attraction.
  pull() {
    for (const fighter of this.arena.fighters) {
      if (!fighter.alive) continue;
      const body = fighter.body;
      let nearest = null, best = C.PULL_REACH;
      for (const s of this.spheres) {
        if (s.owner === fighter) continue;
        const d = Math.hypot(s.x - fighter.cx, s.y - fighter.cy);
        if (d > 0 && d <= best) { nearest = s; best = d; }
      }
      if (nearest) {
        const dx = nearest.x - fighter.cx, dy = nearest.y - fighter.cy;
        // strong close up, weak near the edge
        const speed = C.PULL_SPEED * 2 * Math.pow(Math.max(0, 1 - best / C.PULL_RANGE), 1.5);
        fighter.pulled = true;
        fighter.kbX = 0; // cancels any launch in progress
        body.setAllowGravity(false);
        body.setVelocity(dx / best * speed, dy / best * speed);
      } else if (fighter.pulled) {
        fighter.pulled = false;
        body.setAllowGravity(true);
      }
    }
  }
}

// A circle becomes Aegis only when drawn around the caster. `zoom` turns world
// size back into screen size, so the gesture feels the same when zoomed out.
export function circleSurrounds(points, caster, zoom = 1) {
  if (points.length < 8) return false;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const centreX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const centreY = (Math.min(...ys) + Math.max(...ys)) / 2;
  const radius = (Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys)) / 4;
  return radius * zoom >= 20 && radius * zoom <= 150 &&
    Math.hypot(centreX - caster.cx, centreY - caster.cy) <= radius * 0.6;
}
