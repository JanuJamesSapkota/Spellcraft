import Phaser from 'phaser';

const VIEW_W = 1280, VIEW_H = 720;
const ARENA_W = 2400, FLOOR_Y = 620, WALL = 40;
const SPEED = 350, JUMP = 700, GRAVITY = 1800;

class Arena extends Phaser.Scene {
  create() {
    // floor and walls
    this.add.rectangle(ARENA_W / 2, FLOOR_Y + 50, ARENA_W, 100, 0x555555);
    this.add.rectangle(WALL / 2, FLOOR_Y / 2, WALL, FLOOR_Y, 0x888888);
    this.add.rectangle(ARENA_W - WALL / 2, FLOOR_Y / 2, WALL, FLOOR_Y, 0x888888);

    // stick figure (0,0 is between the feet)
    const g = this.add.graphics();
    g.lineStyle(6, 0xffffff);
    g.strokeCircle(0, -80, 16);
    g.lineBetween(0, -64, 0, -28);
    g.lineBetween(-22, -48, 22, -48);
    g.lineBetween(0, -28, -18, 0);
    g.lineBetween(0, -28, 18, 0);
    this.player = this.add.container(300, FLOOR_Y, [g]);
    this.vy = 0;

    this.keys = this.input.keyboard.addKeys('W,A,D');
    this.cameras.main.setBounds(0, 0, ARENA_W, VIEW_H);
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
  }

  update(time, delta) {
    const dt = Math.min(delta, 50) / 1000;
    const p = this.player;
    const dir = this.keys.D.isDown - this.keys.A.isDown;
    p.x = Phaser.Math.Clamp(p.x + dir * SPEED * dt, WALL + 22, ARENA_W - WALL - 22);

    if (this.keys.W.isDown && p.y >= FLOOR_Y) this.vy = -JUMP;
    this.vy += GRAVITY * dt;
    p.y += this.vy * dt;
    if (p.y >= FLOOR_Y) {
      p.y = FLOOR_Y;
      this.vy = 0;
    }
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  width: VIEW_W,
  height: VIEW_H,
  backgroundColor: '#222222',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: Arena
});