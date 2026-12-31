// ai.js - the Normal difficulty. Readable rules, with perception and decisions
// kept separate from Phaser. ai/brain.js connects it to the game.
import { BOLT_SPEED, FIREBALL_SPEED } from './config.js';

export function createAIController() {
  return {
    thinkTimer: 0,
    attackTimer: 1.2,
    defenseTimer: 0,
    desiredDirection: 0,
    jumpTimer: 0,
    reactionDelay: 0.55
  };
}

// Decide what the opponent should do from a small, engine-independent snapshot.
// The controller deliberately has imperfect reactions and does not track perfectly.
export function updateAIController(controller, observation, dt) {
  controller.thinkTimer -= dt;
  controller.attackTimer -= dt;
  controller.defenseTimer = Math.max(0, controller.defenseTimer - dt);
  controller.jumpTimer -= dt;

  if (controller.thinkTimer <= 0) {
    const dx = observation.playerX - observation.x;
    const distance = Math.abs(dx);

    // Keep a medium-range gap: approach when far away and reposition if crowded.
    if (distance > 560) controller.desiredDirection = Math.sign(dx);
    else if (distance < 300) controller.desiredDirection = -Math.sign(dx);
    else controller.desiredDirection = 0;

    // Make a new decision only after a short reaction window.
    controller.thinkTimer = controller.reactionDelay;
  }

  let jump = false;
  // Jump occasionally when grounded, with a cooldown to avoid constant hopping.
  if (observation.grounded && controller.jumpTimer <= 0 &&
      Math.abs(observation.playerX - observation.x) < 430 &&
      Math.random() < 0.018) {
    jump = true;
    controller.jumpTimer = 1.15;
  }

  let attack = false;
  let spell = null;
  // Nearest saw or spike within pull range of the player, if any.
  const pullTarget = findHazardPull(observation);
  const incoming = findIncomingProjectile(observation);
  const dx = observation.playerX - observation.x;
  const dy = observation.playerY - observation.y;
  const distance = Math.hypot(dx, dy);

  // While the player is stuck in our Black Hole, fire much faster.
  if (observation.playerInAISphere) controller.attackTimer = Math.min(controller.attackTimer, BLACK_HOLE_FIRE_GAP);

  // Choose a spell from the current situation (health, range, height, whether
  // the player is pinned or charging). Returning null means hold fire this tick.
  // Incoming shots may trigger an early decision only when they are in one
  // of the actual defensive reaction windows. A separate timer prevents the
  // same projectile from bypassing the normal attack cooldown every frame.
  const defensiveThreat = incoming &&
    (incoming.timeToImpact <= 0.28 ||
      (incoming.timeToImpact >= 0.5 && incoming.timeToImpact <= 1.1));
  if (!observation.casting && (controller.attackTimer <= 0 ||
      (defensiveThreat && controller.defenseTimer <= 0)) && distance < 760) {
    spell = chooseSpell(observation, distance, dy, pullTarget, incoming);
    if (spell) {
      attack = true;
      controller.attackTimer = spell === 'spiral' ? 2.2
        : spell === 'aegis' ? 2.6
        : spell === 'repel' ? 0.8
        : spell === 'zigzag' ? 1.9 : 1.65;
      controller.attackTimer += Math.random() * 0.4;
      // Match the player's measured pace: 13 Fireballs in 10s is about 0.77s apart.
      if (observation.playerInAISphere && spell === 'circle') {
        controller.attackTimer = BLACK_HOLE_FIRE_GAP + (Math.random() - 0.5) * 0.2;
      }
      if (spell === 'aegis' || spell === 'repel') {
        controller.defenseTimer = 1.1;
      }
    }
  }

  // Lead moving targets for projectiles. Lightning is effectively instant, so
  // it aims at the player's current position instead of predicting far ahead.
  const projectileSpeed = spell === 'circle' ? FIREBALL_SPEED : spell === 'line' ? BOLT_SPEED : 0;
  const leadTime = projectileSpeed ? Math.min(1.1, distance / projectileSpeed) : 0;
  const vx = observation.playerVelocityX || 0;
  const vy = observation.playerVelocityY || 0;
  const aim = normalise(dx + vx * leadTime, dy + vy * leadTime);

  // Black Hole placement. Defensive (the player is closing in, or the AI is
  // low): sit just behind the player so their own momentum pulls them back and
  // gives the AI room. Offensive (the player is standing or drifting): sit on
  // their likely position so they can be pinned for follow-up spells.
  let targetPoint;
  if (spell === 'repel' && incoming) {
    targetPoint = { x: incoming.x, y: incoming.y };
  } else if (spell === 'aegis') {
    targetPoint = { x: observation.x, y: observation.y };
  } else if (spell === 'spiral' && pullTarget) {
    // Centre the black hole on the hazard so the player is dragged into it.
    targetPoint = pullTarget;
    // Occasionally misplace the hazard pull (about 1 in 7) so it isn't perfect.
    if (Math.random() < HAZARD_PULL_MISS_CHANCE) {
      const angle = Math.random() * Math.PI * 2;
      targetPoint = {
        x: pullTarget.x + Math.cos(angle) * HAZARD_PULL_MISS_OFFSET,
        y: pullTarget.y + Math.sin(angle) * HAZARD_PULL_MISS_OFFSET
      };
    }
  } else if (isDefensive(observation)) {
    const speed = Math.hypot(vx, vy);
    const behind = speed > 10 ? { x: -vx / speed, y: -vy / speed } : { x: Math.sign(observation.x - observation.playerX) || 1, y: 0 };
    targetPoint = { x: observation.playerX + behind.x * 110, y: observation.playerY + behind.y * 110 };
  } else {
    targetPoint = {
      x: observation.playerX + clamp(vx * 0.55, -150, 150),
      y: observation.playerY + clamp(vy * 0.45, -90, 90)
    };
  }

  return { move: controller.desiredDirection, jump, attack, spell, aim, targetPoint };
}

// Hazard pulls sometimes land away from the hazard, so the AI isn't perfect.
const HAZARD_PULL_MISS_CHANCE = 0.15;
const HAZARD_PULL_MISS_OFFSET = 150; // px

// Gap between Fireballs while the player is pinned in our Black Hole (seconds).
const BLACK_HOLE_FIRE_GAP = 0.77;

// Defensive means the player is closing in on the AI, or the AI is low on HP.
function isDefensive(o) {
  const towardAI = Math.sign(o.x - o.playerX) || 1;
  const closingIn = (o.playerVelocityX || 0) * towardAI > 80;
  return closingIn || o.aiHp < 40;
}

// The hazard closest to the player that a black hole placed on it would pull
// them into. The pull only reaches about 359px, so stay within 340px.
function findHazardPull(o) {
  let best = null, bestDistance = 340;
  for (const h of o.hazards || []) {
    const d = Math.hypot(h.x - o.playerX, h.y - o.playerY);
    if (d < bestDistance) { best = h; bestDistance = d; }
  }
  return best;
}

// Priority-based spell choice. Health and situation decide; there are no dice
// rolls and no same-spell restrictions, so repeated Fireballs are allowed.
function chooseSpell(o, distance, verticalGap, pullTarget, incoming) {
  const lowPlayer = o.playerHp <= 40;
  const highPlayer = o.playerHp >= 70;
  const lowAI = o.aiHp < 40;
  const level = Math.abs(verticalGap) < 190;
  const closingIn = isDefensive(o) && o.aiHp >= 40;

  // React to a projectile on a collision course before choosing an attack.
  // Repel is immediate; Aegis needs enough warning for its 0.5s cast.
  if (incoming && incoming.timeToImpact <= (incoming.kind === 'bolt' ? 0.16 : 0.28)) return 'repel';
  if (incoming && incoming.timeToImpact >= 0.5 && incoming.timeToImpact <= 1.1) return 'aegis';

  // 1. Interrupt a charging Black Hole with the instant strike.
  if (o.playerCasting && !o.playerInAISphere && distance <= 600) return 'zigzag';

  // 0. Hazard pull: whenever a Black Hole is free and a saw or spike is in
  // reach of the player, cast it on the hazard to drag them into it.
  if (!o.blackHoleActive && pullTarget && distance < 760) return 'spiral';

  // 2. Player is pinned inside our Black Hole: spam damage while they're stuck.
  if (o.playerInAISphere) return 'circle';

  // 3. Black Hole, one at a time. Defensive when they're closing in or the AI
  // is low; offensive (stun-lock) when they're standing still and the AI is healthy.
  if (!o.blackHoleActive && distance >= 150 && distance <= 420) {
    if (closingIn || lowAI) return 'spiral';
    if (!closingIn && o.aiHp >= 60 && distance <= 300) return 'spiral';
  }

  // 4. Close range: instant Lightning when the player is low, since it can
  // finish them. Otherwise fall through to Fireball below.
  if (distance <= 260 && o.playerHp <= 30) return 'zigzag';

  // 5. Mid range: Fireball for damage. Low-HP players get a Magic Bolt poke
  // when they aren't level, since Fireball is too slow to finish them.
  if (distance <= 520) {
    if (lowPlayer && !level) return 'line';
    return 'circle';
  }

  // 6. Long range: Magic Bolt. Don't keep poking a healthy player from afar;
  // hold fire and close the gap.
  if (highPlayer) return null;
  return 'line';
}

function normalise(x, y) {
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// Find the earliest hostile projectile whose trajectory is approaching the AI.
function findIncomingProjectile(o) {
  let best = null;
  for (const projectile of o.projectiles || []) {
    const speedSq = projectile.vx * projectile.vx + projectile.vy * projectile.vy;
    if (speedSq < 1) continue;
    const rx = projectile.x - o.x, ry = projectile.y - o.y;
    const timeToImpact = -(rx * projectile.vx + ry * projectile.vy) / speedSq;
    if (timeToImpact <= 0 || timeToImpact > 1.1) continue;
    const closestX = projectile.x + projectile.vx * timeToImpact;
    const closestY = projectile.y + projectile.vy * timeToImpact;
    const bodyClearance = projectile.kind === 'bolt' ? projectile.size + 22 : projectile.size + 38;
    if (Math.hypot(closestX - o.x, closestY - o.y) > bodyClearance) continue;
    if (!best || timeToImpact < best.timeToImpact) best = { ...projectile, timeToImpact };
  }
  return best;
}

// Produce a world-coordinate gesture for the selected spell. These points
// still go through the shared classifier; the AI never bypasses recognition.
export function createSpellGesture(shape, x, y, direction, target = null) {
  if (shape === 'line') return createBoltGesture(x, y, direction);
  if (shape === 'repel') {
    const dx = (target?.x ?? x + direction.x * 100) - x;
    const dy = (target?.y ?? y + direction.y * 100) - y;
    const length = Math.hypot(dx, dy) || 1;
    return createBoltGesture(x, y, { x: dx / length, y: dy / length }, Math.max(30, length));
  }

  if (shape === 'circle' || shape === 'aegis') {
    // Fireball circles are ahead of the caster; Aegis circles surround them.
    const centreX = shape === 'aegis' ? x : x + direction.x * 120;
    const centreY = shape === 'aegis' ? y : y + direction.y * 120;
    const radius = shape === 'aegis' ? 68 : 38;
    return Array.from({ length: 65 }, (_, i) => {
      const angle = (i / 64) * Math.PI * 2;
      return { x: centreX + Math.cos(angle) * radius, y: centreY + Math.sin(angle) * radius };
    });
  }

  if (shape === 'zigzag') {
    // Several distinct corners make this unambiguously different from a line.
    const forward = direction;
    const side = { x: -direction.y, y: direction.x };
    return [
      { x: x - forward.x * 48 - side.x * 26, y: y - forward.y * 48 - side.y * 26 },
      { x: x - forward.x * 16 + side.x * 26, y: y - forward.y * 16 + side.y * 26 },
      { x: x + forward.x * 16 - side.x * 26, y: y + forward.y * 16 - side.y * 26 },
      { x: x + forward.x * 48 + side.x * 26, y: y + forward.y * 48 + side.y * 26 }
    ];
  }

  if (shape === 'spiral') {
    // The spiral is centred on the predicted target position because the game
    // places Black Hole at the average world position of the gesture points.
    const centre = target || { x, y };
    return Array.from({ length: 73 }, (_, i) => {
      const t = i / 72;
      const angle = t * Math.PI * 4;
      const radius = 72 - t * 50;
      return {
        x: centre.x + Math.cos(angle) * radius,
        y: centre.y + Math.sin(angle) * radius
      };
    });
  }

  return createBoltGesture(x, y, direction);
}

// Produce a straight line in world coordinates for Magic Bolt.
export function createBoltGesture(x, y, direction, length = 90) {
  return [
    { x, y },
    { x: x + direction.x * length, y: y + direction.y * length }
  ];
}
