# Spellcraft — Claude Handoff Notes

Last updated: 31 December 2026

This is the current shared handoff for ChatGPT and Claude. Read it before editing. Keep it factual, distinguish code-level changes from tested behaviour, and update this file when a significant mechanic or decision changes.

## Project

- Repository: `JanuJamesSapkota/Spellcraft`; work on `main`.
- Stack: JavaScript, Phaser, Vite.
- 2D side-view magic combat. Players physically draw mouse gestures to cast spells; gesture drawing is the core mechanic, not a spell menu.
- Visual/gameplay reference: Stick Fight: The Game — readable fighters, uncluttered arenas, colourful effects and fast physics combat.
- Current structure:
  - `src/scenes/Arena.js`: match setup, input, match flow, snapshots and AI command execution.
  - `src/scenes/Home.js`, `src/scenes/Hud.js`: menus and HUD.
  - `src/spells.js`: shared gesture classifier.
  - `src/combat/magic.js`: spell casting, projectiles, Repel, Aegis and Black Hole.
  - `src/ai.js`: Normal AI decision-making and AI gesture generation.
  - `src/ai/brain.js`: difficulty selection and Normal AI adapter.
  - `src/ai/hard.js`: separate Hard AI, including navigation, threat detection, dodging and spell decisions.
  - `src/aiMove.js`: movement/navigation helpers.
  - `src/config.js`: shared movement, damage and spell tuning values.
  - `src/fx/vfx.js`: spell visuals.
  - `src/world/`, `src/themes/`: world/fighter systems and arena themes.
- AI is rule-based, not a trained neural network.
- Include useful comments for non-obvious code changes. Keep changes focused and avoid disturbing unrelated work.
- Do not claim browser/runtime testing unless it was actually performed.

## Screen and menu

- The canvas is drawn at the screen's real pixel count (up to 2x). Game code still uses 1280x720 units; `src/fx/sharp.js` does the scaling. Mouse positions must be divided by `RES`, and `bakedImage` results must not be re-scaled with `setScale`.
- Menu has an arena picker (theme, difficulty). Only the plain placeholder arenas exist so far; the eight themed arenas, new animations, VFX and sound are not built yet.

## Gesture recognition

- `src/spells.js` was rewritten on 1 January 2027 for rushed drawing and for the drag towards the target. `recognise()` returns the shape plus the stroke without its aiming tail; unclear strokes cast nothing.
- Test with `node tools/gesture/test.mjs` (simulated player, not real hands).

## Testing

- `node tools/smoke.mjs` (add `--dpr 2`): real mouse and keyboard run-through.
- `node tools/sim/duel.mjs --player novice|skilled|normal --ai hard --matches 30`: AI against bots.
- `node tools/check-layouts.mjs`: arena layouts are reachable.

## Controls and match flow

- A/D move, W jump, S drop/fast-fall, mouse drag draws a spell, Escape returns to the menu, M toggles sound.
- Arena supports AI matches and Dummy Testing. AI difficulty currently selects Normal or Hard.
- AI-generated spells are converted to gesture paths and passed through the same shared classifier and casting system as player gestures.

## Current spell rules

Gesture recognition and aiming are separate: the drawn path selects the spell; projectile direction comes from the cursor position on release. Black Hole placement uses the drawn spiral's world position.

| Gesture | Spell | Current behaviour |
|---|---|---|
| Line | Magic Bolt | Fast cursor-aimed blue line/streak projectile; 12 damage; small knockback; 0.45s cooldown. |
| Circle | Fireball | Cursor-aimed orange projectile; 24 damage; strong upward/outward knockback. |
| Zigzag | Lightning | Instant cursor-aimed strike; 9 damage; 600px range; stops at solid obstacles and opposing Aegis. |
| Spiral | Black Hole | Placed at the gesture's average world position; lasts 3s; pulls opposing fighters within its effective range; caster is immune. One active per caster. |
| Circle around caster | Aegis | Control field centred on the caster; 0.4s interruptible cast; lasts 1.5s; absorbs up to 3 hostile projectiles; one active per caster. |
| Line crossing hostile projectile | Repel | Redirects the crossed projectile along the drawn line's start-to-end direction and transfers ownership. Otherwise, a line is Magic Bolt. |

Spell categories are Offensive (Magic Bolt, Fireball, Lightning), Defensive (Repel) and Control (Black Hole, Aegis). These are classifications, not separate casting systems.

Current tuning verified in `src/config.js`:
- Damage: Magic Bolt 12, Fireball 24, Lightning 9.
- Magic Bolt cooldown: 0.45s.
- Black Hole: 1.0s cast, 3s active duration, 450px pull radius.
- Aegis: 0.4s cast, 1.5s duration, radius 76, 3 hits.
- Magic Bolt speed 1100; Fireball speed 400.
- Other spell cast times are zero.

## AI behaviour

- Normal AI is a rule-based controller in `src/ai.js`. It chooses spells based on range, player health, casting state, Black Hole state and incoming projectile threats.
- Hard AI is implemented separately in `src/ai/hard.js`. It has delayed perception, gesture drawing/recovery time, imperfect aim, arena positioning, hazard awareness and projectile dodging.
- Both AI difficulties can use Repel and Aegis.
- Both AI threat detectors use tighter body-clearance checks for Magic Bolts than for other projectiles:
  - Normal AI: Bolt clearance = projectile size + 22; other projectile clearance = size + 38.
  - Hard AI: Bolt clearance = projectile size + 24; other projectile clearance = size + 38.
- Normal AI only chooses Repel against a Magic Bolt inside a 0.16s time-to-impact window; other projectiles use 0.28s.
- Hard AI Repel selection chance: Magic Bolt 55%; other projectiles 75%, provided the threat is inside its timing window.
- These values intentionally make Magic Bolts harder for both AIs to repel. Do not silently change them while tuning unrelated behaviour.
- Normal AI has a separate defensive reaction timer to prevent a single incoming projectile from repeatedly bypassing its normal attack cooldown.
- Hard AI has its own spell-drawing/recovery timers and separate Black Hole/Aegis recovery timers. Inspect the current implementation before changing these.

## Latest changes — 31 December 2026

Magic Bolt's visual was restored to a slim blue line/streak in `src/fx/vfx.js`. Both AI difficulties were adjusted to react to projectiles only when their predicted path passes closer to the fighter's body. Magic Bolt has a smaller detection clearance, and the AI response is deliberately less reliable for it.

Exact current snippets:

`src/ai.js` — Normal AI:
```js
if (incoming && incoming.timeToImpact <= (incoming.kind === 'bolt' ? 0.16 : 0.28)) return 'repel';
```
```js
const bodyClearance = projectile.kind === 'bolt' ? projectile.size + 22 : projectile.size + 38;
if (Math.hypot(closestX - o.x, closestY - o.y) > bodyClearance) continue;
```

`src/ai/hard.js` — Hard AI:
```js
const bodyClearance = p.kind === 'bolt' ? p.size + 24 : p.size + 38;
if (t <= 0 || t > 1.5 || Math.hypot(p.x + p.vx * t - me.x, p.y + p.vy * t - me.y) > bodyClearance) continue;
```
```js
const repelChance = threat.kind === 'bolt' ? 0.55 : 0.75;
if (threat.t > DRAW.repel + 0.03 && threat.t < 0.55 && roll < repelChance) return 'repel';
```

`src/fx/vfx.js` — Magic Bolt:
```js
if (p.kind === 'bolt') {
  // Magic Bolt is a slim blue streak rather than a round projectile.
  const speed = Math.hypot(p.vx, p.vy) || 1;
  const dx = p.vx / speed * 16, dy = p.vy / speed * 16;
  g.lineStyle(5, 0x378add, 1).lineBetween(p.x - dx, p.y - dy, p.x + dx, p.y + dy);
} else {
  g.fillStyle(0xd85a30).fillCircle(p.x, p.y, 24);
}
```

The Hard AI Magic Bolt Repel chance was initially 30%, then raised to 55% after feedback that 30% was too low. The current code is 55%; this replaces the earlier 30% value.

Aegis duration was reduced from 2.5 seconds to 1.5 seconds in `src/config.js`. Its cast time (0.4s), radius (76) and absorption limit (3 hostile projectiles) are unchanged.

Relevant commits:
- Magic Bolt visual and initial AI proximity/Repel tuning: `074913f026fb2fd75a9410a65c44b31378c0f4bc`, `b101bd73e754bffe8d88872f7a8f841c7c17e4a5`, `6e381625e3e5c948b56a79b9e98a57e8155cdcf0`.
- Hard AI Magic Bolt Repel chance updated from 30% to 55%: `98208b2e9fbcfba18abefd20db443f55d413abfe`.
- Aegis duration reduced to 1.5 seconds: `ffdd76d732369ed35552a5e5c9a750f94aa17590`.

The latest changes were committed to `main`; they have not been browser/runtime tested.

## Working rules

1. Fetch the latest version and blob SHA of every file before editing.
2. Inspect surrounding code and current architecture; do not rely on old snippets or assumptions in this note.
3. Make the smallest focused change that fulfils the request.
4. Preserve unrelated mechanics and coordinate around other in-progress work.
5. Update this handoff when current behaviour, tuning or architecture changes. Keep current-state sections authoritative; remove superseded history rather than leaving contradictory values.
6. Report the commit SHA and whether runtime testing was actually performed.
