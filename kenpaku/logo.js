import { box, sprite, stroke } from './pixels.js';

// Custom 32-pixel kanji, slanted row by row when composited.
function kanji(c) {
  const white = '#fff';
  const bar = (x, y, w, h) => box(c, white, x, y, w, h);
  const slash = (size, ...points) => stroke(c, white, size, ...points);
  // 斬
  bar(7, 0, 4, 32);
  bar(1, 3, 16, 3);
  bar(2, 8, 14, 3);
  bar(2, 11, 3, 10);
  bar(13, 11, 3, 10);
  bar(5, 13, 8, 2);
  bar(2, 17, 14, 3);
  bar(0, 22, 17, 3);
  slash(4, 30, 2, 20, 5, 20, 20, 18, 26, 15, 30);
  bar(20, 11, 14, 4);
  bar(26, 14, 4, 18);
  // 響
  c.translate(39, 0);
  slash(2, 6, 1, 2, 6, 5, 8);
  slash(2, 9, 5, 3, 11);
  slash(2, 8, 10, 2, 15);
  bar(3, 10, 5, 2);
  bar(15, 0, 3, 2);
  bar(11, 2, 10, 2);
  bar(11, 3, 3, 12);
  bar(18, 4, 3, 6);
  bar(13, 5, 6, 2);
  bar(13, 8, 6, 2);
  slash(2, 10, 15, 16, 12);
  slash(2, 17, 11, 21, 14);
  bar(23, 1, 3, 15);
  bar(25, 1, 7, 3);
  slash(3, 30, 4, 28, 7, 31, 10, 30, 13, 28, 13);
  bar(15, 15, 4, 3);
  bar(4, 17, 26, 2);
  bar(9, 19, 4, 2);
  bar(21, 19, 4, 2);
  bar(1, 21, 32, 2);
  bar(6, 24, 22, 2);
  bar(6, 26, 4, 6);
  bar(24, 26, 4, 6);
  bar(9, 27, 16, 2);
  bar(8, 30, 19, 2);
}

const word = [
  ['#######','....###','...###.','..###..','.###...','###....','#######'],
  ['.#####.','##...##','##...##','#######','##...##','##...##','##...##'],
  ['##...##','###..##','####.##','##.####','##..###','##...##','##...##'],
  ['##...##','##..##.','##.##..','####...','##.##..','##..##.','##...##'],
  ['##...##','##...##','.##.##.','..###..','..###..','..###..','..###..'],
  ['.#####.','##...##','##...##','##...##','##...##','##...##','.#####.'],
];

export function logo(canvas) {
  const c = canvas.getContext('2d');
  const glyph = document.createElement('canvas');
  glyph.width = 73;
  glyph.height = 32;
  const g = glyph.getContext('2d');
  kanji(g);
  g.resetTransform();
  g.globalCompositeOperation = 'source-in';
  for (const [x, y, color] of [[0, 4, '#170b40'], [-2, 2, '#0075d6'], [2, 1, '#cf124c'], [0, 1, '#160d40'], [0, 0, '#fff']]) {
    const fill = g.createLinearGradient(0, 0, 0, 32);
    if (y) {
      fill.addColorStop(0, color);
    } else {
      fill.addColorStop(0, '#fff');
      fill.addColorStop(0.48, '#e9faff');
      fill.addColorStop(0.49, '#71a4ed');
      fill.addColorStop(0.62, '#c6eeff');
      fill.addColorStop(1, '#fff');
    }
    box(g, fill, 0, 0, 73, 32);
    for (let i = 0; i < glyph.height; i++) {
      const step = Math.floor((32 - i) / 6);
      c.drawImage(glyph, 0, i, 73, 1, 22 + x + step, y + i, 73, 1);
    }
  }
  for (const [x, y, w] of [[9, 5, 18], [18, 7, 3], [1, 24, 26], [7, 27, 8], [14, 12, 5], [10, 32, 20]]) {
    box(c, '#30f6ff', x, y, w);
    box(c, '#ff3982', 120 - x - w, 33 - y, w);
  }
  for (const [i, rows] of word.entries()) sprite(c, { '#': '#ff649f' }, 29 + i * 11, 40, rows);
  box(c, '#ff3982', 9, 43, 16);
  box(c, '#ff3982', 95, 43, 16);
  for (const x of [5, 113]) box(c, '#fff', x, 42, 2, 3);
}
