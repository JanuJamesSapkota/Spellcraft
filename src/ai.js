// ai.js
// Stage 1 uses readable rules, but keeps perception and decisions separate
// from Phaser so this controller can later be replaced by a trained policy.

export function createAIController() {
  return {
    thinkTimer: 0,
    attackTimer: 1.2,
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
  const dx = observation.playerX - observation.x;
  const dy = observation.playerY - observation.y;
  const distance = Math.hypot(dx, dy);

  // Choose a spell for the current situation instead of always drawing a line.
  if (!observation.casting && controller.attackTimer <= 0 && distance < 760) {
    spell = chooseSpell(observation, distance, dy);
    attack = true;

    // Heavier spells are used less frequently, leaving room for movement and
    // giving the opponent a readable rhythm rather than a constant spell stream.
    controller.attackTimer = spell === 'spiral' ? 2.2 : spell === 'zigzag' ? 1.9 : 1.65;
    controller.attackTimer += Math.random() * 0.4;
  }

  // Lead moving targets for projectiles. Lightning is effectively instant, so
  // it aims at the player's current position instead of predicting far ahead.
  const projectileSpeed = spell === 'circle' ? 250 : spell === 'line' ? 900 : 0;
  const leadTime = projectileSpeed ? Math.min(1.1, distance / projectileSpeed) : 0;
  const predictedX = dx + (observation.playerVelocityX || 0) * leadTime;
  const predictedY = dy + (observation.playerVelocityY || 0) * leadTime;
  const aim = normalise(predictedX, predictedY);

  // Black Hole takes 0.6s to cast. Place it where a moving opponent is likely
  // to be when the cast completes, rather than directly on their current spot.
  const targetPoint = {
    x: observation.playerX + clamp((observation.playerVelocityX || 0) * 0.55, -150, 150),
    y: observation.playerY + clamp((observation.playerVelocityY || 0) * 0.45, -90, 90)
  };

  return { move: controller.desiredDirection, jump, attack, spell, aim, targetPoint };
}

// The selection rules are deliberately situation-based and easy to tune.
// Magic Bolt remains the reliable long-range option; the other spells have
// narrower windows where their strengths make them worth committing to.
function chooseSpell(observation, distance, verticalGap) {
  // Prefer the instant strike when the player is charging: it can interrupt
  // them before a slower area spell has time to become useful.
  if (observation.playerCasting && distance <= 600) return 'zigzag';

  const canUseBlackHole = !observation.blackHoleActive && distance >= 130 && distance <= 390;
  if (canUseBlackHole && distance < 260 && Math.random() < 0.32) {
    return 'spiral';
  }

  // Lightning is also useful against a nearby opponent when the fighters are
  // roughly level, but it should not become the AI's only close-range attack.
  if (distance <= 600 && Math.abs(verticalGap) < 190 && Math.random() < 0.42) {
    return 'zigzag';
  }

  // Fireball hits harder but moves slowly; reserve it for medium/close range,
  // where leading the opponent gives it a reasonable chance to connect.
  if (distance >= 170 && distance <= 520 && Math.random() < 0.68) {
    return 'circle';
  }

  return 'line';
}

function normalise(x, y) {
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// Produce a world-coordinate gesture for the selected spell. These points
// still go through the shared classifier; the AI never bypasses recognition.
export function createSpellGesture(shape, x, y, direction, target = null) {
  if (shape === 'line') return createBoltGesture(x, y, direction);

  if (shape === 'circle') {
    // A closed loop gives the classifier a clear circular gesture.
    return Array.from({ length: 65 }, (_, i) => {
      const angle = (i / 64) * Math.PI * 2;
      return { x: x + Math.cos(angle) * 38, y: y + Math.sin(angle) * 38 };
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
