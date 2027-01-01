// sky.js - Sky Realm. No ground, no walls: knocked off is gone.
//   white cloud  = jump-through        dark storm cloud = solid
//   wispy cloud  = vanishes if you stand on it      pink cloud = spring
// Mechanics: telegraphed gales, storm strikes, pulsing updrafts in the gaps.
import { ARENA_W, FLOOR_Y, CEILING_Y, KILL_Y } from '../config.js';
import { buildLayout, finishLayout, fits, topAt } from '../world/layout.js';
import { bake, bakedImage, seeded } from './kit.js';
import { TAU, rand, layer, backdrop, puff, disc, poly, roundRect, gustMachine, drifters } from './sky-paint.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function generate(random) {
  // built over a full floor, which is then broken into floating storm banks
  const layout = buildLayout(random, {
    floor: 'full', walls: false, movingChance: 0.8, breakables: [0, 0], saws: [0, 0], blocks: [0, 0],
    topBlocks: [0, 1], solidChance: 0.45, spikeChance: 0, pillarChance: 0
  });
  const between = (a, b) => a + random() * (b - a);
  const pieces = layout.pieces.filter((p) => p.type !== 'ground');
  layout.pieces = pieces;
  for (const p of pieces) {
    if (p.type === 'solid') Object.assign(p, { skin: 'storm', corner: 16 });
    else p.skin = 'cloud';
  }
  for (let x = Math.round(between(60, 120)); x < ARENA_W - 220;) {
    let w = Math.round(between(300, 440));
    if (x + w > ARENA_W - 60) w = Math.max(220, ARENA_W - 60 - x);
    pieces.push({ type: 'solid', skin: 'bank', x, y: FLOOR_Y, w, h: 52, level: 0, corner: 22 });
    x += w + Math.round(between(120, 180));
  }
  const bases = pieces.filter((p) => p.level === 0).sort((a, b) => a.x - b.x);
  const gaps = bases.slice(1).map((b, i) => ({ x: bases[i].x + bases[i].w, w: b.x - (bases[i].x + bases[i].w) }));
  // a low ceiling over a gap would knock you out of the sky: keep those jump-through
  for (const p of pieces) {
    if (p.skin === 'storm' && p.y >= FLOOR_Y - 200 && gaps.some((g) => p.x < g.x + g.w + 70 && p.x + p.w > g.x - 70)) {
      Object.assign(p, { type: 'platform', skin: 'cloud', corner: undefined });
    }
  }
  const add = (make, want, gap) => {
    for (let tries = 0; tries < 80 && want > 0; tries++) {
      const o = make();
      // never hang a trick cloud over open sky: there is always something underneath
      if (o.x < 40 || o.x + o.w > ARENA_W - 40 || !fits(pieces, o, gap) || !topAt(pieces, o.x + o.w / 2, o.y + o.h + 1)) continue;
      pieces.push(o);
      want--;
    }
  };
  // vanishing clouds hang a hop away from a proper one
  add(() => {
    const hosts = pieces.filter((p) => p.level >= 1 && p.level <= 4);
    const host = hosts[Math.floor(random() * hosts.length)];
    const x = random() < 0.5 ? host.x - between(75, 150) - 180 : host.x + host.w + between(75, 150);
    return { type: 'platform', skin: 'wisp', x: Math.round(x), y: host.y - 100, w: 180, h: 30, crumble: { after: 1.2, respawn: 4 } };
  }, 3, 70);
  add(() => ({ type: 'platform', skin: 'spring', x: Math.round(between(80, ARENA_W - 200)), y: FLOOR_Y - 90, w: 112, h: 28, bounce: 1000 }), 1, 64);

  // some of the gaps between the storm banks breathe warm air
  layout.updrafts = [];
  for (let n = Math.min(gaps.length, 2), open = [...gaps]; n > 0; n--) layout.updrafts.push(...open.splice(Math.floor(random() * open.length), 1));
  delete layout.spawns;
  delete layout.dummySpawns;
  return finishLayout(layout);
}

// ---------- platform art ----------
function puffy(ctx, rng, w, { depth, top, low }) {
  const g = ctx.createLinearGradient(0, 0, 0, depth);
  g.addColorStop(0, top);
  g.addColorStop(1, low);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(1, 8, w - 2, depth - 8, 9);
  for (let x = 11; x < w - 4; x += 17) {
    const r = 9 + rng() * 5;
    const cx = clamp(x + rng() * 6, r, w - r);
    ctx.moveTo(cx + r, r);
    ctx.arc(cx, r, r, 0, TAU);
  }
  ctx.fill();
}

function paintCloud(ctx, w, h, rng) {
  for (let x = 14; x < w - 8; x += 22) puff(ctx, x + rng() * 10, 22 + rng() * 6, 11 + rng() * 9, '190,200,245', 0.42);
  puffy(ctx, rng, w, { depth: 21, top: '#ffffff', low: '#c4cbee' });
  ctx.strokeStyle = 'rgba(128,140,200,0.55)';
  ctx.lineWidth = 2;
  for (let x = 24; x < w - 20; x += 34 + rng() * 22) {
    ctx.beginPath();
    ctx.arc(x, 13 + rng() * 3, 5 + rng() * 4, 0.2, Math.PI - 0.5);
    ctx.stroke();
  }
}

function paintWisp(ctx, w, h, rng) {
  ctx.globalAlpha = 0.72;
  puffy(ctx, rng, w, { depth: 17, top: '#e9fbff', low: '#8fd4e8' });
  ctx.globalAlpha = 1;
  // holes and breaking-away scraps: this one won't hold
  ctx.globalCompositeOperation = 'destination-out';
  for (let x = 20; x < w - 20; x += 30) puff(ctx, x + rng() * 14, 13 + rng() * 5, 5 + rng() * 4, '0,0,0', 0.95, 0.6);
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < w / 9; i++) disc(ctx, rng() * w, 18 + rng() * 16, 1 + rng() * 2.2, `rgba(215,248,255,${0.25 + rng() * 0.25})`);
}

function paintSpring(ctx, w) {
  const rng = seeded(5);
  for (let x = 12; x < w; x += 20) puff(ctx, x, 24, 13, '255,170,200', 0.45);
  puffy(ctx, rng, w, { depth: 24, top: '#ffe3ee', low: '#ff79a8' });
  ctx.strokeStyle = '#c9356f';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (const x of [w * 0.28, w * 0.5, w * 0.72]) {
    ctx.beginPath();
    ctx.moveTo(x - 8, 19);
    ctx.lineTo(x, 11);
    ctx.lineTo(x + 8, 19);
    ctx.stroke();
  }
}

function paintStorm(ctx, w, h, rng, { belly = 0 } = {}) {
  // a little weather outside the box, faint enough not to read as footing
  for (let x = 10; x < w; x += 26) puff(ctx, x, h + rng() * 6, 14 + rng() * 8, '34,36,66', 0.5);
  if (belly) for (let x = 40; x < w - 30; x += 34) puff(ctx, x, h + 14 + rng() * belly * 0.6, 24 + rng() * 22, '30,31,60', 0.34);
  ctx.save();
  roundRect(ctx, 0, 0, w, h, belly ? 22 : 16);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#4c5080');
  g.addColorStop(0.45, '#2c2f52');
  g.addColorStop(1, '#161830');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  for (let x = 8; x < w + 16; x += 24) {
    const r = 13 + rng() * 9;
    puff(ctx, x, r * 0.9, r * 1.15, '132,136,190', 0.55, 0.55);
    puff(ctx, x + 12, h - 6 + rng() * 6, r * 1.3, '9,10,24', 0.7, 0.5);
    if (h > 44) puff(ctx, x + rng() * 16, h * (0.4 + rng() * 0.25), r * 1.2, '64,68,108', 0.6, 0.5);
  }
  // charge sleeping inside
  ctx.strokeStyle = 'rgba(178,160,255,0.55)';
  ctx.lineWidth = 2;
  for (let x = 24 + rng() * 30; x < w - 24; x += 70 + rng() * 60) {
    ctx.beginPath();
    let px = x, py = h * 0.34;
    ctx.moveTo(px, py);
    for (let i = 0; i < 3; i++) {
      px += -9 + rng() * 18;
      py += h * 0.16;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function skinPiece(scene, piece) {
  const rng = seeded(piece.id * 13 + piece.w);
  const pad = piece.skin === 'bank' ? 76 : 24;
  return bakedImage(scene, 0, 0, piece.w, piece.h, (ctx, w, h) => {
    if (piece.skin === 'cloud') paintCloud(ctx, w, h, rng);
    else if (piece.skin === 'wisp') paintWisp(ctx, w, h, rng);
    else if (piece.skin === 'spring') paintSpring(ctx, w);
    else paintStorm(ctx, w, h, rng, { belly: piece.skin === 'bank' ? 46 : 0 });
  }, pad);
}

// ---------- background ----------
function paintIsland(ctx, rng, x, y, w) {
  const depth = w * (0.55 + rng() * 0.25);
  const under = [[x - w / 2, y]];
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    under.push([x - w / 2 + w * t, y + Math.sin(t * Math.PI) * depth * (0.55 + rng() * 0.55)]);
  }
  under.push([x + w / 2, y]);
  const g = ctx.createLinearGradient(0, y, 0, y + depth);
  g.addColorStop(0, '#5b4381');
  g.addColorStop(1, 'rgba(120,86,140,0.55)');
  poly(ctx, under, g);
  poly(ctx, [[x - w / 2 - 4, y + 2], [x - w * 0.3, y - 9], [x + w * 0.12, y - 6], [x + w / 2 + 4, y + 2], [x + w * 0.3, y + 10], [x - w * 0.25, y + 9]], '#84669f');
  for (let i = 0; i < 4; i++) {
    const tx = x - w * 0.36 + rng() * w * 0.72, th = 16 + rng() * 26;
    poly(ctx, [[tx, y - 4 - th], [tx + th * 0.28, y - 4], [tx - th * 0.28, y - 4]], '#6a4f8c');
  }
  // a waterfall spilling into nothing
  const fx = x + w * (rng() - 0.5) * 0.5, fall = ctx.createLinearGradient(0, y, 0, y + depth * 1.9);
  fall.addColorStop(0, 'rgba(225,235,255,0.55)');
  fall.addColorStop(1, 'rgba(225,235,255,0)');
  ctx.fillStyle = fall;
  ctx.fillRect(fx - 3, y + 4, 7, depth * 1.9);
}

function softCloud(ctx, rng, x, y, w, rgb, alpha) {
  for (let i = 0; i < 16; i++) {
    const t = rng() - 0.5;
    puff(ctx, x + t * w, y + rng() * w * 0.08 - (0.5 - Math.abs(t)) * w * 0.2, w * (0.08 + rng() * 0.12), rgb, alpha);
  }
}

function createBackground(scene) {
  const rng = seeded(Math.floor(Math.random() * 1e6));
  backdrop(scene, [[-420, '#2a6fd6'], [0, '#4f9cf0'], [250, '#7dbdfa'], [430, '#a9d7ff'], [570, '#ffe6c2'], [680, '#ffd2bd'], [820, '#bccbf2'], [1060, '#8398cf']]);
  layer(scene, { factor: 0.04, depth: -96, res: 0.5 }, (ctx) => {
    for (let i = 0; i < 140; i++) disc(ctx, -400 + rng() * 3000, -330 + rng() * rng() * 560, 0.8 + rng() * 1.5, `rgba(255,245,230,${0.15 + rng() * 0.5})`);
    const sx = 500 + rng() * 800, sy = 478;
    puff(ctx, sx, sy, 420, '255,186,140', 0.42, 0.05);
    puff(ctx, sx, sy, 170, '255,214,170', 0.6, 0.2);
    disc(ctx, sx, sy, 74, '#ffe3b8');
    ctx.fillStyle = 'rgba(190,112,140,0.5)';
    for (let i = 0; i < 5; i++) ctx.fillRect(sx - 130, sy + 8 + i * 15, 260, 2 + i);
  });
  layer(scene, { factor: 0.12, depth: -90, res: 0.4 }, (ctx) => {
    for (let x = -300; x < 2800; x += 260) softCloud(ctx, rng, x + rng() * 140, 540 + rng() * 90, 420, '255,255,255', 0.4);
    for (let x = -200; x < 2800; x += 520) softCloud(ctx, rng, x + rng() * 200, 60 + rng() * 260, 340, '255,255,255', 0.28);
  });
  const spots = [[220, 330, 190], [830, 190, 130], [1500, 360, 240], [2130, 240, 160], [1150, 450, 90]].map(([x, y, w]) => [x + (rng() - 0.5) * 160, y + (rng() - 0.5) * 70, w]);
  layer(scene, { factor: 0.28, depth: -80, res: 0.6 }, (ctx) => {
    for (const [x, y, w] of spots) paintIsland(ctx, rng, x, y, w);
    for (const [x, y] of [spots[0], spots[2]]) poly(ctx, [[x - 13, y - 4], [x - 7, y - 62], [x + 7, y - 62], [x + 13, y - 4]], '#8a6ea6');
  });
  const mills = [spots[0], spots[2]].map(([x, y]) => {
    const g = scene.add.graphics().setDepth(-79).setScrollFactor(0.28).setPosition(x, y - 62);
    g.fillStyle(0xb99cc9, 0.9);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU, c = Math.cos(a), s = Math.sin(a);
      g.fillTriangle(0, 0, c * 46 - s * 2, s * 46 + c * 2, c * 42 - s * 13, s * 42 + c * 13);
    }
    g.fillCircle(0, 0, 5);
    return g;
  });
  const cloudKey = bake(scene, 420, 150, (ctx) => softCloud(ctx, seeded(11), 210, 85, 300, '255,255,255', 0.45));
  const clouds = Array.from({ length: 7 }, (_, i) => scene.add.image(-400 + i * 430 + rng() * 160, 130 + rng() * 430, cloudKey)
    .setScale(0.7 + rng() * 0.7).setAlpha(0.55).setScrollFactor(0.45).setDepth(-60));
  const abyss = layer(scene, { y: 650, h: 460, factor: 0.6, depth: -50, res: 0.4 }, (ctx) => {
    for (let x = -460; x < 2900; x += 170) {
      softCloud(ctx, rng, x, 850 + rng() * 60, 380, '232,238,255', 0.55);
      softCloud(ctx, rng, x + 90, 960 + rng() * 50, 420, '176,192,238', 0.7);
    }
  });
  const birds = scene.add.graphics().setDepth(-70).setScrollFactor(0.2);
  const flock = Array.from({ length: 6 }, (_, i) => ({ x: -200 + i * 34 + rng() * 26, y: 170 + Math.abs(i - 3) * 18 + rng() * 12 }));
  const motes = drifters(scene, { count: 36, size: [2, 3.5], colour: 0xfff0e0, alpha: 0.32, fall: [6, 26], sway: 34 });

  return {
    update(t, dt) {
      const wind = scene.level?.wind || 0;
      for (const c of clouds) {
        c.x += (7 + wind * 0.22) * dt;
        if (c.x > 2650) c.x = -460;
        if (c.x < -470) c.x = 2640;
      }
      for (const m of mills) m.rotation += (0.6 + Math.abs(wind) / 55) * dt * (wind < 0 ? -1 : 1);
      abyss.x = -480 + Math.sin(t * 0.09) * 40;
      birds.clear().lineStyle(3, 0x2c2450, 0.75);
      for (const [i, b] of flock.entries()) {
        b.x += 34 * dt;
        if (b.x > 2500) b.x = -300;
        const flap = Math.sin(t * 7 + i * 1.3) * 6;
        birds.strokePoints([{ x: b.x - 10, y: b.y - flap }, { x: b.x, y: b.y }, { x: b.x + 10, y: b.y - flap }]);
      }
      motes(dt, wind, t);
    }
  };
}

// ---------- mechanics ----------
function zigzag(x1, y1, x2, y2, sway) {
  const steps = Math.max(4, Math.round(Math.hypot(x2 - x1, y2 - y1) / 46));
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: x1 + (x2 - x1) * (i / steps) + (i && i < steps ? rand(-sway, sway) : 0),
    y: y1 + (y2 - y1) * (i / steps)
  }));
}

function createMechanics(world) {
  const scene = world.scene;
  const gusts = gustMachine(world, { first: 7, gap: [5.5, 8.5], hold: [2.6, 3.6], strength: [145, 205], tint: 0xeef1ff });
  const art = scene.add.graphics().setDepth(2);
  const vents = (world.layout.updrafts || []).map((v, i) => ({
    zone: world.addZone({ x: v.x + 20, y: FLOOR_Y - 130, w: v.w - 40, h: KILL_Y - FLOOR_Y + 230, lift: 0, kind: 'updraft' }),
    offset: i * 3.1 + 1.2, on: false
  }));
  const charges = [];
  let strikeIn = 7.5;

  const wispKey = bake(scene, 64, 64, (ctx) => puff(ctx, 32, 32, 30, '225,248,255', 0.9));
  const burst = (piece) => {
    for (let i = 0; i < 9; i++) {
      const p = scene.add.image(piece.x + rand(0, piece.w), piece.y + rand(4, 20), wispKey).setDepth(3).setScale(rand(0.3, 0.7));
      scene.tweens.add({ targets: p, x: p.x + rand(-60, 60), y: p.y + rand(-30, 40), alpha: 0, scale: 1, duration: rand(350, 650), onComplete: () => p.destroy() });
    }
  };
  world.fx.on('break', ({ piece }) => { if (piece.skin === 'wisp') burst(piece); });
  world.fx.on('restore', ({ piece }) => { if (piece.skin === 'wisp') burst(piece); });
  world.fx.on('bounce', ({ piece }) => {
    if (piece?.skin === 'spring') scene.tweens.add({ targets: piece.art, y: piece.y + 10, duration: 80, yoyo: true, ease: 'Quad.easeOut' });
  });

  function strike() {
    const alive = world.pieces.filter((p) => p.alive);
    const storms = alive.filter((p) => p.skin === 'storm' && p.w >= 80 && p.y < FLOOR_Y - 90);
    const width = 74;
    let x, y, bottom, cloud = null;
    if (storms.length && Math.random() < 0.6) {
      // out of the belly of a storm cloud: cover above is not always cover below
      cloud = storms[Math.floor(Math.random() * storms.length)];
      x = cloud.x + Math.random() * Math.max(0, cloud.w - width);
      y = cloud.y + cloud.h;
      const under = topAt(alive.filter((p) => p !== cloud), x + width / 2, y + 1);
      bottom = under && under.y - y < 420 ? under.y : y + 320;
    } else {
      // out of the sky, at whatever is highest there
      const targets = world.fighters.filter((f) => f.alive);
      if (!targets.length) return;
      const f = targets[Math.floor(Math.random() * targets.length)];
      x = clamp(f.cx - width / 2 + rand(-120, 120), 40, ARENA_W - 40 - width);
      y = CEILING_Y;
      const under = topAt(alive, x + width / 2);
      bottom = under ? under.y : FLOOR_Y + 160;
    }
    const blast = world.blast({ x, y, w: width, h: bottom - y + 8, delay: 1.1, damage: 16, knockX: 150, knockY: -330, kind: 'lightning' });
    charges.push({ blast, cloud });
    world.signal('thunder', { x: x + width / 2, delay: blast.delay });
  }

  return {
    update(dt) {
      gusts.update(dt);
      strikeIn -= dt;
      if (strikeIn <= 0) {
        strikeIn = rand(4.5, 7);
        strike();
      }
      art.clear();
      const t = world.time;

      for (const v of vents) {
        const phase = (t + v.offset) % 6.5; // 2.5s resting, 4s blowing
        const on = phase >= 2.5;
        const rising = !on && phase > 1.7;
        v.zone.lift = on ? 580 : 0;
        if (on && !v.on) world.signal('whoosh', { x: v.zone.x + v.zone.w / 2 });
        v.on = on;
        const force = on ? 1 : rising ? 0.55 : 0.22;
        const { x, y, w } = v.zone;
        if (on) {
          art.fillStyle(0xfff1d6, 0.07).fillRect(x, y + 20, w, 300);
          art.fillStyle(0xfff1d6, 0.07).fillRect(x + w * 0.2, y, w * 0.6, 320);
        }
        for (let i = 0; i < 9; i++) {
          const up = (t * (on ? 320 : 70) + i * 47) % 330;
          const px = x + w * (((i * 0.37) % 1) * 0.8 + 0.1), py = y + 300 - up;
          art.lineStyle(3, 0xfff3dc, force * 0.8 * Math.sin((up / 330) * Math.PI));
          art.strokePoints([{ x: px - 9, y: py + 12 }, { x: px, y: py }, { x: px + 9, y: py + 12 }]);
        }
      }

      for (const p of world.pieces) {
        if (p.alive && !p.move && (p.skin === 'cloud' || p.skin === 'wisp')) p.art.y = p.y + Math.sin(t * 1.7 + p.id) * 1.6;
      }

      for (let i = charges.length - 1; i >= 0; i--) {
        const { blast, cloud } = charges[i];
        if (blast.timeLeft <= 0) { charges.splice(i, 1); continue; }
        const heat = 1 - blast.timeLeft / blast.delay;
        const flicker = Math.random() < 0.3 + heat * 0.6 ? 1 : 0.5;
        const cx = blast.x + blast.w / 2;
        const cy = cloud ? cloud.y + cloud.h / 2 : Math.max(blast.y, scene.cameras.main.worldView.y + 30);
        art.fillStyle(0x9d86ff, 0.22 * flicker).fillEllipse(cx, cy, (cloud ? cloud.w + 30 : 150) * (0.6 + heat * 0.4), (cloud ? cloud.h : 40) + 22);
        art.fillStyle(0xf3eeff, 0.5 * heat * flicker).fillEllipse(cx, cy, 70 * heat + 14, 18 * heat + 6);
        art.lineStyle(2, 0xe8defc, 0.9 * flicker);
        for (let j = 0; j < 2 + heat * 4; j++) {
          const sx = cx + rand(-55, 55);
          art.strokePoints(zigzag(sx, cy, sx + rand(-20, 20), cy + rand(14, 46), 9));
        }
        // the path it will take
        art.lineStyle(2, 0xcfc0ff, 0.2 + heat * 0.45).strokePoints(zigzag(cx, cy + 16, cx, blast.y + blast.h, 7));
      }
    }
  };
}

function skinBlast(scene, blast) {
  const g = scene.add.graphics().setDepth(22).setBlendMode('ADD');
  const cx = blast.x + blast.w / 2, end = blast.y + blast.h;
  const main = zigzag(cx, blast.y, cx, end, 30);
  g.lineStyle(26, 0x6e55d8, 0.35).strokePoints(main);
  g.lineStyle(10, 0xb9a6ff, 0.8).strokePoints(main);
  g.lineStyle(4, 0xffffff, 1).strokePoints(main);
  for (let i = 2; i < main.length - 1; i += 3) {
    const p = main[i];
    g.lineStyle(3, 0xd8ccff, 0.8).strokePoints(zigzag(p.x, p.y, p.x + rand(-90, 90), p.y + rand(30, 90), 14));
  }
  g.fillStyle(0xffffff, 0.7).fillEllipse(cx, end - 6, blast.w * 1.3, 26);
  scene.tweens.add({ targets: g, alpha: 0, duration: 320, ease: 'Quad.easeIn', onComplete: () => g.destroy() });
}

// ---------- menu thumbnail ----------
function drawPreview(ctx, w, h) {
  const rng = seeded(3);
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#3a86e4');
  sky.addColorStop(0.55, '#a9d7ff');
  sky.addColorStop(0.85, '#ffe6c2');
  sky.addColorStop(1, '#bccbf2');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  puff(ctx, w * 0.62, h * 0.78, h * 0.6, '255,214,170', 0.75, 0.15);
  paintIsland(ctx, rng, w * 0.5, h * 0.34, w * 0.14);
  const at = (x, y, paint) => { ctx.save(); ctx.translate(x, y); ctx.scale(0.55, 0.55); paint(); ctx.restore(); };
  at(w * 0.03, h * 0.72, () => paintStorm(ctx, 170, 40, seeded(2), { belly: 30 }));
  at(w * 0.66, h * 0.76, () => paintStorm(ctx, 160, 38, seeded(6), { belly: 30 }));
  at(w * 0.25, h * 0.47, () => paintCloud(ctx, 120, 30, seeded(4)));
  at(w * 0.61, h * 0.4, () => paintCloud(ctx, 130, 30, seeded(9)));
  at(w * 0.79, h * 0.14, () => paintStorm(ctx, 80, 40, seeded(8)));
  ctx.strokeStyle = '#f4efff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [i, [x, y]] of [[0.875, 0.34], [0.855, 0.5], [0.885, 0.52], [0.85, 0.74]].entries()) ctx[i ? 'lineTo' : 'moveTo'](w * x, h * y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  for (const [x, y, l] of [[0.06, 0.2, 40], [0.14, 0.34, 26], [0.4, 0.16, 34], [0.44, 0.8, 30]]) {
    ctx.beginPath();
    ctx.moveTo(w * x, h * y);
    ctx.lineTo(w * x + l, h * y);
    ctx.stroke();
  }
}

export default {
  id: 'sky',
  name: 'Sky Realm',
  tagline: 'No ground. Hold on when the wind turns.',
  features: ['Gales', 'Storm strikes', 'Vanishing clouds', 'Updrafts'],
  colors: { sky: '#6fb4f7', accent: '#ffe08a' },
  frame: { outline: 0x0e0f26, shine: 0xaab2ee, lip: 0xffe08a, corner: 16 },
  music: { tempo: 156, root: 146.8, scale: 'dorian', mood: 'soaring' },
  ambient: 'wind',
  generate,
  createBackground,
  skinPiece,
  createMechanics,
  skinBlast,
  drawPreview
};
