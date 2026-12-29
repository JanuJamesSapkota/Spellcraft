// players.js - simulated humans for testing the AI. They see late, aim badly and
// take time to draw, like people do. Do not tune these to make an AI look good.
import { control } from '../../src/aiMove.js';
import { createNormalBrain } from '../../src/ai/brain.js';

const DRAW = { line: 0.16, circle: 0.4, zigzag: 0.32, spiral: 0.65, aegis: 0.4, repel: 0.16 };

const PROFILES = {
  // someone who has played a handful of rounds
  novice: {
    reaction: 0.6, gap: [1.2, 2.2], drawScale: 1.5, aimError: 0.13, lead: 0,
    aegis: 0.2, repel: 0.04, dodge: 0.15, think: 0.55,
    mix: { line: 0.36, circle: 0.4, zigzag: 0.17, spiral: 0.07 }
  },
  // someone who knows every spell and uses them on time
  skilled: {
    reaction: 0.25, gap: [0.35, 0.7], drawScale: 1, aimError: 0.035, lead: 1,
    aegis: 0.7, repel: 0.35, dodge: 0.7, think: 0.2,
    mix: { line: 0.35, circle: 0.45, zigzag: 0.12, spiral: 0.08 }
  }
};

// the game's Normal AI in the player's seat, taking time to draw like anyone else
function normalPlayer() {
  const brain = createNormalBrain();
  let drawing = null;
  return {
    update(s, dt) {
      const command = brain.update(s, dt);
      if (!drawing && command.attack) drawing = { attack: command.attack, t: DRAW[command.attack.spell] };
      command.attack = null;
      if (drawing) {
        drawing.t -= dt;
        if (drawing.t <= 0) {
          command.attack = drawing.attack;
          drawing = null;
        }
      }
      return command;
    }
  };
}

export function createBot(name, random) {
  if (name === 'normal') return normalPlayer();
  const p = PROFILES[name];
  if (!p) throw new Error(`unknown player ${name}`);
  const memory = {};
  const history = [];
  let wait = 1, drawing = null, think = 0, move = 0, seen = -1;
  const between = (a, b) => a + random() * (b - a);
  const rotate = (v, a) => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });
  const towards = (from, to) => {
    const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: (to.x - from.x) / d, y: (to.y - from.y) / d };
  };

  // the projectile about to hit, and how soon
  const incoming = (s) => {
    let best = null;
    for (const q of s.projectiles) {
      if (!q.hostile) continue;
      const speed = q.vx * q.vx + q.vy * q.vy;
      const t = -((q.x - s.me.x) * q.vx + (q.y - s.me.y) * q.vy) / speed;
      if (t <= 0 || t > 1.2 || Math.hypot(q.x + q.vx * t - s.me.x, q.y + q.vy * t - s.me.y) > 80) continue;
      if (!best || t < best.t) best = { ...q, t };
    }
    return best;
  };

  function choose(s) {
    const foe = s.foe, me = s.me;
    const distance = Math.hypot(foe.x - me.x, foe.y - me.y);
    if (name === 'skilled') {
      if (foe.casting?.spell === 'spiral' && distance < 600) return 'zigzag';
      if (foe.pulled) return 'circle';
      if (!me.blackHole && distance < 380 && random() < 0.3) return 'spiral';
      if (distance < 260 && foe.hp <= 20) return 'zigzag';
      if (distance > 620) return 'line';
    }
    let roll = random();
    for (const [spell, share] of Object.entries(p.mix)) {
      roll -= share;
      if (roll <= 0) return spell === 'spiral' && me.blackHole ? 'circle' : spell;
    }
    return 'line';
  }

  return {
    update(now, dt) {
      history.push(now);
      // act on what was on screen a reaction time ago (own position is always current)
      while (history.length > 1 && history[1].time <= now.time - p.reaction) history.shift();
      const late = history[0];
      const s = { ...late, me: now.me, surfaces: now.surfaces, dangers: now.dangers };
      const foe = s.foe, me = s.me;
      const distance = Math.abs(foe.x - me.x);

      think -= dt;
      if (think <= 0) {
        think = p.think * between(0.7, 1.4);
        const r = random();
        if (distance > 620) move = Math.sign(foe.x - me.x);
        else if (distance < 260 && r < 0.6) move = -Math.sign(foe.x - me.x);
        else move = r < 0.35 ? -1 : r < 0.7 ? 1 : 0;
      }
      const step = control(memory, {
        surfaces: s.surfaces, dangers: s.dangers, wind: s.wind,
        x: me.x, feet: me.feet, vy: me.vy, grounded: me.grounded, airJumps: me.airJumps,
        playerX: foe.x, playerFeet: foe.feet
      }, move);

      const threat = incoming(s);
      if (threat && threat.id !== seen) {
        seen = threat.id;
        if (threat.t > 0.45 && random() < p.aegis && !me.aegis) drawing = { spell: 'aegis', t: DRAW.aegis * p.drawScale };
        else if (threat.t > p.reaction * 0.4 && random() < p.repel) drawing = { spell: 'repel', t: DRAW.repel };
        else if (random() < p.dodge && me.grounded) step.jump = true;
      }
      if (!step.jump && me.grounded && random() < dt * 0.35) step.jump = true;

      let attack = null;
      if (drawing) {
        drawing.t -= dt;
        if (drawing.t <= 0) {
          const { spell } = drawing;
          drawing = null;
          wait = between(...p.gap);
          let target = { x: foe.x, y: foe.y };
          const speed = spell === 'circle' ? 400 : spell === 'line' ? 1100 : 0;
          if (speed && p.lead) {
            const t = Math.min(1.1, Math.hypot(foe.x - me.x, foe.y - me.y) / speed) + p.reaction;
            target = { x: foe.x + foe.vx * t, y: foe.y + (foe.grounded ? 0 : foe.vy * 0.1) };
          }
          if (spell === 'repel') {
            const q = now.projectiles.find((x) => x.hostile);
            if (q) target = { x: q.x, y: q.y };
          }
          if (spell === 'spiral') target = { x: target.x + between(-90, 90), y: target.y + between(-60, 60) };
          attack = { spell, aim: rotate(towards(now.me, target), between(-p.aimError, p.aimError)), target };
        }
      } else {
        wait -= dt;
        if (wait <= 0 && !me.casting && me.alive && foe.alive && Math.hypot(foe.x - me.x, foe.y - me.y) < 850) {
          const spell = choose(s);
          drawing = { spell, t: DRAW[spell] * p.drawScale };
        }
      }
      return { ...step, attack };
    }
  };
}
