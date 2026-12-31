// vfx.js - placeholder spell visuals. Contract: docs/ENGINE.md.
import { AEGIS_RADIUS } from '../config.js';

export function createVfx(scene) {
  const g = scene.add.graphics().setDepth(20);
  const bolts = [];
  const warnings = [];
  scene.fx.on('lightning', (e) => bolts.push({ ...e, life: 0.3 }));
  scene.fx.on('warn', (e) => warnings.push({ ...e }));
  return {
    update(dt) {
      g.clear();
      for (const s of scene.magic.spheres) g.fillStyle(0x7f77dd, 0.4).fillCircle(s.x, s.y, 45);
      for (const f of scene.magic.fields) g.lineStyle(4, 0x69c4ff, 0.9).strokeCircle(f.owner.cx, f.owner.cy, AEGIS_RADIUS);
      for (const p of scene.magic.projectiles) {
        if (p.kind === 'bolt') {
          // Magic Bolt is a slim blue streak rather than a round projectile.
          const speed = Math.hypot(p.vx, p.vy) || 1;
          const dx = p.vx / speed * 16, dy = p.vy / speed * 16;
          g.lineStyle(5, 0x378add, 1).lineBetween(p.x - dx, p.y - dy, p.x + dx, p.y + dy);
        } else {
          g.fillStyle(0xd85a30).fillCircle(p.x, p.y, 24);
        }
      }
      for (const w of warnings) {
        w.seconds -= dt;
        if (w.seconds > 0) g.fillStyle(0xffc107, 0.25).fillRect(w.x, w.y, w.w, w.h).lineStyle(3, 0xffc107, 0.9).strokeRect(w.x, w.y, w.w, w.h);
      }
      for (let i = warnings.length - 1; i >= 0; i--) if (warnings[i].seconds <= 0) warnings.splice(i, 1);
      for (const b of bolts) { b.life -= dt; g.lineStyle(5, 0xef9f27).lineBetween(b.x1, b.y1, b.x2, b.y2); }
      for (let i = bolts.length - 1; i >= 0; i--) if (bolts[i].life <= 0) bolts.splice(i, 1);
    },
    destroy() { g.destroy(); }
  };
}

// the glowing line that follows the cursor while drawing (screen space)
export function createStrokeTrail(scene) {
  const g = scene.add.graphics();
  return {
    update(dt, points) {
      g.clear();
      if (points && points.length > 1) g.lineStyle(4, 0xffffff, 0.9).strokePoints(points);
    },
    destroy() { g.destroy(); }
  };
}
