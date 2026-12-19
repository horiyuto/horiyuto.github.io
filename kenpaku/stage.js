import { beat, finale } from './score.js';

const ink = '#060c19', gold = '#ffd792', cyan = '#73fbff', scarlet = '#ff7357';
const { sin, cos, PI } = Math;
const clamp = n => Math.max(0, Math.min(1, n));
const smooth = n => clamp(n) ** 2 * (3 - 2 * clamp(n));
const blend = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);

function poly(c, color, ...p) {
  c.beginPath();
  for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

function line(c, color, width, ...p) {
  c.beginPath();
  for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}

function oval(c, color, x, y, w, h = w) {
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, PI * 2);
  c.fillStyle = color;
  c.fill();
}

function glow(c, color, x, y, r) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  oval(c, g, x, y, r);
}

function maple(c, x, y, size, angle, fill) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size, size);
  poly(c, fill, 0, 0, -9, -1, -6, -3, -11, -8, -3, -5, -4, -10, 0, -7, 2, -16,
    4, -6, 10, -9, 7, -3, 13, -4, 6, 1, 2, 0, 0, 6);
  c.restore();
}

// Static layers are painted only on resize, leaving the frame budget for the duel.
function landscape(c, width, sky, floor) {
  let seed = 71;
  function rand() {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647;
  }
  const left = 400 - width / 2, right = 400 + width / 2;
  const moon = -sky * 0.56, r = Math.min(181, sky * 0.31);
  const gradient = c.createLinearGradient(0, -sky, 0, 0);
  gradient.addColorStop(0, '#091429');
  gradient.addColorStop(0.5, '#1f4863');
  gradient.addColorStop(0.83, '#8ab7b4');
  gradient.addColorStop(1, '#f3bb8e');
  c.fillStyle = gradient;
  c.fillRect(left, -sky - 800, width, sky + floor + 800);
  for (let i = 0; i < 165; i++) oval(c, '#fff4c374', left + rand() * width, -rand() * sky - 190, rand() * 1.3);
  glow(c, '#ffdfa550', 400, moon, r * 2.15);
  const light = c.createLinearGradient(0, moon - r, 0, moon + r);
  light.addColorStop(0, '#fffae0');
  light.addColorStop(1, '#f5bb7f');
  oval(c, light, 400, moon, r);
  c.save();
  c.clip();
  for (let i = 0; i < 130; i++) {
    const a = rand() * 2 * PI, d = r * (1 - rand() ** 3);
    oval(c, '#c1875213', 400 + d * cos(a), moon + d * sin(a), rand() * 31, rand() * 12);
  }
  c.restore();
  for (let i = 0; i < 42; i++) {
    const x = i % 2 ? 70 + rand() * 192 : 535 + rand() * 240;
    const y = moon + (rand() - 0.36) * 2.2 * r;
    const w = 55 + rand() * 211;
    poly(c, '#e4ebd529', x - w, y, x + w * 0.4, y - rand() * 10, x + w, y, x - w * 0.4, y + rand() * 5);
  }
  for (const [layer, color] of ['#496c79', '#294961', '#152d45'].entries()) {
    const points = [left, -75];
    for (let x = left; x <= right + 15; x += 14) {
      const y = -146 + 34 * layer + sin(x / 76 + layer) * 23 - Math.abs(x - 400) * 0.21;
      points.push(x, y - rand() * 15 - 36 * Math.cos(x / 42 + layer));
    }
    poly(c, color, ...points, right + 16, -58);
  }
  // A distant five-storey pagoda.
  c.save();
  c.translate(675, -167);
  line(c, '#12263b', 4, 0, -201, 0, 0);
  for (let i = 0; i < 5; i++) {
    const w = 36 + i * 8, y = -148 + i * 29;
    c.fillStyle = '#17283a';
    c.fillRect(-w * 0.46, y, w * 0.92, 54);
    for (let j = -2; j <= 2; j++) {
      c.fillStyle = rand() > 0.4 ? '#ffc477' : '#663b35';
      c.fillRect(j * 10, y + 9, 3, 7);
    }
    poly(c, '#102039', -w, y - 8, -w * 0.73, y - 6, 0, y - 28, w * 0.73, y - 6,
      w, y - 8, w * 0.77, y + 4, 0, y + 7, -w * 0.77, y + 4);
    line(c, '#a29077', 1.6, -w, y - 8, -w * 0.7, y - 6, 0, y - 28);
  }
  c.restore();
  c.fillStyle = '#244055';
  c.fillRect(left, -121, width, 72);
  for (let i = 0; i < 135; i++) {
    c.fillStyle = i % 3 ? '#b8dbd932' : '#ffcc8177';
    c.fillRect(400 + (rand() - 0.5) * 460, -121 + rand() * 66, rand() * 80, 2);
  }
  // Lacquered bridge, warm lanterns and windblown leaves.
  for (let x = -200; x <= 1050; x += 50) {
    c.fillStyle = '#1a1624';
    c.fillRect(x - 4, -104, 8, 64);
    c.fillStyle = '#784338';
    c.fillRect(x, -104, 2, 64);
  }
  for (const y of [-105, -68]) {
    line(c, '#191828', 12, left, y, right, y);
    line(c, '#995044', 3, left, y - 5, right, y - 5);
  }
  for (const x of [67, 321, 479, 733]) {
    line(c, '#161522', 20, x, -128, x, -39);
    glow(c, '#ff6a25a0', x, -142, 65);
    c.fillStyle = '#fd9650';
    c.fillRect(x - 10, -156, 20, 26);
    c.fillStyle = '#ffe6a2';
    c.fillRect(x - 6, -154, 12, 22);
    poly(c, ink, x - 21, -156, x, -170, x + 21, -156);
    line(c, ink, 5, x - 14, -129, x + 14, -129);
  }
  c.fillStyle = '#172033';
  c.fillRect(left, -46, width, floor + 46);
  for (let i = 0; i < 270; i++) {
    const x = left + rand() * width, y = -44 + rand() * 176;
    line(c, rand() < 0.3 ? '#81727460' : '#35637d45', 1 + rand() * 3, x, y, x + rand() * 130, y);
  }
  for (const y of [-46, -30, -7, 25, 69]) line(c, ink, 3, left, y, right, y);
  for (let i = 0; i < 22; i++) maple(c, left + rand() * width, rand() * 78 - 29, 0.3 + rand() * 0.7, rand() * 6, '#cc482e');
  for (const side of [1, -1]) {
    c.save();
    if (side < 0) { c.translate(800, -52); c.scale(-1, 1); }
    c.translate(0, -sky * 0.75);
    poly(c, ink, left - 40, 184, 20, 42, 103, -5, 161, -3, 247, -57, 176, -19,
      98, -24, 15, 6, 61, -72, 157, -127, 52, -90, left - 40, 3);
    for (let i = 0; i < 8; i++) {
      const x = rand() * 222, y = rand() * 104 - 110;
      line(c, ink, 4, 30, 0, x * 0.7, y * 0.6, x, y);
      for (let j = 0; j < 34; j++) {
        maple(c, x + rand() * 113 - 58, y + rand() * 53 - 24, 0.4 + rand() * 1.2, rand() * 6,
          ['#0b1223', '#481e2b', '#862733', '#c33929'][Math.floor(rand() * 4)]);
      }
    }
    c.restore();
  }
  const fade = c.createLinearGradient(0, 5, 0, 128);
  fade.addColorStop(0, '#080f1f00');
  fade.addColorStop(1, '#080f1f');
  c.fillStyle = fade;
  c.fillRect(left, 5, width, floor);
}

// Hip position, knee bend, torso lean, grip x/y, blade angle and leading foot.
const ready = [186, 0, 0.1, 94, -144, -0.54, 0];
const close = [226, 12, 0.16, 98, -158, -0.95, 14];
const overhead = [173, 1, -0.08, 44, -282, -2.14, -6];
const lunge = [222, 14, 0.23, 87, -226, -0.85, 31];
const strike = [235, 20, 0.32, 119, -192, 0.035, 23];
const recoil = [142, 19, -0.25, 48, -198, -1.8, -27];
const sweep = [254, 30, 0.42, 121, -153, 0.24, 46];
const fallen = [161, 65, 0.47, 83, -52, 0.16, -14];
const victor = [207, -5, 0.02, 79, -125, 0.34, 0];

function poses(time, duel) {
  if (!duel) return [[191, 0, 0.12, 88, -145, -0.57, 0], [188, 0, 0.07, 95, -138, -0.63, 0]];
  const { next, last } = duel;
  const pose = [ready, ready];
  if (next) {
    const left = next.time - time;
    const up = smooth((0.5 - left) / 0.31);
    const down = smooth((0.15 - left) / 0.15);
    if (next.kind === '弾') {
      pose[0] = blend(ready, close, down);
      pose[1] = blend(blend(ready, overhead, up), strike, down);
    } else {
      pose[0] = blend(blend(ready, overhead, up), lunge, down);
      pose[1] = blend(ready, [204, 33, 0.26, 90, -115, 0.34, 13], up);
    }
  }
  if (last && last.note) {
    const age = time - last.time;
    const cut = last.note.kind === '斬';
    const missed = last.mark === 'miss';
    const impact = missed ? [recoil, sweep] : cut ? [sweep, recoil] : [close, strike];
    const bounce = missed ? [recoil, strike] : [cut ? sweep : close, recoil];
    for (let i = 0; i < 2; i++) {
      const hit = blend(impact[i], bounce[i], smooth((age - 0.05) / 0.14));
      const recover = Math.max(smooth((age - 0.13) / 0.29), next ? smooth((0.24 - next.time + time) / 0.21) : 0);
      pose[i] = blend(hit, pose[i], recover);
    }
  }
  if (time > finale + 0.32) {
    const k = smooth((time - finale - 0.32) / 0.86);
    pose[0] = blend(pose[0], duel.won ? victor : fallen, k);
    pose[1] = blend(pose[1], duel.won ? fallen : victor, k);
  }
  return pose;
}

function head(c, red, wind) {
  // Profile and tied collar.
  poly(c, '#bb7659', -13, -16, 22, -26, 28, -8, 35, 1, 30, 3, 27, 17, 13, 16, 11, 28, -14, 28);
  poly(c, '#ffda9b', 13, -8, 28, -7, 35, 1, 28, 0, 26, 9, 19, 8, 16, 14);
  poly(c, ink, -27, -17, 16, -30, 29, -13, 17, -5, 9, 19, -2, 9, -23, 21);
  line(c, ink, 4, 12, -7, 29, -3);
  line(c, gold, 1.5, 19, -3, 27, -2);
  if (red) {
    poly(c, '#441525', -18, 3, 31, 4, 24, 24, -12, 36, -30, 19);
    line(c, '#fd6344', 4, -26, 11, 3, 13, 31, 5);
    line(c, '#d49050', 2, -15, -9, 11, 22, 23, -13);
    c.rotate(-0.17);
    poly(c, '#291a21', -81, -3, -5, -55, 76, -5, 49, 1, -31, 5);
    poly(c, '#b45a30', -81, -6, -6, -57, 77, -7, 13, -3);
    poly(c, '#f2b056', -9, -56, 79, -7, 12, -5);
    poly(c, '#743222', -81, -6, -9, -55, -38, -6);
    for (let i = -72; i <= 66; i += 9) line(c, '#5b251b96', 1.5, -7, -54, i, -6);
    line(c, '#ffe6a6', 3, -9, -57, 77, -7, -8, -5);
    line(c, '#944029', 2, -76, -7, 3, -5);
    line(c, gold, 2, -17, -50, 5, -50);
  } else {
    poly(c, ink, -15, -15, -55, -54, -92, -54 + wind, -117, -25, -147, -13 + wind,
      -109, -5 + wind, -70, -28, -83, -13, -48, -26, -32, -10);
    line(c, '#477182', 3, -43, -41, -76, -49 + wind, -110, -24);
    oval(c, '#0a1120', -2, -16, 33, 29);
    poly(c, ink, -30, -13, -43, 14, -27, 10, -35, 28, -11, 18, -15, -8,
      8, -17, 14, 4, 20, -18, 41, -8, 32, -26, 10, -43, -17, -40);
    poly(c, '#284058', -37, -15, -22, -36, 6, -40, -8, -32, 13, -35, -9, -24);
    line(c, '#f7d7a0', 2, -14, -42, 8, -43, 29, -30, 38, -13);
    line(c, '#3ad3d4', 7, -32, -22, 0, -25, 30, -16);
    line(c, '#ccffff', 2, -23, -26, 3, -28, 30, -19);
    line(c, gold, 6, -38, -36, -44, -23);
  }
}

function fighter(c, red, pose, time, energy) {
  const [x, bend, lean, hx, hy, angle, step] = pose;
  const wind = 8 * sin(time * 4 + Number(red)) + 3 * sin(time * 9);
  const lift = sin(time * 3 + Number(red)) * 3;
  const waist = -123 + bend + lift;
  const dark = red ? '#391324' : '#0c233c', mid = red ? '#842431' : '#13506a';
  const fabric = red ? '#da3929' : '#18849a', trim = red ? '#ff9360' : '#67e6e5';
  const accent = red ? scarlet : cyan;
  const gripY = hy + lift;
  c.save();
  c.translate(red ? 800 - x : x, 0);
  c.scale(red ? -1 : 1, 1);
  oval(c, '#040914ad', 0, -2, 150, 10);
  // Split hakama: the back foot drags while the lead foot steps into the stroke.
  for (const side of [-1, 1]) {
    const foot = side === 1 ? 100 + step : -108 - step * 0.65;
    c.save();
    c.scale(side, 1);
    const ankle = side * foot;
    poly(c, ink, ankle - 24, -46, ankle + 9, -39, ankle + 8, -13, ankle + 35, -5, ankle + 31, 1, ankle - 15, 0);
    line(c, '#dab98e', 3, ankle - 15, -1, ankle + 32, -2);
    for (let j = 0; j < 3; j++) line(c, '#647384', 3, ankle - 18, -19 - j * 6, ankle + 6, -15 - j * 6);
    poly(c, ink, -32, waist - 8, 31, waist - 9, ankle - 7, waist * 0.65, ankle + 20, -35,
      ankle - 35, -17, 20, waist * 0.39, 0, waist * 0.5, -28, waist * 0.39);
    poly(c, dark, 9, waist - 5, ankle - 10, waist * 0.68, ankle + 10, -36, ankle - 6, -30, 38, waist * 0.69, 62, -37, 4, waist * 0.55);
    poly(c, mid, 31, waist + 2, ankle - 9, waist * 0.68, ankle + 16, -36, ankle - 7, -53);
    line(c, side === 1 ? trim : mid, 2, 30, waist - 5, ankle - 9, waist * 0.68, ankle + 16, -36);
    c.restore();
  }
  // Scabbard, haori and trailing scarf.
  line(c, ink, 13, 31, waist - 9, -126, waist + 25, -174, waist + 28);
  line(c, '#907052', 2, -59, waist + 8, -173, waist + 23);
  line(c, gold, 6, -169, waist + 21, -169, waist + 34);
  c.save();
  c.translate(0, waist);
  c.rotate(lean);
  poly(c, dark, -24, -95, -82, -44, -132, -24 + wind, -178, -32 + wind, -143, 1, -151, 13, -105, 11, -119, 28, -33, 32, 34, 18, 52, -54, 18, -91);
  poly(c, mid, -28, -81, -102, -29, -168, -29 + wind, -89, -7, -110, 14, -21, -9, 44, 12, 25, -58);
  poly(c, fabric, -29, -90, -96, -36, -57, -48, -104, -17, -14, -57, 28, -26, 42, -67);
  line(c, trim, 2, -22, -88, -98, -33, -151, -30 + wind);
  poly(c, ink, -10, -91, 24, -89, 49, -51, 32, -7, 6, 0, -2, -41);
  line(c, '#ece0bc', 6, 19, -84, 33, -58, 11, -17);
  line(c, gold, 3, 21, -85, 39, -58, 18, -19);
  poly(c, ink, -41, -20, 38, -12, 35, 3, -45, -3);
  line(c, '#bd864d', 4, -40, -15, 37, -8);
  line(c, gold, 2, -40, -9, 37, -3);
  poly(c, fabric, 5, -96, -72, -98 + wind, -122, -126 - wind, -175, -110 + wind, -145, -109,
    -165, -97 + wind, -118, -109 - wind, -81, -83 + wind, -17, -70);
  line(c, trim, 3, -16, -94, -80, -93 + wind, -123, -123 - wind, -173, -109 + wind);
  c.save();
  c.translate(9, -116);
  c.rotate(-lean * 0.65);
  head(c, red, wind);
  c.restore();
  poly(c, fabric, -19, -105, 28, -97, 38, -87, 14, -74, -32, -84);
  line(c, trim, 3, -16, -104, 30, -95);
  c.restore();
  const sx = 4 + 70 * lean, sy = waist - 72;
  const elbowX = sx + (hx - sx) * 0.39, elbowY = (gripY + sy) / 2 + 32;
  const backX = hx - 19 * cos(angle), backY = gripY - 19 * sin(angle);
  line(c, dark, 30, sx + 21, sy, hx * 0.79, elbowY - 30, hx + 12, gripY);
  line(c, ink, 27, sx, sy, elbowX, elbowY, backX, backY);
  line(c, '#4b5360', 16, elbowX, elbowY, backX, backY);
  line(c, '#a8aca6', 3, elbowX, elbowY - 8, backX, backY - 8);
  poly(c, dark, sx - 27, sy - 5, sx + 12, sy - 20, elbowX + 16, elbowY - 14, elbowX + 2, elbowY + 31, sx - 41, sy + 49);
  poly(c, mid, sx - 25, sy - 7, sx + 13, sy - 20, elbowX + 15, elbowY - 14, sx + 1, elbowY + 8, sx - 24, sy + 32);
  poly(c, fabric, sx - 22, sy - 6, sx + 13, sy - 19, elbowX + 14, elbowY - 14, sx + 6, sy - 7, sx - 13, sy + 13);
  line(c, trim, 3, sx - 24, sy - 7, sx + 12, sy - 20, elbowX + 15, elbowY - 14);
  if (red) {
    for (let j = 0; j < 3; j++) line(c, '#ff9552', 3, sx - 24, sy + j * 10, sx + 7, sy - 10 + j * 10);
  } else {
    oval(c, '#d6fff3', sx, sy + 3, 10);
    oval(c, mid, sx, sy, 8);
  }
  c.translate(hx, gripY);
  c.rotate(angle);
  if (energy > 0) {
    c.globalAlpha = energy * 0.45;
    const trail = c.createLinearGradient(150, -173, 150, 0);
    trail.addColorStop(0, accent + '00');
    trail.addColorStop(1, accent);
    c.beginPath();
    c.moveTo(34, 0);
    c.quadraticCurveTo(70, -60, 132, -207);
    c.quadraticCurveTo(232, -156, 253, -14);
    c.fillStyle = trail;
    c.fill();
    c.globalAlpha = 1;
  }
  line(c, ink, 13, -42, 0, 35, 0);
  for (let j = -38; j <= 26; j += 7) line(c, gold, 2, j, -5, j + 5, 5);
  line(c, gold, 6, 30, -18, 30, 18);
  for (const dx of [-19, 15]) {
    oval(c, ink, dx, 0, 12, 13);
    poly(c, '#d18959', dx - 8, -7, dx + 5, -10, dx + 8, -3, dx + 6, 6, dx - 6, 3);
    line(c, '#ffe0b0', 3, dx - 9, -7, dx + 4, -10, dx + 9, -5);
  }
  poly(c, '#31465c', 33, -5, 167, -7, 255, -17, 239, -5, 155, 3, 33, 5);
  poly(c, '#fffced', 34, -4, 164, -6, 254, -16, 235, -10, 152, -1, 34, 1);
  line(c, accent, 2.6, 34, 4, 164, 1, 239, -6, 253, -15);
  c.restore();
}

function burst(c, x, y, age, color, cut) {
  const v = clamp(age / 0.42);
  c.save();
  c.translate(x, y);
  c.globalCompositeOperation = 'lighter';
  c.globalAlpha = (1 - v) ** 1.7;
  glow(c, color, 0, 0, 117);
  if (cut) {
    c.rotate(0.39);
    poly(c, color, -413, -2, 46, -17, 260, -4, -70, 10);
    poly(c, '#fff', -380, -2, 46, -9, 270, -4, -70, 4);
    c.rotate(-0.39);
  }
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.arc(0, 0, 14 + (72 + i * 44) * Math.sqrt(v), i * 2 + v, i * 2 + 5 + v);
    c.strokeStyle = i === 1 ? '#fff8ce' : color;
    c.lineWidth = i === 1 ? 2 : 4;
    c.stroke();
  }
  for (let i = 0; i < 28; i++) {
    c.rotate(2.4);
    const d = (12 + (i * 37 % 152)) * v;
    poly(c, i % 3 ? gold : color, d, -1, d + 8, -3, d + 22 + (i % 6) * (1 - v) * 17, 0, d + 9, 2);
  }
  oval(c, '#fffce2', 0, 0, 22 * (1 - v), 12);
  c.restore();
}

export class Stage {
  constructor(canvas, header, panel) {
    this.c = canvas.getContext('2d', { alpha: false });
    this.back = document.createElement('canvas');
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const observer = new ResizeObserver(() => {
      const { width, height, top } = canvas.getBoundingClientRect();
      const ground = width < canvas.parentElement.clientWidth * 0.8 ? height - 24 : panel.getBoundingClientRect().top - top - 24;
      const space = ground - (header.getBoundingClientRect().bottom - top);
      const scale = Math.max(0.25, Math.min(width / 726, space / 438));
      const dpr = Math.min(devicePixelRatio, 2);
      canvas.width = this.back.width = Math.round(width * dpr);
      canvas.height = this.back.height = Math.round(height * dpr);
      this.transform = [scale * dpr, 0, 0, scale * dpr, (width / 2 - 400 * scale) * dpr, ground * dpr];
      const bg = this.back.getContext('2d');
      bg.setTransform(...this.transform);
      landscape(bg, width / scale, space / scale, (height - ground) / scale);
    });
    for (const element of [canvas, header, panel]) observer.observe(element);
  }

  draw(time, duel) {
    if (!this.transform) return;
    const c = this.c;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.back, 0, 0);
    c.setTransform(...this.transform);
    const last = duel?.last;
    const age = last ? time - last.time : Infinity;
    const cut = last?.note?.kind === '斬';
    const win = last?.mark === 'good' || last?.mark === 'perfect';
    const power = clamp(1 - age / (cut ? 0.26 : 0.18));
    if (!this.reduce && power > 0 && last.note) c.translate(power * sin(age * 133) * (cut ? 10 : 5), power * cos(age * 88) * 4);
    const pose = poses(time, duel);
    if (duel?.next) {
      const guard = duel.next.kind === '弾';
      const aura = clamp(1 - (duel.next.time - time) / beat);
      c.globalAlpha = aura;
      glow(c, guard ? '#65f8ffad' : '#ff5c32c9', guard ? 600 : 200, -240, 180);
      c.globalAlpha = 1;
    }
    fighter(c, true, pose[1], time, !win || !cut ? power : 0);
    fighter(c, false, pose[0], time, win ? power : 0);
    if (age < 0.42 && last.note) {
      burst(c, win ? (cut ? 603 : 358) : 207, win && cut ? -145 : -195, age,
        win ? (cut ? scarlet : cyan) : '#ed473e', win && cut);
    } else if (!duel) {
      glow(c, '#fff3b4c4', 400, -229, 57);
      for (let i = 0; i < 15; i++) {
        const v = (time * 1.2 + i * 0.238) % 1;
        const dx = cos(i * 23) * 101, dy = sin(i * 23) * 98;
        line(c, '#ffe292', (1 - v) * 3, 400 + dx * v, -229 + dy * v, 400 + dx * v * 1.13, -229 + dy * v * 1.13);
      }
    }
    if (!this.reduce) {
      for (let i = 0; i < 21; i++) {
        const t = time + 10;
        const x = ((i * 233 + t * (25 + i * 2)) % 930) - 80;
        const y = ((i * 173 + t * (28 + i)) % 660) - 626 + 13 * sin(i * 5 + time);
        maple(c, x, y, 0.3 + (i % 4) * 0.19, time * 2.3 + i, i % 3 ? '#e34730' : '#ff9b52');
      }
    }
  }
}
