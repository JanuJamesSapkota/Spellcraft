// ui-title.js - the animated duel behind the main menu.
import { VIEW_W, VIEW_H } from '../config.js';
import { COL, INK } from './ui-kit.js';

const GRAVITY = 2000;

function bakeSky(scene) {
  if (scene.textures.exists('ui-title-bg')) return;
  const texture = scene.textures.createCanvas('ui-title-bg', VIEW_W, VIEW_H);
  const ctx = texture.getContext();
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  for (const [at, colour] of [[0, '#120c28'], [0.45, '#3d1b55'], [0.72, '#b3364a'], [0.9, '#ff8a3c']]) sky.addColorStop(at, colour);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // a low sun with rays
  ctx.save();
  ctx.translate(VIEW_W / 2, 640);
  ctx.fillStyle = 'rgba(255,214,90,0.07)';
  for (let i = 0; i < 18; i++) {
    ctx.rotate(Math.PI / 9);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(1100, -70);
    ctx.lineTo(1100, 70);
    ctx.fill();
  }
  for (const [r, a] of [[250, 0.10], [190, 0.18], [135, 0.85]]) {
    ctx.fillStyle = `rgba(255,210,63,${a})`;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // two ranges of jagged peaks
  for (const [colour, base, height, step] of [['#4a1d4c', 610, 190, 150], ['#24112f', 660, 130, 105]]) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, VIEW_H);
    for (let i = 0; i * step <= VIEW_W + step; i++) ctx.lineTo(i * step, base - (i % 2 ? height * (0.5 + ((i * 7) % 5) / 10) : 20));
    ctx.lineTo(VIEW_W, VIEW_H);
    ctx.fill();
  }
  ctx.fillStyle = '#0e0a16';
  ctx.fillRect(0, 662, VIEW_W, VIEW_H - 662);
  texture.refresh();
}

function drawFigure(g, f, time) {
  const d = f.dir, air = f.air, running = !air && Math.abs(f.vx) > 5;
  const bob = Math.sin(time * 5 + f.phase) * 2;
  let hip = [0, 10], neck = [d * 5, -20 + bob], head = [d * 8, -36 + bob];
  let arms = [[[d * 20, -12], [d * 30, -30 + bob]], [[-d * 12, 0], [d * 4, -8 + bob]]];
  let legs = [[[d * 14, 26], [d * 20, 44]], [[-d * 12, 28], [-d * 20, 44]]];
  if (running) {
    legs = [0, Math.PI].map((offset) => {
      const s = Math.sin(time * 16 + offset), lift = Math.max(0, Math.cos(time * 16 + offset)) * 16;
      return [[s * 12 + 5 * Math.sign(f.vx), 27 - lift / 2], [s * 24, 44 - lift]];
    });
  } else if (air) {
    legs = [[[d * 20, 18], [d * 8, 36]], [[-d * 4, 30], [-d * 26, 34]]];
  }
  if (f.cast > 0) arms = [[[d * 22, -20], [d * 40, -22]], [[-d * 18, -14], [-d * 30, -2]]];
  if (f.hurt > 0) {
    const s = Math.sin(time * 30) * 6;
    arms = [[[20, -30], [30, -44 + s]], [[-20, -24], [-34, -34 - s]]];
    legs = [[[18, 22], [30, 38]], [[-14, 28], [-26, 42]]];
  }
  const cos = Math.cos(f.spin), sin = Math.sin(f.spin);
  const at = ([x, y]) => ({ x: f.x + x * cos - y * sin, y: f.y - 46 + x * sin + y * cos });
  const limbs = [
    [at(neck), at(hip)],
    ...arms.map(([elbow, hand]) => [at(neck), at(elbow), at(hand)]),
    ...legs.map(([knee, foot]) => [at(hip), at(knee), at(foot)])
  ];
  const h = at(head);
  for (const [width, colour] of [[16, INK], [9, f.colour]]) {
    g.lineStyle(width, colour, 1);
    g.fillStyle(colour, 1);
    for (const limb of limbs) {
      g.strokePoints(limb);
      for (const p of limb) g.fillCircle(p.x, p.y, width / 2);
    }
    g.fillCircle(h.x, h.y, 9 + width / 2);
  }
  if (f.shield > 0) {
    g.fillStyle(0x69c4ff, 0.2).fillCircle(f.x, f.y - 48, 68);
    g.lineStyle(4, 0x9fe0ff, Math.min(1, f.shield * 3)).strokeCircle(f.x, f.y - 48, 68);
  }
}

export function createTitleBackdrop(scene) {
  bakeSky(scene);
  scene.add.image(0, 0, 'ui-title-bg').setOrigin(0);
  const world = scene.add.graphics();

  // solid ledges (dark, outlined) and jump-through platforms (pale, dashed)
  const solids = [{ x: 70, y: 540, w: 270 }, { x: 940, y: 540, w: 270 }];
  const thins = [{ x: 40, y: 376, w: 210 }, { x: 1030, y: 376, w: 210 }];
  for (const s of solids) {
    world.fillStyle(0x221a2e, 1).fillRoundedRect(s.x, s.y, s.w, 34, 7);
    world.lineStyle(6, INK, 1).strokeRoundedRect(s.x, s.y, s.w, 34, 7);
    world.lineStyle(3, COL.white, 0.45).lineBetween(s.x + 10, s.y + 5, s.x + s.w - 10, s.y + 5);
  }
  for (const p of thins) {
    world.fillStyle(0xbfe9ff, 0.3).fillRect(p.x, p.y, p.w, 14);
    world.fillStyle(COL.white, 0.95).fillRect(p.x, p.y, p.w, 5);
    world.lineStyle(3, COL.white, 0.45);
    for (let x = p.x + 6; x < p.x + p.w - 10; x += 22) world.lineBetween(x, p.y + 24, x + 10, p.y + 24);
  }

  const g = scene.add.graphics();
  const perches = [[{ x: 205, y: 540 }, { x: 145, y: 376 }], [{ x: 1075, y: 540 }, { x: 1135, y: 376 }]];
  const fighters = [COL.blue, COL.red].map((colour, side) => ({
    ...perches[side][side], perch: side, side, colour, dir: side ? -1 : 1, vx: 0, vy: 0,
    air: false, cast: 0, hurt: 0, spin: 0, shield: 0, phase: side * 2
  }));
  const shots = [], sparks = [], bolts = [];
  const embers = Array.from({ length: 36 }, () => ({ x: Math.random() * VIEW_W, y: Math.random() * VIEW_H, r: 1 + Math.random() * 2.5, v: 20 + Math.random() * 60 }));
  let time = 0, next = 0.5, turn = 0, pending = null;

  const burst = (x, y, colour, count) => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, v = 120 + Math.random() * 460;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.25 + Math.random() * 0.35, colour });
    }
  };
  const leap = (f, to, t = 0.62) => {
    f.air = true;
    f.vx = (to.x - f.x) / t;
    f.vy = (to.y - f.y - 0.5 * GRAVITY * t * t) / t;
  };
  const strike = (f, from, colour, shake) => {
    burst(f.x, f.y - 48, colour, 18);
    if (f.shield > 0) return;
    f.hurt = 0.55;
    f.cast = 0;
    f.air = true;
    f.vx = from * 150;
    f.vy = -430;
    if (shake) scene.cameras.main.shake(110, 0.004);
  };

  return {
    // calm: a popup is open, so no screen shake
    update(dt, calm) {
      time += dt;
      next -= dt;
      if (next <= 0) {
        next = 0.75 + Math.random() * 0.6;
        const a = fighters[turn], b = fighters[1 - turn];
        turn = 1 - turn;
        if (!a.hurt) {
          a.cast = 0.34;
          const roll = Math.random();
          pending = { a, b, spell: roll < 0.42 ? 'bolt' : roll < 0.75 ? 'fireball' : 'lightning', in: 0.14 };
          if (Math.random() < 0.3 && !b.air) {
            b.perch = 1 - b.perch;
            leap(b, perches[b.side][b.perch]);
          } else if (Math.random() < 0.18) b.shield = 0.8;
        }
      }
      if (pending && (pending.in -= dt) <= 0) {
        const { a, b, spell } = pending;
        pending = null;
        const x = a.x + a.dir * 44, y = a.y - 68;
        if (spell === 'lightning') {
          const points = [{ x, y }];
          for (let i = 1; i < 9; i++) points.push({ x: x + (b.x - x) * (i / 9), y: y + (b.y - 48 - y) * (i / 9) + (Math.random() - 0.5) * 70 });
          points.push({ x: b.x, y: b.y - 48 });
          bolts.push({ points, life: 0.22 });
          strike(b, a.dir, 0xffe066, !calm);
        } else {
          const speed = spell === 'bolt' ? 1150 : 640, t = Math.abs(b.x - x) / speed;
          shots.push({ x, y, vx: a.dir * speed, vy: (b.y - 48 - y) / t, spell, target: b, dodge: Math.random() < 0.45 });
        }
      }

      for (const f of fighters) {
        const home = perches[f.side][f.perch];
        f.cast = Math.max(0, f.cast - dt);
        f.hurt = Math.max(0, f.hurt - dt);
        f.shield = Math.max(0, f.shield - dt);
        if (f.air) {
          f.x += f.vx * dt;
          f.y += f.vy * dt;
          f.vy += GRAVITY * dt;
          f.spin = f.hurt ? f.spin - f.dir * 9 * dt : 0;
          if (f.vy > 0 && f.y >= home.y) { f.y = home.y; f.air = false; f.vx = 0; f.vy = 0; f.spin = 0; }
        } else {
          const dx = home.x - f.x;
          f.vx = Math.abs(dx) > 4 ? Math.sign(dx) * 190 : 0;
          f.x += f.vx * dt;
        }
      }

      g.clear();
      for (const e of embers) {
        e.y -= e.v * dt;
        if (e.y < -5) e.y = VIEW_H + 5;
        g.fillStyle(0xffc46b, 0.35).fillCircle(e.x + Math.sin(time + e.v) * 12, e.y, e.r);
      }
      for (const f of fighters) drawFigure(g, f, time);
      for (let i = shots.length - 1; i >= 0; i--) {
        const s = shots[i], b = s.target;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const gap = Math.abs(s.x - b.x);
        if (s.dodge && !b.air && gap < Math.abs(s.vx) * 0.24) { s.dodge = false; b.air = true; b.vy = -760; }
        const fire = s.spell === 'fireball', colour = fire ? 0xff7a2a : 0x8fd8ff;
        const tail = fire ? 0.08 : 0.06;
        g.lineStyle(fire ? 22 : 9, colour, 0.4).lineBetween(s.x - s.vx * tail, s.y - s.vy * tail, s.x, s.y);
        g.fillStyle(colour, 0.45).fillCircle(s.x, s.y, fire ? 26 : 14);
        g.fillStyle(fire ? COL.yellow : COL.white, 1).fillCircle(s.x, s.y, fire ? 13 : 7);
        if (gap < 30 && Math.abs(s.y - (b.y - 48)) < (b.shield ? 68 : 50)) {
          shots.splice(i, 1);
          strike(b, Math.sign(s.vx), colour, fire && !calm);
        } else if (s.x < -50 || s.x > VIEW_W + 50) shots.splice(i, 1);
      }
      for (let i = bolts.length - 1; i >= 0; i--) {
        const bolt = bolts[i];
        bolt.life -= dt;
        if (bolt.life <= 0) { bolts.splice(i, 1); continue; }
        g.lineStyle(14, 0xffd23f, bolt.life * 1.6).strokePoints(bolt.points);
        g.lineStyle(4, COL.white, 1).strokePoints(bolt.points);
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.life -= dt;
        if (p.life <= 0) { sparks.splice(i, 1); continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 700 * dt;
        g.lineStyle(4, p.colour, Math.min(1, p.life * 4)).lineBetween(p.x, p.y, p.x - p.vx * 0.025, p.y - p.vy * 0.025);
      }
    }
  };
}
