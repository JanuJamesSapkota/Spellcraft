// aiMove.js - how the AI gets around any arena. Plain data, no Phaser.
// Before jumping, the AI rehearses the arc against the real platforms and dangers.
//
// world = { surfaces, dangers, wind, x, feet, vy, grounded, airJumps, playerX, playerFeet }
// surface = { id, x1, x2, y, bottom, solid, wall, spikes: [from, to], moving }
import { SPEED, JUMP, GRAVITY, KILL_Y, ARENA_W, BODY_W, BODY_H } from './config.js';

const STEP = 1 / 60, HALF = BODY_W / 2, TALL = BODY_H, LEFT = 0, RIGHT = ARENA_W;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
export const toward = (from, to) => (Math.abs(to - from) < 7 ? 0 : Math.sign(to - from));

// would a body with its feet here be touching something harmful (now or very soon)?
export function touchesDanger(dangers, x, feet, margin = 4, soon = 0.9) {
  return (dangers || []).some((d) => {
    if (d.state === 'idle' && !(d.activeIn < soon)) return false;
    if (d.shape === 'circle') {
      return Math.hypot(d.x - clamp(d.x, x - HALF, x + HALF), d.y - clamp(d.y, feet - TALL, feet)) < d.r + margin;
    }
    return x + HALF > d.x - margin && x - HALF < d.x + d.w + margin && feet > d.y - margin && feet - TALL < d.y + d.h + margin;
  });
}

const onSpikes = (s, x) => s.spikes && x + HALF > s.spikes[0] && x - HALF < s.spikes[1];

// the surface directly under this point
export function surfaceUnder(surfaces, x, feet) {
  let best = null;
  for (const s of surfaces) {
    if (s.wall || x + HALF <= s.x1 || x - HALF >= s.x2 || s.y < feet - 8) continue;
    if (!best || s.y < best.y) best = s;
  }
  return best;
}

const blocked = (surfaces, x, feet) => surfaces.some((s) => s.solid && feet > s.y + 1 && feet - TALL < s.bottom &&
  x + HALF > s.x1 && x - HALF < s.x2);

// which way to push while in the air
function steer(plan, x, feet) {
  if (plan.waitFor !== null && feet > plan.waitFor) return 0; // rise beside a solid block first
  return toward(x, plan.land);
}

// play a jump (or a walk or drop off) forward and report where it ends up
export function rehearse(world, from, plan) {
  let x = plan.takeOff, feet = from.y + (plan.drop ? 6 : 0), vy = plan.jump ? -JUMP : 0;
  let airborne = plan.jump || plan.drop, hit = false;
  const wind = world.wind || 0;
  for (let i = 0; i < 120; i++) {
    const move = airborne ? steer(plan, x, feet) : plan.walk;
    let nx = clamp(x + (move * SPEED + (airborne ? wind : 0)) * STEP, LEFT, RIGHT);
    for (const s of world.surfaces) {
      if (s.solid && feet > s.y + 1 && feet - TALL < s.bottom && nx + HALF > s.x1 && nx - HALF < s.x2) nx = x;
    }
    x = nx;
    vy += GRAVITY * STEP;
    let next = feet + vy * STEP, landed = null;
    for (const s of world.surfaces) {
      if (s.wall || x + HALF <= s.x1 || x - HALF >= s.x2 || (plan.drop && s === from)) continue;
      if (vy >= 0 && feet <= s.y + 0.5 && next >= s.y) {
        if (!landed || s.y < landed.y) landed = s;
      } else if (vy < 0 && s.solid && feet - TALL >= s.bottom && next - TALL < s.bottom) {
        next = s.bottom + TALL; // bumped our head
        vy = 0;
      }
    }
    if (touchesDanger(world.dangers, x, landed ? landed.y : next, 4, 0)) hit = true;
    if (landed) {
      if (landed === from && !airborne) continue; // still walking on the same platform
      return { on: landed, x, hit: hit || onSpikes(landed, x) };
    }
    airborne = true;
    feet = next;
    if (feet > KILL_Y - 40) break;
  }
  return null;
}

// every way of getting off one surface, keeping the most reliable one per destination
function exitsFrom(world, from) {
  const exits = new Map();
  const consider = (run) => {
    if (!run.length) return;
    const best = run[Math.floor(run.length / 2)]; // middle of the run = most room for error
    const old = exits.get(best.to);
    if (!old || best.cost < old.cost || (best.cost === old.cost && run.length > old.room)) {
      exits.set(best.to, { ...best, room: run.length });
    }
  };
  for (const to of world.surfaces) {
    if (to === from || to.wall || from.y - to.y > 140) continue;
    if (to.x1 - from.x2 > 300 || from.x1 - to.x2 > 300) continue;
    const price = (hit) => (hit ? 25 : 1) + (to.crumbles && to.crumbles < 1 ? 6 : 0);
    const lo = Math.max(from.x1 - 12, to.x1 - 300), hi = Math.min(from.x2 + 12, to.x2 + 300);
    const spots = [(to.x1 + to.x2) / 2];
    for (const inset of [20, 55]) spots.push(to.x1 + inset, to.x2 - inset);
    // solid blocks: try moving across at once, and also rising beside them first
    const styles = to.solid ? [null, to.y] : [null];
    for (const spot of spots) {
      const land = clamp(spot, LEFT, RIGHT);
      for (const waitFor of styles) {
        let run = [];
        for (let takeOff = Math.max(lo, LEFT); takeOff <= Math.min(hi, RIGHT); takeOff += 18) {
          const plan = { takeOff, land, jump: true, walk: 0, waitFor };
          const result = rehearse(world, from, plan);
          if (result?.on === to) {
            const cost = price(result.hit);
            if (run.length && run[0].cost !== cost) { consider(run); run = []; }
            run.push({ ...plan, to, cost });
          } else { consider(run); run = []; }
        }
        consider(run);
      }
      // or just walk off an end
      for (const walk of [-1, 1]) {
        const takeOff = walk < 0 ? from.x1 - HALF + 4 : from.x2 + HALF - 4;
        if (takeOff <= LEFT || takeOff >= RIGHT) continue;
        const plan = { takeOff, land, jump: false, walk, waitFor: null };
        const result = rehearse(world, from, plan);
        if (result?.on === to) consider([{ ...plan, to, cost: price(result.hit) }]);
      }
    }
    // or drop through a jump-through platform
    if (!from.solid && to.y > from.y) {
      let run = [];
      for (let takeOff = from.x1; takeOff <= from.x2; takeOff += 24) {
        const plan = { takeOff, land: takeOff, jump: false, drop: true, walk: 0, waitFor: null };
        const result = rehearse(world, from, plan);
        if (result?.on === to) run.push({ ...plan, to, cost: price(result.hit) });
      }
      consider(run);
    }
  }
  return exits;
}

// exits are expensive to work out, so remember them until the arena changes
function cachedExits(memory, world, from) {
  const ids = world.surfaces.map((s) => s.id).join();
  if (memory.ids !== ids) {
    memory.ids = ids;
    memory.exits = new Map();
  }
  let entry = memory.exits.get(from.id);
  if (!entry || ((from.moving || entry.movers) && memory.clock - entry.at > 0.8)) {
    const list = [...exitsFrom(world, from).values()];
    entry = { at: memory.clock, movers: list.some((e) => e.to.moving), list: list.map((e) => ({ ...e, to: e.to.id })) };
    memory.exits.set(from.id, entry);
  }
  return entry.list;
}

// cheapest chain of jumps from start to goal; returns the first one to make
export function firstStep(memory, world, start, goal) {
  const byId = new Map(world.surfaces.map((s) => [s.id, s]));
  const queue = [{ at: start, cost: 0, first: null }], done = new Set();
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const { at, cost, first } = queue.shift();
    if (at === goal) return first;
    if (done.has(at)) continue;
    done.add(at);
    for (const exit of cachedExits(memory, world, at)) {
      const to = byId.get(exit.to);
      if (to) queue.push({ at: to, cost: cost + exit.cost, first: first || { ...exit, to } });
    }
  }
  return null;
}

// somewhere to put our feet when falling into nothing
function rescue(world) {
  const { x, feet } = world;
  let best = null, bestScore = Infinity;
  for (const s of world.surfaces) {
    if (s.wall || s.y < feet - (world.airJumps ? 130 : 20)) continue;
    const tx = clamp(x, s.x1 + HALF, s.x2 - HALF);
    const score = Math.abs(tx - x) + Math.max(0, feet - s.y) * 2;
    if (score < bestScore) { best = { s, x: tx }; bestScore = score; }
  }
  return best;
}

function airMove(memory, world) {
  const { x, feet, vy } = world;
  const plan = memory.plan;
  let move = plan ? steer(plan, x, feet) : memory.drift || 0;
  const landing = plan ? plan.to : surfaceUnder(world.surfaces, x, feet);
  const missed = plan?.to ? vy > 0 && feet > plan.to.y + 6 : !landing && vy > 0;
  if (!missed) return { move, jump: false, drop: false };
  const saved = rescue(world);
  if (!saved) return { move, jump: Boolean(world.airJumps) && vy > 300, drop: false };
  memory.plan = null;
  move = toward(x, saved.x);
  memory.drift = move;
  const jump = world.airJumps > 0 && (feet > saved.s.y - 40 || vy > 500);
  return { move, jump, drop: false };
}

// Returns { move, jump, drop }. idleMove is what the AI would do on open ground.
export function control(memory, world, idleMove) {
  memory.clock = (memory.clock || 0) + STEP;
  const { x, feet, grounded, playerX, playerFeet, surfaces, dangers } = world;
  if (!grounded) return airMove(memory, world);
  memory.plan = null;
  memory.drift = 0;
  const out = (move, jump = false, drop = false) => ({ move, jump, drop });

  const here = surfaceUnder(surfaces, x, feet);
  const goal = surfaceUnder(surfaces, playerX, playerFeet);
  let move = idleMove;
  if (here && goal && here !== goal) {
    // stick with the chosen jump while walking over to it
    let next = memory.next;
    if (!next || memory.from !== here.id || memory.goal !== goal.id || !surfaces.some((s) => s.id === next.to.id)) {
      next = firstStep(memory, world, here, goal);
      memory.next = next;
      memory.from = here.id;
      memory.goal = goal.id;
    }
    if (next) {
      if (Math.abs(x - next.takeOff) <= 10 || (!next.jump && !next.drop && toward(x, next.takeOff) !== next.walk)) {
        memory.plan = next;
        memory.next = null;
        if (next.drop) return out(0, false, true);
        return out(next.jump ? steer(next, x, feet) : next.walk, next.jump);
      }
      move = toward(x, next.takeOff);
    }
  } else {
    memory.next = null;
  }

  // standing in something that is about to hurt: get out
  if (touchesDanger(dangers, x, feet, 6)) {
    for (const d of [move || 1, -(move || 1)]) {
      for (const far of [80, 160]) {
        const to = x + d * far;
        if (surfaceUnder(surfaces, to, feet) && !touchesDanger(dangers, to, feet, 6) && !blocked(surfaces, to, feet)) {
          return out(d, far > 100);
        }
      }
    }
    return out(move, true);
  }

  // fighting on the player's platform: don't strafe off the edge of it
  if (here && here === goal && (x + move * 30 < here.x1 || x + move * 30 > here.x2)) move = 0;

  // danger, a wall or a drop into nothing ahead: hop it if that arc is safe
  if (!move) return out(0);
  const ahead = clamp(x + move * 40, LEFT, RIGHT);
  const dangerAhead = touchesDanger(dangers, ahead, feet, 8);
  const wallAhead = blocked(surfaces, ahead, feet);
  const voidAhead = !surfaceUnder(surfaces, x + move * 34, feet);
  if (!dangerAhead && !wallAhead && !voidAhead) return out(move);
  if (here) {
    for (const far of [190, 280]) {
      const hop = { takeOff: x, land: clamp(x + move * far, LEFT, RIGHT), jump: true, walk: 0, waitFor: null };
      const result = rehearse(world, here, hop);
      if (result && !result.hit && Math.abs(result.x - x) > 40) {
        memory.plan = { ...hop, to: result.on };
        memory.next = null;
        return out(move, true);
      }
    }
  }
  if (dangerAhead || voidAhead) {
    memory.next = null;
    return out(0);
  }
  memory.drift = move;
  return out(move, wallAhead);
}
