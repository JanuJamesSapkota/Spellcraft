// config.js - every tuning number in one place.
export const VIEW_W = 1280, VIEW_H = 720;
// screen pixels per game unit: 1 on a plain screen, up to 2 on a sharp one (see fx/sharp.js)
export const RES = typeof window === 'undefined' ? 1
  : Math.max(1, Math.min(2, Math.ceil(Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H) * window.devicePixelRatio * 2) / 2));
export const ARENA_W = 2400, FLOOR_Y = 620, WALL = 40;
export const KILL_Y = 900;      // falling below this is a knockout
export const CEILING_Y = -420;  // highest point anything can reach

// movement
export const SPEED = 390, JUMP = 760, GRAVITY = 2100;
export const DOUBLE_JUMP = 660, AIR_JUMPS = 1;
export const COYOTE = 0.09, JUMP_BUFFER = 0.12; // forgiving jump timing
export const MAX_FALL = 1500, FAST_FALL = 2400; // fast fall = extra downward pull while holding S
export const DROP_TIME = 0.22;                  // how long S lets you fall through a platform
export const ICE_ACCEL = 620;                   // how quickly speed changes on ice
export const BODY_W = 44, BODY_H = 96;

// health and damage
export const MAX_HP = 100, RESPAWN_MS = 1500;
export const DAMAGE = { bolt: 12, fireball: 24, lightning: 9 };
export const SPIKE_DAMAGE = 15, SAW_DAMAGE = 20, HAZARD_GRACE = 1.0;
export const FALL_DAMAGE_THRESHOLD = 1250, FALL_DAMAGE_SCALE = 0.04, MAX_FALL_DAMAGE = 40;

// spells
export const BOLT_SPEED = 1100, FIREBALL_SPEED = 400, BOLT_COOLDOWN = 0.45;
export const BOLT_KNOCKBACK = 220, KNOCKBACK = 540, KNOCKUP = 620, LIGHTNING_KNOCKBACK = 200;
export const KNOCK_FADE = 3; // how quickly a launch loses sideways speed in the air
export const LIGHTNING_RANGE = 600;
export const SPHERE_TIME = 3, PULL_SPEED = 250, PULL_RANGE = 450;
export const MIN_PULL_SPEED = 45; // weaker than this and the black hole lets go
export const PULL_REACH = PULL_RANGE * (1 - Math.pow(MIN_PULL_SPEED / (PULL_SPEED * 2), 1 / 1.5));
export const CAST_TIME = { line: 0, zigzag: 0, circle: 0, spiral: 1.0, aegis: 0.4 };
export const AEGIS_TIME = 1.5, AEGIS_RADIUS = 76, AEGIS_HITS = 3;
