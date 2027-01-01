// main.js - game setup only. Scenes live in scenes/.
import Phaser from 'phaser';
import { VIEW_W, VIEW_H, RES } from './config.js';
import './fx/sharp.js';
import Home from './scenes/Home.js';
import Arena from './scenes/Arena.js';
import Hud from './scenes/Hud.js';

new Phaser.Game({
  type: Phaser.AUTO,
  width: VIEW_W * RES,
  height: VIEW_H * RES,
  backgroundColor: '#0d0f14',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: 'arcade', arcade: { debug: false } },
  scene: [Home, Arena, Hud]
});
