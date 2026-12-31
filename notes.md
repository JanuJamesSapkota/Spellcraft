# Spellcraft — Claude Handoff Notes

Last updated: 27 December 2026

This file is the shared handoff between ChatGPT and Claude for Spellcraft. Read it before changing game code, and append concise dated notes when making significant changes or discovering bugs. Keep it factual: distinguish implemented code from tested behaviour.

## Project snapshot

- Repository: `JanuJamesSapkota/Spellcraft`
- Main branch: `main`
- Stack: Phaser 4.3, JavaScript, Vite 8.4.6.
- Main gameplay: 2D side-view magic combat. Players draw mouse gestures to identify spells; movement, timing and aiming determine combat.
- Main files: `src/main.js` (game and scenes), `src/spells.js` (gesture classifier), `src/ai.js` (rule-based AI).
- Art/gameplay reference: Stick Fight: The Game — readable stick-figure silhouettes, uncluttered arenas and fast physics-based combat.
- Keep the gesture-drawing mechanic central. Do not replace it with a spell menu.
- Code changes should include useful comments explaining what changed and why, plus a short change summary.
- Do not claim browser/runtime testing unless it has actually been performed.

## Current game structure

- Home screen opens first, with SPELLCRAFT title and four tabs: Dummy Testing, Play, Story Mode, Spell Creator.
- Dummy Testing opens the practice arena with three dummies.
- Play opens a popup with Play vs AI and Play Online. Play Online is still a placeholder.
- Story Mode and Spell Creator are placeholders.
- AI matches contain only the player and AI, with Victory/Defeat screens and Play Again / Back to Main Menu options.
- Controls: A/D move, W jump, mouse drag draws a spell. Escape returns from Arena to Home.
- Arena viewport 1280×720; arena world width 2400; floor y=620.
- Player has 100 HP. AI has 100 HP. Practice dummies respawn after 2 seconds.

## Spells and current intended behaviour

- **Line → Magic Bolt:** cursor-aimed projectile; speed 900; damage 12; small knockback (140); 0.5-second cooldown.
- **Circle → Fireball:** cursor-aimed projectile; speed 250; damage 24; strong directional/upward knockback.
- **Zigzag → Lightning:** directional strike; damage 9; range 600; clips at the floor. It should now use cursor aim captured on mouse release, not the direction of the zigzag gesture.
- **Spiral → Black Hole / Pull Sphere:** placed at the gesture's average world position; lasts 3 seconds; pull radius 450; caster is immune to their own sphere. Pull should override player and AI movement while a fighter is inside the field.
- Post-drawing cast delays are currently all zero.
- AI-generated straight gestures still pass through the shared gesture classifier. AI supplies its own aim direction.

## Work completed in the recent session

### Spell balance and cooldowns
- Magic Bolt damage was initially reduced to 6 and its cooldown set to 0.5 seconds; it is now 12 damage.
- Lightning is now 9 damage; Fireball was reduced from 30 to 24 damage.
- Black-hole cooldown constant is 1.25 seconds.
- All spell cast delays remain zero for now.
- Earlier commit: `aaf5ff8510f9364330ee8de04fd13f73c92039ee` — balance spells and disable cast delays for testing.
- Black-hole cooldown was added in commit `f706718` (short SHA recorded in conversation) and then adjusted in `bb661bb9882e01115a364733ba808cfe781265f8`.

### Black-hole caster immunity and pull
- Each sphere stores its caster as `sphere.owner`.
- `moveAffectedCombatants()` skips the sphere owner, so a caster is immune to their own black hole.
- Pull applies to other combatants, including the AI.
- Pull is applied after player/AI movement decisions so their controllers cannot overwrite it. While inside the field, gravity is disabled and velocity is set directly toward the sphere.
- Relevant commits:
  - `b584c7ceb266136fbb04b2a0b1fb6af4390d5056` — caster immunity.
  - `dca3f6de141efade13db9373367f094c7eaaccb4` — include AI in black-hole pull.
  - `f1c47d96bc37f0ddfcb5b7627b8975a0e93b99a0` — prevent AI movement overriding pull.
  - `d6efb51db4aa761fd653947b588a70012fd2aec8` — direct velocity override for pull.

### Aiming system change
- Aim and gesture recognition are now intended to be separate:
  - The drawn gesture determines which spell is recognised.
  - Directional projectile spells use the cursor direction captured when the mouse is released.
  - Area/placed spells such as Black Hole continue to use gesture position.
  - AI uses its supplied target direction.
- This was changed because Lightning's zigzag gesture is naturally drawn downwards, making gesture-direction aiming awkward or impossible for other directions.
- In `src/main.js`, the pointer finish handler captures `getCursorDirection(this.player, ptr)` and passes it to `startCast`.
- `getCursorDirection(caster, pointer)` converts the pointer screen position to world coordinates, accounting for camera scrolling.
- `cast()` now uses supplied/cursor aim for all projectile-category spells, including Lightning; it no longer derives Lightning aim from the first and last gesture points.
- Commit: `3e5021fe440f600c7c9c4143e0365805aa8d8dcf` — separate spell gesture drawing from directional aiming.

## IMPORTANT: unresolved black-hole cooldown bug

The user has reported more than once that the black-hole cooldown still does not behave correctly. Do not assume it is fixed just because the current code contains cooldown checks.

Current implementation as last inspected:
- `BLACK_HOLE_COOLDOWN = 1.25` seconds.
- On pointer down, `this.strokeStartedAt = this.time.now`.
- On pointer release, the stroke is classified. If it is a spiral and `strokeStartedAt < player.nextBlackHoleAt`, the game displays `Black hole recharging` and rejects it.
- Otherwise, `startCast()` checks `this.time.now < caster.nextBlackHoleAt`, then sets `caster.nextBlackHoleAt = this.time.now + BLACK_HOLE_COOLDOWN * 1000` when accepting a spiral.
- Each fighter has its own `nextBlackHoleAt` timestamp.

Latest attempted fix commit:
- `bb661bb9882e01115a364733ba808cfe781265f8` — enforce black-hole cooldown across gesture drawing.

The user says it is STILL broken after this commit. This is the current priority bug. Investigate the actual interaction and timing flow before making another speculative patch. In particular:
1. Reproduce/trace the cooldown across consecutive spiral gestures.
2. Check whether the cooldown should start when the spell is accepted, when it is actually created/fired, or after the black hole expires. Clarify intended feel if needed; the user's original request was for a small casting cooldown, not a long lockout.
3. Check whether pointerdown/pointerup timing and Phaser's `this.time.now` are behaving as assumed.
4. Check whether the gesture classifier can return a different shape or whether an interrupted/invalid gesture affects the timestamp.
5. Ensure feedback is visible and the cooldown is applied consistently to both human and AI casters.
6. Do not change the black-hole lifetime (3 seconds) or other spell cooldowns unless specifically intended.
7. Do not claim fixed until verified in a running browser/game.

## AI status

- Current opponent is a hand-coded rule-based AI in `src/ai.js`, not a trained neural network.
- It senses player distance/position and grounded/casting state, moves toward or away from the player, sometimes jumps, and fires imperfectly aimed Magic Bolts.
- Long-term plan discussed: headless simulation, reinforcement-learning training (e.g. PPO), evaluate checkpoints, then integrate trained models. This has NOT been implemented yet.

## Working conventions for future changes

1. Fetch the latest version of the relevant file before editing.
2. Inspect the surrounding code and current branch state; do not rely on stale snippets.
3. Make focused changes and preserve unrelated mechanics.
4. Add comments explaining non-obvious changes and why they exist.
5. Commit with a clear message.
6. Report the commit and what changed.
7. State clearly if no browser/runtime test was performed.
8. Append important discoveries, decisions, unresolved bugs and changes to this file so both ChatGPT and Claude can use the same handoff.


## 27 December 2026 (Claude)
- Black-hole cooldown fixed: it now starts after the 3s hole disappears (`BLACK_HOLE_COOLDOWN = 3`), with an on-screen countdown. The old 1.25s from cast was shorter than the hole itself. This replaces the "unresolved bug" section above.
- In-game name is now "Black hole!" (was "Pull sphere!").
- Player and AI knockback no longer gets wiped by walking/AI movement (`fighter.kbX`, `fadeKnockback`).
- AI casts no longer overwrite the player's message text.
- Removed the two trailing `Phaser.GAMES` lines in main.js; they threw an error on every load. Changes above tested in headless Chromium.
- Correction from Janu: "cooldown" meant an interruptible cast time, not a recharge. Black Hole now has a 0.6s cast (`CAST_TIME.spiral`), one active hole per caster, and no recharge. The countdown is removed.
- Fall damage threshold raised from 550 to 950: a normal jump (lands at 700) was costing 6 HP.

## Random arena (Claude, 27 December 2026)
- `src/arena.js` generates a new layout each round (rules from Janu's whiteboard; max 8 obstacles).
- `src/obstacles.js` draws it and handles moving, breakable (2s standing or a spell) and spiked platforms (15 damage).
- Teal = jumpable, spells pass. Black = solid, stops spells. Background is now light grey.
- Arena update: low (levels 1-2, max 7), mid (3-4, max 5) and high (5, max 2) bands; a staircase to the top is always built; floating spinning saws (20 damage); spikes are bigger and spread over 55% of a platform face.
- AI now routes across platforms to reach the player (`src/aiMove.js`). It doesn't yet dodge saws or bottom/side spikes.
- Black solid platforms (never climbing steps, level 2+), small blocks on some platforms, and a player-sized wall replaces the big block. Pillars stay on the floor only.
- AI rebuilt (28 December): rehearses each jump, dodges saws, and no longer strafes off the player's platform. Open: it sometimes stalls on the floor (1 of 16 test climbs), cause not yet known.


## AI spell usage (ChatGPT, 28 December 2026)

- The AI now chooses between all four recognised spell shapes instead of only Magic Bolt.
- Selection is situational: Magic Bolt is the dependable longer-range option; Fireball is favoured at medium/close range; Lightning can punish a casting opponent or a nearby target; Black Hole is considered at close range when the AI does not already have an active sphere.
- Fireball and Magic Bolt aim with a short prediction based on the player's current velocity. Lightning aims at the player's current position. Black Hole's generated spiral is centred on a short predicted target position to account for its 0.6s cast.
- AI gestures are generated in world coordinates and still pass through `classify()` and `startCast()`; the spell system is not bypassed.
- `src/ai.js` exports `createSpellGesture()` for line, circle, zigzag and spiral paths. `src/main.js` passes player velocity, casting state and the AI's active-Black-Hole state into the controller.
- This is the first spell-usage pass only. It does not yet add learned AI, defensive spell use, combos, difficulty profiles or improved platform navigation.
- The generated line, circle, zigzag and spiral paths were checked against the current classifier in an isolated Node script; all four returned the expected labels. This does not verify Phaser integration or live match behaviour.
- Runtime/browser testing has not yet been performed for this change. Verify that the generated gestures work in a live match, and observe whether spell selection feels varied but sensible.

## 28 December 2026 (ChatGPT) — AI casting bar
- Added a visible red progress bar above the AI fighter while it charges a spell. It fills over the cast duration (currently 0.6s for Black Hole).
- The AI bar hides when the cast completes, is interrupted by damage, or the match ends. The player's existing orange casting bar is unchanged.
- Implemented in `src/main.js`; code committed directly to `main`.
- Not browser/runtime tested in this change.



## 28 December 2026 (ChatGPT) — Magic Bolt and Lightning damage rebalance
- Magic Bolt damage increased from 6 to 12.
- Lightning damage reduced from 14 to 9.
- Fireball damage remains 30; no other spell properties changed.
- Updated `src/main.js` and this handoff note. Not browser/runtime tested.


## 28 December 2026 (ChatGPT) — Fireball damage rebalance
- Reduced Fireball damage from 30 to 24 because its previous damage was overpowering in combat.
- Magic Bolt remains 12 damage and Lightning remains 9 damage; no other spell properties changed.
- Updated `src/main.js` and this handoff note. Not browser/runtime tested.


## 28 December 2026 (ChatGPT) — AI casting bar alignment
- Replaced the AI's separate dark background plus yellow fill with a single 50×5 yellow bar, matching the player's bar setup.
- The AI bar now uses the same left-centred origin, head offset and progress scaling as the player's bar, positioned from the AI fighter's current coordinates on each cast update.
- The AI bar is also explicitly hidden when the match ends.
- This removes the mismatched centred background / left-anchored fill that caused the yellow bar to sit off-centre.
- Updated `src/main.js` and this handoff note. Not browser/runtime tested.


## 28 December 2026 (ChatGPT) — Black Hole cast-time balance
- Set the interruptible Black Hole casting period to 0.8 seconds (corrected from an initially mistaken 1.8-second change).
- This gives opponents more time to interrupt or reposition before the pull field appears, particularly when arena obstacles restrict movement.
- No other spell timings, Black Hole duration, pull strength, or cooldown behaviour were changed.


## 28 December 2026 (ChatGPT) — Defensive spells: Aegis and Repel
- Added two context-sensitive defensive spells while preserving the shared gesture system:
  - **Aegis:** draw a circle centred around your own fighter. It has an interruptible 0.5-second cast, lasts 2.5 seconds, absorbs up to two hostile projectiles, and only one field per caster can exist at once. After it expires or breaks, it has a 2-second recovery before another cast can begin. Circles drawn elsewhere remain Fireballs.
  - **Repel:** draw a line that physically crosses a hostile projectile. The projectile is redirected along the stroke's start-to-end direction and changes owner. Lines that do not touch a hostile projectile remain Magic Bolts.
- Spell delivery categories are Offensive, Defensive and Control. Black Hole and Aegis use the Control delivery category; Repel is Defensive. No separate spell menu or alternate casting system was introduced.
- Added basic rule-based AI reactions: it can attempt Repel against an imminent projectile or begin Aegis when it has enough warning. Fireball's AI-generated circle is drawn ahead of the caster so it is not mistaken for Aegis.
- Aegis duration, radius, two-hit durability and 2-second recovery are initial balance values for playtesting. Repel is checked before the Magic Bolt cooldown so defensive timing is never blocked by offensive rate limiting. Runtime/browser testing has not yet been performed.


## 28 December 2026 (ChatGPT) — Fix AI repeated Fireball firing
- Fixed a regression introduced with defensive projectile reactions: the AI attack condition allowed any detected incoming projectile to bypass the normal attack cooldown. When the defensive selector did not return Aegis or Repel, ordinary attacks such as Fireball could be selected repeatedly while the same projectile remained in the detection window.
- Early decisions are now allowed only inside the defined Repel/Aegis reaction windows, with a separate 1.1-second defensive reaction timer. Normal offensive spell choices remain governed by the standard attack timer.
- Runtime match testing has not yet been performed.


## 28 December 2026 (ChatGPT) — Black Hole counterplay and pull falloff
- Increased Black Hole's interruptible casting period from 0.8 to 1.2 seconds.
- Added distance-based pull falloff: pull velocity scales with the remaining fraction of the 450px pull radius, raised to the 1.5 power. Targets close to the centre are pulled much more strongly than targets near the edge.
- Below a 45px/s pull-speed threshold, normal movement and gravity resume, so fighters at the outer edge are not suspended in place.
- Aegis interactions, hazard damage, Black Hole lifetime and visual radius are unchanged.
- Runtime/browser testing has not yet been performed.


## 28 December 2026 (ChatGPT) — Aegis cast-time adjustment
- Reduced Aegis's interruptible casting time from 0.5 seconds to 0.3 seconds so the defensive field comes out faster.
- Aegis duration (2.5s), radius, two-projectile capacity, one-active-field limit and 2-second recovery are unchanged.
- Runtime/browser testing has not yet been performed.


## 28 December 2026 (ChatGPT) — Aegis projectile capacity
- Increased Aegis's projectile absorption capacity from two to three hostile projectiles.
- Its 0.3-second cast, 2.5-second duration, radius, one-active-field limit and 2-second recovery are unchanged.
- Runtime/browser testing has not yet been performed.


## 28 December 2026 (ChatGPT) — Black Hole and Aegis timing update
- Reduced Black Hole's interruptible cast time from 1.2 seconds to 1.0 second.
- Increased Aegis's interruptible cast time from 0.3 seconds to 0.4 seconds.
- Removed Aegis's 2-second recovery entirely. A caster can cast it again as soon as their previous field expires or breaks; the existing one-active-field-per-caster rule still prevents overlapping fields.
- Aegis still lasts 2.5 seconds and absorbs up to three hostile projectiles.
- Runtime/browser testing has not yet been performed.

 
## 31 December 2026 (ChatGPT) — Magic Bolt visual and AI Repel tuning

- Changed Magic Bolt from a filled blue circle back to a slim blue line, drawn along the projectile's velocity. Fireball visuals are unchanged.
- Both Normal and Hard AI now require hostile projectiles to pass closer to the fighter's body before treating them as Repel threats. Magic Bolts have an even tighter detection radius because their projectile is smaller.
- Normal AI has a shorter Magic Bolt reaction window (0.16s instead of 0.28s). Hard AI's chance to choose Repel against a Magic Bolt is reduced to 30% (other projectiles remain at 75%). This makes both AIs less reliable at repelling Magic Bolts without changing Repel itself.
- Only three gameplay files were touched; no changes were made to spell damage, projectile physics, gesture recognition or Claude's other systems.

### Exact code changes

**1. `src/fx/vfx.js` — Magic Bolt appearance**

Original:
```js
for (const p of scene.magic.projectiles) g.fillStyle(p.kind === 'bolt' ? 0x378add : 0xd85a30).fillCircle(p.x, p.y, p.kind === 'bolt' ? 10 : 24);
```
New:
```js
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
```

**2. `src/ai.js` — Normal AI**

Original:
```js
if (incoming && incoming.timeToImpact <= 0.28) return 'repel';
```
New:
```js
if (incoming && incoming.timeToImpact <= (incoming.kind === 'bolt' ? 0.16 : 0.28)) return 'repel';
```

Original:
```js
if (Math.hypot(closestX - o.x, closestY - o.y) > 78) continue;
```
New:
```js
const bodyClearance = projectile.kind === 'bolt' ? projectile.size + 22 : projectile.size + 38;
if (Math.hypot(closestX - o.x, closestY - o.y) > bodyClearance) continue;
```

**3. `src/ai/hard.js` — Hard AI**

Original:
```js
if (t <= 0 || t > 1.5 || Math.hypot(p.x + p.vx * t - me.x, p.y + p.vy * t - me.y) > p.size + 62) continue;
```
New:
```js
const bodyClearance = p.kind === 'bolt' ? p.size + 24 : p.size + 38;
if (t <= 0 || t > 1.5 || Math.hypot(p.x + p.vx * t - me.x, p.y + p.vy * t - me.y) > bodyClearance) continue;
```

Original:
```js
if (threat.t > DRAW.repel + 0.03 && threat.t < 0.55 && roll < 0.75) return 'repel';
```
New:
```js
const repelChance = threat.kind === 'bolt' ? 0.3 : 0.75;
if (threat.t > DRAW.repel + 0.03 && threat.t < 0.55 && roll < repelChance) return 'repel';
```

- These are code-level changes only; not browser/runtime tested. Claude: please review the snippets above alongside the current files before making related AI or VFX edits.
