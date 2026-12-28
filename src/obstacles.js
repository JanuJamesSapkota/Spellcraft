// obstacles.js - draws the random layout and runs its behaviour in the Arena.
import { generateArena, MOVE_RANGE, SAW_RADIUS } from './arena.js';

const TEAL = 0x26a69a, BLACK = 0x111111, SPIKE_RED = 0xc0392b;
const SPIKE_DAMAGE = 15, SPIKE_SAFE_MS = 1000; // short grace period between spike hits
const SAW_DAMAGE = 20, SAW_SPIN = 7; // spin in radians per second
const BREAK_AFTER = 2; // seconds of standing
const MOVE_SPEED = 90;
const SOLID = ['crate', 'wall', 'pillar', 'topBlock', 'solidPlatform'];
const ON_FLOOR = ['crate', 'wall', 'pillar'];

export const isGrounded = (body) => body.blocked.down || body.touching.down;

// the two halves of the cracked platform, matching the whiteboard drawing (200x32)
const LEFT = [0, 0, 104, 0, 92, 10, 108, 18, 94, 32, 0, 32];
const RIGHT = [104, 0, 200, 0, 200, 32, 94, 32, 108, 18, 92, 10];

function points(list) {
  const out = [];
  for (let i = 0; i < list.length; i += 2) out.push({ x: list[i], y: list[i + 1] });
  return out;
}

function drawPiece(scene, o) {
  const g = scene.add.graphics().setPosition(o.x, o.y);
  if (o.type === 'breakable') {
    g.fillStyle(TEAL).lineStyle(3, BLACK);
    for (const half of [LEFT, RIGHT]) {
      g.fillPoints(points(half), true);
      g.strokePoints(points(half), true);
    }
    for (const [a, b, c, d] of [[28, 0, 38, 14], [38, 14, 28, 22], [62, 0, 56, 10], [56, 10, 66, 20], [142, 4, 150, 18], [150, 18, 140, 24], [174, 2, 168, 14], [168, 14, 180, 22]]) {
      g.lineBetween(a, b, c, d);
    }
  } else {
    g.fillStyle(SOLID.includes(o.type) ? BLACK : TEAL).fillRect(0, 0, o.w, o.h);
  }
  return g;
}

function drawSpikes(scene, s) {
  const g = scene.add.graphics().fillStyle(SPIKE_RED);
  const flat = s.face === 'top' || s.face === 'bottom';
  const count = flat ? Math.floor(s.w / 34) : 2;
  const step = (flat ? s.w : s.h) / count; // room for each spike
  const base = flat ? 22 : 12; // narrower than step, leaving gaps between spikes
  for (let i = 0; i < count; i++) {
    const x = s.x + (flat ? i * step + (step - base) / 2 : 0);
    const y = s.y + (flat ? 0 : i * step + (step - base) / 2);
    if (s.face === 'top') g.fillTriangle(x, y + s.h, x + base, y + s.h, x + base / 2, y);
    if (s.face === 'bottom') g.fillTriangle(x, y, x + base, y, x + base / 2, y + s.h);
    if (s.face === 'left') g.fillTriangle(x + s.w, y, x + s.w, y + base, x, y + base / 2);
    if (s.face === 'right') g.fillTriangle(x, y, x, y + base, x + s.w, y + base / 2);
  }
}

// a toothed disc, drawn around its own centre so it can spin
function drawSaw(scene, o) {
  const g = scene.add.graphics().setPosition(o.x + SAW_RADIUS, o.y + SAW_RADIUS);
  const teeth = 10, outline = [];
  for (let i = 0; i < teeth * 2; i++) {
    const angle = (i / (teeth * 2)) * Math.PI * 2;
    const r = i % 2 ? SAW_RADIUS * 0.72 : SAW_RADIUS;
    outline.push({ x: Math.cos(angle) * r, y: Math.sin(angle) * r });
  }
  g.fillStyle(0x6b6f76).lineStyle(2, BLACK);
  g.fillPoints(outline, true);
  g.strokePoints(outline, true);
  g.fillStyle(SPIKE_RED).fillCircle(0, 0, 8);
  g.lineBetween(-18, 0, 18, 0);
  return g;
}

export function createObstacles(scene) {
  return generateArena().map((o) => {
    if (o.type === 'saw') { // nothing to stand on, it only hurts
      o.art = drawSaw(scene, o);
      return o;
    }
    // moving platforms get a track line showing how far they travel
    if (o.type === 'moving') {
      const y = o.y + o.h / 2, from = o.x + o.w / 2 - MOVE_RANGE, to = from + MOVE_RANGE * 2;
      scene.add.graphics().lineStyle(4, 0x6b6f76).lineBetween(from, y, to, y)
        .fillStyle(0x6b6f76).fillCircle(from, y, 7).fillCircle(to, y, 7);
    }
    o.art = drawPiece(scene, o);
    o.zone = scene.add.zone(o.x + o.w / 2, o.y + o.h / 2, o.w, o.h);
    scene.physics.add.existing(o.zone, o.type !== 'moving'); // static unless it moves
    const body = o.zone.body;
    if (o.type === 'moving') {
      body.setAllowGravity(false).setImmovable(true);
      body.setVelocityX(MOVE_SPEED);
      o.homeX = o.zone.x;
    }
    // teal platforms can be jumped up through; black blocks are solid all round
    if (!SOLID.includes(o.type)) {
      body.checkCollision.down = body.checkCollision.left = body.checkCollision.right = false;
    }
    if (o.spikes) drawSpikes(scene, o.spikes);
    o.stood = 0;
    return o;
  });
}

export function breakPlatform(scene, o) {
  if (o.broken) return;
  o.broken = true;
  o.zone.body.enable = false;
  scene.tweens.add({ targets: o.art, y: o.y + 250, alpha: 0, duration: 700, ease: 'Quad.easeIn' });
}

export function updateObstacles(scene, dt) {
  for (const o of scene.obstacles) {
    if (o.type === 'saw') {
      o.art.rotation += SAW_SPIN * dt;
      const cx = o.x + SAW_RADIUS, cy = o.y + SAW_RADIUS;
      for (const f of scene.combatants) {
        const b = f.physicsZone.body;
        const near = Math.hypot(cx - Math.max(b.left, Math.min(cx, b.right)), cy - Math.max(b.top, Math.min(cy, b.bottom)));
        hurt(scene, f, SAW_DAMAGE, near < SAW_RADIUS - 4);
      }
      continue;
    }
    if (o.type === 'moving') {
      const body = o.zone.body;
      if (o.zone.x >= o.homeX + MOVE_RANGE) body.setVelocityX(-MOVE_SPEED);
      if (o.zone.x <= o.homeX - MOVE_RANGE) body.setVelocityX(MOVE_SPEED);
      o.art.x = o.zone.x - o.w / 2;
    }
    if (o.type === 'breakable' && !o.broken) {
      const stoodOn = scene.combatants.some((f) => {
        const b = f.physicsZone.body;
        return b.enable && isGrounded(b) && Math.abs(b.bottom - o.y) < 6 && b.right > o.x && b.left < o.x + o.w;
      });
      o.stood = stoodOn ? o.stood + dt : 0;
      // flicker as a warning just before it goes
      o.art.alpha = o.stood > BREAK_AFTER / 2 && Math.floor(o.stood * 10) % 2 ? 0.5 : 1;
      if (o.stood >= BREAK_AFTER) breakPlatform(scene, o);
    }
    const s = o.spikes;
    if (!s) continue;
    for (const f of scene.combatants) {
      const b = f.physicsZone.body;
      hurt(scene, f, SPIKE_DAMAGE, b.right > s.x && b.left < s.x + s.w && b.bottom > s.y && b.top < s.y + s.h);
    }
  }
}

// damage a fighter touching a hazard, with a short grace period between hits
function hurt(scene, f, amount, touching) {
  if (!touching || !f.physicsZone.body.enable || f.hp <= 0 || scene.time.now < (f.spikeSafeUntil || 0)) return;
  f.spikeSafeUntil = scene.time.now + SPIKE_SAFE_MS;
  scene.damage(f, amount);
}

// The black block or breakable platform at this point, if any. Teal platforms let spells through.
export function obstacleAt(scene, x, y, radius) {
  return scene.obstacles.find((o) => {
    if (o.broken || !(SOLID.includes(o.type) || o.type === 'breakable')) return false;
    const left = o.zone.x - o.w / 2;
    const dx = x - Math.max(left, Math.min(x, left + o.w));
    const dy = y - Math.max(o.y, Math.min(y, o.y + o.h));
    return Math.hypot(dx, dy) < radius;
  });
}

// Everything the AI can stand on right now. Pillars split the floor in two.
export function surfacesFor(scene, floorY, minX, maxX) {
  const live = scene.obstacles.filter((o) => o.type !== 'saw' && !o.broken);
  const surfaces = live.map((o) => {
    const x1 = o.zone.x - o.w / 2;
    const top = o.spikes?.face === 'top' ? [o.spikes.x, o.spikes.x + o.spikes.w] : null;
    return { x1, x2: x1 + o.w, y: o.y, bottom: o.y + o.h, solid: SOLID.includes(o.type), spikes: top };
  });
  let from = minX;
  for (const pillar of live.filter((o) => o.type === 'pillar').sort((a, b) => a.x - b.x)) {
    surfaces.push({ x1: from, x2: pillar.x, y: floorY, bottom: floorY + 100 });
    from = pillar.x + pillar.w;
  }
  surfaces.push({ x1: from, x2: maxX, y: floorY, bottom: floorY + 100 });
  return surfaces;
}

export const sawsFor = (scene) => scene.obstacles
  .filter((o) => o.type === 'saw')
  .map((o) => ({ x: o.x + SAW_RADIUS, y: o.y + SAW_RADIUS, r: SAW_RADIUS - 4 }));

// highest solid surface at x, so practice dummies don't spawn inside a block
export function surfaceAt(scene, x, floorY) {
  const tops = scene.obstacles
    .filter((o) => ON_FLOOR.includes(o.type) && x + 22 > o.x && x - 22 < o.x + o.w)
    .map((o) => o.y);
  return Math.min(floorY, ...tops);
}
