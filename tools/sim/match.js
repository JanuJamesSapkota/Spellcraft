// match.js - runs one match inside the page (see duel.mjs).
import { createBot } from './players.js';

const FRAME = 1000 / 60;
const TIME_LIMIT = 120; // game seconds

function seeded(seed) {
  let a = seed * 2654435761 >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let clock = 1000;

export function runMatch(game, { seed, player, ai, theme, trace }) {
  game.loop.stop();
  const step = () => { clock += FRAME; game.headlessStep(clock, FRAME); };

  Math.random = seeded(seed);
  for (const key of ['Home', 'Arena', 'Hud']) game.scene.stop(key);
  step();
  game.scene.start('Arena', { mode: 'ai', difficulty: ai, theme, skipIntro: true });
  step();
  const scene = game.scene.getScene('Arena');
  scene.input.enabled = false;

  const stats = { player: { casts: {}, taken: {} }, ai: { casts: {}, taken: {} } };
  const side = (figure) => (figure === scene.player ? stats.player : stats.ai);
  const add = (into, key, n = 1) => { into[key] = (into[key] || 0) + n; };
  let end = null;
  scene.fx.on('hit', (e) => add(side(e.fighter).taken, e.source || 'other', e.amount));
  scene.fx.on('cast', (e) => add(side(e.fighter).casts, e.spell));
  scene.fx.on('repel', (e) => add(side(e.fighter).casts, 'repel'));
  scene.fx.on('ko', (e) => { end = e.source || 'other'; });

  scene.playerBrain = createBot(player, seeded(seed + 7919));
  let seconds = 0, frame = 0;
  const log = [];
  const sample = () => {
    const at = (f) => `${Math.round(f.x)},${Math.round(f.y)} hp${f.hp}${f.pulled ? ' pulled' : ''}`;
    log.push(`${seconds.toFixed(1)}s ai ${at(scene.ai)} | player ${at(scene.player)}`);
  };
  while (!scene.gameOver && seconds < TIME_LIMIT) {
    step();
    seconds += FRAME / 1000;
    if (trace && ++frame % Math.round(60 * trace) === 0) sample();
  }
  const winner = !scene.gameOver ? 'none' : scene.result === 'DEFEAT' ? 'ai' : 'player';
  return {
    seed, winner, end, theme: scene.theme.id, seconds: +seconds.toFixed(1),
    ...(trace ? { log, surfaces: scene.level.surfaces().map((s) => `${s.type} x${Math.round(s.x1)}-${Math.round(s.x2)} y${Math.round(s.y)}-${Math.round(s.bottom)}`) } : {}),
    player: { hp: scene.player.hp, ...stats.player },
    ai: { hp: scene.ai.hp, ...stats.ai }
  };
}
