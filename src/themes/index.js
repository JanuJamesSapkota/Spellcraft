// index.js - every arena theme, in menu order.
import sky from './sky.js';
import castle from './castle.js';
import mountain from './mountain.js';
import jungle from './jungle.js';
import temple from './temple.js';
import volcano from './volcano.js';
import glacier from './glacier.js';
import factory from './factory.js';

export const THEMES = [sky, castle, mountain, jungle, temple, volcano, glacier, factory];
export const themeById = (id) => THEMES.find((t) => t.id === id);
// 'random' (or anything unknown) picks one
export const resolveTheme = (id) => themeById(id) || THEMES[Math.floor(Math.random() * THEMES.length)];
