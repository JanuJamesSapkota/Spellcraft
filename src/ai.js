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
  const dx = observation.playerX - observation.x;
  const dy = observation.playerY - observation.y;
  const distance = Math.hypot(dx, dy);

  // Attack only when the player is in range and the AI is not already casting.
  if (!observation.casting && controller.attackTimer <= 0 && distance < 760) {
    attack = true;
    controller.attackTimer = 1.65;
    // Small timing variation stops every shot feeling perfectly mechanical.
    controller.attackTimer += Math.random() * 0.45;
  }

  return {
    move: controller.desiredDirection,
    jump,
    attack,
    aim: normalise(dx, dy)
  };
}

function normalise(x, y) {
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

// Produce a straight line in world coordinates. The normal gesture classifier
// still decides which spell this represents; the AI does not bypass recognition.
export function createBoltGesture(x, y, direction, length = 90) {
  return [
    { x, y },
    { x: x + direction.x * length, y: y + direction.y * length }
  ];
}
