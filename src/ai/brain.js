// brain.js - connects a difficulty to the game. A brain is just
// { update(snapshot, dt) -> command }; see docs/ENGINE.md for both shapes.
import { createAIController, updateAIController } from '../ai.js';
import { control } from '../aiMove.js';
import { createHardBrain } from './hard.js';

export function createBrain(difficulty) {
  return difficulty === 'hard' ? createHardBrain() : createNormalBrain();
}

export function createNormalBrain() {
  const controller = createAIController();
  return {
    update(s, dt) {
      const { me, foe } = s;
      const decision = updateAIController(controller, {
        x: me.x, y: me.y, playerX: foe.x, playerY: foe.y,
        playerVelocityX: foe.vx, playerVelocityY: foe.vy,
        playerCasting: Boolean(foe.casting),
        blackHoleActive: Boolean(me.blackHole),
        // things the AI can pull the player into with a black hole
        hazards: s.dangers.filter((d) => !d.moving && d.state !== 'idle')
          .map((d) => (d.shape === 'circle' ? { x: d.x, y: d.y } : { x: d.x + d.w / 2, y: d.y + d.h / 2 })),
        aiHp: me.hp, playerHp: foe.hp,
        playerInAISphere: foe.pulled && Boolean(me.blackHole),
        grounded: me.grounded,
        casting: Boolean(me.casting),
        projectiles: s.projectiles.filter((p) => p.hostile)
      }, dt);
      const step = control(controller, {
        surfaces: s.surfaces, dangers: s.dangers, wind: s.wind,
        x: me.x, feet: me.feet, vy: me.vy, grounded: me.grounded, airJumps: me.airJumps,
        playerX: foe.x, playerFeet: foe.feet
      }, decision.move);
      return {
        ...step,
        attack: decision.attack && !me.casting
          ? { spell: decision.spell, aim: decision.aim, target: decision.targetPoint } : null
      };
    }
  };
}
