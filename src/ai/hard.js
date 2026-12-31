// hard.js - the Hard AI. Strong decisions, human limits: it notices things late,
// takes real time to draw every shape, and its aim wobbles a little.
import { control, surfaceUnder, touchesDanger, toward } from '../aiMove.js';
import {
  SPEED, JUMP, DOUBLE_JUMP, GRAVITY, FIREBALL_SPEED, BOLT_SPEED, LIGHTNING_RANGE,
  PULL_REACH, ARENA_W, KILL_Y, DAMAGE, BODY_H
} from '../config.js';

// ---- the human limits. Turn these to make Hard easier or harder. ----
const REACTION = 0.22; // seconds before something new is noticed
const DRAW = { line: 0.18, circle: 0.5, zigzag: 0.34, spiral: 0.72, aegis: 0.48, repel: 0.2 };
const RECOVER = [0.1, 0.24]; // pause between one drawing and the next
const AIM_ERROR = 0.03;      // radians
const DODGE_SKILL = 0.85;    // share of dodges it gets right

const HALF_TALL = BODY_H / 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const between = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// where along a->b the line enters a box (0..1), or null
function enters(ax, ay, bx, by, x1, y1, x2, y2) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dy = by - ay;
  for (const [p, q] of [[-dx, ax - x1], [dx, x2 - ax], [-dy, ay - y1], [dy, y2 - ay]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
    else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return t0;
}

// the first solid thing between two points: spells stop there, and so can we hide behind it
function cover(surfaces, a, b, pad = 10) {
  let best = null, bestT = 2;
  for (const s of surfaces) {
    if (!s.solid) continue;
    const t = enters(a.x, a.y, b.x, b.y, s.x1 - pad, s.y - pad, s.x2 + pad, s.bottom + pad);
    if (t !== null && t < bestT) { best = s; bestT = t; }
  }
  return best;
}

// where the other fighter will be in t seconds
function predict(foe, surfaces, t) {
  if (foe.pulled) return { x: foe.x, y: foe.y };
  const x = clamp(foe.x + foe.vx * t * 0.85, 62, ARENA_W - 62);
  if (foe.grounded) return { x, y: foe.y };
  let y = foe.y + foe.vy * t + 0.5 * GRAVITY * t * t;
  const floor = surfaceUnder(surfaces, x, foe.feet);
  if (floor) y = Math.min(y, floor.y - HALF_TALL);
  return { x, y };
}

// the hostile projectile that will hit soonest if we stand still
function threatTo(me, projectiles) {
  let best = null;
  for (const p of projectiles) {
    const speed = p.vx * p.vx + p.vy * p.vy;
    if (speed < 1) continue;
    const t = -((p.x - me.x) * p.vx + (p.y - me.y) * p.vy) / speed;
    const bodyClearance = p.kind === 'bolt' ? p.size + 24 : p.size + 38;
    if (t <= 0 || t > 1.5 || Math.hypot(p.x + p.vx * t - me.x, p.y + p.vy * t - me.y) > bodyClearance) continue;
    if (!best || t < best.t) best = { ...p, t };
  }
  return best;
}

// try a movement for half a second: would it get hit, or end up somewhere bad?
function tryMove(s, me, projectiles, option) {
  const dt = 1 / 30;
  let x = me.x, feet = me.feet, vy = option.jump ? -(me.grounded ? JUMP : DOUBLE_JUMP) : me.vy;
  if (option.drop) { feet += 8; vy = 60; }
  let cost = 0;
  for (let t = dt; t <= 0.55; t += dt) {
    x = clamp(x + (option.move * SPEED + s.wind * 0.5) * dt, 62, ARENA_W - 62);
    const under = surfaceUnder(s.surfaces, x, option.drop && t < 0.2 ? feet + 40 : feet);
    vy += GRAVITY * dt;
    feet += vy * dt;
    if (under && vy > 0 && feet > under.y) { feet = under.y; vy = 0; }
    if (!cost && projectiles.some((p) => Math.hypot(p.x + p.vx * t - x, p.y + p.vy * t - (feet - HALF_TALL)) < p.size + 57)) cost = 100 - t * 50;
    if (touchesDanger(s.dangers, x, feet, 4, 0.3)) cost = Math.max(cost, 60);
  }
  if (!surfaceUnder(s.surfaces, x, feet)) cost += 200;
  return cost;
}

// the best place for a black hole right now, and how much it is worth
function holeSpot(s, me, foe) {
  // 1. over a drop beside them: they are dragged out and fall
  for (const dx of [130, -130, 210, -210, 280, -280]) {
    const x = foe.x + dx;
    if (x < -120 || x > ARENA_W + 120 || surfaceUnder(s.surfaces, x, foe.feet - 10)) continue;
    const spot = { x, y: Math.min(KILL_Y - 80, foe.feet + 170) };
    if (dist(foe, spot) < PULL_REACH - 40) return { ...spot, value: 100 };
  }
  // 2. just beyond something that hurts, so they are dragged through it
  for (const d of s.dangers) {
    if (d.moving || d.state === 'idle') continue;
    const at = d.shape === 'circle' ? { x: d.x, y: d.y } : { x: d.x + d.w / 2, y: d.y + d.h / 2 };
    const gap = dist(foe, at);
    if (gap > 290 || gap < 30) continue;
    const spot = { x: at.x + (at.x - foe.x) / gap * 55, y: at.y + (at.y - foe.y) / gap * 55 };
    return { ...spot, value: d.lethal || d.damage >= 100 ? 95 : 75 };
  }
  // 3. just ahead of where they are going, lifted so they hang in the open
  const x = clamp(foe.x + clamp(foe.vx * 0.9, -220, 220), 80, ARENA_W - 80);
  return { x, y: foe.y - 70, value: 50 };
}

// how deadly a black hole could make this spot: saws, spikes and drops inside its pull
function trapRisk(s, x, feet) {
  let risk = 0;
  const y = feet - HALF_TALL;
  for (const d of s.dangers) {
    if (!(d.lethal || d.damage >= 100)) continue;
    const cx = d.shape === 'circle' ? d.x : clamp(x, d.x, d.x + d.w);
    const cy = d.shape === 'circle' ? d.y : clamp(y, d.y, d.y + d.h);
    const gap = Math.hypot(cx - x, cy - y) - (d.r || 0);
    if (gap < 320) risk = Math.max(risk, 1 - Math.max(0, gap) / 320);
  }
  for (const dx of [-240, -120, 120, 240]) {
    const over = x + dx;
    if (s.walls && (over < 60 || over > ARENA_W - 60)) continue;
    if (!surfaceUnder(s.surfaces, over, feet - 10)) risk = Math.max(risk, Math.abs(dx) < 200 ? 0.7 : 0.35);
  }
  return risk;
}

// the best place to be: a clear shot from a good distance (or none at all, when hiding)
function bestSpot(s, me, foe, hide, ideal, old) {
  let best = null, bestCost = Infinity;
  for (const surface of s.surfaces) {
    if (surface.wall || surface.moving || me.feet - surface.y > 420) continue;
    for (let x = Math.max(surface.x1 + 22, me.x - 600); x <= Math.min(surface.x2 - 22, me.x + 600); x += 48) {
      const feet = surface.y;
      if (touchesDanger(s.dangers, x, feet, 8)) continue;
      if (s.surfaces.some((o) => o.solid && feet > o.y + 1 && feet - BODY_H < o.bottom && x + 22 > o.x1 && x - 22 < o.x2)) continue;
      const spot = { x, y: feet - HALF_TALL };
      const d = dist(spot, foe);
      const hidden = Boolean(cover(s.surfaces, foe, spot, 2));
      let cost = Math.abs(x - me.x) * 0.35 + Math.abs(feet - me.feet) * 0.7 + trapRisk(s, x, feet) * 500;
      cost += hide ? (hidden ? 0 : 500) + (d < 180 ? 400 : 0) : (hidden ? 450 : 0) + Math.abs(d - ideal) * 0.7;
      // stick with the last choice unless something is clearly better
      if (old && Math.abs(old.x - x) < 60 && old.feet === feet) cost -= 70;
      if (cost < bestCost) { best = { x, feet }; bestCost = cost; }
    }
  }
  return best;
}

export function createHardBrain() {
  const path = {}; // aiMove's memory
  const history = [];
  const dodgeRoll = new Map();
  let drawing = null, recover = 0.4;
  let strafe = 1, strafeTime = 0, hopTime = 1, jumpLock = 0;
  let holeRest = 1.5, aegisRest = 0;
  let hideFor = 0, hideRest = 0, spot = null, spotTime = 0;

  // what to draw next, or null to hold fire
  function choose(s, me, foe, threat, inSight, wall) {
    const d = dist(me, foe);
    const roll = Math.random();
    const bolt = me.boltReady;
    const shield = !me.aegis && aegisRest <= 0;

    if (me.pulled && shield) return 'aegis'; // held in their black hole: cover up
    if (threat) {
      const repelChance = threat.kind === 'bolt' ? 0.55 : 0.75;
      if (threat.t > DRAW.repel + 0.03 && threat.t < 0.55 && roll < repelChance) return 'repel';
      if (shield && threat.t > DRAW.aegis + 0.42 && (threat.kind === 'fireball' || me.hp < 60)) return 'aegis';
    }
    // any hit cancels a charging spell, so stop their black hole
    if (foe.casting?.spell === 'spiral' && inSight) {
      if (d < LIGHTNING_RANGE - 40) return 'zigzag';
      if (bolt) return 'line';
    }
    // finish them with whatever arrives soonest
    if (inSight && !foe.aegis) {
      if (foe.hp <= DAMAGE.lightning && d < LIGHTNING_RANGE - 40) return 'zigzag';
      if (foe.hp <= DAMAGE.bolt && bolt) return 'line';
    }
    // pinned: the biggest hit, again and again
    if (foe.pulled) return inSight ? 'circle' : null;
    if (!me.blackHole && holeRest <= 0 && d < 850) {
      const spot = holeSpot(s, me, foe);
      const worth = spot.value >= 70 || (d < 700 && (me.aegis || !inSight || (foe.grounded && roll < 0.45)));
      if (worth) {
        // shield up first if they could hit us out of the cast
        if (shield && inSight && d < 560 && Math.random() < 0.6) return 'aegis';
        return 'spiral';
      }
    }
    if (shield && me.hp < 55 && inSight && d < 650 && roll < 0.3) return 'aegis';
    if (!inSight) return wall?.type === 'breakable' ? 'circle' : null;
    if (foe.aegis) return bolt ? 'line' : d < 500 ? 'zigzag' : null; // strip the shield cheaply
    if (d < 340) return 'circle';
    if (d < 620) {
      if (!foe.grounded && roll < 0.45) return 'zigzag';
      return roll < 0.72 ? 'circle' : bolt ? 'line' : 'circle';
    }
    return bolt ? 'line' : null;
  }

  // aim is decided as the drawing is finished, like releasing the mouse
  function release(spell, s, me, foe, projectiles) {
    let target = { x: foe.x, y: foe.y };
    if (spell === 'line' || spell === 'circle') {
      const speed = spell === 'circle' ? FIREBALL_SPEED : BOLT_SPEED;
      let t = dist(me, foe) / speed;
      t = dist(me, predict(foe, s.surfaces, t)) / speed;
      target = predict(foe, s.surfaces, Math.min(1.4, t));
      const wall = cover(s.surfaces, me, target, spell === 'circle' ? 12 : 8);
      if (wall && !cover(s.surfaces, me, foe)) target = { x: foe.x, y: foe.y };
    } else if (spell === 'spiral') {
      target = holeSpot(s, me, foe);
      target = { x: target.x + between(-25, 25), y: target.y + between(-20, 20) };
    } else if (spell === 'repel') {
      const p = threatTo(me, projectiles);
      if (!p) return null;
      target = { x: p.x, y: p.y };
    }
    const angle = Math.atan2(target.y - me.y, target.x - me.x) + (spell === 'repel' ? 0 : between(-AIM_ERROR, AIM_ERROR));
    return { spell, aim: { x: Math.cos(angle), y: Math.sin(angle) }, target };
  }

  return {
    update(now, dt) {
      history.push(now);
      while (history.length > 1 && history[1].time <= now.time - REACTION) history.shift();
      const past = history[0];
      const me = now.me;
      // the other fighter as last noticed, carried forward the way the eye does it
      const foe = {
        ...past.foe, hp: now.foe.hp, pulled: now.foe.pulled, aegis: now.foe.aegis,
        x: past.foe.x + past.foe.vx * REACTION,
        y: past.foe.y + (past.foe.grounded ? 0 : past.foe.vy * REACTION * 0.5)
      };
      if (now.foe.pulled) { foe.x = now.foe.x; foe.y = now.foe.y; }
      const projectiles = now.projectiles.filter((p) => p.hostile && past.projectiles.some((q) => q.id === p.id));
      // keep out of their black hole
      const holes = me.pulled ? [] : now.spheres.filter((h) => h.hostile)
        .map((h) => ({ shape: 'circle', x: h.x, y: h.y, r: PULL_REACH - 30, state: 'active', moving: true }));
      const s = { surfaces: now.surfaces, dangers: [...now.dangers, ...holes], wind: now.wind, walls: now.walls };
      const real = { ...s, dangers: now.dangers };

      holeRest -= dt; aegisRest -= dt; recover -= dt; strafeTime -= dt; hopTime -= dt; jumpLock -= dt; hideRest -= dt; spotTime -= dt;
      const d = dist(me, foe);
      const wall = cover(s.surfaces, me, foe);
      const inSight = !wall;
      const threat = threatTo(me, projectiles);

      // ---- casting ----
      let attack = null;
      // they started a black hole: drop whatever we were drawing and hit them
      if (drawing && ['circle', 'spiral'].includes(drawing.spell) && foe.casting?.spell === 'spiral' && inSight) {
        drawing = null;
        recover = 0;
      }
      if (drawing) {
        drawing.t -= dt;
        if (drawing.t <= 0 && !me.casting) {
          attack = release(drawing.spell, real, me, foe, projectiles);
          if (attack?.spell === 'spiral') holeRest = 6.5;
          if (attack?.spell === 'aegis') aegisRest = 4.5;
          drawing = null;
          recover = between(...RECOVER);
        }
      } else if (recover <= 0 && !me.casting && now.foe.alive && d < 1000) {
        const spell = choose(real, me, foe, threat, inSight, wall);
        if (spell) drawing = { spell, t: DRAW[spell] * between(0.9, 1.15) };
      }

      // ---- where to be ----
      if (hideFor <= 0 && hideRest <= 0 && inSight && me.hp < 40 && foe.hp > me.hp + 10) {
        hideFor = 2.6;
        spotTime = 0;
      }
      if (hideFor > 0) {
        hideFor -= dt;
        if (hideFor <= 0) { hideRest = 4; spotTime = 0; }
      }
      if (spotTime <= 0) {
        spotTime = between(0.25, 0.45);
        const ideal = foe.hp < me.hp - 25 ? 230 : foe.hp > me.hp + 25 ? 430 : 320; // press when ahead
        spot = bestSpot(s, me, foe, hideFor > 0, ideal, spot);
      }
      const goal = spot || { x: foe.x, feet: past.foe.feet };
      // once there, shuffle so we are never a still target
      if (strafeTime <= 0) {
        strafeTime = between(0.18, 0.45);
        strafe = Math.random() < 0.42 ? -1 : Math.random() < 0.75 ? 1 : 0;
      }
      const off = goal.x - me.x;
      const idle = Math.abs(off) > 60 || (hideFor > 0 && Math.abs(off) > 14) ? Math.sign(off) : hideFor > 0 ? 0 : strafe;
      const step = control(path, {
        ...s, x: me.x, feet: me.feet, vy: me.vy, grounded: me.grounded, airJumps: me.airJumps,
        playerX: goal.x, playerFeet: goal.feet
      }, idle);
      // something solid in the way mid-air: spend the second jump to clear it
      if (!me.grounded && me.airJumps > 0 && me.vy > -120 && step.move && s.surfaces.some((o) => o.solid && !o.wall &&
        me.feet > o.y + 1 && me.feet - BODY_H < o.bottom && me.x + step.move * 50 + 22 > o.x1 && me.x + step.move * 50 - 22 < o.x2)) {
        step.jump = true;
      }

      // hop about so it is harder to hit
      if (hopTime <= 0 && me.grounded && !step.jump && hideFor <= 0 && d < 750) {
        hopTime = between(0.7, 1.9);
        if (tryMove(s, me, projectiles, { move: step.move, jump: true }) === 0) step.jump = true;
      }

      // ---- dodging ----
      if (threat && threat.t < 0.55 && !me.aegis && drawing?.spell !== 'repel') {
        if (!dodgeRoll.has(threat.id)) dodgeRoll.set(threat.id, Math.random() < DODGE_SKILL);
        const current = { move: step.move, jump: step.jump, drop: step.drop };
        if (dodgeRoll.get(threat.id) && tryMove(s, me, projectiles, current) > 0) {
          const canJump = me.grounded || me.airJumps > 0;
          const options = [-1, 1, 0].flatMap((move) => [{ move }, ...(canJump ? [{ move, jump: true }] : [])]);
          if (me.grounded && surfaceUnder(s.surfaces, me.x, me.feet)?.solid === false) options.push({ move: 0, drop: true });
          let best = current, bestCost = tryMove(s, me, projectiles, current);
          for (const option of options) {
            const cost = tryMove(s, me, projectiles, option);
            if (cost < bestCost) { best = option; bestCost = cost; }
          }
          step.move = best.move;
          step.jump = Boolean(best.jump);
          step.drop = Boolean(best.drop);
        }
      }

      const jump = step.jump && jumpLock <= 0;
      if (jump) jumpLock = 0.2;
      return { move: step.move, jump, drop: step.drop, fastFall: false, attack };
    }
  };
}
