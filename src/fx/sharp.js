// sharp.js - draws the 1280x720 game onto a canvas with as many pixels as the screen
// really has, so it isn't stretched and fuzzy. Game code keeps using 1280x720 units.
// Only mouse reading and baked textures need to know about RES.
import Phaser from 'phaser';
import { RES } from '../config.js';

if (RES !== 1) {
  const camera = Phaser.Cameras.Scene2D.Camera.prototype;
  const { preRender, shake } = camera;

  // work the camera out as if the canvas were 1280x720, then scale the result up
  camera.preRender = function () {
    const width = this._width, height = this._height;
    this._width = width / RES;
    this._height = height / RES;
    preRender.call(this);
    this._width = width;
    this._height = height;
    this.matrixExternal.applyITRS(this.x, this.y, 0, RES, RES);
    this.matrixExternal.multiply(this.matrix, this.matrixCombined);
  };
  camera.shake = function (duration, intensity = 0.05, ...rest) {
    return shake.call(this, duration, intensity / RES, ...rest);
  };

  // text is painted onto its own small canvas first, so that needs the pixels too
  const factory = Phaser.GameObjects.GameObjectFactory.prototype;
  const { text } = factory;
  factory.text = function (x, y, value, style) {
    return text.call(this, x, y, value, { resolution: RES, ...style });
  };
}
