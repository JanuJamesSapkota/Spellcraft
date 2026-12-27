// aiMove.js - how the AI gets around the arena. Plain data, no Phaser.
// A "surface" is anything you can stand on: { x1, x2, y, solid, spikes: [from, to] }
const MAX_RISE = 130, MAX_ACROSS = 180; // what one jump can manage
const EDGE = 8; // aim just inside the near end, the shortest jump

const gap = (a, b) => Math.max(0, a.x1 - b.x2, b.x1 - a.x2);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));

// the surface directly under this point
export function surfaceUnder(surfaces, x, feet) {
  return surfaces
    .filter((s) => x > s.x1 - 20 && x < s.x2 + 20 && s.y >= feet - 8)
    .sort((a, b) => a.y - b.y)[0];
}

// is there a wall too tall to jump between these two surfaces?
function walledOff(surfaces, a, b) {
  const [left, right] = a.x1 + a.x2 < b.x1 + b.x2 ? [a, b] : [b, a];
  return surfaces.some((w) => w.solid && w !== a && w !== b && a.y - w.y > MAX_RISE &&
    w.x1 >= left.x2 - 1 && w.x2 <= right.x1 + 1);
}

// shortest chain of jumps and drops from one surface to another
export function findRoute(surfaces, start, goal) {
  const queue = [[start]], seen = new Set([start]);
  while (queue.length) {
    const route = queue.shift();
    const here = route[route.length - 1];
    if (here === goal) return route;
    for (const next of surfaces) {
      if (seen.has(next) || here.y - next.y > MAX_RISE || gap(here, next) > MAX_ACROSS || walledOff(surfaces, here, next)) continue;
      seen.add(next);
      queue.push([...route, next]);
    }
  }
  return null;
}

// where to come down on a surface, keeping off any spikes
function landingX(s, fromX) {
  let lo = s.x1 + EDGE, hi = s.x2 - EDGE;
  if (s.spikes) {
    if (s.spikes[0] - s.x1 < s.x2 - s.spikes[1]) lo = s.spikes[1] + EDGE;
    else hi = s.spikes[0] - EDGE;
  }
  return lo > hi ? (s.x1 + s.x2) / 2 : clamp(fromX, lo, hi);
}

const toward = (from, to) => (Math.abs(to - from) < 8 ? 0 : Math.sign(to - from));

// Returns { move, jump } when the AI needs to get somewhere else, or null when
// it is on the same surface as the player and can just keep its distance.
export function navigate(memory, { surfaces, x, feet, grounded, playerX, playerFeet }) {
  if (!grounded) {
    const t = memory.jumpingTo;
    if (!t) return null;
    // stay beside a solid block until high enough to get over its corner
    if (t.solid && feet > t.y) return { move: 0, jump: false };
    return { move: toward(x, landingX(t, x)), jump: false };
  }
  memory.jumpingTo = null;

  const here = surfaceUnder(surfaces, x, feet);
  const goal = surfaceUnder(surfaces, playerX, playerFeet);
  if (!here || !goal || here === goal) return null;
  const next = findRoute(surfaces, here, goal)?.[1];
  if (!next) return null;

  const rise = here.y - next.y;
  if (rise <= 0 && gap(here, next) === 0) {
    // dropping down: walk off whichever end is closer to where we're going
    let edge = playerX < x ? here.x1 - 30 : here.x2 + 30;
    if (next.x1 > here.x1) edge = here.x2 + 30;
    if (next.x2 < here.x2) edge = here.x1 - 30;
    memory.jumpingTo = next;
    return { move: toward(x, edge), jump: false };
  }

  let takeOff = clamp(landingX(next, x), here.x1 - 12, here.x2 + 12);
  if (next.solid && takeOff > next.x1 - 40 && takeOff < next.x2 + 40) {
    takeOff = x < (next.x1 + next.x2) / 2 ? next.x1 - 40 : next.x2 + 40;
  }
  takeOff = clamp(takeOff, here.x1 - 12, here.x2 + 12); // never walk off to line up
  if (Math.abs(x - takeOff) > 30) return { move: toward(x, takeOff), jump: false };
  memory.jumpingTo = next;
  return { move: toward(x, landingX(next, x)), jump: true };
}
