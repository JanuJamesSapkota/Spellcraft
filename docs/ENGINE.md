# Spellcraft engine: how the pieces fit

Browser 2D stick-figure spell duel. Phaser 4.3, Vite, plain JavaScript.
Players move with WASD and cast by drawing shapes with the mouse.

## Files

| Path | What it does |
| --- | --- |
| `src/config.js` | every tuning number |
| `src/scenes/Arena.js` | match rules, round flow, camera, AI hook |
| `src/scenes/Home.js`, `Hud.js` | menu; screen-space overlay |
| `src/world/world.js` | pieces, hazards, traps, the API themes use |
| `src/world/layout.js` | random layout generator |
| `src/world/fighter.js` | movement rules, shared by player, AI and dummies |
| `src/combat/magic.js` | spell rules (no art) |
| `src/themes/*.js` | one arena theme per file, `kit.js` shared helpers |
| `src/fx/stickman.js`, `vfx.js`, `sfx.js` | character animation, effects, sound |
| `src/ai.js`, `src/ai/brain.js` | Normal AI; `src/ai/hard.js` Hard AI; `src/aiMove.js` pathing |

## Coordinates and depths

World is `ARENA_W` 2400 wide. `FLOOR_Y` 620 is the usual ground top, `KILL_Y` 900 is
death, `CEILING_Y` -420. The screen is 1280x720 and the camera zooms between 0.6 and
1.05, so it can see roughly x -400..2800 and y -320..730.

Depths: background -100..-10, ground -1, pieces 0, hazards 1, fighters 10,
theme traps 15, spells and effects 20..25, overhead bars 30, theme foreground 40
(sparse, alpha <= 0.4, never hides a fighter).

## The one visual rule

Players must know by instinct what stops a spell.

- `solid`, `ground`, `breakable`: block fighters and spells from every side. Art is
  opaque, fills the whole collision box edge to edge, darker in value.
- `platform`: jump up through it, drop through it (S), spells pass. Art is thin and
  light, concentrated in the top ~16px; anything hanging below is at most 50% alpha.

The engine draws the outline / lip cue on top of your art (`drawFrame` in `kit.js`).
Do not draw a heavy dark outline around a `platform`, and do not let decoration look
like a platform.

## Theme contract (`src/themes/<id>.js`)

```js
export default {
  id, name,
  tagline,                    // under 60 characters, shown in the arena picker
  features: ['...', '...'],   // 2-4 short mechanic names, shown in the arena picker
  colors: { sky: '#rrggbb', accent: '#rrggbb' },
  frame: { outline, shine, lip, corner },   // optional colour numbers; keep contrast high
  music: { tempo, root, scale, mood },      // scale: minor|major|phrygian|dorian|pentatonic
  ambient: 'wind'|'torches'|'jungle'|'cave'|'lava'|'ice'|'factory'|null,
  generate(random),           // -> layout (below). New random arena every call.
  createBackground(scene, layout),   // -> { update(t, dt) }
  skinPiece(scene, piece),    // -> GameObject drawn with (0,0) at the box's top-left
  skinHazard(scene, hazard),  // optional -> { update(hazard, t, dt), destroy() } or null
  skinShot(scene, shot),      // optional -> GameObject centred on (0,0)
  skinBlast(scene, blast),    // optional: extra art at the moment a blast fires
  createMechanics(world),     // optional -> { update(dt), destroy?() }
  drawPreview(ctx, w, h)      // 2D canvas thumbnail for the arena picker
};
```

Theme files must not import `phaser` (the layout checker runs them in Node). Use
`scene.add...`, `scene.tweens...` and `Math`. Art helpers in `kit.js`: `bake`,
`bakedImage` (paint once with the 2D canvas API), `roundRect`, `seeded`. Bake static
art; do not redraw thousands of shapes every frame.

### Layout

`buildLayout(random, options)` in `world/layout.js` returns
`{ pieces, hazards, walls: {left, right}, spawns: [2], dummySpawns: [3] }` and already
guarantees a climbable route. Options are listed in `DEFAULTS` there (`floor: 'full' |
'gaps' | 'islands' | 'none'`, `walls`, counts of blocks, breakables, saws, spikes...).
Post-process the result: restyle `skin`, set flags, add pieces with `fits(pieces, p)`,
add hazards. If you change what people stand on, delete `spawns`/`dummySpawns` and call
`finishLayout(layout)` again. You may write your own generator if you pass the checker.

Piece: `{ type: 'ground'|'platform'|'solid'|'breakable', x, y, w, h, skin,
move?: {axis:'x'|'y', range, speed}, crumble?: {after, respawn}, ice?, bounce?: speed,
conveyor?: px/s, corner?, spikes?: [x1, x2] }` (x, y = top-left; `spikes` marks spiked
stretch of the top face so the AI avoids it).

Hazard: `{ kind, shape: 'rect'|'circle', x, y, w, h | r, damage, knockX?, knockY?,
lethal?, cycle?: {on, off, warn, offset}, face? }`. Rect x,y = top-left, circle x,y =
centre. State goes `idle -> warn -> active`. Your mechanics may move it each frame.

### World API (what mechanics may use)

`world.scene, layout, pieces, time, wind (set it: sideways px/s), fighters, projectiles,
spheres, fx`; `addPiece(p)`, `movePiece(p,x,y)`, `breakPiece(p, cause)`,
`restorePiece(p)`, `addHazard(h)`, `removeHazard(h)`,
`shoot({x,y,vx,vy,r,damage,knockX,knockY,gravity,life,kind,rolls,pierces,stopsAtSolid,breaks})`,
`blast({x,y,w,h,delay,damage,knockX,knockY,kind})`, `warn(x,y,w,h,seconds,kind)`,
`addZone({x,y,w,h,lift?,drift?,kind})`, `hurt(f, amount, {source})`, `launch(f,vx,vy)`,
`kill(f, source)`, `signal(name, data)`, `solidAt(x,y,r)`.

Fighter: `cx, cy` (centre), `x, y` (feet), `vx, vy, alive, grounded, body`.

Fixed vocabularies, so art and sound can be made for them:
- hazard kinds: spikes, saw, flame, lava, blade, laser, crusher, thorns, acid
- shot kinds: rock, dart, boulder, icicle, ember, arrow, log, fireblast
- blast kinds: lightning, rockfall, eruption, crush, snap, steam
- `signal` names: gust, thunder, rockfall, rumble, dart, boulder, flame, eruption,
  splash, crack, creak, snap, clank, crush, steam, chime, roar, rustle, whoosh, zap, bounce

### Fairness rules for mechanics

1. Anything that hurts goes through hazards, shots or blasts, so it is visible to the
   AI (`world.dangers()`) and can be telegraphed. Never call `hurt` with no warning.
2. Everything that switches on warns for at least 0.7s first.
3. No single hit above 25. Falls out of the arena and `lethal` pits are the exception.
4. Nothing threatens a spawn point in the first 4 seconds.
5. A safe route always exists.

## Events (`scene.fx`, a tiny bus: `on(name, fn)`)

| name | data |
| --- | --- |
| round-start / countdown / fight / round-end | {theme} / {text} / {} / {winner, result} |
| cast-start / cast-cancel / cast | {fighter, spell, duration, points} / {fighter} / {fighter, spell, x, y, aim} |
| projectile-spawn / projectile-end | {p} / {p, reason: hit, wall, shield, expire; x, y} |
| repel / lightning | {p, fighter, x, y} / {x1,y1,x2,y2, owner, blocked} |
| blackhole-start, blackhole-end | {sphere} |
| aegis-start / aegis-hit / aegis-end | {field} / {field, x, y} / {field, broken} |
| hit / ko / respawn | {fighter, amount, source, by, x, y, dirX, dirY} / {fighter, source, x, y} / {fighter} |
| jump / land / bounce / drop / step | {fighter, double} / {fighter, speed, piece} / {fighter, piece} / {fighter} / {x, y, speed} |
| crumble-warn / break / restore | {piece} / {piece, cause} / {piece} |
| warn / blast | {x,y,w,h,seconds,kind} / {blast, kind, x,y,w,h} |
| hazard-warn, hazard-on / shot, shot-end | {hazard} / {shot} / {shot, reason, x, y} |
| theme | {name, ...} (from `world.signal`) |

Spell state to draw each frame: `scene.magic.projectiles` `{kind: bolt|fireball, x, y,
vx, vy, size, owner}`, `.spheres` `{x, y, timeLeft, owner}`, `.fields`
`{owner, timeLeft, hits}`. Spells: bolt, fireball (`circle`), lightning (`zigzag`),
black hole (`spiral`, pull reaches `PULL_REACH` ~359px, core radius 45), aegis
(radius `AEGIS_RADIUS` 76, 3 hits), repel. `fighter.colour` is its colour.

## Character animation (`src/fx/stickman.js`)

```js
createStickman(scene, { colour }) -> {
  update(dt, { x, y /*feet*/, vx, vy, grounded, facing: 1|-1, aim: {x,y},
               cast: null | { spell, progress } }),
  action(name, data),   // jump, doubleJump, land{speed}, cast{spell,aim}, hit{dirX,dirY,amount}, blow{vx,vy}, respawn
  die(vx, vy, getSurfaces),   // ragdoll; getSurfaces() -> [{x1,x2,y,bottom,solid}]
  setVisible(v), destroy()
}
```
Collision box is 44 wide and 96 tall; feet at (x, y). `update` keeps being called
after `die`.

## Effects and sound

`createVfx(scene) -> { update(dt), destroy() }` and, for the HUD,
`createStrokeTrail(scene) -> { update(dt, screenPoints|null), destroy() }`.
`scene.cameras.main` is the arena camera (shake and flash are fine).

`sfx` (one object for the whole game): `attach(bus, theme)`, `detach()`, `unlock()`
(call from a user gesture), `menu()` (menu music), `play(name)` for UI sounds
(`ui-hover`, `ui-click`, `ui-back`), `toggleMute() -> muted`. All sound is synthesised
with WebAudio. It must not throw when there is no audio device.

## Menu and HUD

`Home` accepts `{ popup: 'play' | 'testing' }` and starts
`Arena` with `{ mode: 'ai'|'testing', difficulty: 'normal'|'hard', theme: id|'random' }`.

`Hud` gets `{ arena }`: read `arena.player, ai, dummies, mode, difficulty, theme,
stroke`; listen on `arena.events` (`hud-message`, `match-over {result}`, `stroke-end`)
and `arena.fx` (`countdown`, `fight`, `hit`, `ko`); call `arena.restartMatch({theme})`,
`arena.toMenu(popup)`. Remove your `arena.events` listeners on shutdown.

## AI brains

`brain.update(snapshot, dt) -> command`. Snapshot: see `Arena.snapshot()`. Command:
`{ move: -1|0|1, jump, drop, fastFall, attack: null | { spell:
line|circle|zigzag|spiral|aegis|repel, aim: {x,y}, target: {x,y} } }`.
The AI's gesture goes through the same recogniser as the player's.

## Testing

Every command gets a hard time limit. Never leave a server running.

```
timeout -k 5 120 npx vite build --outDir /some/scratch/dir
timeout -k 5 300 node tools/check-layouts.mjs [--theme sky] [--count 60]
timeout -k 5 200 node tools/shot.mjs --theme sky --seconds 3 --out /path/x.png   # see the header for options
timeout -k 5 600 node tools/sim/duel.mjs --player novice|skilled|normal --ai normal|hard --matches 100 [--theme sky]
```

## Phaser 4 gotchas

Check APIs in `node_modules/phaser/src` rather than trusting Phaser 3 memory: the FX
pipelines were replaced by filters, `setTintFill` and `Geom.Point` are gone. Canvas
textures (`textures.createCanvas`) plus `Phaser.BlendModes.ADD` cover most glows.

- The canvas has `RES` (1 to 2) pixels per game unit (`src/fx/sharp.js`). Keep drawing in 1280x720 units. `bakedImage` returns an image already scaled down, so never call `setScale`/`setDisplaySize` on it (wrap it in a container). `bake` textures used for particles or tiles stay 1x unless you pass `RES` and scale them yourself.
