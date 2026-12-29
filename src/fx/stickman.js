// stickman.js - placeholder figure. Contract: docs/ENGINE.md.
export function createStickman(scene, { colour }) {
  const g = scene.add.graphics().setDepth(10);
  g.lineStyle(6, colour);
  g.strokeCircle(0, -80, 16);
  g.lineBetween(0, -64, 0, -28);
  g.lineBetween(-22, -48, 22, -48);
  g.lineBetween(0, -28, -18, 0);
  g.lineBetween(0, -28, 18, 0);
  return {
    update(dt, s) { g.setPosition(s.x, s.y); },
    action(name) { if (name === 'respawn') g.setVisible(true); },
    die() { g.setVisible(false); },
    setVisible(v) { g.setVisible(v); },
    destroy() { g.destroy(); }
  };
}
