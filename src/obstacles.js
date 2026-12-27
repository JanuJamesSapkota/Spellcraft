// obstacles.js - draws the random layout and runs its behaviour in the Arena.
import { generateArena, MOVE_RANGE } from './arena.js';

const TEAL = 0x26a69a, BLACK = 0x111111, SPIKE_RED = 0xc0392b;
const SPIKE_DAMAGE = 15, SPIKE_SAFE_MS = 1000; // short grace period between spike hits
const BREAK_AFTER = 2; // seconds of standing
const MOVE_SPEED = 90;
const SOLID = ['crate', 'bigBlock', 'pillar'];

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
  const count = flat ? 5 : 3;
  const step = (flat ? s.w : s.h) / count;
  for (let i = 0; i < count; i++) {
    const x = s.x + (flat ? i * step : 0), y = s.y + (flat ? 0 : i * step);
    if (s.face === 'top') g.fillTriangle(x, y + s.h, x + step, y + s.h, x + step / 2, y);
    if (s.face === 'bottom') g.fillTriangle(x, y, x + step, y, x + step / 2, y + s.h);
    if (s.face === 'left') g.fillTriangle(x + s.w, y, x + s.w, y + step, x, y + step / 2);
    if (s.face === 'right') g.fillTriangle(x, y, x, y + step, x + s.w, y + step / 2);
  }
}

export function createObstacles(scene) {
  return generateArena().map((o) => {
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
      if (!b.enable || f.hp <= 0 || scene.time.now < (f.spikeSafeUntil || 0)) continue;
      if (b.right > s.x && b.left < s.x + s.w && b.bottom > s.y && b.top < s.y + s.h) {
        f.spikeSafeUntil = scene.time.now + SPIKE_SAFE_MS;
        scene.damage(f, SPIKE_DAMAGE);
      }
    }
  }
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

// highest solid surface at x, so practice dummies don't spawn inside a block
export function surfaceAt(scene, x, floorY) {
  const tops = scene.obstacles
    .filter((o) => SOLID.includes(o.type) && x + 22 > o.x && x - 22 < o.x + o.w)
    .map((o) => o.y);
  return Math.min(floorY, ...tops);
}
