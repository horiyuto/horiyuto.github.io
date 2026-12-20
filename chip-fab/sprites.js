// ナノ町工場: pixel art. People and icons are small strings of palette letters; the factory
// building and its machines are drawn with rectangles on a low-resolution canvas.
(function (root) {
  'use strict';

  const C = {
    ink: '#2a2238', night: '#1b1a33', wall: '#e9e4d8', wallDark: '#cfc6b4', floor: '#b9ad97',
    clean: '#eef6ff', cleanDark: '#cfe1f2', glass: '#a9d8ff', yellow: '#ffd166', amber: '#ffb347',
    red: '#ff6b6b', green: '#7ee0a1', teal: '#4fd1c5', blue: '#5b8def', purple: '#9b7bff',
    steel: '#9aa6b8', steelDark: '#6b7689', steelLight: '#c7d0dc', white: '#ffffff', desk: '#a8744f',
    deskDark: '#7c5338', screen: '#1f3b57', grass: '#7cc36b', road: '#5a5566', sky: '#bfe6ff',
  };
  const SKIN = ['#ffd9b8', '#f1c09a', '#c98d62'];
  const HAIR = ['#3b2a20', '#1d1d2b', '#7a4a2a', '#c9813a', '#6b6b7a', '#b04a5a'];
  const SHIRT = ['#5b8def', '#ff8a65', '#7ee0a1', '#ffd166', '#c792ea', '#4fd1c5'];

  // Letters: k outline, s skin, h hair, c shirt, p trousers, e eye, w suit, v visor, b boot, m mouth
  const PERSON = {
    stand: [
      '..hhhh..',
      '.hhhhhh.',
      '.hsssshh',
      '.sesses.',
      '.ssmsss.',
      '..ssss..',
      '.cccccc.',
      'sccccccs',
      's.cccc.s',
      '..pppp..',
      '..p..p..',
      '..k..k..',
    ],
    walk: [
      '..hhhh..',
      '.hhhhhh.',
      '.hsssshh',
      '.sesses.',
      '.ssmsss.',
      '..ssss..',
      '.cccccc.',
      'sccccccs',
      's.cccc.s',
      '..pppp..',
      '.p....p.',
      '.k....k.',
    ],
    suit: [
      '..wwww..',
      '.wwwwww.',
      '.wvvvvw.',
      '.wvevew.',
      '.wwwwww.',
      '..wwww..',
      '.wwwwww.',
      'wwwwwwww',
      'w.wwww.w',
      '..wwww..',
      '..w..w..',
      '..b..b..',
    ],
    suitWalk: [
      '..wwww..',
      '.wwwwww.',
      '.wvvvvw.',
      '.wvevew.',
      '.wwwwww.',
      '..wwww..',
      '.wwwwww.',
      'wwwwwwww',
      'w.wwww.w',
      '..wwww..',
      '.w....w.',
      '.b....b.',
    ],
    tired: [
      '........',
      '..hhhh..',
      '.hhhhhh.',
      '.hsssshh',
      '.s-ss-s.',
      '.ssmsss.',
      '.cccccc.',
      'sccccccs',
      's.cccc.s',
      '..pppp..',
      '..p..p..',
      '..k..k..',
    ],
  };

  const ICONS = {
    wafer: { pal: { o: '#6b7689', g: '#c7d0dc', l: '#eef6ff', d: '#9aa6b8' }, rows: [
      '...oooooo...', '..oggggggo..', '.oglgdgdggo.', 'oggdgdgdgdgo', 'ogdgdgdgdglo', 'oggdgdgdgdgo',
      'ogdgdgdgdgdo', 'oggdgdgdgdgo', '.ogdgdgdgdo.', '..oggggggo..', '...oo..oo...', '............'] },
    chip: { pal: { o: '#2a2238', b: '#3d3a58', p: '#c7d0dc', l: '#7ee0a1' }, rows: [
      '..p.p.p.p...', '.oooooooooo.', 'pobbbbbbbbop', '.obllbbbbbo.', 'pobllbbbbbop', '.obbbbbbbbo.',
      'pobbbbbbbbop', '.obbbbbbbbo.', 'pobbbbbbbbop', '.oooooooooo.', '..p.p.p.p...', '............'] },
    coin: { pal: { o: '#b7791f', y: '#ffd166', l: '#fff1b8' }, rows: [
      '...oooooo...', '..oyyyyyyo..', '.oyllyyyyyo.', 'oyly.oo.yyyo', 'oyy.o..o.yyo', 'oyyyy.o.yyyo',
      'oyyy.o..yyyo', 'oyy.oooo.yyo', '.oyyyyyyyyo.', '..oyyyyyyo..', '...oooooo...', '............'] },
    person: { pal: { h: '#3b2a20', s: '#ffd9b8', c: '#5b8def', e: '#2a2238' }, rows: [
      '....hhhh....', '...hhhhhh...', '...hsssshh..', '...sesses...', '...ssssss...', '....ssss....',
      '..cccccccc..', '.cccccccccc.', '.cccccccccc.', '.cccccccccc.', '............', '............'] },
    flask: { pal: { o: '#2a2238', g: '#cfe1f2', t: '#4fd1c5', l: '#eef6ff' }, rows: [
      '....oooo....', '....oggo....', '....oggo....', '....oggo....', '...oggggo...', '..oggggggo..',
      '.oglgggggo..', '.otttttttto.', 'ottttlttttto', 'otttttttttto', '.oooooooooo.', '............'] },
    factory: { pal: { o: '#2a2238', w: '#e9e4d8', r: '#ff8a65', g: '#a9d8ff', s: '#9aa6b8' }, rows: [
      '.ss.........', '.ss.........', '.ss..o...o..', '.sso.oo.ooo.', 'ooowwwowwwwo', 'owwwwwwwwwwo',
      'owggwggwggwo', 'owggwggwggwo', 'owwwwwwwwwwo', 'owwwrrrwwwwo', 'owwwrrrwwwwo', 'oooooooooooo'] },
    book: { pal: { o: '#2a2238', b: '#9b7bff', p: '#eef6ff', l: '#c7d0dc' }, rows: [
      '.oooooooooo.', '.obbbbbbbbo.', '.obppppppbo.', '.obpllllpbo.', '.obppppppbo.', '.obpllllpbo.',
      '.obppppppbo.', '.obpllllpbo.', '.obppppppbo.', '.obbbbbbbbo.', '.oooooooooo.', '............'] },
    star: { pal: { o: '#b7791f', y: '#ffd166', l: '#fff1b8' }, rows: [
      '.....oo.....', '....oyyo....', '....oyyo....', 'oooooylooooo', 'oyyyyyllyyyo', '.oyyyyyyyyo.',
      '..oyyyyyyo..', '..oyyooyyo..', '.oyyo..oyyo.', '.oyo....oyo.', '.oo......oo.', '............'] },
    gear: { pal: { o: '#2a2238', g: '#9aa6b8', l: '#c7d0dc' }, rows: [
      '.....oo.....', '..oo.gg.oo..', '..oggllggo..', '...ogllgo...', '.ogglooggo..', 'oggllo.oggo.',
      'oggllo.oggo.', '.ogglooggo..', '...oggggo...', '..oggggggo..', '..oo.gg.oo..', '.....oo.....'] },
  };

  const cache = new Map();

  function canvasOf(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function paint(rows, pal) {
    const c = canvasOf(rows[0].length, rows.length);
    const g = c.getContext('2d');
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const col = pal[row[x]];
        if (col) {
          g.fillStyle = col;
          g.fillRect(x, y, 1, 1);
        }
      }
    });
    return c;
  }

  function person(look, pose) {
    const key = `${look.hair}-${look.skin}-${look.shirt}-${pose}`;
    if (!cache.has(key)) {
      const pal = {
        k: C.ink, s: SKIN[look.skin % SKIN.length], h: HAIR[look.hair % HAIR.length],
        c: SHIRT[look.shirt % SHIRT.length], p: '#4a4a68', e: C.ink, m: '#d0606a',
        w: C.white, v: '#6fb8ff', b: '#8fb7ff', '-': C.ink,
      };
      cache.set(key, paint(PERSON[pose], pal));
    }
    return cache.get(key);
  }

  function icon(name, scale = 3) {
    const key = `icon-${name}-${scale}`;
    if (!cache.has(key)) {
      const def = ICONS[name];
      const small = paint(def.rows, def.pal);
      const big = canvasOf(small.width * scale, small.height * scale);
      const g = big.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(small, 0, 0, big.width, big.height);
      cache.set(key, big.toDataURL());
    }
    return cache.get(key);
  }

  const rect = (g, x, y, w, h, col) => {
    g.fillStyle = col;
    g.fillRect(Math.round(x), Math.round(y), w, h);
  };

  // Machines are 16 px wide and 20 px tall, standing on the floor at (x, y bottom).
  function machine(g, kind, x, y, t, busy) {
    const blink = busy && Math.floor(t * 4) % 2 === 0;
    const top = y - 20;
    const lamp = (lx, ly, on) => rect(g, lx, ly, 1, 1, on ? C.green : C.steelDark);
    switch (kind) {
      case 'litho': {
        rect(g, x, top + 2, 16, 18, C.steelLight);
        rect(g, x, top + 2, 16, 1, C.white);
        rect(g, x + 1, top + 4, 6, 7, C.night);
        rect(g, x + 2, top + 5, 4, 5, busy ? (blink ? '#b49bff' : C.purple) : C.screen);
        rect(g, x + 9, top + 4, 6, 2, C.yellow);
        rect(g, x + 9, top + 7, 6, 1, C.steelDark);
        rect(g, x + 9, top + 9, 6, 1, C.steelDark);
        rect(g, x + 1, top + 13, 14, 6, C.steel);
        rect(g, x + 2, top + 14, 3, 1, C.steelDark);
        lamp(x + 13, top + 14, blink);
        rect(g, x + 6, top, 4, 2, C.steel);
        break;
      }
      case 'line': {
        rect(g, x, top + 4, 16, 16, C.steel);
        rect(g, x, top + 4, 16, 1, C.steelLight);
        rect(g, x + 1, top + 6, 6, 6, C.night);
        rect(g, x + 2, top + 7, 4, 4, busy ? (blink ? C.amber : '#ff8a3d') : '#3a4560');
        rect(g, x + 9, top + 6, 6, 3, C.steelLight);
        rect(g, x + 9, top + 10, 2, 2, C.teal);
        rect(g, x + 12, top + 10, 2, 2, C.teal);
        rect(g, x + 1, top + 14, 14, 5, C.steelDark);
        lamp(x + 14, top + 15, blink);
        break;
      }
      case 'inspect': {
        rect(g, x + 1, top + 6, 14, 14, C.white);
        rect(g, x + 1, top + 6, 14, 1, C.steelLight);
        rect(g, x + 6, top + 1, 4, 7, C.steelDark);
        rect(g, x + 7, top + 8, 2, 3, C.ink);
        rect(g, x + 3, top + 12, 10, 2, C.glass);
        rect(g, x + 4, top + 12, busy ? ((t * 8) % 8) : 0, 1, C.green);
        rect(g, x + 2, top + 16, 12, 3, C.cleanDark);
        lamp(x + 13, top + 17, blink);
        break;
      }
      case 'server': {
        rect(g, x + 2, top + 1, 12, 19, '#2f3550');
        for (let i = 0; i < 5; i++) {
          rect(g, x + 3, top + 3 + i * 3, 10, 2, '#40476a');
          rect(g, x + 4 + ((i * 3 + Math.floor(t * 6)) % 7), top + 3 + i * 3, 1, 1, busy ? C.green : C.steelDark);
          rect(g, x + 11, top + 4 + i * 3, 1, 1, C.teal);
        }
        break;
      }
      case 'lounge': {
        rect(g, x, top + 12, 16, 6, C.red);
        rect(g, x, top + 10, 3, 8, '#d9534f');
        rect(g, x + 13, top + 10, 3, 8, '#d9534f');
        rect(g, x + 1, top + 18, 2, 2, C.deskDark);
        rect(g, x + 13, top + 18, 2, 2, C.deskDark);
        rect(g, x + 6, top + 4, 4, 5, C.white);
        rect(g, x + 10, top + 5, 1, 2, C.white);
        const steam = Math.floor(t * 3) % 3;
        rect(g, x + 7 + (steam === 1 ? 1 : 0), top + 1 + steam, 1, 1, C.cleanDark);
        break;
      }
      case 'etch': {
        rect(g, x + 1, top + 5, 14, 15, C.steelLight);
        rect(g, x + 3, top + 2, 10, 4, C.steel);
        rect(g, x + 4, top + 7, 8, 7, C.night);
        const glow = busy ? (blink ? '#ff7ad9' : '#c04ad9') : '#3a2f50';
        rect(g, x + 5, top + 8, 6, 5, glow);
        rect(g, x + 2, top + 16, 12, 3, C.steel);
        lamp(x + 13, top + 17, blink);
        break;
      }
      default:
        rect(g, x, top + 4, 16, 16, C.steel);
    }
  }

  function desk(g, x, y, t, busy) {
    rect(g, x, y - 6, 14, 2, C.desk);
    rect(g, x + 1, y - 4, 2, 4, C.deskDark);
    rect(g, x + 11, y - 4, 2, 4, C.deskDark);
    rect(g, x + 4, y - 13, 8, 6, C.ink);
    rect(g, x + 5, y - 12, 6, 4, busy ? C.screen : '#2c3140');
    if (busy) {
      const n = Math.floor(t * 5) % 4;
      for (let i = 0; i <= n; i++) rect(g, x + 5 + i, y - 11 + (i % 2), 1, 1, C.green);
    }
    rect(g, x + 7, y - 7, 2, 1, C.ink);
  }

  function foup(g, x, y, col) {
    rect(g, x, y, 5, 4, col || C.amber);
    rect(g, x, y, 5, 1, C.white);
    rect(g, x + 1, y + 2, 3, 1, C.ink);
    rect(g, x + 2, y - 2, 1, 2, C.steelDark);
  }

  function truck(g, x, y) {
    rect(g, x, y - 9, 14, 7, C.white);
    rect(g, x + 1, y - 8, 12, 1, C.cleanDark);
    rect(g, x + 2, y - 6, 4, 2, C.blue);
    rect(g, x + 14, y - 7, 6, 5, C.blue);
    rect(g, x + 16, y - 6, 3, 2, C.glass);
    rect(g, x, y - 2, 20, 1, C.ink);
    rect(g, x + 3, y - 2, 3, 3, C.ink);
    rect(g, x + 15, y - 2, 3, 3, C.ink);
  }

  root.FabSprites = { C, person, icon, machine, desk, foup, truck, rect, ICONS: Object.keys(ICONS) };
})(window);
