// Original pixel art for ほりほりスイーパー, drawn at runtime (no image files).
(function (root) {
  'use strict';

  const SIZE = 16;
  const PALETTE = {
    k: '#2b2540', w: '#ffffff', e: '#ddd8ff',
    h: '#b6ef8e', g: '#86d46b', G: '#5fb65a', d: '#3f8a4f', D: '#2f6b44',
    o: '#f6e2b8', O: '#e2c48d', p: '#d2ad76',
    r: '#ff5d73', R: '#c93a5a', x: '#ff8a80', X: '#e2525f',
    n: '#4a4472', l: '#8a83c4', c: '#ff9bb5',
    y: '#ffd84d', Y: '#e0a82e', f: '#ff8f3d',
    m: '#b47a52', M: '#8c5a3e', u: '#f4d3a8', P: '#ff7fa0',
    b: '#8a5a37', s: '#dfe5f2', S: '#98a2bd',
    1: '#3d7bff', 2: '#2b9a4b', 3: '#e8434f', 4: '#6a4fd8',
    5: '#b5462a', 6: '#16939f', 7: '#2b2540', 8: '#7d7890',
  };

  const GRASS = [
    'hhhhhhhhhhhhhhhd',
    'hggggggggggggggd',
    'hggggggggggGgGgd',
    'hggGgGggggggGggd',
    'hgggGggggggggggd',
    'hggggggggggggggd',
    'hggggggggggggggd',
    'hggggggggGgGgggd',
    'hgggggggggGggggd',
    'hggggggggggggggd',
    'hgGgGggggggggggd',
    'hggGgggggggggggd',
    'hggggggggggGgGgd',
    'hgggggggggggGggd',
    'hdddddddddddddDd',
    'dDDDDDDDDDDDDDDD',
  ];

  const GRASS_PRESSED = [
    'dddddddddddddddd',
    'dGGGGGGGGGGGGGGG',
    'dGgggggggggggggg',
    'dGgggggggggggggg',
    'dGggggggggGgGggg',
    'dGgggggggggGgggg',
    'dGgggggggggggggg',
    'dGggGgGggggggggg',
    'dGgggGgggggggggg',
    'dGgggggggggggggg',
    'dGgggggggggGgGgg',
    'dGggggggggggGggg',
    'dGgggggggggggggg',
    'dGgggggggggggggg',
    'dGgggggggggggggg',
    'dGgggggggggggggg',
  ];

  const SOIL = [
    'OOOOOOOOOOOOOOOO',
    'Ooooooooooooooop',
    'Oooooooooooooooo',
    'Ooopoooooooooooo',
    'Oooooooooooooooo',
    'Oooooooooooooooo',
    'Oooooooooooooooo',
    'Oooooooooooooooo',
    'Oooooooooooooooo',
    'Oooooooooooooooo',
    'Oooooooooooooooo',
    'Oooooooooooooooo',
    'Ooooooooooooopoo',
    'Oooooooooooooooo',
    'Oooooooooooooooo',
    'Oooooooooooooooo',
  ];

  const BOOM_BG = [
    'XXXXXXXXXXXXXXXX',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
    'Xxxxxxxxxxxxxxxx',
  ];

  const FLAG = [
    '................',
    '................',
    '.....kkkk.......',
    '.....kbwrkk.....',
    '.....kbrrrrkk...',
    '.....kbrrrrrrk..',
    '.....kbrrrrRRk..',
    '.....kbrRRkk....',
    '.....kbkkk......',
    '.....kbk........',
    '.....kbk........',
    '.....kbk........',
    '....kkbkk.......',
    '...kkkkkkk......',
    '................',
    '................',
  ];

  // ねぼすけボム: a sleepy bomb with a tiny lit fuse.
  const BOMB = [
    '............y...',
    '...........yfy..',
    '............y...',
    '...........b....',
    '..........b.....',
    '.....kkkkkk.....',
    '...kknnnnnnkk...',
    '..knlnnnnnnnnk..',
    '..knlnnnnnnnnk..',
    '.knnnnnnnnnnnnk.',
    '.knneennnneennk.',
    '.kncnnnnnnnncnk.',
    '.knnnnnnennnnnk.',
    '..knnnnnnnnnnk..',
    '...kknnnnnnkk...',
    '.....kkkkkk.....',
  ];

  const BOMB_AWAKE = [
    '..........y.y.y.',
    '...........yfy..',
    '..........yfwfy.',
    '...........yfy..',
    '..........b.y.y.',
    '.....kkkkkk.....',
    '...kknnnnnnkk...',
    '..knlnnnnnnnnk..',
    '..knlwwnnnnwwk..',
    '.knnwkwnnnwkwnk.',
    '.knnwwwnnnwwwnk.',
    '.kncnnnnnnnncnk.',
    '.knnnnnrrnnnnnk.',
    '..knnnnrrnnnnk..',
    '...kknnnnnnkk...',
    '.....kkkkkk.....',
  ];

  const SHOVEL = [
    '....kkkkkkkk....',
    '....kbbbbbbk....',
    '....kbkkkkbk....',
    '....kkkbbkkk....',
    '......kbbk......',
    '......kbbk......',
    '......kbbk......',
    '....kkkSSkkk....',
    '...kssssssssk...',
    '...kswssssssk...',
    '...kswssssssk...',
    '...kssssssssk...',
    '...kssssssssk...',
    '....kssssssk....',
    '.....kssssk.....',
    '......kkkk......',
  ];

  // もぐら with a miner's helmet; eyes and mouth are added per mood.
  const MOLE = [
    '................',
    '.....kkkkkk.....',
    '....kyywwyyk....',
    '...kyyywwyyyk...',
    '..kyyyyyyyyyyk..',
    '..kYYYYYYYYYYk..',
    '.kmmmmmmmmmmmmk.',
    '.kmmmmmmmmmmmmk.',
    '.kmmmmmmmmmmmmk.',
    '.kmcmmuuuummcmk.',
    '.kmmmuuPPuummmk.',
    '.kmmmuuuuuummmk.',
    '..kmmmuuuummmk..',
    '...kkmmmmmmkk...',
    '..kMMk.kkkk.kMMk',
    '..kkk......kkk..',
  ];

  const MOODS = {
    idle: { k: [[4, 7], [4, 8], [11, 7], [11, 8], [7, 11], [8, 11]] },
    press: { k: [[3, 7], [4, 7], [3, 8], [4, 8], [11, 7], [12, 7], [11, 8], [12, 8], [7, 11], [8, 11], [7, 12], [8, 12]] },
    win: {
      k: [[3, 8], [4, 7], [5, 8], [10, 8], [11, 7], [12, 8], [6, 11], [7, 12], [8, 12], [9, 11]],
      y: [[1, 1], [14, 1], [0, 2], [2, 2], [13, 2], [15, 2], [1, 3], [14, 3]],
    },
    lose: { k: [[3, 7], [5, 7], [4, 8], [3, 9], [5, 9], [10, 7], [12, 7], [11, 8], [10, 9], [12, 9], [6, 12], [7, 11], [8, 12], [9, 11]] },
  };

  // 6x8 chunky digits, drawn with a 1px soil-coloured shadow.
  const DIGITS = {
    1: ['..11..', '.111..', '1111..', '..11..', '..11..', '..11..', '..11..', '111111'],
    2: ['.1111.', '11..11', '....11', '...11.', '..11..', '.11...', '11....', '111111'],
    3: ['.1111.', '11..11', '....11', '..111.', '....11', '....11', '11..11', '.1111.'],
    4: ['...11.', '..111.', '.1111.', '11.11.', '11.11.', '111111', '...11.', '...11.'],
    5: ['111111', '11....', '11111.', '....11', '....11', '....11', '11..11', '.1111.'],
    6: ['.1111.', '11....', '11....', '11111.', '11..11', '11..11', '11..11', '.1111.'],
    7: ['111111', '....11', '....11', '...11.', '..11..', '..11..', '..11..', '..11..'],
    8: ['.1111.', '11..11', '11..11', '.1111.', '11..11', '11..11', '11..11', '.1111.'],
  };

  function blank() {
    return Array.from({ length: SIZE }, () => '.'.repeat(SIZE));
  }

  function plot(rows, points, char) {
    const grid = rows.map((row) => row.split(''));
    for (const [x, y] of points) if (grid[y] && x >= 0 && x < SIZE) grid[y][x] = char;
    return grid.map((row) => row.join(''));
  }

  function digit(n) {
    const glyph = DIGITS[n];
    const shadow = [];
    const face = [];
    glyph.forEach((line, y) => {
      for (let x = 0; x < line.length; x++) {
        if (line[x] !== '1') continue;
        face.push([x + 5, y + 4]);
        shadow.push([x + 5, y + 5]);
      }
    });
    return plot(plot(blank(), shadow, 'p'), face, String(n));
  }

  function cross() {
    const points = [];
    for (let i = 2; i <= 13; i++) points.push([i, i], [i + 1, i], [15 - i, i], [14 - i, i]);
    return plot(blank(), points, 'R');
  }

  function clockIcon() {
    const points = { k: [], w: [] };
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const dist = Math.hypot(x - 7.5, y - 8.5);
        if (dist <= 5.6) points.w.push([x, y]);
        else if (dist <= 6.8) points.k.push([x, y]);
      }
    }
    let rows = plot(blank(), points.k, 'k');
    rows = plot(rows, points.w, 'w');
    rows = plot(rows, [[7, 5], [7, 6], [7, 7], [7, 8], [8, 8], [9, 8], [10, 8]], 'k');
    rows = plot(rows, [[3, 1], [4, 1], [2, 2], [3, 2], [11, 1], [12, 1], [12, 2], [13, 2]], 'r');
    return rows;
  }

  function mole(mood) {
    let rows = MOLE;
    for (const [char, points] of Object.entries(MOODS[mood])) rows = plot(rows, points, char);
    return rows;
  }

  const SPEAKER = [
    '................',
    '................',
    '................',
    '.......kk.......',
    '......kwk.......',
    '.kkkkkwwk.......',
    '.kwwwwwwk.......',
    '.kwwwwwwk.......',
    '.kwwwwwwk.......',
    '.kwwwwwwk.......',
    '.kkkkkwwk.......',
    '......kwk.......',
    '.......kk.......',
    '................',
    '................',
    '................',
  ];
  const WAVES = [[10, 6], [11, 7], [11, 8], [10, 9], [11, 4], [12, 5], [13, 6], [13, 7], [13, 8], [13, 9], [12, 10], [11, 11]];
  const MUTED = [[10, 5], [11, 5], [14, 5], [15, 5], [11, 6], [12, 6], [13, 6], [14, 6], [12, 7], [13, 7],
    [12, 8], [13, 8], [11, 9], [12, 9], [13, 9], [14, 9], [10, 10], [11, 10], [14, 10], [15, 10]];

  const SPRITES = {
    hidden: [GRASS],
    pressed: [GRASS_PRESSED],
    flag: [GRASS, FLAG],
    open0: [SOIL],
    mine: [SOIL, BOMB],
    boom: [BOOM_BG, BOMB_AWAKE],
    wrong: [SOIL, FLAG, cross()],
    faceIdle: [mole('idle')],
    facePress: [mole('press')],
    faceWin: [mole('win')],
    faceLose: [mole('lose')],
    iconBomb: [BOMB],
    iconClock: [clockIcon()],
    iconShovel: [SHOVEL],
    iconFlag: [FLAG],
    soundOn: [plot(SPEAKER, WAVES, 'y')],
    soundOff: [plot(SPEAKER, MUTED, 'r')],
  };
  for (let n = 1; n <= 8; n++) SPRITES['open' + n] = [SOIL, digit(n)];

  function drawLayers(ctx, layers, ox, oy, scale) {
    for (const rows of layers) {
      for (let y = 0; y < rows.length; y++) {
        for (let x = 0; x < rows[y].length; x++) {
          const color = PALETTE[rows[y][x]];
          if (!color) continue;
          ctx.fillStyle = color;
          ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
        }
      }
    }
  }

  function draw(ctx, name, x, y, scale) {
    const layers = SPRITES[name];
    if (!layers) throw new Error(`unknown sprite: ${name}`);
    drawLayers(ctx, layers, x, y, scale || 1);
  }

  // Sprites are rendered 4x so they stay sharp even where pixelated scaling is unsupported.
  function install(target, scale) {
    const s = scale || 4;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE * s;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D が使えないため、絵を表示できません');
    const urls = {};
    for (const name of Object.keys(SPRITES)) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      draw(ctx, name, 0, 0, s);
      urls[name] = canvas.toDataURL('image/png');
      target.style.setProperty('--s-' + name, `url("${urls[name]}")`);
    }
    return urls;
  }

  root.MinesSprites = Object.freeze({ SIZE, PALETTE, SPRITES, draw, install });
})(typeof globalThis !== 'undefined' ? globalThis : this);
