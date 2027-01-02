// castle.js - Castle Keep. A sunny courtyard full of old traps.
//   stone, crates, brick = solid      planks, banners, chandeliers = jump-through
// Always: flame grates, and chandeliers that drop when you shoot them or their chain.
// Two of these each round: swinging axe, wall cannons, slamming portcullis.
import { ARENA_W, FLOOR_Y, CEILING_Y, WALL } from '../config.js';
import { buildLayout, finishLayout, fits, topAt } from '../world/layout.js';
import { bake, bakedImage, seeded } from './kit.js';
import { TAU, rand, layer, backdrop, puff, drifters } from './sky-paint.js';
import * as P from './castle-paint.js';

const SPAWNS = [450, 1950];
const GATE_W = 36, GATE_H = 190, GATE_UP = 90;

const swingAt = (s, t) => {
  const a = s.amp * Math.sin((t / s.period) * TAU + s.phase);
  return { x: s.px + Math.sin(a) * s.len, y: s.py + Math.cos(a) * s.len };
};
const touches = (p, x, y, r) => Math.hypot(x - Math.max(p.x, Math.min(x, p.x + p.w)), y - Math.max(p.y, Math.min(y, p.y + p.h))) < r;

function generate(random) {
  const between = (a, b) => Math.round(a + random() * (b - a));
  const layout = buildLayout(random, {
    floor: 'gaps', gapCount: [0, 2], gapWidth: [150, 200], walls: true, movingChance: 0.35,
    breakables: [1, 2], saws: [0, 0], blocks: [2, 3],
    blockKinds: [{ skin: 'crate', w: 80, h: 80 }, { skin: 'stone', w: 44, h: 96 }, { skin: 'stone', w: 56, h: 120 }],
    topBlocks: [0, 2], solidChance: 0.45, spikeChance: 0, pillarChance: 0.4
  });
  const { pieces, hazards } = layout;
  for (const p of pieces) {
    if (p.type === 'platform') p.skin = p.move || random() < 0.65 ? 'plank' : 'banner';
    else if (p.type === 'breakable') p.skin = 'brick';
    else if (p.type === 'solid') p.skin = p.skin === 'crate' || p.skin === 'block' ? 'crate' : 'stone';
  }

  for (let tries = 0, want = between(1, 2); tries < 80 && want > 0; tries++) {
    const level = between(3, 4);
    const lamp = { type: 'platform', skin: 'chandelier', x: between(300, ARENA_W - 450), y: FLOOR_Y - level * 100, w: 150, h: 24, level, crumble: { respawn: 9 } };
    const mid = lamp.x + lamp.w / 2;
    if (!fits(pieces, lamp, 60) || pieces.some((p) => p.type !== 'platform' && p.y < lamp.y && p.x < mid + 20 && p.x + p.w > mid - 20)) continue;
    pieces.push(lamp);
    want--;
  }

  const extras = ['blade', 'cannon', 'gate'];
  extras.splice(Math.floor(random() * 3), 1);
  const slabs = pieces.filter((p) => p.type === 'ground');
  const onSlab = (x1, x2) => slabs.some((s) => x1 >= s.x + 10 && x2 <= s.x + s.w - 10);
  const lowClutter = (x1, x2, height) => pieces.some((p) => p.type !== 'ground' && p.x < x2 && p.x + p.w > x1 && p.y + p.h > FLOOR_Y - height);

  if (extras.includes('gate')) {
    for (let tries = 0; tries < 30 && !layout.gate; tries++) {
      // between the dummy spawns, well away from the fighters
      const x = random() < 0.5 ? between(950, 1070) : between(1310, 1430);
      if (onSlab(x - 20, x + GATE_W + 20) && !lowClutter(x - 60, x + GATE_W + 60, GATE_H + 20)) layout.gate = { x };
    }
  }

  const flames = [];
  for (let tries = 0, want = between(2, 4); tries < 120 && flames.length < want; tries++) {
    const x = between(WALL + 40, ARENA_W - WALL - 96);
    if (!onSlab(x, x + 56) || lowClutter(x - 30, x + 86, 150)) continue;
    if (SPAWNS.some((s) => Math.abs(x + 28 - s) < 230) || flames.some((f) => Math.abs(f.x - x) < 220)) continue;
    if (layout.gate && Math.abs(x + 28 - layout.gate.x) < 110) continue;
    flames.push({
      kind: 'flame', shape: 'rect', x, y: FLOOR_Y - 118, w: 56, h: 118, damage: 13, knockX: 130, knockY: -430,
      cycle: { on: 1.3, off: 4.2, warn: 0.9, offset: flames.length * 1.1 }
    });
  }
  hazards.push(...flames);

  if (extras.includes('blade')) {
    for (let tries = 0; tries < 40; tries++) {
      const swing = { px: between(750, 1650), py: 40, len: 380, amp: 0.8, period: 3.8, phase: random() * TAU };
      const solids = pieces.filter((p) => p.type === 'solid' || p.type === 'breakable');
      let clear = true;
      for (let i = -8; i <= 8 && clear; i++) {
        const a = (i / 8) * swing.amp;
        clear = !solids.some((p) => touches(p, swing.px + Math.sin(a) * swing.len, swing.py + Math.cos(a) * swing.len, 46));
      }
      if (!clear) continue;
      hazards.push({ kind: 'blade', shape: 'circle', ...swingAt(swing, 0), r: 38, damage: 18, knockX: 430, knockY: -330, swing });
      break;
    }
  }

  if (extras.includes('cannon')) {
    layout.cannons = [1, -1].map((side) => ({ side, y: [572, 470, 372][between(0, 2)] }));
  }
  delete layout.spawns;
  delete layout.dummySpawns;
  return finishLayout(layout);
}

// ---------- platform art ----------
const PAINT = {
  ground: P.paintGround, stone: P.masonry, boundary: P.masonry, crate: P.paintCrate, brick: P.paintBrick,
  gate: P.paintGate, plank: P.paintPlank, banner: P.paintBanner, chandelier: P.paintChandelier
};

function skinPiece(scene, piece) {
  const paint = PAINT[piece.skin] || P.masonry;
  const rng = seeded(piece.id * 17 + Math.round(piece.x));
  const pad = piece.type === 'platform' ? 20 : 0;
  // very wide floors are baked in strips, to stay within texture limits
  if (piece.w <= 900) return bakedImage(scene, 0, 0, piece.w, piece.h + (pad ? 52 : 0), (ctx, w) => paint(ctx, w, piece.h, rng), pad);
  const group = scene.add.container(0, 0);
  for (let x = 0; x < piece.w; x += 800) {
    const w = Math.min(800, piece.w - x);
    group.add(bakedImage(scene, x, 0, w, piece.h, (ctx) => paint(ctx, w, piece.h, rng)));
  }
  return group;
}

// ---------- hazards and shots ----------
const FLAME_LAYERS = [[0xff4318, 1, 1], [0xff9a1f, 0.7, 0.8], [0xffe86e, 0.42, 0.52]];

function flameArt(scene, h) {
  const base = h.y + h.h, cx = h.x + h.w / 2;
  const grate = bakedImage(scene, h.x - 6, base - 5, h.w + 12, 15, (ctx, w, height) => {
    ctx.fillStyle = '#c98b2c';
    ctx.fillRect(0, 0, w, height);
    ctx.fillStyle = '#2b1c22';
    for (let x = 6; x < w - 6; x += 10) ctx.fillRect(x, 3, 5, height - 6);
    ctx.fillStyle = '#ffe49a';
    ctx.fillRect(0, 0, w, 2);
  }).setDepth(1);
  const g = scene.add.graphics().setDepth(1);

  // one licking tongue of fire
  const tongue = (x, width, height, t, colour, alpha) => {
    const left = [], right = [];
    for (let i = 0; i <= 10; i++) {
      const k = i / 10;
      const sway = Math.sin(t * 13 - k * 7 + x) * 7 * k;
      const half = (width / 2) * (1 - k) * (1 + Math.sin(k * Math.PI) * 0.55);
      left.push({ x: x + sway - half, y: base - k * height });
      right.push({ x: x + sway + half, y: base - k * height });
    }
    g.fillStyle(colour, alpha).fillPoints(left.concat(right.reverse()), true);
  };

  return {
    update(hz, t) {
      g.clear();
      const flick = Math.sin(t * 23 + h.x);
      if (hz.state === 'idle') {
        tongue(cx, 12, 15 + flick * 3, t, 0xff9a1f, 0.9);
      } else if (hz.state === 'warn') {
        const pulse = 0.5 + 0.5 * Math.sin(t * 22);
        g.fillStyle(0xff7a1f, 0.25 + 0.3 * pulse).fillEllipse(cx, base - 4, h.w + 34, 34);
        for (let i = 0; i < 3; i++) tongue(h.x + 10 + i * 18, 15, 22 + pulse * 14, t, 0xff9a1f, 0.95);
        for (let i = 0; i < 6; i++) {
          const up = (t * 130 + i * 31) % 100;
          g.fillStyle(0xffd24a, 1 - up / 100).fillCircle(h.x + ((i * 23) % h.w), base - up, 2.5);
        }
      } else {
        g.fillStyle(0xffb03a, 0.22).fillEllipse(cx, base - h.h * 0.45, h.w + 54, h.h + 30);
        for (const [colour, wide, tall] of FLAME_LAYERS) {
          tongue(cx, h.w * wide, (h.h + 10 + flick * 9) * tall, t, colour, 0.95);
          tongue(cx - 17 * wide, h.w * 0.6 * wide, h.h * 0.68 * tall, t + 0.4, colour, 0.9);
          tongue(cx + 17 * wide, h.w * 0.6 * wide, h.h * 0.74 * tall, t + 0.9, colour, 0.9);
        }
      }
    },
    destroy() {
      g.destroy();
      grate.destroy();
    }
  };
}

function bladeArt(scene, h) {
  const { px, py, len } = h.swing;
  const arm = scene.add.container(px, py).setDepth(1);
  const rod = scene.add.graphics();
  rod.lineStyle(8, 0x2c3048).lineBetween(0, 0, 0, len - 20);
  rod.lineStyle(3, 0xaab2ce).lineBetween(-1, 0, -1, len - 20);
  rod.fillStyle(0xc88a22).fillCircle(0, 0, 13);
  const size = h.r * 2 + 8;
  const axe = bakedImage(scene, -size / 2, len - size / 2, size, size, (ctx) => P.paintAxe(ctx, h.r));
  arm.add([rod, axe]);
  const trail = scene.add.graphics().setDepth(1);
  const past = [];
  return {
    update(hz) {
      arm.rotation = -Math.atan2(hz.x - px, hz.y - py);
      past.push({ x: hz.x, y: hz.y });
      if (past.length > 12) past.shift();
      trail.clear();
      for (let i = 1; i < past.length; i++) trail.lineStyle(i * 3, 0xffffff, i * 0.035).lineBetween(past[i - 1].x, past[i - 1].y, past[i].x, past[i].y);
    },
    destroy() {
      arm.destroy();
      trail.destroy();
    }
  };
}

const skinHazard = (scene, h) => (h.kind === 'flame' ? flameArt(scene, h) : h.kind === 'blade' ? bladeArt(scene, h) : null);

function skinShot(scene, shot) {
  if (shot.kind !== 'rock') return null;
  const r = shot.r;
  const ball = bakedImage(scene, -r, -r, r * 2, r * 2, (ctx) => {
    const g = ctx.createRadialGradient(r * 0.65, r * 0.6, 2, r, r, r);
    g.addColorStop(0, '#c9cfe4');
    g.addColorStop(0.35, '#555c7c');
    g.addColorStop(1, '#161a2e');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(r, r, r, 0, TAU);
    ctx.fill();
  });
  const streak = scene.add.graphics();
  for (let i = 1; i < 5; i++) streak.fillStyle(0xffffff, 0.3 - i * 0.055).fillCircle(-i * r * 0.9, 0, r * (1 - i * 0.16));
  return scene.add.container(0, 0, [streak, ball]);
}

function skinBlast(scene, blast) {
  if (blast.kind !== 'crush') return;
  const cx = blast.x + blast.w / 2, y = blast.y + blast.h;
  for (let i = 0; i < 10; i++) {
    const dust = scene.add.circle(cx + rand(-blast.w / 2, blast.w / 2), y - 6, rand(8, 18), 0xfff0d6, 0.8).setDepth(20);
    scene.tweens.add({ targets: dust, x: dust.x + (dust.x - cx) * 1.4, y: y - rand(14, 60), alpha: 0, scale: 1.8, duration: rand(300, 520), ease: 'Quad.easeOut', onComplete: () => dust.destroy() });
  }
  scene.cameras.main.shake(160, 0.006);
}

// ---------- background ----------
function createBackground(scene) {
  const seed = Math.floor(Math.random() * 1e6);
  const rng = seeded(seed);
  const offset = rng() * P.ARCH_STEP;
  backdrop(scene, [[-420, '#3592f0'], [60, '#66b4fa'], [330, '#b4e0ff'], [500, '#fff2d0'], [700, '#ffe2b4'], [1060, '#d8b288']]);
  layer(scene, { factor: 0.05, depth: -96, res: 0.5 }, (ctx) => {
    puff(ctx, 1500, 40, 300, '255,247,205', 0.85, 0.1);
    puff(ctx, 1500, 40, 90, '255,253,235', 1, 0.6);
    for (let x = -300; x < 2700; x += 330) {
      const cx = x + rng() * 160, cy = 10 + rng() * 260, s = 0.6 + rng() * 0.7;
      for (let i = 0; i < 9; i++) puff(ctx, cx + (i - 4) * 24 * s, cy - Math.sin((i / 8) * Math.PI) * 30 * s, (26 + rng() * 22) * s, '255,255,255', 0.85, 0.55);
    }
  });
  const keep = 700 + rng() * 900;
  layer(scene, { factor: 0.14, depth: -90, res: 0.6 }, (ctx) => {
    P.hills(ctx, rng, 420, 90, '#c3e4d4');
    P.farCastle(ctx, rng, keep, 380);
    P.hills(ctx, rng, 470, 70, '#a8d8b2');
  });
  layer(scene, { factor: 0.3, depth: -80, res: 0.75 }, (ctx) => P.curtainWall(ctx, rng, offset));

  // pennants on the keep, torches on the wall
  const flags = scene.add.graphics().setDepth(-89).setScrollFactor(0.14);
  const fire = scene.add.graphics().setDepth(-79).setScrollFactor(0.3);
  const torches = [];
  for (let x = -400 + offset + P.ARCH_STEP / 2; x < 2900; x += P.ARCH_STEP) torches.push({ x: x + 62, y: 520 });
  const motes = drifters(scene, { count: 30, size: [1.5, 3], colour: 0xfff4c8, alpha: 0.6, fall: [4, 18], sway: 26 });

  return {
    update(t, dt) {
      flags.clear();
      for (const [i, [dx, y]] of [[-92, 20], [8, -30], [112, 60]].entries()) {
        const x = keep + dx;
        flags.lineStyle(3, 0x8f8ac4).lineBetween(x, y, x, y + 70);
        const wave = Math.sin(t * 4 + i * 2) * 7;
        flags.fillStyle(i === 1 ? 0xb18acb : 0x6fb5a6).fillPoints([{ x, y }, { x: x + 28, y: y + 6 + wave }, { x: x + 56, y: y + 11 - wave }, { x: x + 28, y: y + 17 + wave }, { x, y: y + 22 }], true);
      }
      fire.clear();
      for (const [i, s] of torches.entries()) {
        const f = Math.sin(t * 11 + i * 2.1) * 3;
        fire.fillStyle(0x7a5a46).fillRect(s.x - 3, s.y, 6, 26);
        fire.fillStyle(0xffc457, 0.22).fillCircle(s.x, s.y - 6, 22 + f);
        fire.fillStyle(0xff8c2b, 0.95).fillEllipse(s.x, s.y - 8, 12, 22 + f);
        fire.fillStyle(0xffe27a).fillEllipse(s.x, s.y - 5, 6, 12 + f / 2);
      }
      motes(dt, 0, t);
    }
  };
}

// ---------- mechanics ----------
function createMechanics(world) {
  const scene = world.scene;
  const { layout } = world;
  const art = scene.add.graphics().setDepth(2);

  // chandeliers
  const lamps = world.pieces.filter((p) => p.skin === 'chandelier').map((piece) => ({ piece, fall: null }));
  const hits = (p, x, y) => (x > p.x - 8 && x < p.x + p.w + 8 && y > p.y - 18 && y < p.y + p.h + 12) ||
    (Math.abs(x - p.x - p.w / 2) < 20 && y < p.y);
  const cut = (lamp) => {
    const p = lamp.piece;
    if (lamp.fall || !p.alive) return;
    const under = topAt(world.pieces.filter((o) => o.alive && o !== p), p.x + p.w / 2, p.y + p.h + 1);
    const floor = under ? under.y : FLOOR_Y + 200;
    const blast = world.blast({ x: p.x + 12, y: p.y - 12, w: p.w - 24, h: floor - p.y + 14, delay: 0.85, damage: 22, knockX: 260, knockY: -300, kind: 'crush' });
    lamp.fall = { blast, floor, dropped: false };
    world.signal('creak', { x: p.x + p.w / 2 });
  };
  world.fx.on('lightning', ({ x1, y1, x2, y2 }) => {
    for (const lamp of lamps) {
      for (let i = 0; i <= 24; i++) {
        if (hits(lamp.piece, x1 + ((x2 - x1) * i) / 24, y1 + ((y2 - y1) * i) / 24)) { cut(lamp); break; }
      }
    }
  });

  function updateLamps() {
    for (const lamp of lamps) {
      const p = lamp.piece;
      if (!lamp.fall) {
        if (!p.alive) continue;
        if (world.projectiles.some((q) => q.owner?.standing !== p && hits(p, q.x, q.y))) cut(lamp);
        const mid = p.x + p.w / 2;
        art.lineStyle(3, 0x4a506e, 0.6);
        for (let y = CEILING_Y; y < p.y - 46; y += 16) art.lineBetween(mid, y, mid, y + 10);
        art.lineStyle(2, 0x4a506e, 0.75).lineBetween(mid, p.y - 48, p.art.x + 10, p.y).lineBetween(mid, p.y - 48, p.art.x + p.w - 10, p.y);
        for (const [i, cx] of P.candleXs(p.w).entries()) {
          const f = Math.sin(world.time * 14 + i * 1.9) * 2;
          art.fillStyle(0xffb02e, 0.95).fillEllipse(p.art.x + cx, p.y - 17, 8, 13 + f);
          art.fillStyle(0xfff3a0).fillEllipse(p.art.x + cx, p.y - 15, 3, 7);
        }
        continue;
      }
      const { blast, floor } = lamp.fall;
      if (blast.timeLeft > 0.3) {
        p.art.x = p.x + Math.sin(world.time * 55) * 4;
        art.lineStyle(3, 0x4a506e, 0.6).lineBetween(p.x + p.w / 2, CEILING_Y, p.art.x + p.w / 2, p.y);
        continue;
      }
      if (!lamp.fall.dropped) {
        lamp.fall.dropped = true;
        world.breakPiece(p, 'trap');
        scene.tweens.killTweensOf(p.art);
        p.art.setPosition(p.x, p.y).setAlpha(1);
        scene.tweens.add({
          targets: p.art, y: floor - p.h, duration: Math.max(60, blast.timeLeft * 1000), ease: 'Quad.easeIn',
          onComplete: () => {
            for (let i = 0; i < 14; i++) {
              const bit = scene.add.rectangle(p.x + rand(10, p.w - 10), floor - 10, rand(5, 11), rand(3, 7), i % 3 ? 0xffd45e : 0xbfeaff).setDepth(20);
              scene.tweens.add({ targets: bit, x: bit.x + rand(-110, 110), y: floor - rand(-6, 80), angle: rand(-300, 300), alpha: 0, duration: rand(320, 620), ease: 'Quad.easeOut', onComplete: () => bit.destroy() });
            }
            scene.tweens.add({ targets: p.art, alpha: 0, duration: 200 });
          }
        });
      }
      if (blast.timeLeft <= 0) lamp.fall = null;
    }
  }

  // portcullis
  let gate = null;
  if (layout.gate) {
    const piece = world.addPiece({ type: 'solid', skin: 'gate', x: layout.gate.x, y: FLOOR_Y - GATE_H, w: GATE_W, h: GATE_H, corner: 3 });
    piece.alive = false;
    piece.zone.body.enable = false;
    piece.art.setPosition(piece.x, GATE_UP).setAlpha(0.35);
    gate = { piece, state: 'up', t: 8, blast: null };
  }

  function updateGate(dt) {
    const { piece } = gate;
    gate.t -= dt;
    // its chains
    const y = piece.art.y;
    art.lineStyle(3, 0x4a506e, 0.45);
    for (const x of [piece.x + 7, piece.x + GATE_W - 7]) for (let c = CEILING_Y; c < y - 10; c += 15) art.lineBetween(x, c, x, c + 9);
    if (gate.state === 'up' && gate.t <= 0) {
      gate.blast = world.blast({ x: piece.x - 12, y: piece.y - 10, w: GATE_W + 24, h: GATE_H + 10, delay: 1.1, damage: 18, knockX: 320, knockY: -240, kind: 'crush' });
      gate.state = 'warn';
      world.signal('clank', { x: piece.x });
    } else if (gate.state === 'warn') {
      const left = Math.max(0, gate.blast.timeLeft);
      if (left > 0.2) piece.art.x = piece.x + Math.sin(world.time * 60) * 3;
      else piece.art.setPosition(piece.x, piece.y - (piece.y - GATE_UP) * (left / 0.2) ** 2).setAlpha(1);
      if (left <= 0) {
        gate.state = 'slam';
        gate.t = 1;
      }
    } else if (gate.state === 'slam') {
      piece.art.setPosition(piece.x, piece.y).setAlpha(1);
      world.restorePiece(piece); // waits while someone is still underneath
      if (piece.alive || gate.t <= 0) {
        gate.state = 'down';
        gate.t = 4.5;
        world.signal('crush', { x: piece.x });
      }
    } else if (gate.state === 'down' && gate.t <= 0) {
      piece.alive = false;
      piece.zone.body.enable = false;
      scene.tweens.add({ targets: piece.art, y: GATE_UP, alpha: 0.35, duration: 800, ease: 'Quad.easeInOut' });
      gate.state = 'up';
      gate.t = rand(6.5, 9);
      world.signal('clank', { x: piece.x });
    }
  }

  // cannons take turns
  const cannonKey = layout.cannons && bake(scene, 68, 58, P.paintCannon, 2);
  const cannons = (layout.cannons || []).map((c) => {
    const x = c.side > 0 ? WALL : ARENA_W - WALL;
    const img = scene.add.image(x, c.y, cannonKey).setOrigin(0, 0.34).setDepth(2);
    img.setScale(c.side * 0.5, 0.5);
    return { ...c, x, img };
  });
  let turn = 0, fireIn = 6, armed = null;

  function updateCannons(dt) {
    fireIn -= dt;
    if (!armed && fireIn <= 0) {
      const c = cannons[turn++ % cannons.length];
      let end = c.x + c.side * 70;
      while (end > 60 && end < ARENA_W - 60 && !world.solidAt(end, c.y, 10)) end += c.side * 20;
      world.warn(Math.min(c.x, end), c.y - 16, Math.abs(end - c.x), 32, 0.9, 'rock');
      armed = { c, t: 0.9 };
    }
    if (!armed) return;
    armed.t -= dt;
    const { c } = armed;
    // the fuse
    const fx = c.x + c.side * 6, fy = c.y - 14;
    art.fillStyle(0xffd24a).fillCircle(fx + rand(-3, 3), fy + rand(-3, 3), rand(3, 7));
    c.img.x = c.x + rand(-2, 2);
    if (armed.t > 0) return;
    armed = null;
    fireIn = rand(3.6, 5.4);
    c.img.x = c.x;
    scene.tweens.add({ targets: c.img, x: c.x - c.side * 16, duration: 70, yoyo: true, hold: 60 });
    world.shoot({ x: c.x + c.side * 62, y: c.y, vx: c.side * 640, vy: 0, r: 17, damage: 17, knockX: 480, knockY: -300, life: 4, kind: 'rock', breaks: true });
    world.signal('boulder', { x: c.x });
    for (let i = 0; i < 9; i++) {
      const smoke = scene.add.circle(c.x + c.side * 68, c.y, rand(7, 15), i < 3 ? 0xffc23a : 0xf4f1ee, 0.9).setDepth(16);
      scene.tweens.add({ targets: smoke, x: smoke.x + c.side * rand(10, 70), y: c.y + rand(-34, 22), alpha: 0, scale: 1.7, duration: rand(260, 520), onComplete: () => smoke.destroy() });
    }
  }

  // the moat under any gap in the floor
  const slabs = world.pieces.filter((p) => p.type === 'ground').sort((a, b) => a.x - b.x);
  const moats = slabs.slice(1).map((b, i) => ({ x: slabs[i].x + slabs[i].w, w: b.x - slabs[i].x - slabs[i].w }));
  const deep = scene.add.graphics().setDepth(-2);
  const surface = scene.add.graphics().setDepth(40);
  const wet = new Set();

  function updateMoats() {
    deep.clear();
    surface.clear();
    const t = world.time;
    for (const m of moats) {
      const wave = (amp, shift, level) => {
        const points = [{ x: m.x, y: 1000 }];
        for (let x = 0; x <= m.w; x += 15) points.push({ x: m.x + x, y: level + Math.sin(t * 2.6 + (m.x + x) * 0.045 + shift) * amp });
        points.push({ x: m.x + m.w, y: level + Math.sin(t * 2.6 + (m.x + m.w) * 0.045 + shift) * amp }, { x: m.x + m.w, y: 1000 });
        return points;
      };
      deep.fillStyle(0x2f9fd0).fillPoints(wave(4, 0, 684), true);
      deep.fillStyle(0x1f74ac).fillPoints(wave(5, 2, 718), true);
      surface.fillStyle(0x8fe0f5, 0.38).fillPoints(wave(5, 1, 694), true);
    }
    for (const f of world.fighters) {
      if (f.y < FLOOR_Y) wet.delete(f);
      else if (f.y > 690 && !wet.has(f) && moats.some((m) => f.cx > m.x && f.cx < m.x + m.w)) {
        wet.add(f);
        world.signal('splash', { x: f.cx });
        for (let i = 0; i < 16; i++) {
          const drop = scene.add.circle(f.cx + rand(-20, 20), 692, rand(3, 7), 0xbdeeff, 0.95).setDepth(41);
          scene.tweens.add({ targets: drop, x: drop.x + rand(-80, 80), y: 692 - rand(40, 170), duration: rand(240, 380), yoyo: true, ease: 'Quad.easeOut', onComplete: () => drop.destroy() });
        }
      }
    }
  }

  const blades = world.hazards.filter((h) => h.swing);

  return {
    update(dt) {
      art.clear();
      for (const h of blades) Object.assign(h, swingAt(h.swing, world.time));
      updateLamps();
      if (gate) updateGate(dt);
      if (cannons.length) updateCannons(dt);
      updateMoats();
    }
  };
}

export default {
  id: 'castle',
  name: 'Castle Keep',
  tagline: 'Fire below, iron above. Shoot the chains.',
  features: ['Flame grates', 'Falling chandeliers', 'Axe and cannons', 'Portcullis'],
  colors: { sky: '#86c8ff', accent: '#ffb23e' },
  frame: { outline: 0x1a1c34, shine: 0xdfe5ff, lip: 0xfff6d0, corner: 4 },
  music: { tempo: 152, root: 130.8, scale: 'minor', mood: 'heroic' },
  ambient: 'torches',
  generate,
  createBackground,
  skinPiece,
  skinHazard,
  skinShot,
  skinBlast,
  createMechanics,
  drawPreview: P.drawPreview
};
