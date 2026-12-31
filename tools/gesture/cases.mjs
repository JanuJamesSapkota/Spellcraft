// cases.mjs - strokes people actually reported as going wrong. Never loosen these.
const path = (list) => list.trim().split(/\s+/).map((s) => { const [x, y] = s.split(',').map(Number); return { x, y }; });
const loop = (cx, cy, from, to, degrees, n, start = 0) => Array.from({ length: n + 1 }, (_, i) => {
  const a = start + (i / n) * degrees * Math.PI / 180, r = from + (to - from) * (i / n);
  return { x: Math.round(cx + Math.cos(a) * r), y: Math.round(cy + Math.sin(a) * r) };
});

export default [
  // traced from the screenshot the player sent: long lead-in, round, crosses itself
  ['reported circle', 'circle', path(`158,107 157,150 157,200 160,240 168,285 185,320 215,352 255,380 290,398 315,401
    340,395 362,378 380,350 390,320 393,295 398,265 394,243 380,232 340,220 300,207 260,201 225,204 205,215 185,232 160,252 135,272 118,292 112,311`)],
  ['circle that crosses itself heavily', 'circle', loop(500, 300, 90, 70, 450, 40, 2)],
  ['fast circle, overshot (was a spiral)', 'circle', loop(600, 320, 60, 66, 440, 18)],
  ['circle then drag to aim', 'circle', [...loop(300, 400, 55, 55, 350, 24, 1.6), ...path('360,452 450,430 570,400 700,365 820,335')]],
  ['line with hooks (was lightning)', 'line', path('292,318 300,300 306,297 340,297 390,296 440,294 480,293 488,300 486,314')],
  ['line then flick at the target (was lightning)', 'line', path('300,500 350,465 400,430 450,395 500,360 540,345 590,348 640,352')],
  ['line that bows', 'line', path('200,300 260,282 330,272 400,274 470,286 520,304')],
  ['quick Z', 'zigzag', path('400,300 480,296 425,365 510,362')],
  ['small spiral', 'spiral', loop(640, 300, 70, 14, 700, 30)],
  ['outward spiral', 'spiral', loop(640, 300, 10, 80, 800, 40, 1)],
  ['line then a long drag to aim', 'line', path('300,500 360,470 420,440 480,410 560,412 660,420 770,428 880,436')],
  ['sharp tight Z', 'zigzag', path('400,300 500,296 412,335 505,332')],
  ['back and forth scrubbing', null, path('400,300 520,304 404,306 522,308 402,312 518,310')],
  ['scribble', null, path('400,300 480,380 410,390 470,290 390,350 500,330 420,280 450,400 500,290 400,320')],
  ['a dot', null, path('300,300 304,303 306,301')]
];
