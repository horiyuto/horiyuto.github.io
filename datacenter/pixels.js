const ink = '#183556';
const white = '#fffefa';
const sky = '#70d5fc';
const mint = '#44e3c2';
const gold = '#ffca48';
const coral = '#ff7775';
const navy = '#304e75';
const blue = '#368fe2';
const ice = '#d8f6ff';
const shade = '#89b9d6';

function pen(ctx) {
  return (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
}

function box(p, x, y, w, h, color, edge = ink) {
  p(x + 1, y, w - 2, h, edge);
  p(x, y + 1, w, h - 2, edge);
  p(x + 1, y + 1, w - 2, h - 2, color);
}

function cloud(p, x, y, scale, light, shadow) {
  for (const [left, top, w, h] of [[0, 5, 23, 3], [2, 3, 6, 3], [6, 1, 10, 6], [8, 0, 6, 2], [14, 3, 5, 4], [18, 4, 3, 3]]) {
    p(x + left * scale, y + top * scale, w * scale, h * scale, light);
  }
  p(x + scale, y + 7 * scale, scale * 21, scale, shadow);
  p(x + scale * 15, y + 6 * scale, scale * 5, scale, shadow);
}

const hair = ['#337ada', '#ec674d', '#219b84', '#9c65d8'];
const highlights = ['#79cdfd', '#ffb371', '#76e2b5', '#e2a4fb'];
function person(p, x, y, id, blink, step) {
  const color = hair[id];
  const skin = '#ffdbad';
  p(x - 7, y - 1, 15, 2, '#74adc5');
  p(x - 5, y - 6, 4, step ? 5 : 6, ink);
  p(x + 1, y - 6, 4, step ? 6 : 5, ink);
  y -= step;
  box(p, x - 6, y - 12, 12, 9, color);
  p(x - 2, y - 10, 3, 6, white);
  p(x - 1, y - 8, 2, 2, gold);
  for (const dx of [-7, 3]) box(p, x + dx, y - 8, 4, 4, skin);
  box(p, x - 7, y - 21, 14, 12, skin);
  box(p, x - 8, y - 22, 16, 7, color);
  p(x - 5, y - 23, 10, 2, ink);
  p(x - 4, y - 22, 8, 2, color);
  p(x - 5, y - 20, 6, 1, highlights[id]);
  p(x - 6, y - 16, 11, 2, skin);
  p(x - 1, y - 17, 2, 2, color);
  p(x + 4, y - 17, 2, 5, color);
  for (const dx of [-4, 1]) {
    p(x + dx, y - 14, 2, blink ? 1 : 3, ink);
    p(x + dx - 1, y - 11, 2, 1, '#ff9884');
  }
  if (id === 0) {
    p(x + 5, y - 21, 2, 6, ink);
    box(p, x + 5, y - 17, 5, 6, gold);
    p(x + 3, y - 11, 4, 1, ink);
    p(x + 2, y - 11, 2, 2, ink);
  } else if (id === 1) {
    box(p, x + 6, y - 22, 5, 7, color);
    p(x + 5, y - 21, 2, 3, gold);
  } else if (id === 2) {
    box(p, x - 10, y - 18, 14, 3, mint);
  } else {
    p(x - 6, y - 15, 10, 1, ink);
    p(x - 7, y - 14, 2, 3, color);
  }
}

// Sixteen-pixel stamps for the controls, requests and HUD.
const shapes = {
  server: ['.##############.', '#wwwwwwwwwwwwww#', '#bBBBBBBBBBBBBb#', '#bBmmBmmmmBwwBb#', '#bBBBBBBBBBBBBb#', '.##############.', '#wwwwwwwwwwwwww#', '#bBBBBBBBBBBBBb#', '#bBmmBmmmmBggBb#', '#bBBBBBBBBBBBBb#', '.##############.'],
  power: ['........#####...', '.......#wyy#....', '......#wyy#.....', '.....#wyy#......', '....#wyy#.......', '...#wyyy######..', '..#wyyyyyyyyy#..', '.#yyyyyyyyyo#...', '.#####oyyyo#....', '.....#oyyo#.....', '....#oyyo#......', '....#oyo#.......', '...#oyo#........', '...#yo#.........', '..#o#...........', '..##............'],
  cooling: ['.......##.......', '...##.#cc#.##...', '..#cc##cc##cc#..', '...#cccccccc#...', '.##.#B#cc#B#.##.', '#cc#..#cc#..#cc#', '.#cc##cwwc##cc#.', '..#cccwwwwccc#..', '.#cc##cwwc##cc#.', '#cc#..#cc#..#cc#', '.##.#B#cc#B#.##.', '...#cccccccc#...', '..#cc##cc##cc#..', '...##.#cc#.##...', '.......##.......'],
  staff: ['.....#####......', '....#wwppp#.....', '...#ppppppp#....', '...#ppppppp#....', '...#ppppppp#....', '....#ppppp#.....', '.....#####......', '...##ppppp##....', '..#wpppppppp#...', '.#wpppppppppp#..', '.#ppppppppppp#..', '.#ppppppppppp#..', '.#############..'],
  coin: ['.....######.....', '...##yyyyyy##...', '..#yyooyyyyyo#..', '.#yoyywwyyyooy#.', '.#yoywy#yyyooy#.', '#yoyyyy#yyyyooy#', '#yoyyy###yyyooy#', '#yoyyyy#yyyyooy#', '#yoyyy###yyyooy#', '#yoyyyy#yyyyooy#', '.#yoyyy#yyyooy#.', '.#yoyyyyyyoooy#.', '..#yooooooooy#..', '...##yyyyyy##...', '.....######.....'],
  mail: ['.##############.', '#wwwwwwwwwwwwww#', '#w##wwwwwwww##w#', '#wwb##wwww##bww#', '#wwwbb####bbwww#', '#wwwwwbbbbwwwww#', '#www##wwww##www#', '#w##wwwwwwww##w#', '#bbbbbbbbbbbbbb#', '.##############.'],
  build: ['..........####..', '.........#ww#...', '........#ww#..#.', '........#ww#.#b#', '........#www#bb#', '.......#wwbbbb#.', '......#wwb####..', '.....#wwb#......', '....#wwb#.......', '...#wwb#........', '..#wwb#.........', '.#wwb#..........', '#w#bb#..........', '#wbb#...........', '.###............'],
  list: ['.....######.....', '..###wwwwww###..', '.#oyo######oyo#.', '.#oywwwwwwwwyo#.', '.#oywBBBBBBwyo#.', '.#oywwwwwwwwyo#.', '.#oywBBBBBBwyo#.', '.#oywwwwwwwwyo#.', '.#oywBBBBwwwyo#.', '.#oywwwwwwwwyo#.', '.#oywBBBBBBwyo#.', '.#oywwwwwwwwyo#.', '.#oyyyyyyyyyyo#.', '..############..'],
  cup: ['..############..', '###wyyyyyyyyo###', '#y#wyyyyyyyyo#y#', '#y#wyyyyyyyyo#y#', '#y#wyyyyyyyyo#y#', '.##wyyyyyyyoo##.', '...#wyyyyyoo#...', '....##yyyoo#....', '......#yo##.....', '......#yo#......', '.....#yyyy#.....', '...##########...', '...#oooyyooo#...', '...##########...'],
  cat: ['..##........##..', '.#wy#......#yw#.', '.#wry######yrw#.', '.#yywwyyoywwyy#.', '.#ywwwyyoywwwy#.', '#ywwwwwyywwwwwy#', '#www##wwww##www#', '#www##wwww##www#', '#rrwwwwrrwwwwrr#', '#wwwww#ww#wwwww#', '.#wwwww##wwwww#.', '..##wwwwwwww##..', '....########....'],
  leaf: ['.........######.', '........#wmmmm#.', '.......#wmmmmm#.', '.####..#mmmmmm#.', '#wmmm###mmmmm#..', '#wmmmm##mmmm#...', '.#mmmmm#G###....', '..#mmmm#G#......', '...####GG#......', '......#GG#......', '.......#G#......', '..############..', '..#yooooooooo#..', '...#oooooooo#...', '....########....'],
  pad: ['...####..####...', '..#wwww##wwww#..', '.#wBwwwwwwwrww#.', '.#BBBwwwwwrwrw#.', '#wwBwwwwwwwrwww#', '#wwwwwBBBBwwwww#', '#wwwbb####bbwww#', '#wwbb#....#bbww#', '#wbb#......#bbw#', '.###........###.'],
  book: ['.######..######.', '#wwwwww##wwwwww#', '#wBBBBw##wBBBBw#', '#wwwwww##wwwwww#', '#wBBBBw##wBBBBw#', '#wwwwww##wwwwww#', '#wBBBww##wBBBBw#', '#wwwwww##wwwwww#', '#bbbbbb##bbbbbb#', '#rrrrrr##rrrrrr#', '.##############.'],
  star: ['.......##.......', '......#yy#......', '.....#wyyy#.....', '.....#wyyy#.....', '.####wyyyyy####.', '#wwwwyyyyyyyyyo#', '.#yyyyyyyyyyyo#.', '..#yyyyyyyyyo#..', '...#yyyyyyyo#...', '...#yyyyyyyo#...', '..#yyyyyyyyyo#..', '..#yyy####yyo#..', '..#y##....##o#..', '..##........##..'],
  plane: ['...........###..', '..........#ww#..', '.........#wwb#..', '..#######wwb#...', '.#wrrwwwwwb#....', '#wwwwwwwwwb#....', '.####wwwwww#....', '....#wwb#ww#....', '...#wwb#.#ww#...', '..#www#..#wr#...', '.#rrwb#..#wr#...', '.##wwb#...##....', '...#wb#.........', '....##..........'],
  radio: ['..........##....', '........##......', '......##........', '....##..........', '.##############.', '#wrrrrrrrrrrrrr#', '#r#####r######r#', '#r#BBB#r#wwyw#r#', '#r#BBB#r######r#', '#r#BBB#rroorroo#', '#r#####rroorroo#', '#oooooooooooooo#', '.##############.'],
  sound: ['......##........', '.....#w#....#...', '....#ww#..#..#..', '.###www#...#..#.', '#wwwwww#.#..#.#.', '#wwwwww#..#.#..#', '#wwwwww#..#.#..#', '#bbbbbw#.#..#.#.', '.###bbw#...#..#.', '....#bb#..#..#..', '.....#b#....#...', '......##........'],
  mute: ['......##........', '.....#w#........', '....#ww#........', '.###www#.##...##', '#wwwwww#..##.##.', '#wwwwww#...###..', '#wwwwww#...###..', '#bbbbbw#..##.##.', '.###bbw#.##...##', '....#bb#........', '.....#b#........', '......##........'],
  cloud: ['......####......', '.....#wwww#.....', '...###wwwww#....', '..#wwwwwwwww##..', '.#wwwwwwwwwwww#.', '#wwwwwwwwwwwwww#', '#wwwwwwwwwwwwwc#', '#cwwwwwwwwwwwcc#', '.#cccccccccccc#.', '..############..'],
  chip: ['...#..#..#..#...', '...#..#..#..#...', '.##############.', '.#BBBBBBBBBBBB#.', '##BmmmmmmmmmmB##', '.#BmBBBBBBBBmB#.', '.#BmBccccccBmB#.', '##BmBccccccBmB##', '.#BmBccccccBmB#.', '.#BmBBBBBBBBmB#.', '##BmmmmmmmmmmB##', '.#BBBBBBBBBBBB#.', '.##############.', '...#..#..#..#...', '...#..#..#..#...'],
  tower: ['.......##.......', '......#yy#......', '..############..', '..#.#.#..#.#.#..', '......#..#......', '.##############.', '.#.#..#..#..#.#.', '.....#.##.#.....', '.....##..##.....', '....#.#..#.#....', '....##.##.##....', '...#..#..#..#...', '...#.#....#.#...', '..#.#......#.#..', '..##........##..'],
  shield: ['.##############.', '#wwwwwwmmmmmmmm#', '#wwwwwwmmmmmmmm#', '#wwwwwwmmmmmmmm#', '#wwwwwwmmmmmmmm#', '#mmmmmmmwwwwwww#', '#mmmmmmmwwwwwww#', '.#mmmmmmwwwwww#.', '.#mmmmmmwwwwww#.', '..#mmmmmwwwww#..', '...#mmmmwwww#...', '....#mmmwww#....', '.....##mw##.....', '.......##.......'],
};

const palette = { '#': ink, w: white, b: shade, B: navy, m: mint, G: '#279764', y: gold, o: '#ed8929', r: coral, c: sky, p: '#ff93b9' };
const stamps = new Map();
export function icon(name) {
  if (!stamps.has(name)) {
    const canvas = document.createElement('canvas');
    const staff = typeof name === 'number';
    canvas.width = canvas.height = staff ? 24 : 16;
    const p = pen(canvas.getContext('2d'));
    if (staff) person(p, 12, 23, name, false, 0);
    else {
      const rows = shapes[name];
      rows.forEach((row, y) => [...row].forEach((c, x) => {
        if (palette[c]) p(x, y + Math.floor((16 - rows.length) / 2), 1, 1, palette[c]);
      }));
    }
    stamps.set(name, canvas.toDataURL());
  }
  return `<img alt="" class="pixel" src="${stamps.get(name)}">`;
}

function rack(p, x, y, tick, active, tier, cooled) {
  p(x - 1, y + 36, 22, 3, '#6096b2');
  box(p, x, y, 20, 38, '#557599');
  p(x + 1, y + 1, 17, 2, shade);
  p(x + 2, y + 3, 16, 33, ink);
  p(x + 3, y + 4, 14, 2, tier > 1 ? gold : sky);
  for (let j = 0; j < 5; j++) {
    const strip = y + 7 + j * 5;
    p(x + 3, strip, 14, 4, navy);
    p(x + 4, strip + 1, 6, 1, '#7896b5');
    p(x + 4, strip + 2, 6, 1, ink);
    p(x + 12, strip + 1, 1, 2, (j + x + tick) % 4 === 0 ? gold : blue);
    p(x + 14, strip + 1, 2, 2, (j + tick + x) % 3 ? (active ? mint : sky) : '#347790');
  }
  p(x + 4, y + 33, 12, 1, '#53759b');
  if (cooled) {
    for (const [dx, color] of [[-3, blue], [21, sky]]) {
      p(x + dx, y + 6, 2, 32, color);
      p(x + dx, y + 8 + tick % 8 * 3, 2, 2, white);
    }
  }
}

function plant(p, x, y) {
  p(x + 5, y - 17, 2, 15, '#21736c');
  for (const [dx, dy] of [[1, -13], [6, -11], [3, -21], [-1, -18], [7, -17]]) {
    box(p, x + dx, y + dy, 6, 6, '#18b880', '#126969');
    p(x + dx + 1, y + dy + 1, 3, 2, '#a3ef7f');
  }
  box(p, x + 1, y - 7, 10, 7, coral);
  p(x + 2, y - 6, 7, 2, '#ffd095');
}

function fan(p, x, y, tick) {
  box(p, x, y + 2, 14, 10, ink);
  p(x + 2, y, 10, 14, ink);
  p(x + 2, y + 2, 10, 10, navy);
  for (let j = 0; j < 4; j++) {
    const angle = j * Math.PI / 2 + tick * Math.PI / 8;
    const dx = Math.round(Math.cos(angle) * 4);
    const dy = Math.round(Math.sin(angle) * 4);
    p(x + 5 + dx, y + 5 + dy, 4, 4, sky);
    p(x + 6 + Math.round(dx / 2), y + 6 + Math.round(dy / 2), 2, 2, ice);
  }
  p(x + 6, y + 6, 2, 2, white);
}

function office(p, tick) {
  box(p, 171, 42, 32, 12, white);
  p(172, 43, 30, 1, ice);
  for (let i = 0; i < 3; i++) {
    p(174, 45 + i * 2, 16, 1, shade);
    p(196 + i, 49 - i * 2, 3, 2, '#16b5a6');
  }
  box(p, 154, 39, 12, 12, white);
  p(159, 41, 1, 5, ink);
  p(160, 45, 3, 1, coral);
  p(155, 78, 63, 7, '#7eacc2');
  for (const x of [156, 208]) box(p, x, 72, 7, 12, white);
  box(p, 153, 69, 65, 6, '#e8964e');
  p(154, 70, 63, 2, '#ffe091');
  for (const x of [157, 181]) {
    p(x + 8, 64, 5, 5, ink);
    p(x + 6, 68, 9, 1, ink);
    box(p, x, 53, 22, 14, navy);
    p(x + 2, 55, 18, 10, '#13395c');
    if (x === 157) {
      for (let i = 0; i < 8; i++) {
        const h = 1 + (tick + 3 * i) % 8;
        p(x + 3 + 2 * i, 64 - h, 1, h, i === 6 ? gold : mint);
      }
    } else {
      for (let i = 0; i < 4; i++) p(x + 3, 56 + i * 2, (tick + i * 4) % 13 + 3, 1, i % 2 ? sky : mint);
    }
  }
  box(p, 205, 63, 7, 6, white);
  p(211, 64, 3, 4, ink);
  p(206, 64, 5, 1, '#924332');
  p(207 + tick % 2, 59, 2, 3, white);
  plant(p, 213, 86);
}

export function drawRoom(canvas, state, tick) {
  const p = pen(canvas.getContext('2d'));
  const servers = Math.max(1, Math.min(3, Math.floor(state.racks / 20) - 1));
  const power = state.power / 100 - 1;
  const cooling = (state.air + state.liquid) / 100 - 1;
  const active = state.contracts.some(c => c.active);
  p(0, 0, 240, 120, sky);
  p(0, 15, 240, 22, '#88e1ff');
  p(0, 37, 240, 83, '#b7f0ff');
  for (let i = 0; i < 7; i++) {
    cloud(p, (i * 47 + Math.floor(tick / 5)) % 312 - 64, 3 + (i * 19) % 27, i % 2 + 1, white, ice);
  }
  for (let i = 0; i < 6; i++) cloud(p, i * 53 - 50, 52 + (i % 2) * 6, 4, white, ice);
  // Steel platform, raised floor and glass walls.
  box(p, 8, 31, 224, 83, navy);
  p(10, 34, 220, 38, '#b4e9f7');
  for (let i = 0; i < 9; i++) {
    const x = 12 + 24 * i;
    box(p, x, 37, 23, 31, sky, '#5b90bc');
    p(x + 1, 53, 21, 14, '#a7eaff');
    p(x + 1, 57 + i % 3, 21, 6, ice);
    for (let j = 0; j < 12; j++) p(x + 13 - j, 38 + j * 2, 4, 2, '#a6ebff');
    p(x, 51, 23, 1, shade);
    p(x, 37, 1, 31, white);
  }
  p(10, 66, 220, 5, '#6c9cbb');
  p(10, 71, 220, 35, '#a6d1e1');
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 11; col++) {
      p(10 + col * 20, 71 + row * 9, 19, 8, (row + col) % 2 ? ice : '#c9ebf4');
    }
  }
  for (const x of [8, 226]) {
    box(p, x, 31, 6, 76, shade);
    p(x + 1, 33, 2, 72, white);
  }
  box(p, 6, 29, 228, 9, blue);
  p(7, 30, 226, 3, white);
  p(7, 33, 226, 1, shade);
  for (const x of [22, 100, 179]) box(p, x, 34, 36, 5, '#fff9bb', navy);
  box(p, 16, 41, 20, 40, white);
  p(17, 42, 18, 2, cooling > 1 ? mint : shade);
  fan(p, 19, 46, tick);
  fan(p, 19, 62, tick);
  box(p, 38, 49, 18, 32, gold);
  p(39, 50, 16, 2, power > 1 ? coral : '#ffed97');
  box(p, 41, 53, 12, 5, navy);
  for (let i = 0; i < Math.min(power + 1, 5); i++) p(42 + i * 2, 54, 1, 3, mint);
  for (let j = 0; j < 5; j++) {
    p(48 - j, 60 + j, 4, 1, ink);
    p(47 - j, 65 + j, 3, 1, ink);
  }
  p(44, 64, 7, 1, ink);
  for (let i = 0; i < 3; i++) p(42, 73 + i * 2, 10, 1, '#ab603a');
  p(18, 78, 16, 1, shade);
  for (let i = 0; i < Math.min(8, cooling + 1); i++) p(18 + 2 * i, 78, 1, 1, blue);
  for (let i = 0; i < 4; i++) {
    const x = 61 + i * 22;
    if (i <= servers) rack(p, x, 44, tick, active, state.tier, state.liquid > 0 && i === servers);
    else if (i === 2) plant(p, x + 4, 81);
    else {
      box(p, x + 1, 68, 18, 13, '#e39b55');
      p(x + 2, 69, 16, 3, '#ffc97e');
      p(x + 8, 69, 4, 6, '#ffe79d');
      p(x + 4, 76, 5, 3, white);
    }
  }
  office(p, tick);
  const walkers = [1, 2, 3].filter(id => state.staff.some(s => s.role === ['', 'engineer', 'monitor', 'sales'][id]));
  walkers.forEach((id, k) => {
    const walk = Math.abs((tick + id * 13) % 48 - 24);
    person(p, 29 + k * 45 + walk, 97 + id % 2 * 5, id, (tick + id) % 27 === 1, tick % 2);
  });
  person(p, 181, 93, 0, tick % 23 === 3, 0);
  box(p, 159, 92, 40, 6, '#e59454');
  p(160, 93, 38, 2, '#ffe597');
  for (const x of [161, 193]) box(p, x, 97, 4, 7, white);
  box(p, 161, 84, 18, 10, shade);
  p(162, 85, 16, 1, white);
  p(168, 88, 5, 2, white);
  p(169, 87, 3, 1, white);
  box(p, 191, 89, 6, 4, coral);
  // Little service robot.
  const bot = 21 + Math.abs(tick % 116 - 58) * 2;
  p(bot, 102, 14, 2, '#81b9d1');
  p(bot + 6, 86, 1, 5, ink);
  p(bot + 5, 86, 3, 3, tick % 3 ? coral : gold);
  box(p, bot, 90, 14, 11, white);
  box(p, bot + 2, 92, 10, 5, navy);
  for (const dx of [4, 9]) {
    p(bot + dx, 93, 1, 3, mint);
    p(bot + dx - 1, 100, 3, 2, ink);
  }
  box(p, 6, 105, 228, 8, '#4575a6');
  p(7, 106, 226, 2, white);
  for (let x = 12; x < 227; x += 12) p(x, 109, 7, 2, x % 36 ? shade : gold);
  for (let i = 0; i < 6; i++) cloud(p, i * 60 - 54, 106 + i % 3 * 4, 3, white, ice);
  cloud(p, -29, 81, 2, white, ice);
  cloud(p, 223, 88, 3, white, ice);
}
