// aiMove.js - how the AI gets around the arena. Plain data, no Phaser.
// Before jumping, the AI rehearses the arc against the real platforms and saws.
//
// world = { surfaces, saws, x, feet, grounded, playerX, playerFeet }
// surface = { x1, x2, y, bottom, solid, spikes: [from, to] }   saw = { x, y, r }
const SPEED = 350, JUMP = 700, GRAVITY = 1800, STEP = 1 / 60;
const HALF = 22, TALL = 96, FLOOR = 620, LEFT = 62, RIGHT = 2338;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const toward = (from, to) => (Math.abs(to - from) < 7 ? 0 : Math.sign(to - from));

export function touchesSaw(saws, x, feet, margin = 4) {
  return saws.some((s) => Math.hypot(s.x - clamp(s.x, x - HALF, x + HALF), s.y - clamp(s.y, feet - TALL, feet)) < s.r + margin);
}

const onSpikes = (s, x) => s.spikes && x + HALF > s.spikes[0] && x - HALF < s.spikes[1];

// the surface directly under this point
export function surfaceUnder(surfaces, x, feet) {
  return surfaces
    .filter((s) => x + HALF > s.x1 && x - HALF < s.x2 && s.y >= feet - 8)
    .sort((a, b) => a.y - b.y)[0];
}

// which way to push while in the air
function steer(plan, x, feet) {
  if (plan.waitFor !== null && feet > plan.waitFor) return 0; // rise beside a solid block first
  return toward(x, plan.land);
}

// play a jump (or a walk off the edge) forward and report where it ends up
function rehearse(world, from, plan) {
  let x = plan.takeOff, feet = from.y, vy = plan.jump ? -JUMP : 0, airborne = plan.jump, hit = false;
  for (let i = 0; i < 100; i++) {
    const move = airborne ? steer(plan, x, feet) : plan.walk;
    let nx = clamp(x + move * SPEED * STEP, LEFT, RIGHT);
    for (const s of world.surfaces) {
      if (s.solid && feet > s.y && feet - TALL < s.bottom && nx + HALF > s.x1 && nx - HALF < s.x2) nx = x;
    }
    x = nx;
    vy += GRAVITY * STEP;
    let next = feet + vy * STEP, landed = null;
    for (const s of world.surfaces) {
      if (x + HALF <= s.x1 || x - HALF >= s.x2) continue;
      if (vy >= 0 && feet <= s.y + 0.5 && next >= s.y) {
        if (!landed || s.y < landed.y) landed = s;
      } else if (vy < 0 && s.solid && feet - TALL >= s.bottom && next - TALL < s.bottom) {
        next = s.bottom + TALL; // bumped our head
        vy = 0;
      }
    }
    if (touchesSaw(world.saws, x, landed ? landed.y : next)) hit = true;
    if (landed) {
      if (landed === from && !airborne) continue; // still walking on the same platform
      return { on: landed, x, hit: hit || onSpikes(landed, x) };
    }
    airborne = true;
    feet = next;
    if (feet > FLOOR + 5) break;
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
    if (to === from || from.y - to.y > 135) continue;
    if (to.x1 - from.x2 > 260 || from.x1 - to.x2 > 260) continue;
    const lo = Math.max(from.x1 - 12, to.x1 - 260), hi = Math.min(from.x2 + 12, to.x2 + 260);
    const spots = [(to.x1 + to.x2) / 2];
    for (const inset of [10, 45]) spots.push(to.x1 + inset, to.x2 - inset);
    // solid blocks: try moving across at once, and also rising beside them first
    const styles = to.solid ? [null, to.y] : [null];
    for (const spot of spots) {
      const land = clamp(spot, LEFT, RIGHT);
      for (const waitFor of styles) {
        let run = [];
        for (let takeOff = Math.max(lo, LEFT); takeOff <= Math.min(hi, RIGHT); takeOff += 16) {
          const plan = { takeOff, land, jump: true, walk: 0, waitFor };
          const result = rehearse(world, from, plan);
          if (result?.on === to) {
            const cost = result.hit ? 25 : 1;
            if (run.length && run[0].cost !== cost) { consider(run); run = []; }
            run.push({ ...plan, to, cost });
          } else { consider(run); run = []; }
        }
        consider(run);
      }
      // or just walk off an end
      for (const walk of [-1, 1]) {
        const takeOff = walk < 0 ? from.x1 - HALF + 4 : from.x2 + HALF - 4;
        if (takeOff <= LEFT || takeOff >= RIGHT || from.y >= FLOOR) continue;
        const plan = { takeOff, land, jump: false, walk, waitFor: null };
        const result = rehearse(world, from, plan);
        if (result?.on === to) consider([{ ...plan, to, cost: result.hit ? 25 : 1 }]);
      }
    }
  }
  return exits;
}

// cheapest chain of jumps from start to goal; returns the first one to make
function firstStep(memory, world, start, goal) {
  const shape = world.surfaces.map((s) => `${Math.round(s.x1 / 24)},${s.y}`).join(' ');
  if (memory.shape !== shape) {
    memory.shape = shape;
    memory.exits = new Map(); // rebuilt as needed (a platform moved or broke)
  }
  const index = world.surfaces.indexOf(start);
  const queue = [{ at: start, cost: 0, first: null }], done = new Set();
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const { at, cost, first } = queue.shift();
    if (at === goal) return first;
    if (done.has(at)) continue;
    done.add(at);
    const key = world.surfaces.indexOf(at);
    if (!memory.exits.has(key)) {
      memory.exits.set(key, [...exitsFrom(world, at).values()].map((e) => ({ ...e, to: world.surfaces.indexOf(e.to) })));
    }
    for (const exit of memory.exits.get(key)) {
      const to = world.surfaces[exit.to];
      queue.push({ at: to, cost: cost + exit.cost, first: first || (key === index ? { ...exit, to } : null) });
    }
  }
  return null;
}

// Returns { move, jump }. idleMove is what the AI would do on open ground.
export function control(memory, world, idleMove) {
  const { x, feet, grounded, playerX, playerFeet, surfaces, saws } = world;
  if (!grounded) {
    return { move: memory.plan ? steer(memory.plan, x, feet) : memory.drift || 0, jump: false };
  }
  memory.plan = null;
  memory.drift = 0;

  const here = surfaceUnder(surfaces, x, feet);
  const goal = surfaceUnder(surfaces, playerX, playerFeet);
  let move = idleMove;
  if (here && goal && here !== goal) {
    // stick with the chosen jump while walking over to it
    let next = memory.next;
    if (!next || memory.from !== here.y + ':' + Math.round(here.x1 / 24) || memory.goal !== goal.y) {
      next = firstStep(memory, world, here, goal);
      memory.next = next;
      memory.from = here.y + ':' + Math.round(here.x1 / 24);
      memory.goal = goal.y;
    }
    if (next) {
      if (Math.abs(x - next.takeOff) <= 9 || (!next.jump && toward(x, next.takeOff) !== next.walk)) {
        memory.plan = next;
        memory.next = null;
        return { move: next.jump ? steer(next, x, feet) : next.walk, jump: next.jump };
      }
      move = toward(x, next.takeOff);
    }
  } else {
    memory.next = null;
  }

  // fighting on the player's platform: don't strafe off the edge of it
  if (here && here === goal && here.y < FLOOR && (x + move * 30 < here.x1 || x + move * 30 > here.x2)) move = 0;

  // a saw or wall in the way: hop it if that arc is safe, otherwise hold still
  if (!move) return { move: 0, jump: false };
  const ahead = clamp(x + move * 40, LEFT, RIGHT);
  const sawAhead = touchesSaw(saws, ahead, feet, 8);
  const wallAhead = surfaces.some((s) => s.solid && feet > s.y && feet - TALL < s.bottom &&
    ahead + HALF > s.x1 && ahead - HALF < s.x2);
  if (!sawAhead && !wallAhead) return { move, jump: false };
  if (here) {
    const hop = { takeOff: x, land: clamp(x + move * 190, LEFT, RIGHT), jump: true, walk: 0, waitFor: null };
    const result = rehearse(world, here, hop);
    if (result && !result.hit && Math.abs(result.x - x) > 40) {
      memory.plan = hop;
      memory.next = null;
      return { move, jump: true };
    }
  }
  if (sawAhead) {
    memory.next = null;
    return { move: touchesSaw(saws, x, feet, 8) ? -move : 0, jump: false };
  }
  memory.drift = move;
  return { move, jump: wallAhead };
}
