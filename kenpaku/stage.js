import { beat, finale } from './score.js?v=3';
import { box, glow, sprite, stroke } from './pixels.js';
import { city } from './city.js';

const { sin, cos, round } = Math;
const ink = '#06061a', white = '#faffff', gold = '#ffbd67';
const blue = { d: '#111535', m: '#153766', a: '#2356aa', h: '#149bbe', l: '#22f9fb', w: '#ceffff' };
const red = { d: '#231332', m: '#561743', a: '#a52356', h: '#ee315e', l: '#ff6277', w: '#ffe2ac' };
const clamp = n => Math.min(1, Math.max(0, n));
const mix = (a, b, f) => a.map((x, i) => x + (b[i] - x) * f);
const ease = t => clamp(t) ** 2 * (3 - 2 * clamp(t));

// Hip x, bend, lean, two-handed grip x/y, katana angle, step. Both rigs face right locally.
const ready = [55, 0, 5, 29, -43, -0.58, 0];
const guard = [66, 4, 6, 28, -44, -1.04, 7];
const raise = [51, -2, -4, 13, -86, -2.04, -5];
const draw = [49, 8, 9, 12, -39, 0.27, -2];
const hit = [73, 7, 12, 36, -59, 0.035, 10];
const recoil = [43, 5, -7, 19, -56, -1.85, -9];
const slash = [79, 9, 14, 42, -46, 0.17, 16];
const kneel = [53, 21, 13, 24, -12, 0.13, -2];
const win = [60, -2, 1, 23, -38, 0.32, -2];

function poses(time, duel) {
  if (!duel) return [ready, [55, 1, 2, 28, -42, -0.6, 0]];
  const { next, last } = duel;
  const pair = [ready, ready];
  if (next) {
    const left = next.time - time;
    const up = ease((beat - left) / 0.32);
    const down = ease((0.15 - left) / 0.15);
    if (next.kind === '弾') {
      pair[0] = mix(ready, guard, down);
      pair[1] = mix(mix(ready, raise, up), hit, down);
    } else {
      pair[0] = mix(mix(ready, draw, up), [64, 10, 13, 25, -53, -0.91, 10], down);
      pair[1] = mix(ready, [58, 10, 10, 31, -36, 0.3, 4], up);
    }
  }
  if (last?.note) {
    const age = time - last.time;
    const missed = last.mark === 'miss';
    const cut = last.note.kind === '斬';
    const impact = missed ? [recoil, slash] : cut ? [slash, recoil] : [guard, hit];
    const recover = Math.max(ease((age - 0.14) / 0.28), next ? ease((0.23 - next.time + time) / 0.2) : 0);
    if (!missed && !cut) impact[1] = mix(hit, recoil, ease((age - 0.056) / 0.13));
    for (let i = 0; i < 2; i++) pair[i] = mix(impact[i], pair[i], recover);
  }
  if (time > finale + 0.28) {
    const k = ease((time - finale - 0.28) / 0.86);
    pair[0] = mix(pair[0], duel.won ? win : kneel, k);
    pair[1] = mix(pair[1], duel.won ? kneel : win, k);
  }
  return pair;
}

const ronin = [
  '....lllll............',
  '...lmmhmm#..lllll....',
  '...lhhd##lllhaaaml...',
  '....#ddgghaaammddhl..',
  '....###gmmamddd#ddhl.',
  '....#adhmddd#####ddwl',
  '...#add#######dd##dhl',
  '...#md##llwwwwwwlllhl',
  '..#md#llhmmm######s#.',
  '..#m##mm####dd#ssttg#',
  '..###dd##st##s###wwt#',
  '...##d###tt##sggtll#.',
  '...######s#ddssgtstg#',
  '..##d###dd#ddmm#ss#..',
  '...#d##dd##d###mmh#..',
  '...####dd#dddmdd##l..',
  '...##.###ddmddd##h#..',
  '.......#dd######ll#..',
  '.......#mmmdd####....',
];
const masked = [
  '...#############....',
  '..#dd#########mm#...',
  '..#dd###dss##ddmm#..',
  '..#d#md#####ss####..',
  '..###d###dm###llww#.',
  '...#d####dd##sggs#..',
  '...#mm#dd#ddmm##hh#.',
  '...##m#dd#maahla##l.',
  '..#d#m#ddmma##amml#.',
  '..#d###dmma#dd##h#..',
  '.#md##ddmm#a#m#ag#..',
  '.#m#dd##ddm#h#hh#...',
  '.##d######dmmhm#....',
  '.##d##...######.....',
];
const coat = [
  '.............#######.......',
  '.........####lhmdddhh##....',
  '......##llhhmmm####dmwh#...',
  '....##lhammmdmmd###dmhwl#..',
  '...#lhhmdddmmmmd#dd#dmwl#..',
  '..#lhmddd#ddmmmmd#dm#lwhl#.',
  '.#lhmddddd#ddmmmd#dm#whhl#.',
  '.#lhdmmmmm##dammm##dmwhal#.',
  '#lhmmmmdmmd#dahmm###hlha#..',
  '#hhmdd##dmd#ddaham#lhhma#..',
  '#hmd#####dd##ddahahlhmml#..',
  '#hmdd##d#dm##ddmmllammh#...',
  '#ammmmmd##dd##dmhlaamhh#...',
  '.#aaammd##mdd#dhlamdaml#...',
  '..#amdd##dmddhlhamddmh#....',
  '...#md##dddamhamddmmml#....',
  '...#dd#ddahhmd#ddamml#.....',
  '...#md#ahhmmdd#dammmh#.....',
  '..#ddhammmdd##dmmammh#.....',
  '..#dammmdd###dmmaammd#.....',
  '..#mmmd#####dddmammmh#.....',
  '.#ddd####d##ddmmammhl#.....',
  '.###############mmmml#.....',
];
const sleeve = [
  '.....#######......',
  '...##lhhhaaa##....',
  '..#llhhhaammmd#...',
  '.#lhhaaammmddml#..',
  '.#hhaammmmmddmah#.',
  '#lhammddddd#dmhl#.',
  '#hamdddhwwhddmml#.',
  '#amdddlhdhllddmh#.',
  '#amdddlhddlhdmml#.',
  '#ammddhlwwhddmmh#.',
  '.#amdddmdddmmah#..',
  '.#maammddmmahh#...',
  '..#maahhhhhml#....',
  '..#dmmmmmdml#.....',
  '...##ddmmlh#......',
  '.....#######......',
];

function hat(c) {
  for (let i = 0; i < 14; i++) {
    const w = round(i * 1.68) + 2;
    const y = i - 22;
    box(c, ink, -w - 1, y, w * 2 + 3);
    box(c, '#6c213d', -w, y, w * 2 + 1);
    box(c, '#be4850', -round(w * 0.53), y, round(w * 1.53));
    box(c, '#f27b49', round(w * 0.36), y, round(w * 0.66));
    box(c, '#ff5488', -w, y, 2);
    box(c, '#ffe199', w - 1, y, 2);
    for (let j = -4; j <= 4; j++) box(c, '#59183b', w * j / 5, y);
  }
  box(c, ink, -24, -8, 49, 3);
  box(c, '#ff496f', -23, -8, 46);
  box(c, '#ffdc8f', -5, -8, 28);
  box(c, '#e32c62', -17, -6, 27);
  box(c, ink, -4, -23, 9, 3);
  box(c, '#ffbeb1', -3, -23, 7);
  stroke(c, '#ffa851', 1, -11, -6, -7, 5, 0, 10, 7, 4, 11, -5);
}

function cloth(c, p, x, y, t, length, broad) {
  let previous = y;
  for (let i = 0; i < length; i++) {
    const v = i / length;
    const offset = (3 + sin(t * 7) * 2) * sin(i * 0.16 - t * 5) * v;
    const top = round(y + offset + (broad ? 12 : -10) * v);
    const w = Math.max(1, round((broad ? 19 : 6) * (1 - v ** 2)));
    box(c, ink, x - i, top - 1, 1, w + 2);
    box(c, p.m, x - i, top, 1, w);
    box(c, p.a, x - i, top, 1, w * 0.46);
    box(c, p.l, x - i, Math.min(previous, top), 1, 1 + Math.abs(previous - top));
    if (i % 8 < 6 && broad) box(c, p.h, x - i, top + w - 1);
    previous = top;
  }
}

function leg(c, p, side, waist, step) {
  c.save();
  c.scale(side, 1);
  const foot = 31 + round(side === 1 ? step : step * 0.38);
  const knee = side === 1 ? foot - 5 : Math.round(foot * 0.5);
  const y = Math.round(waist * 0.61);
  stroke(c, ink, 8, knee, y, foot, -4, foot + 7, -4);
  stroke(c, p.m, 5, knee, y, foot, -5, foot + 6, -4);
  box(c, ink, foot - 4, -3, 17, 4);
  for (let i = 0; i < 3; i++) box(c, '#aa85ac', foot - 4 - i, -6 - i * 2, 6);
  stroke(c, ink, 16, 3, waist + 4, knee - 5, y - 1, foot - 6, y + 6);
  for (let j = 0; j < 19; j++) {
    const f = j / 18;
    const start = round(waist + (j < 5 ? 2 : 0));
    const end = round(y + f * 8);
    const color = [ink, p.d, p.d, p.m, p.a, p.a, p.m, p.d, p.d, ink, p.d, p.m, p.m, p.a, p.h, p.a, p.m, p.d, ink][j];
    stroke(c, color, 2, 8 - f * 13, start, knee + 5 - f * 19, y - 3 + f * 4, foot + 4 - f * 20, end + 3);
  }
  stroke(c, side === 1 ? p.l : p.h, 1, 9, waist, knee + 5, y - 4, foot + 5, y + 3);
  stroke(c, p.a, 1, 0, waist + 5, 12, y + 3, foot - 13, y + 9);
  box(c, p.w, foot - 3, -1, 14);
  box(c, p.h, foot + 1, -4, 7);
  c.restore();
}

function blade(c, p, x, y, angle, energy) {
  const dx = cos(angle), dy = sin(angle);
  const at = (n, offset = 0) => [x + n * dx - offset * dy, y + n * dy + offset * dx];
  if (energy > 0) {
    c.globalAlpha = energy;
    for (let i = 0; i < 22; i++) {
      const a = angle - i * 0.044;
      stroke(c, p.l + (i % 6 === 0 ? '61' : '18'), 3, ...at(8 + i, 0),
        x + (76 - i / 3) * cos(a), y + (76 - i / 3) * sin(a));
    }
    c.globalAlpha = 1;
  }
  stroke(c, ink, 5, ...at(8), ...at(47), ...at(76, -3));
  stroke(c, p.h, 3, ...at(8), ...at(47), ...at(76, -3));
  stroke(c, p.l, 2, ...at(9), ...at(47), ...at(75, -3));
  stroke(c, white, 1, ...at(9, -1), ...at(47, -1), ...at(76, -4));
  stroke(c, ink, 5, ...at(-15), ...at(9));
  for (let i = -14; i < 9; i += 3) stroke(c, gold, 1, ...at(i, -1), ...at(i + 2, 1));
  stroke(c, ink, 4, ...at(9, -5), ...at(9, 5));
  stroke(c, gold, 2, ...at(9, -5), ...at(9, 5));
  for (const i of [-6, 4]) {
    const [gx, gy] = at(i);
    box(c, ink, gx - 3, gy - 3, 7, 7);
    box(c, '#b06057', gx - 2, gy - 2, 5, 5);
    box(c, '#ffcb86', gx - 2, gy - 2, 5, 2);
    box(c, p.h, gx - 2, gy + 1, 2);
  }
}

function fighter(c, enemy, pose, time, energy) {
  const [x, bend, lean, grip, height, angle, step] = pose;
  const p = enemy ? red : blue;
  const t = time + Number(enemy);
  const breath = round(1.2 * sin(t * 3.5));
  const waist = round(bend) - 35;
  const sx = round(lean), sy = waist - 21 + breath;
  const hx = round(grip), hy = round(height) + breath;
  c.save();
  c.translate(enemy ? 240 - round(x) : round(x), 0);
  c.scale(enemy ? -1 : 1, 1);
  box(c, '#040521bc', -43, -2, 90, 3);
  for (let i = 0; i < 6; i++) box(c, p.h + '80', -38 + (i * 17) % 66, i + 2, 14 - i);
  leg(c, p, -1, waist, step);
  leg(c, p, 1, waist, step);
  stroke(c, ink, 5, 10, waist - 3, -33, waist + 8, -53, waist + 10);
  stroke(c, p.h, 1, 8, waist - 5, -33, waist + 6, -53, waist + 8);
  box(c, gold, -51, waist + 8, 2, 5);
  cloth(c, p, sx - 2, sy + 5, t, 44, true);
  cloth(c, p, sx - 8, sy + 2, t + 0.3, 50, true);
  stroke(c, ink, 18, 0, waist - 7, sx, sy + 5);
  sprite(c, { ...p, '#': ink }, sx - 14, sy - 5, coat);
  box(c, ink, -13, waist - 4, 25, 6);
  box(c, p.a, -11, waist - 3, 23, 2);
  box(c, gold, -9, waist - 1, 19);
  box(c, '#ffef94', 6, waist - 3, 3, 4);
  cloth(c, p, sx + 4, sy - 6, t, 59, false);
  cloth(c, p, sx, sy - 5, t - 0.58, 46, false);
  box(c, ink, sx - 3, sy - 14, 13, 12);
  box(c, p.m, sx, sy - 12, 8, 7);
  box(c, p.h, sx + 7, sy - 10, 2, 4);
  c.save();
  c.translate(sx + 4, sy - 16);
  if (!enemy) {
    const swing = round(3 * sin(t * 5));
    stroke(c, ink, 7, -6, -10, -15, -15, -25, -14 + swing, -31, -8 + swing, -39, -5);
    stroke(c, p.m, 3, -8, -11, -15, -16, -25, -15 + swing, -32, -8 + swing, -40, -5);
    stroke(c, p.l, 1, -9, -14, -15, -18, -25, -17 + swing, -32, -10 + swing, -42, -5);
  }
  sprite(c, { ...p, '#': ink, g: gold, s: '#ba5864', t: '#ff9c73' }, -10, enemy ? -5 : -11, enemy ? masked : ronin);
  if (enemy) hat(c);
  c.restore();
  stroke(c, p.a, 6, sx - 5, sy - 6, sx + 8, sy - 5);
  stroke(c, p.l, 1, sx - 6, sy - 9, sx + 9, sy - 7);
  const elbow = round((sx + hx) / 2), ey = round((sy + hy) / 2) + 9;
  stroke(c, ink, 10, sx + 9, sy + 2, hx - 2, hy - 3, hx + 5, hy);
  stroke(c, p.m, 7, sx + 9, sy + 2, hx - 2, hy - 3, hx + 5, hy);
  stroke(c, p.l, 1, sx + 10, sy - 1, hx, hy - 6);
  stroke(c, ink, 12, sx - 3, sy + 3, elbow, ey, hx - 4, hy);
  stroke(c, p.m, 9, sx - 3, sy + 3, elbow, ey, hx - 4, hy);
  stroke(c, p.h, 3, sx - 4, sy, elbow - 1, ey - 3, hx - 3, hy - 3);
  for (let i = 0; i < 3; i++) {
    const f = 0.25 + i * 0.19;
    const ax = elbow + (hx - 5 - elbow) * f, ay = ey + (hy - ey) * f;
    stroke(c, ink, 2, ax - 3, ay - 3, ax + 2, ay + 3);
    stroke(c, p.w, 1, ax - 2, ay - 3, ax + 1, ay);
  }
  sprite(c, { ...p, '#': ink }, sx - 12, sy - 4, sleeve);
  if (enemy) {
    for (let i = 0; i < 3; i++) {
      box(c, p.m, sx - 11, sy + i * 4, 16, 3);
      box(c, p.l, sx - 11, sy + i * 4, 16);
      box(c, gold, sx - 8, sy + i * 4 + 1, 2);
    }
  }
  blade(c, p, hx, hy, angle, energy);
  c.restore();
}

function sparks(c, x, y, age, cut, missed) {
  const v = clamp(age / 0.39);
  const tint = cut || missed ? red.l : blue.l;
  c.globalAlpha = 1 - v;
  glow(c, tint + 'bb', x, y, 33);
  if (cut) {
    stroke(c, '#ff215c', 5, x - 134, y - 52, x - 39, y - 17, x + 52, y + 15);
    stroke(c, '#ffbd8c', 3, x - 114, y - 45, x - 39, y - 17, x + 52, y + 15);
    stroke(c, white, 1, x - 142, y - 57, x - 39, y - 17, x + 60, y + 17);
    stroke(c, '#ff6d8e', 1, x - 73, y - 21, x - 12, y - 3);
  }
  const r = 11 + Math.sqrt(v) * 37;
  for (let i = 0; i < 36; i++) {
    const angle = i * 2.4;
    const d = v * (12 + i * 19 % 59);
    const dx = cos(angle), dy = sin(angle);
    const length = d + 4 + (1 - v) * (i % 6) * 4;
    stroke(c, [tint, gold, white, tint][i % 4], i % 5 ? 1 : 2, x + dx * d, y + dy * d,
      x + dx * length, y + dy * length);
    box(c, tint, x + r * dx, y + r * dy, 2);
  }
  for (let i = 0; i < 4; i++) {
    const w = round((1 - v) * (17 - i * 4));
    box(c, white, x - w, y - i, w * 2, 1 + i * 2);
    box(c, white, x - i, y - w, 1 + i * 2, w * 2);
  }
  c.globalAlpha = 1;
}

export class Stage {
  constructor(canvas, header, panel) {
    this.output = canvas.getContext('2d', { alpha: false });
    this.back = document.createElement('canvas');
    this.c = document.createElement('canvas').getContext('2d', { alpha: false });
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const observer = new ResizeObserver(() => {
      const { width, height, top } = canvas.getBoundingClientRect();
      if (!width || !height) return;
      const bottom = width < canvas.parentElement.clientWidth * 0.8 ? height : panel.getBoundingClientRect().top - top;
      const ground = bottom - Math.min(32, width * 0.072);
      const room = Math.max(60, ground - header.getBoundingClientRect().bottom + top);
      const scale = Math.min(width / 240, room / 139);
      const w = 2 * Math.ceil(width / scale / 2), h = Math.ceil(height / scale);
      const dpr = Math.min(devicePixelRatio, 2);
      canvas.width = round(width * dpr);
      canvas.height = round(height * dpr);
      this.output.imageSmoothingEnabled = false;
      this.c.canvas.width = this.back.width = w;
      this.c.canvas.height = this.back.height = h;
      this.floor = round(ground / scale);
      this.sky = round(room / scale);
      const bg = this.back.getContext('2d');
      bg.translate(w / 2 - 120, this.floor);
      city(bg, w, h, this.sky);
    });
    for (const element of [canvas, header, panel]) observer.observe(element);
  }

  draw(time, duel) {
    if (!this.floor) return;
    const c = this.c, { width, height } = c.canvas;
    const last = duel?.last;
    const age = last ? time - last.time : Infinity;
    const missed = last?.mark === 'miss';
    const cut = last?.note?.kind === '斬' && !missed;
    const power = last?.note ? clamp(1 - age / (cut ? 0.27 : 0.18)) : 0;
    const shake = this.reduce || !power ? 0 : round(sin(age * 120) * power * (cut ? 3 : 1));
    c.drawImage(this.back, 0, 0);
    c.save();
    c.translate(width / 2 - 120 + shake, this.floor);
    if (!this.reduce) {
      for (let i = 0; i < 90; i++) {
        const x = (i * 137 - (time + 8) * 22) % width;
        const y = ((i * 41 + (time + 8) * (88 + i % 5 * 13)) % (this.sky + 12)) - this.sky;
        box(c, i % 3 ? '#90b9ff61' : '#d6eaff95', (x + width) % width - width / 2 + 120, y, 1, 1 + i % 5);
        if (y > -7) box(c, '#c2bcff', (x + width) % width - width / 2 + 118, y, 4);
      }
    }
    if (duel?.next) {
      const block = duel.next.kind === '弾';
      c.globalAlpha = clamp(1 - (duel.next.time - time) / beat);
      glow(c, block ? '#12eaffcd' : '#ff4064ce', block ? 182 : 58, -71, 49);
      c.globalAlpha = 1;
    }
    const pair = poses(time, duel);
    fighter(c, true, pair[1], time, cut ? 0 : power);
    fighter(c, false, pair[0], time, missed ? 0 : power);
    if (age < 0.39 && last.note) {
      sparks(c, missed ? 58 : cut ? 182 : 102, missed || cut ? -43 : -59, age, cut, missed);
    } else if (!duel) {
      glow(c, '#fcdd8dbd', 120, -68, 20);
      stroke(c, '#fffacc', 1, 110, -68, 130, -68);
      stroke(c, white, 1, 120, -76, 120, -60);
      for (let i = 0; i < 18; i++) {
        const v = (time * 1.3 + i * 0.23) % 1;
        box(c, i % 2 ? gold : white, 120 + cos(i * 24) * v * 27, -68 + sin(i * 24) * v * 24, 2 - v);
      }
    }
    c.restore();
    const out = this.output;
    out.drawImage(c.canvas, 0, 0, out.canvas.width, out.canvas.height);
  }
}
