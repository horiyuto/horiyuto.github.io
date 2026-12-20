// ナノ町工場: pixel art, drawn to sit next to its sister game そらいろサーバー: navy outlines, boxes with
// cut corners, sky colours. Everything is rectangles, so the scene, the icons and the staff portraits
// share one small toolkit. Coordinates for scene parts are (left, floor line) unless noted.
(function (root) {
  'use strict';

  const C = {
    ink: '#183556', white: '#fffefa', sky: '#70d5fc', skyMid: '#88e1ff', skyLight: '#b7f0ff', ice: '#d8f6ff',
    shade: '#89b9d6', navy: '#304e75', blue: '#368fe2', mint: '#44e3c2', green: '#18b880', leaf: '#a3ef7f',
    gold: '#ffca48', orange: '#ed8929', coral: '#ff7775', pink: '#ff93b9', purple: '#9c65d8', lilac: '#e2d4ff',
    steel: '#c9dceb', steelDark: '#7f9db5', wood: '#e59454', woodLight: '#ffe597', screen: '#13395c',
    shadow: '#86aabd', yellowLight: '#fff0a0', glass: '#a7eaff', cream: '#fff7e3', red: '#ff5d5d',
    grass: '#6fd08c', grassDark: '#3fae6c', road: '#5d7a98', roadDark: '#4a6582',
  };
  const SKIN = ['#ffdbad', '#f4c08f', '#c98d62'];
  const HAIR = ['#6b4330', '#2b3a5c', '#ec674d', '#337ada', '#219b84', '#9c65d8'];
  const HAIR_LIGHT = ['#a06a4c', '#5b6f99', '#ffb371', '#79cdfd', '#76e2b5', '#e2a4fb'];
  // Role colours in engine order: design, process, equip, quality, sales (look.shirt is the role index).
  const ROLE = ['#368fe2', '#18b880', '#ed8929', '#9c65d8', '#ff7775'];
  const ROLE_LIGHT = ['#9fd0ff', '#8ff0c4', '#ffc58a', '#d9b8ff', '#ffb8b0'];

  const pen = (g) => (x, y, w, h, col) => {
    if (w <= 0 || h <= 0) return;
    g.fillStyle = col;
    g.fillRect(Math.round(x), Math.round(y), w, h);
  };
  // A filled box with a one-pixel outline and cut corners.
  function box(p, x, y, w, h, fill, edge = C.ink) {
    p(x + 1, y, w - 2, h, edge);
    p(x, y + 1, w, h - 2, edge);
    p(x + 1, y + 1, w - 2, h - 2, fill);
  }

  // ---- people ----
  // Feet on y, centred on x. o: { suit, operator, step, blink, tired, happy, carry }
  function drawPerson(p, x, y, look, o = {}) {
    const skin = SKIN[look.skin % SKIN.length];
    const role = ROLE[look.shirt % ROLE.length];
    const lift = o.step && !o.tired ? 1 : 0;
    const y2 = y - lift + (o.tired ? 1 : 0);
    if (o.suit) {
      const suit = o.operator ? '#d6ecff' : C.white;
      const trim = o.operator ? '#a9d2f0' : C.ice;
      box(p, x - 6, y - 7 - (o.step ? 1 : 0), 5, 7, suit);
      box(p, x + 1, y - 7, 5, 7, suit);
      p(x - 5, y - 2 - (o.step ? 1 : 0), 3, 1, C.blue);
      p(x + 2, y - 2, 3, 1, C.blue);
      box(p, x - 7, y2 - 16, 14, 11, suit);
      p(x - 6, y2 - 15, 12, 1, trim);
      p(x, y2 - 13, 1, 7, trim);
      if (!o.operator) p(x - 6, y2 - 12, 3, 3, role);
      if (o.carry) {
        foup(p, x - 4, y2 - 17, typeof o.carry === 'string' ? o.carry : C.orange);
        box(p, x - 7, y2 - 12, 3, 4, '#8fc7ff');
        box(p, x + 4, y2 - 12, 3, 4, '#8fc7ff');
      } else {
        const glove = o.operator ? C.white : '#8fc7ff';
        box(p, x - 9, y2 - 13, 4, 5, glove);
        box(p, x + 5, y2 - 13, 4, 5, glove);
      }
      // Hood with a face window; the mask covers the mouth.
      box(p, x - 8, y2 - 28, 16, 14, suit);
      p(x - 7, y2 - 27, 14, 1, trim);
      p(x - 6, y2 - 24, 12, 7, C.shade);
      p(x - 5, y2 - 23, 10, 5, skin);
      if (!o.operator) p(x - 2, y2 - 27, 4, 2, role);
      face(p, x, y2 - 22, o, true);
      p(x - 3, y2 - 16, 6, 1, trim);
    } else {
      p(x - 5, y - 6, 4, o.step ? 5 : 6, C.ink);
      p(x + 1, y - 6, 4, o.step ? 6 : 5, C.ink);
      const hair = HAIR[look.hair % HAIR.length];
      const hl = HAIR_LIGHT[look.hair % HAIR.length];
      const style = look.hair % 6;
      if (style === 3) box(p, x + 5, y2 - 25, 5, 10, hair);
      box(p, x - 6, y2 - 14, 12, 9, look.boss ? C.navy : role);
      p(x - 5, y2 - 13, 10, 1, look.boss ? '#5d82ad' : ROLE_LIGHT[look.shirt % ROLE.length]);
      p(x - 2, y2 - 13, 4, 2, C.white);
      if (look.boss) p(x, y2 - 12, 1, 5, C.coral);
      else if (look.shirt === 4) p(x, y2 - 12, 1, 5, C.navy);
      else if (look.shirt === 0) {
        p(x + 2, y2 - 11, 2, 3, C.white);
        p(x + 2, y2 - 11, 2, 1, C.navy);
      } else p(x - 4, y2 - 10, 2, 2, ROLE_LIGHT[look.shirt % ROLE.length]);
      if (o.carry) foup(p, x - 4, y2 - 14);
      else {
        box(p, x - 8, y2 - 11, 4, 4, skin);
        box(p, x + 4, y2 - 11, 4, 4, skin);
      }
      if (style === 2) {
        box(p, x - 6, y2 - 29, 4, 5, hair);
        box(p, x - 1, y2 - 30, 4, 6, hair);
        box(p, x + 3, y2 - 29, 4, 5, hair);
      } else if (style === 4) box(p, x - 3, y2 - 30, 7, 6, hair);
      box(p, x - 7, y2 - 25, 14, 12, skin);
      if (style === 5) {
        box(p, x - 8, y2 - 27, 16, 7, role);
        p(x - 6, y2 - 26, 6, 1, ROLE_LIGHT[look.shirt % ROLE.length]);
        p(x + 3, y2 - 21, 7, 2, C.ink);
        p(x - 7, y2 - 21, 2, 4, hair);
      } else {
        box(p, x - 8, y2 - 26, 16, 7, hair);
        p(x - 5, y2 - 25, 6, 1, hl);
        if (style === 0) {
          p(x + 2, y2 - 20, 4, 2, hair);
          p(x - 6, y2 - 20, 2, 1, hair);
        } else if (style === 1) {
          box(p, x - 9, y2 - 22, 4, 9, hair);
          box(p, x + 5, y2 - 22, 4, 9, hair);
          p(x - 4, y2 - 20, 9, 1, hair);
        } else {
          p(x - 6, y2 - 20, 3, 2, hair);
          p(x + 1, y2 - 20, 5, 1, hair);
        }
      }
      face(p, x, y2 - 19, o, false);
    }
    if (o.tired) {
      p(x + 8, y2 - 26, 2, 3, '#5bc8ff');
      p(x + 8, y2 - 27, 1, 1, '#5bc8ff');
      p(x + 8, y2 - 25, 1, 1, C.white);
    }
  }

  // Eyes at row ey; cheeks and mouth below unless the mask hides them.
  function face(p, x, ey, o, masked) {
    const dx = masked ? [-3, 1] : [-4, 2];
    for (const d of dx) {
      if (o.tired) p(x + d, ey + 1, 2, 1, C.ink);
      else if (o.blink) p(x + d, ey + 1, 2, 1, C.ink);
      else if (o.happy) {
        p(x + d, ey + 1, 1, 1, C.ink);
        p(x + d + 1, ey, 1, 1, C.ink);
        p(x + d + 2, ey + 1, 1, 1, C.ink);
      } else {
        p(x + d, ey, 2, masked ? 2 : 3, C.ink);
        p(x + d, ey, 1, 1, C.white);
      }
    }
    if (masked) return;
    p(x - 6, ey + 3, 2, 1, '#ff9884');
    p(x + 4, ey + 3, 2, 1, '#ff9884');
    if (o.tired) p(x - 1, ey + 4, 3, 1, '#b5524a');
    else if (o.happy) {
      p(x - 2, ey + 3, 4, 1, '#b5524a');
      p(x - 1, ey + 4, 2, 1, '#e06a5c');
    } else p(x - 1, ey + 4, 2, 1, '#c45c4f');
  }

  // ---- small things ----
  const WAFER = ['#7fd9ff', '#9be8e0', '#c6b8ff', '#ffc9ec', '#a7eaff', '#c9f5c0'];
  // A wafer seen from above, d pixels across: a rainbow sheen and a grid of dies.
  function wafer(p, x, y, d, good) {
    const r = d / 2;
    for (let j = 0; j < d; j++) {
      for (let i = 0; i < d; i++) {
        const dx = i + 0.5 - r;
        const dy = j + 0.5 - r;
        const q = dx * dx + dy * dy;
        if (q > r * r) continue;
        let col;
        if (q > (r - 1) * (r - 1)) col = C.ink;
        else if (j === d - 2 && Math.abs(dx) < 1.5) col = C.ink;
        else if (good && d >= 12) {
          const street = i % 3 === 0 || j % 3 === 0;
          col = street ? C.ice : good(Math.floor(i / 3), Math.floor(j / 3)) ? C.mint : C.coral;
        } else if (d >= 9 && (i % 3 === 0 || j % 3 === 0)) col = C.white;
        else col = WAFER[Math.floor((i + j) / Math.max(2, d / 3)) % WAFER.length];
        p(x + i, y + j, 1, 1, col);
      }
    }
  }

  // FOUP: the sealed box that carries 25 wafers. (x, y) is its top-left; 9×9.
  function foup(p, x, y, tag = C.orange) {
    p(x + 2, y, 5, 2, C.ink);
    p(x + 3, y + 1, 3, 1, C.steel);
    box(p, x, y + 2, 9, 7, C.white);
    p(x + 1, y + 3, 7, 1, C.blue);
    p(x + 2, y + 5, 5, 2, C.ice);
    p(x + 6, y + 5, 1, 1, tag);
  }

  function cloud(p, x, y, s, light = C.white, dark = C.ice) {
    for (const [l, t, w, h] of [[0, 4, 20, 3], [2, 2, 7, 3], [5, 0, 7, 4], [11, 1, 5, 3], [15, 3, 4, 2]]) {
      p(x + l * s, y + t * s, w * s, h * s, light);
    }
    p(x + s, y + 7 * s, 18 * s, s, dark);
  }

  function plant(p, x, y, t = 0) {
    const sway = Math.floor(t) % 2;
    p(x + 5, y - 15, 2, 10, '#21736c');
    for (const [dx, dy] of [[0, -13], [6, -12], [2, -19], [7 + sway, -18]]) {
      box(p, x + dx, y + dy, 6, 5, C.green, '#126969');
      p(x + dx + 1, y + dy + 1, 3, 1, C.leaf);
    }
    box(p, x + 1, y - 7, 10, 7, C.coral);
    p(x + 2, y - 6, 8, 2, '#ffd095');
  }

  // Signal tower on a tool: red, yellow, green. state: 'run', 'idle' or 'off'.
  function signal(p, x, y, state, t) {
    p(x + 2, y + 9, 1, 3, C.ink);
    box(p, x, y, 5, 10, C.ink);
    const on = Math.floor(t * 3) % 2 === 0;
    p(x + 1, y + 1, 3, 2, state === 'stop' && on ? C.red : '#7a3b4a');
    p(x + 1, y + 4, 3, 2, state === 'idle' ? C.gold : '#7a6a3b');
    p(x + 1, y + 7, 3, 2, state === 'run' && on ? '#5dff9e' : state === 'run' ? C.green : '#2f6a55');
  }

  // ---- tools: one per production line, 26 wide, about 40 tall ----
  // kind: litho, etch, furnace, inspect. state: run (lots on the line), idle or stop.
  // hue: colour of the process generation.
  function machine(p, kind, x, y, t, state, hue, euv) {
    p(x, y - 1, 26, 3, C.shadow);
    const busy = state === 'run';
    const blink = Math.floor(t * 4) % 2 === 0;
    if (kind === 'litho') {
      const body = euv ? '#f1eaff' : C.white;
      box(p, x + 9, y - 37, 10, 9, euv ? '#c9b3ff' : C.steel);
      p(x + 11, y - 36, 6, 1, C.white);
      if (euv && busy) p(x + 13, y - 39, 2, 2, blink ? '#e7d6ff' : C.purple);
      box(p, x, y - 30, 26, 30, body);
      p(x + 1, y - 29, 24, 2, hue);
      box(p, x + 2, y - 25, 15, 12, C.ink);
      p(x + 3, y - 24, 13, 10, euv ? '#d7c2ff' : C.yellowLight);
      const wx = x + 4 + (busy ? Math.floor(t * 2) % 4 : 2);
      if (busy) p(wx + 3, y - 24, 1, 3, euv ? C.purple : C.orange);
      wafer(p, wx, y - 20, 7);
      box(p, x + 18, y - 25, 7, 8, C.navy);
      for (let i = 0; i < 3; i++) p(x + 19, y - 23 + i * 2, busy ? 1 + ((Math.floor(t * 4) + i) % 5) : 2, 1, i ? C.sky : C.mint);
      p(x + 1, y - 11, 24, 1, C.steel);
      for (let i = 0; i < 6; i++) p(x + 3 + i * 4, y - 8, 2, 4, C.steel);
      signal(p, x + 19, y - 41, state, t);
    } else if (kind === 'etch') {
      for (let i = 0; i < 3; i++) p(x + 6 + i * 6, y - 37, 2, 6, i === 1 ? C.gold : C.steelDark);
      box(p, x, y - 32, 26, 32, C.steel);
      p(x + 1, y - 31, 24, 2, hue);
      p(x + 1, y - 29, 24, 1, C.white);
      // Round chamber window: plasma glows while wafers are inside.
      box(p, x + 5, y - 26, 16, 14, C.ink);
      box(p, x + 6, y - 25, 14, 12, C.navy, C.navy);
      const glow = busy ? (blink ? '#ff7ad9' : '#c04ad9') : '#3d4f78';
      p(x + 8, y - 23, 10, 8, glow);
      p(x + 7, y - 22, 12, 6, glow);
      if (busy) p(x + 10, y - 21, 6, 3, blink ? '#ffd6f2' : '#ff9be6');
      box(p, x + 2, y - 10, 9, 7, C.white);
      p(x + 3, y - 8, 7, 1, C.blue);
      if (busy) foup(p, x + 2, y - 19);
      p(x + 14, y - 9, 9, 1, C.steelDark);
      p(x + 14, y - 6, 9, 1, C.steelDark);
      signal(p, x + 20, y - 43, state, t);
    } else if (kind === 'furnace') {
      box(p, x + 4, y - 40, 18, 40, C.cream);
      p(x + 5, y - 39, 16, 2, hue);
      box(p, x + 7, y - 35, 12, 24, C.ink);
      for (let i = 0; i < 5; i++) {
        const lit = busy && (Math.floor(t * 3) + i) % 5 !== 0;
        p(x + 8, y - 34 + i * 5, 10, 3, lit ? (i % 2 ? '#ffb347' : '#ff8a3d') : '#4b5a7a');
      }
      box(p, x + 7, y - 9, 12, 6, C.steel);
      p(x + 9, y - 7, 8, 1, C.steelDark);
      box(p, x - 1, y - 14, 6, 14, C.white);
      p(x, y - 12, 4, 1, C.mint);
      signal(p, x + 16, y - 44, state, t);
    } else {
      // inspection: a camera head over the wafer and a screen with its defect map
      box(p, x, y - 26, 26, 26, C.white);
      p(x + 1, y - 25, 24, 2, hue);
      box(p, x + 4, y - 36, 7, 12, C.steelDark);
      p(x + 6, y - 24, 3, 3, C.ink);
      p(x + 7, y - 21, 1, busy ? 3 : 1, C.mint);
      wafer(p, x + 3, y - 17, 9);
      box(p, x + 14, y - 22, 10, 10, C.navy);
      wafer(p, x + 15, y - 21, 8);
      if (busy) p(x + 15, y - 21 + (Math.floor(t * 6) % 8), 8, 1, C.mint);
      p(x + 2, y - 6, 22, 1, C.steel);
      signal(p, x + 18, y - 30, state, t);
    }
  }

  // A tool being installed: crates, a tarp and a progress bar.
  function install(p, x, y, done, t) {
    p(x, y - 1, 26, 3, C.shadow);
    for (let i = 0; i < 3; i++) p(x + 1 + i * 11, y - 34, 2, 34, C.orange);
    p(x, y - 34, 26, 2, C.orange);
    p(x, y - 20, 26, 1, C.orange);
    box(p, x + 3, y - 30, 20, 16, '#d7e8f3');
    for (let i = 0; i < 5; i++) p(x + 4 + i * 4, y - 29, 2, 14, '#c2d9e8');
    box(p, x + 2, y - 12, 10, 12, C.wood);
    p(x + 3, y - 11, 8, 2, C.woodLight);
    p(x + 6, y - 9, 2, 8, '#c56f35');
    box(p, x + 13, y - 8, 11, 8, C.wood);
    p(x + 14, y - 7, 9, 2, C.woodLight);
    for (let i = 0; i < 6; i++) p(x + i * 5, y - 2, 3, 2, i % 2 ? C.ink : C.gold);
    box(p, x, y - 41, 26, 5, C.ink);
    p(x + 1, y - 40, Math.round(24 * done), 3, Math.floor(t * 2) % 2 ? C.mint : C.green);
  }

  // An office desk 28 wide; the person stands in front of its left half. screen: layout, chart, idle, off.
  // 3×5 digits for wall displays.
  const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
    '111100111001111', '111100111101111', '111001001010010', '111101111101111', '111101111001111'];
  function digits(p, x, y, n, col) {
    String(n).split('').forEach((d, k) => {
      const bits = DIGITS[+d];
      for (let i = 0; i < 15; i++) if (bits[i] === '1') p(x + k * 4 + (i % 3), y + Math.floor(i / 3), 1, 1, col);
    });
  }

  function desk(p, x, y, screen, t) {
    box(p, x + 14, y - 28, 13, 11, C.navy);
    p(x + 15, y - 27, 11, 9, screen === 'off' ? '#2a4b70' : C.screen);
    if (screen === 'layout') {
      const k = Math.floor(t * 3);
      p(x + 16, y - 26, 4, 3, C.mint);
      p(x + 21, y - 26, 4, 2, C.gold);
      p(x + 16 + (k % 3), y - 22, 3, 3, C.sky);
      p(x + 21, y - 23, 3, 4, C.pink);
    } else if (screen === 'chart') {
      for (let i = 0; i < 5; i++) {
        const h = 1 + ((Math.floor(t * 2) + i * 3) % 6);
        p(x + 16 + i * 2, y - 19 - h, 1, h, i === 3 ? C.gold : C.mint);
      }
    } else if (screen === 'idle') {
      p(x + 16 + (Math.floor(t * 2) % 8), y - 25 + (Math.floor(t * 3) % 5), 2, 2, C.sky);
    } else {
      p(x + 16, y - 26, 2, 1, '#5d82ad');
      p(x + 16, y - 25, 1, 1, '#5d82ad');
    }
    p(x + 19, y - 17, 3, 3, C.ink);
    p(x + 17, y - 15, 7, 1, C.ink);
    box(p, x, y - 14, 28, 6, C.wood);
    p(x + 1, y - 13, 26, 2, C.woodLight);
    box(p, x + 2, y - 9, 4, 9, C.white);
    box(p, x + 22, y - 9, 4, 9, C.white);
  }

  function truck(p, x, y) {
    p(x + 2, y - 1, 36, 2, C.roadDark);
    box(p, x, y - 19, 26, 15, C.white);
    p(x + 1, y - 18, 24, 2, C.ice);
    // the company mark: a little chip
    box(p, x + 8, y - 15, 9, 8, C.navy);
    p(x + 10, y - 13, 3, 2, C.mint);
    for (let i = 0; i < 3; i++) {
      p(x + 9 + i * 3, y - 16, 1, 1, C.gold);
      p(x + 9 + i * 3, y - 7, 1, 1, C.gold);
    }
    box(p, x + 26, y - 15, 12, 11, C.blue);
    p(x + 28, y - 13, 6, 4, C.glass);
    p(x + 28, y - 13, 2, 1, C.white);
    p(x + 37, y - 7, 2, 2, C.gold);
    for (const wx of [5, 29]) {
      box(p, x + wx, y - 6, 7, 7, C.ink);
      p(x + wx + 2, y - 4, 3, 3, C.steel);
    }
  }

  // ---- icons: 16×16 stamps ----
  const STAMPS = {
    person: ['.....######.....', '....#hhhhhh#....', '...#hHHhhhhh#...', '...#hhhhhhhh#...', '...#hsssssss#...', '...#ss#ss#ss#...',
      '...#srssssrs#...', '....#ssssss#....', '.....######.....', '...##uuwwuu##...', '..#uuuuwwuuuu#..', '.#uuuuuuuuuuuu#.', '.#uuuuuuuuuuuu#.', '.##############.'],
    flask: ['.....######.....', '.....#wwww#.....', '......#ww#......', '......#ww#......', '.....#wwww#.....', '....#wwwwww#....',
      '...#mmmmmmmm#...', '..#mwmmmmpmmm#..', '..#mmmmpmmmmm#..', '.#mmmmmmmmmwmm#.', '.#mmmGmmmmmmmm#.', '.##############.'],
    chip: ['...#.#.#.#.#....', '.############...', '.#BBBBBBBBBB#...', '##BmmBBBBBBB##..', '.#BmmBBBBBBB#...', '##BBBBBBBBBB##..',
      '.#BBBBccccBB#...', '##BBBBccccBB##..', '.#BBBBBBBBBB#...', '.############...', '...#.#.#.#.#....'].map((r) => `.${r.slice(0, 15)}`),
    factory: ['.###............', '.#g#.....#....#.', '.#g#....#y#..#y#', '.#g#...#yy#.#yy#', '.#g#..#yyy##yyy#', '################',
      '#wwwwwwwwwwwwww#', '#wccwccwccwccww#', '#wccwccwccwccww#', '#wwwwwwwwwwwwww#', '#wccwccwwwrrrww#', '#wccwccwwwrrrww#', '#wwwwwwwwwrrrww#', '################'],
    book: ['..###########...', '..#BBBBBBBBBB#..', '..#ByyyyyyyBB#..', '..#ByBByBByBB#..', '..#ByyyyyyyBB#..', '..#BBBBBBBBBB#..',
      '..#BBBwwwwBBB#..', '..#BBBBBBBBBB#..', '..#BBBBBBBBBB#..', '..#BBBBBBBBBB#..', '..#wwwwwwwwww#..', '..#bbbbbbbbbb#..', '..############..', '....#r#.........'],
    star: ['.......##.......', '......#yy#......', '.....#wyyy#.....', '.....#wyyy#.....', '.####wyyyyy####.', '#wwwwyyyyyyyyyo#',
      '.#yyyyyyyyyyyo#.', '..#yyyyyyyyyo#..', '...#yyyyyyyo#...', '...#yyyyyyyo#...', '..#yyyyyyyyyo#..', '..#yyy####yyo#..', '..#y##....##o#..', '..##........##..'],
    gear: ['......####......', '...##.#gg#.##...', '..#gg##gg##gg#..', '...#gggggggg#...', '.##gggwwwwggg##.', '#gggggw##wggggg#',
      '#ggggw#..#wgggg#', '.##ggw#..#wgg##.', '..#ggg####ggg#..', '...#gggggggg#...', '..#gg##gg##gg#..', '...##.#gg#.##...', '......####......'],
    sound: ['......##........', '.....#w#....#...', '....#ww#..#..#..', '.###www#...#..#.', '#wwwwww#.#..#.#.', '#wwwwww#..#.#..#',
      '#wwwwww#..#.#..#', '#bbbbbw#.#..#.#.', '.###bbw#...#..#.', '....#bb#..#..#..', '.....#b#....#...', '......##........'],
    mute: ['......##........', '.....#w#........', '....#ww#........', '.###www#.##...##', '#wwwwww#..##.##.', '#wwwwww#...###..',
      '#wwwwww#...###..', '#bbbbbw#..##.##.', '.###bbw#.##...##', '....#bb#........', '.....#b#........', '......##........'],
    music: ['......#######...', '......#yyyyy#...', '......#y####y#..', '......#y#..#y#..', '......#y#..#y#..', '......#y#..#y#..',
      '..####y#.####y#.', '.#yyyyy#.#yyyy#.', '#yyyyyy##yyyyy#.', '#yyyyyo##yyyyo#.', '.#yyoo#..#yoo#..', '..####....###...'],
    menu: ['................', '.##############.', '#wwwwwwwwwwwwww#', '.##############.', '................', '.##############.',
      '#wwwwwwwwwwwwww#', '.##############.', '................', '.##############.', '#wwwwwwwwwwwwww#', '.##############.'],
    pause: ['...####..####...', '...#cc#..#cc#...', '...#cc#..#cc#...', '...#cc#..#cc#...', '...#cc#..#cc#...', '...#cc#..#cc#...',
      '...#cc#..#cc#...', '...#cc#..#cc#...', '...#cc#..#cc#...', '...#cc#..#cc#...', '...####..####...'],
    play: ['....##..........', '....#c#.........', '....#cc#........', '....#ccc#.......', '....#cccc#......', '....#ccccc#.....',
      '....#cccccc#....', '....#ccccc#.....', '....#cccc#......', '....#ccc#.......', '....#cc#........', '....#c#.........', '....##..........'],
    fast: ['..##....##......', '..#c#...#c#.....', '..#cc#..#cc#....', '..#ccc#.#ccc#...', '..#cccc##cccc#..', '..#ccccc#ccccc#.',
      '..#cccc##cccc#..', '..#ccc#.#ccc#...', '..#cc#..#cc#....', '..#c#...#c#.....', '..##....##......'],
    faster: ['##...##...##....', '#c#..#c#..#c#...', '#cc#.#cc#.#cc#..', '#ccc##ccc##ccc#.', '#cccc#cccc#cccc#', '#ccc##ccc##ccc#.',
      '#cc#.#cc#.#cc#..', '#c#..#c#..#c#...', '##...##...##....'],
  };
  const PAL = {
    '#': C.ink, w: C.white, b: C.shade, B: C.navy, m: C.mint, G: '#279764', y: C.gold, o: C.orange, r: C.coral,
    c: C.sky, p: C.pink, g: C.steel, h: '#6b4330', H: '#a06a4c', s: '#ffdbad', u: C.blue,
  };

  const cache = new Map();
  function canvasOf(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  function stamp(name) {
    const c = canvasOf(16, 16);
    const p = pen(c.getContext('2d'));
    if (name === 'wafer') wafer(p, 1, 1, 14);
    else if (name === 'coin') {
      wafer(p, 1, 1, 14);
      const r = 7;
      for (let j = 0; j < 14; j++) {
        for (let i = 0; i < 14; i++) {
          const q = (i + 0.5 - r) ** 2 + (j + 0.5 - r) ** 2;
          if (q > r * r) continue;
          p(1 + i, 1 + j, 1, 1, q > (r - 1) ** 2 ? C.ink : q > (r - 3) ** 2 ? C.orange : i + j < 11 ? '#ffe38a' : C.gold);
        }
      }
      p(7, 4, 2, 8, C.orange);
      p(5, 6, 6, 1, C.orange);
      p(5, 8, 6, 1, C.orange);
    } else {
      const rows = STAMPS[name];
      const top = Math.floor((16 - rows.length) / 2);
      rows.forEach((row, y) => [...row].forEach((ch, x) => {
        if (PAL[ch]) p(x, y + top, 1, 1, PAL[ch]);
      }));
    }
    return c;
  }
  function icon(name, scale = 3) {
    const key = `icon-${name}-${scale}`;
    if (!cache.has(key)) {
      const small = stamp(name);
      const big = canvasOf(16 * scale, 16 * scale);
      const g = big.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(small, 0, 0, big.width, big.height);
      cache.set(key, big.toDataURL());
    }
    return cache.get(key);
  }

  // A staff portrait (18×30) for lists and dialogs. pose: stand, walk, suit, suitWalk, tired, happy.
  function person(look, pose) {
    const key = `${look.hair}-${look.skin}-${look.shirt}-${pose}`;
    if (!cache.has(key)) {
      const c = canvasOf(20, 32);
      const p = pen(c.getContext('2d'));
      drawPerson(p, 10, 31, look, {
        suit: pose === 'suit' || pose === 'suitWalk',
        step: pose === 'walk' || pose === 'suitWalk',
        tired: pose === 'tired',
        happy: pose === 'happy',
      });
      cache.set(key, c);
    }
    return cache.get(key);
  }

  const rect = (g, x, y, w, h, col) => pen(g)(x, y, w, h, col);

  root.FabSprites = {
    C, ROLE, pen, box, drawPerson, wafer, foup, cloud, plant, signal, machine, install, desk, truck, digits,
    person, icon, rect, ICONS: ['wafer', 'coin', ...Object.keys(STAMPS)],
  };
})(window);
