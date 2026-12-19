import { box, glow, sprite, stroke } from './pixels.js';

const ink = '#080a22', teal = '#3cfff5', rose = '#ff427e';
const signs = [
  ['...#...', '#######', '.#..#..', '.#.####', '##.#..#', '.##.##.', '.#..#..', '.#.#.##'],
  ['#######', '...#...', '#######', '#..#..#', '#.##.##', '#..#..#', '#.##.##', '#..#.##'],
  ['.#####.', '...#...', '#######', '#.###.#', '.......', '.#####.', '.#####.', '...####'],
  ['...#...', '#######', '...#...', '.#####.', '.#.#.#.', '.#####.', '..###..', '##.#.##'],
];

function board(c, x, y, color, top, bottom) {
  const light = color === teal ? '#bfffff' : '#ffe1df';
  box(c, ink, x - 2, y - 2, 15, 31);
  box(c, color, x, y, 11, 27);
  box(c, '#1a0d39', x + 1, y + 1, 9, 25);
  box(c, light, x, y + 2, 1, 14);
  box(c, light, x + 4, y, 6);
  for (const [i, glyph] of [top, bottom].entries()) {
    sprite(c, { '#': color }, x + 2, y + 4 + i * 11, signs[glyph]);
  }
  glow(c, color + '48', x + 5, y + 12, 24);
}

function lantern(c, x, y) {
  box(c, ink, x, y - 13, 1, 16);
  glow(c, '#ff205695', x, y + 5, 14);
  sprite(c, { _: ink, x: '#d01c57', o: '#ff573d', i: '#ffb34e', I: '#fff7a7' }, x - 3, y, [
    '._____.',
    '.xooox.',
    'xoiiiox',
    'xoIIiix',
    'xooiiox',
    'xoIIiix',
    'xooiiox',
    'xoiiiox',
    '.xooox.',
    '._____.',
    '...x...',
    '..xox..',
  ]);
}

function shrine(c, x, y, tiers) {
  box(c, ink, x, y - 18, 1, 23);
  for (let i = 0; i < 3; i++) box(c, rose, x - 1, y - 11 + i * 3, 3);
  for (let i = 0; i < tiers; i++) {
    const w = 14 + i * 4, h = y + i * 11;
    box(c, ink, x - w + 6, h, w * 2 - 11, 15);
    for (let k = 9 - w; k < w - 8; k += 3) box(c, '#f4774b', x + k, h + 3, 2, 4);
    for (const d of [-1, 1]) {
      stroke(c, ink, 4, x, h - 6, x + (w - 8) * d, h, x + (w - 2) * d, h - 1);
      stroke(c, d === 1 ? '#ed376f' : '#9260dc', 1, x, h - 8, x + (w - 8) * d, h - 2,
        x + (w - 3) * d, h - 3, x + w * d, h - 5);
    }
    box(c, '#98234e', x - w + 5, h + 2, w * 2 - 9);
  }
}

function gate(c, lift) {
  c.save();
  c.translate(0, -lift);
  for (const x of [93, 147]) {
    box(c, '#430f34', x - 3, -79, 7, 58 + lift);
    box(c, '#aa204f', x - 2, -73, 3, 52 + lift);
    box(c, rose, x - 3, -72, 1, 32 + lift);
    box(c, ink, x - 4, -38, 9, 17);
    box(c, '#ff885d', x - 4, -38, 9);
  }
  box(c, '#751949', 79, -68, 83, 4);
  box(c, '#ec4464', 79, -68, 83);
  box(c, '#a62150', 84, -80, 73, 5);
  box(c, '#ff577a', 84, -77, 73);
  box(c, '#560d34', 118, -78, 5, 13);
  stroke(c, ink, 5, 77, -83, 93, -80, 147, -80, 163, -83);
  stroke(c, '#ff6990', 1, 74, -86, 92, -83, 148, -83, 166, -86);
  stroke(c, '#ffbe8d', 1, 85, -84, 96, -83, 119, -83);
  for (const x of [100, 140]) lantern(c, x, -60);
  c.restore();
}

// The skyline is seeded so a change of pose never shuffles windows or reflections.
export function city(c, width, height, sky) {
  let seed = 171;
  const rand = max => Math.floor((seed = seed * 16807 % 2147483647) / 2147483647 * max);
  const left = Math.floor(120 - width / 2), right = left + width;
  box(c, '#08091c', left, -height, width, height * 2);
  const night = c.createLinearGradient(0, -sky - 28, 0, -33);
  night.addColorStop(0, '#08091c');
  night.addColorStop(0.26, '#1c1751');
  night.addColorStop(0.58, '#57368b');
  night.addColorStop(0.84, '#f4509c');
  night.addColorStop(1, '#ff9376');
  box(c, night, left, -sky - 28, width, sky + 16);
  const moonY = -Math.round(84 + (sky - 105) * 0.55);
  const radius = Math.min(38, Math.round(sky * 0.195));
  for (let i = 0; i < 150; i++) box(c, i % 4 ? '#9786e0' : '#fffcc9', left + rand(width), -38 - rand(sky));
  glow(c, '#fc83e398', 120, moonY, radius * 2.1);
  for (let i = -radius; i <= radius; i++) {
    const half = Math.round(Math.sqrt(radius ** 2 - i ** 2));
    const color = i < -3 ? '#fff2d7' : i < 7 ? '#ffcfbc' : i < 16 ? '#ffa5ae' : '#ff88a1';
    box(c, color, 120 - half, moonY + i, 2 * half + 1);
    if (rand(4) === 0) box(c, '#ff96ae61', 120 - half + rand(4), moonY + i, rand(half));
  }
  for (let i = 0; i < 34; i++) {
    const y = moonY + rand(radius + 13) - 9;
    box(c, i % 3 ? '#a94d9c83' : '#ffb8bd96', 54 + rand(106), y, 8 + rand(42));
  }
  for (let layer = 0; layer < 3; layer++) {
    for (let x = left - 12; x < right;) {
      const w = 6 + rand(8 + 4 * layer);
      const dist = Math.min(1, Math.abs(x + w / 2 - 120) / 95);
      const h = Math.round(19 + (sky - 45) * (0.18 + rand(65) / 100) * dist);
      const y = -30 - h + layer * 7;
      const side = x > 120;
      const accent = (rand(4) === 0) !== side ? rose : teal;
      const fill = ['#533682', '#2b2060', '#16153c'][layer];
      box(c, fill, x, y, w, h);
      box(c, fill, x + 2, y - 4, w - 4, 4);
      box(c, fill, x + 3, y - 13, 1, 12);
      box(c, rose, x + 3, y - 14);
      box(c, '#090e303d', x, y, 3, h);
      if (layer && w > 8) {
        box(c, accent, x + 1, y, w - 2);
        box(c, accent, x + (side ? 1 : w - 2), y, 1, rand(Math.floor(h / 2)));
      }
      for (let j = 2; j < h; j += 3) {
        for (let k = 2; k < w - 1; k += 3) {
          if (rand(3)) box(c, rand(8) ? (side ? '#c044a4' : '#326ab1') : accent, x + k, y + j, 1 + rand(2));
        }
      }
      x += w + rand(3);
    }
  }
  for (const d of [1, -1]) {
    c.save();
    if (d === -1) { c.translate(240, 0); c.scale(-1, 1); }
    const base = -Math.round(sky * (d === 1 ? 0.84 : 0.92));
    const light = d === 1 ? teal : rose;
    for (const [x, offset, w] of [[39, 15, 11], [53, 1, 9], [63, 43, 10], [77, 61, 5]]) {
      const y = base + offset;
      box(c, '#281c53', x, y, w, -y - 40);
      box(c, '#281c53', x + 2, y - 8, w - 4, 8);
      box(c, '#322969', x + 3, y - 19, 1, 18);
      box(c, light, x + 3, y - 20);
      box(c, '#ad72f3', x + w - 2, y - 1, 1, 33);
      for (let j = y + 2; j < -73; j += 4) box(c, rand(3) ? '#6859c5' : light, x, j, w - 3);
    }
    box(c, '#0c0e28', -5, base, 34, -base);
    box(c, '#171439', 29, base + 9, 12, -base);
    for (let i = 0; i < 9; i++) {
      box(c, '#2b2962', i * 5, base + 7, 1, -base);
      box(c, light, i * 5, base + 5 + rand(17), 1, rand(32));
    }
    box(c, ink, 5, base - 21, 3, 25);
    box(c, light, 6, base - 23, 1, 2);
    for (let j = base + 8; j < -36; j += 12) {
      box(c, ink, 0, j, 40, 5);
      box(c, d === 1 ? '#1276a8' : '#ab286d', 0, j, 30);
      box(c, light, 30, j, 5);
    }
    const cable = Math.round(-sky * 0.72);
    stroke(c, ink, 1, left, cable - 9, 22, cable + 9, 55, cable + 16, 86, cable + 15, 95, cable + 13);
    stroke(c, ink, 1, -1, cable - 4, 17, cable + 11, 46, cable + 19, 73, cable + 18);
    c.restore();
  }
  board(c, 14, -Math.round(sky * 0.81), teal, 0, 1);
  board(c, 214, -Math.round(sky * 0.85), rose, 2, 3);
  shrine(c, 57, -Math.round(68 + sky * 0.2), 4);
  shrine(c, 185, -Math.round(65 + sky * 0.26), 5);
  gate(c, Math.min(30, Math.round((sky - 135) / 2.6)));
  box(c, '#09082957', left, -80, width, 60);
  for (let x = left - 16; x < right; x += 27) {
    const y = -29 - rand(9);
    box(c, '#24112d', x, y, 27, 26);
    for (let j = 0; j < 6; j++) box(c, rand(2) ? '#f15651' : '#931947', x + 2 + 4 * j, y + 2, 2, 7);
    stroke(c, ink, 4, x - 3, y - 2, x + 9, y - 9, x + 21, y - 6, x + 29, y - 2);
    stroke(c, '#2d6092', 1, x - 3, y - 5, x + 9, y - 11, x + 21, y - 8, x + 29, y - 5);
  }
  for (const x of [6, 78, 162, 234]) lantern(c, x, -44);
  // Wet ceramic tiles, with staggered joints and broken neon reflections.
  for (let row = 0; row < 7; row++) {
    const y = -19 + row * 6;
    box(c, row % 2 ? '#171937' : '#16152f', left, y, width, 6);
    for (let x = left - 20 + (row % 2) * 9; x < right; x += 18) {
      const light = x < 111 ? '#267a9f' : '#a3326e';
      box(c, ink, x, y, 18);
      box(c, '#34325b', x, y + 1, 13);
      box(c, ink, x + 12, y, 3, 5);
      box(c, light, x + 10, y + 1, 2, 4);
      box(c, light, x + 4, y + 1, rand(7));
      if (rand(2)) box(c, x < 115 ? teal : rose, x + rand(10), y + 2, 1 + rand(6));
    }
  }
  for (let i = 0; i < 170; i++) {
    const x = left + rand(width);
    box(c, x < 108 ? '#32c9ff88' : x > 133 ? '#fe3e7388' : '#ffb79991', x, -16 + rand(32), 1 + rand(12));
  }
  for (let i = 0; i < 12; i++) box(c, `rgba(8,9,28,${i / 11})`, left, 1 + i * 2, width, 2);
}
