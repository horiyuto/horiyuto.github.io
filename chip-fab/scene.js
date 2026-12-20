// ナノ町工場: the factory scene, 240×160 pixels. Upstairs is the office where design and sales work;
// downstairs is the cleanroom with one tool per production line, lots in FOUPs, and the road with the
// delivery truck. People are real staff (plus you, the president, at the big desk).
(function (root) {
  'use strict';

  const W = 240;
  const H = 160;
  const ROOF = 14;
  const WALL_TOP = 19;
  const OFFICE_FLOOR = 60;
  const SLAB = 63;
  const CR_TOP = 67;
  const TOOL_FLOOR = 118;
  const WALK = 130;
  const CR_BOTTOM = 133;
  const ROAD = 141;
  const BAY_LEFT = 30;
  const SKY = {
    normal: ['#70d5fc', '#94e2ff', '#b7f0ff'],
    boom: ['#ffb36b', '#ffd08a', '#ffe9b0'],
    slump: ['#8ea6bf', '#a9bccf', '#c6d4e2'],
  };
  // One colour per process generation (350nm … 3nm), used on tool name stripes.
  const HUES = ['#b9c6d6', '#6fe3a6', '#5fb4ff', '#4fe0d0', '#b28cff', '#ff8f70', '#ffca48'];
  const KINDS = ['litho', 'etch', 'furnace', 'inspect'];
  const FAB_ROLES = ['process', 'equip', 'quality'];
  const OFFICE_ROLES = ['design', 'sales'];
  const BOSS = { hair: 1, skin: 0, shirt: 0, boss: true };

  function hash(a, b) {
    let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const blinkOf = (t, id) => (t * 1000 + id * 733) % 3400 < 130;

  function create(canvas, E, S) {
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    const p = S.pen(g);
    const C = S.C;
    const box = (x, y, w, h, fill, edge) => S.box(p, x, y, w, h, fill, edge);
    let view = null;
    let truckAt = -1;
    const emotes = [];
    const heads = new Map();

    // The building shown downstairs: the one picked by tapping, else the newest one that has lines.
    function shownBuilding(s) {
      if (view && s.buildings.includes(view)) return view;
      const withLines = E.BUILDING_ORDER.filter((b) => s.buildings.includes(b) && s.lines.some((l) => E.NODES[l.node].building === b));
      return withLines[withLines.length - 1] || s.buildings[s.buildings.length - 1];
    }
    function cycleView(s) {
      const owned = E.BUILDING_ORDER.filter((b) => s.buildings.includes(b));
      const now = shownBuilding(s);
      view = owned[(owned.indexOf(now) + 1) % owned.length];
      return view;
    }

    // ---- outside ----
    function sky(s, t) {
      const [a, b, c] = SKY[s.market.phase] || SKY.normal;
      p(0, 0, W, 5, a);
      p(0, 5, W, 5, b);
      p(0, 10, W, ROOF - 10, c);
      if (s.market.phase === 'boom') {
        box(108, 1, 11, 11, '#fff1a6', C.orange);
        p(110, 3, 3, 2, C.white);
      }
      const slump = s.market.phase === 'slump';
      const n = slump ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const x = ((t * (1.6 + i * 0.5) + i * 83) % (W + 40)) - 30;
        S.cloud(p, Math.round(x), 2 + (i % 2) * 3, 1, slump ? '#e7edf4' : C.white, slump ? '#b9c8d6' : C.ice);
      }
    }

    function roof() {
      // exhaust stacks for the scrubbed process gases, and the company sign
      for (const x of [150, 160]) {
        box(x, 1, 7, 14, C.white);
        p(x + 1, 4, 5, 2, C.coral);
        p(x + 1, 2, 5, 1, C.steel);
      }
      box(176, 3, 26, 12, C.white);
      box(178, 5, 9, 8, C.navy);
      for (let i = 0; i < 3; i++) {
        p(179 + i * 3, 4, 1, 1, C.gold);
        p(179 + i * 3, 13, 1, 1, C.gold);
      }
      p(180, 7, 1, 2, C.white);
      p(184, 7, 1, 2, C.white);
      p(181, 10, 3, 1, C.mint);
      for (let i = 0; i < 3; i++) p(189, 6 + i * 2, 11 - i * 3, 1, i ? C.shade : C.blue);
      p(0, ROOF, W, 1, C.ink);
      p(0, ROOF + 1, W, 1, '#9fd0ff');
      p(0, ROOF + 2, W, 2, C.blue);
      p(0, ROOF + 4, W, 1, C.ink);
    }

    // ---- office ----
    function windowAt(x, y, s, t) {
      const glass = (SKY[s.market.phase] || SKY.normal)[2];
      box(x, y, 24, 17, glass, C.navy);
      p(x + 1, y + 1, 22, 2, (SKY[s.market.phase] || SKY.normal)[1]);
      const cx = Math.round(((t * 1.5 + x) % 34) - 8);
      if (cx > -6 && cx < 20) {
        p(x + 2 + Math.max(0, cx), y + 6, Math.min(8, 22 - Math.max(0, cx)) - Math.max(0, -cx) * 0, 2, C.white);
      }
      for (let i = 0; i < 6; i++) {
        p(x + 4 + i, y + 13 - i, 1, 1, C.white);
        p(x + 7 + i, y + 13 - i, 1, 1, '#e9fbff');
      }
      p(x + 12, y + 1, 1, 15, C.navy);
      p(x - 1, y + 17, 26, 2, C.white);
      p(x - 1, y + 19, 26, 1, C.shade);
    }

    function clock(x, y, t) {
      box(x, y, 11, 11, C.white);
      p(x + 1, y + 1, 9, 1, C.ice);
      p(x + 5, y + 2, 1, 4, C.ink);
      const k = Math.floor(t / 2) % 4;
      const hand = [[6, 5, 3, 1], [5, 6, 1, 3], [2, 5, 3, 1], [5, 2, 1, 3]][k];
      p(x + hand[0], y + hand[1], hand[2], hand[3], C.coral);
      p(x + 5, y + 5, 1, 1, C.ink);
    }

    function whiteboard(s, x, y) {
      box(x, y, 38, 22, C.white);
      p(x + 1, y + 1, 36, 1, C.ice);
      const hist = (s.history || []).slice(-6);
      const max = Math.max(0.1, ...hist.map((h) => h.sales || 0));
      for (let i = 0; i < 6; i++) {
        const v = hist[i - (6 - hist.length)];
        const h = v ? Math.max(1, Math.round(((v.sales || 0) / max) * 13)) : 1;
        p(x + 5 + i * 5, y + 18 - h, 3, h, i === 5 ? C.gold : C.mint);
      }
      p(x + 3, y + 18, 32, 1, C.ink);
      p(x + 3, y + 3, 1, 15, C.ink);
      p(x + 6, y + 4, 8, 1, C.blue);
      p(x + 2, y + 22, 34, 1, C.steelDark);
      p(x + 26, y + 21, 3, 1, C.coral);
      p(x + 30, y + 21, 3, 1, C.blue);
    }

    function waferFrame(x, y) {
      box(x, y, 19, 19, C.wood);
      p(x + 1, y + 1, 17, 17, C.woodLight);
      p(x + 2, y + 2, 15, 15, C.navy);
      S.wafer(p, x + 3, y + 3, 13);
    }

    function bookshelf(x, y) {
      box(x, y - 30, 14, 30, C.wood);
      for (let r = 0; r < 3; r++) {
        const top = y - 28 + r * 9;
        p(x + 1, top + 7, 12, 1, '#c56f35');
        const cols = [C.blue, C.coral, C.mint, C.gold, C.purple, C.sky];
        for (let i = 0; i < 4; i++) p(x + 2 + i * 3, top + (i % 2), 2, 7 - (i % 2), cols[(r * 2 + i) % cols.length]);
      }
      // a little trophy on top
      p(x + 4, y - 35, 6, 3, C.gold);
      p(x + 6, y - 32, 2, 2, C.orange);
      p(x + 5, y - 31, 4, 1, C.ink);
    }

    function serverRacks(n, x, y, t) {
      for (let i = 0; i < n; i++) {
        const rx = x + i * 11;
        box(rx, y - 28, 10, 28, C.navy);
        for (let r = 0; r < 6; r++) {
          p(rx + 2, y - 25 + r * 4, 6, 2, C.screen);
          const on = (Math.floor(t * 5) + r * 3 + i * 5) % 7 < 4;
          p(rx + 2, y - 25 + r * 4, 1, 1, on ? C.mint : '#2c6b74');
          p(rx + 4, y - 25 + r * 4, 1, 1, (Math.floor(t * 3) + r + i) % 5 === 0 ? C.gold : '#3d5a7a');
        }
      }
    }

    function lounge(lv, x, y, t) {
      // sofa
      box(x, y - 13, 26, 9, C.coral);
      box(x + 2, y - 9, 22, 7, '#ff9d97');
      p(x + 3, y - 12, 20, 1, '#ffb3ad');
      box(x - 1, y - 9, 4, 8, C.coral);
      box(x + 23, y - 9, 4, 8, C.coral);
      p(x + 2, y - 2, 2, 2, C.ink);
      p(x + 22, y - 2, 2, 2, C.ink);
      // a cushion and a cup of coffee with steam
      box(x + 4, y - 12, 7, 5, C.gold);
      if (lv >= 2) {
        box(x + 29, y - 27, 12, 27, C.blue);
        p(x + 31, y - 25, 8, 10, C.glass);
        for (let i = 0; i < 3; i++) p(x + 32 + i * 2, y - 23 + (i % 2) * 4, 1, 3, [C.coral, C.gold, C.mint][i]);
        p(x + 31, y - 12, 4, 2, C.ink);
        p(x + 36, y - 12, 3, 1, Math.floor(t * 2) % 2 ? C.mint : C.gold);
      }
    }

    function meetingTable(x, y, t) {
      box(x, y - 12, 26, 5, C.white);
      p(x + 1, y - 11, 24, 1, C.ice);
      p(x + 12, y - 7, 2, 7, C.steelDark);
      p(x + 8, y - 1, 10, 1, C.steelDark);
      box(x + 4, y - 15, 4, 4, C.white);
      p(x + 5, y - 14, 2, 1, '#8b5a3c');
      const k = Math.floor(t * 2) % 3;
      p(x + 5 + (k % 2), y - 17 - k, 1, 1, C.white);
      p(x + 14, y - 13, 7, 1, C.white);
      p(x + 15, y - 14, 6, 1, C.shade);
    }

    function waterServer(x, y) {
      box(x + 1, y - 26, 8, 9, C.glass);
      p(x + 2, y - 25, 2, 6, C.white);
      box(x, y - 18, 10, 18, C.white);
      p(x + 2, y - 15, 2, 2, C.coral);
      p(x + 6, y - 15, 2, 2, C.blue);
      p(x + 2, y - 10, 6, 1, C.steel);
    }

    function office(s, t) {
      p(0, WALL_TOP, W, OFFICE_FLOOR - WALL_TOP, '#effbff');
      p(0, 49, W, OFFICE_FLOOR - 49, '#dcf2fb');
      p(0, 49, W, 1, '#c3e3f0');
      for (const x of [6, 36, 66, 96]) windowAt(x, 23, s, t);
      clock(131, 22, t);
      whiteboard(s, 158, 22);
      waferFrame(201, 23);
      // floor
      p(0, OFFICE_FLOOR, W, 3, '#ffd9a0');
      for (let x = 6; x < W; x += 14) p(x, OFFICE_FLOOR, 1, 3, '#efb978');
      p(0, OFFICE_FLOOR, W, 1, '#f0b878');
      p(0, SLAB, W, 4, C.navy);
      p(0, SLAB, W, 1, '#5d82ad');

      // right side: facilities and fixtures (none of them is a production tool)
      const eda = s.facilities.eda || 0;
      if (eda) serverRacks(eda, 156, OFFICE_FLOOR, t);
      else S.plant(p, 158, OFFICE_FLOOR, t);
      const lv = s.facilities.lounge || 0;
      if (lv) lounge(lv, 190 - (lv >= 2 ? 12 : 0), OFFICE_FLOOR, t);
      else {
        meetingTable(186, OFFICE_FLOOR, t);
        waterServer(214, OFFICE_FLOOR);
      }
      bookshelf(225, OFFICE_FLOOR);

      // staff desks (they stand at their screens), then the president's desk
      const people = s.staff.filter((x) => !x.away && OFFICE_ROLES.includes(x.role));
      const seats = Math.min(4, Math.max(2, people.length));
      const pitch = seats > 3 ? 28 : 30;
      for (let i = 0; i < seats; i++) {
        const x = 5 + i * pitch;
        const who = people[i];
        let screen = 'off';
        if (who) {
          if (who.role === 'sales') screen = 'chart';
          else screen = s.project && s.project.phase === 'design' ? 'layout' : 'idle';
        }
        S.desk(p, x, OFFICE_FLOOR, screen, t + i);
        if (!who) {
          box(x + 3, OFFICE_FLOOR - 16, 6, 4, C.white);
          continue;
        }
        const tired = who.stamina < E.TIRED;
        const busy = screen !== 'idle';
        const bob = busy && !tired && Math.floor(t * 3 + i) % 2 ? 1 : 0;
        const px = x + 8;
        heads.set(who.id, { x: px, y: OFFICE_FLOOR - 31 });
        shadow(px, OFFICE_FLOOR);
        S.drawPerson(p, px, OFFICE_FLOOR + bob * 0, who.look, { tired, blink: blinkOf(t, who.id), step: bob && who.role === 'sales' });
      }
      if (people.length > seats) {
        box(4, 24, 20, 9, C.gold);
        p(8, 27, 3, 1, C.ink);
        p(9, 26, 1, 3, C.ink);
        for (let i = 0; i < Math.min(3, people.length - seats); i++) p(13 + i * 3, 26, 2, 3, C.ink);
      }
      // the president's desk: you
      const bx = 121;
      box(bx + 4, OFFICE_FLOOR - 30, 22, 18, C.coral);
      p(bx + 6, OFFICE_FLOOR - 28, 18, 2, '#ffa9a4');
      S.drawPerson(p, bx + 15, OFFICE_FLOOR - 1, BOSS, { blink: blinkOf(t, 99), happy: s.market.phase === 'boom' });
      box(bx, OFFICE_FLOOR - 15, 32, 15, C.wood);
      p(bx + 1, OFFICE_FLOOR - 14, 30, 2, C.woodLight);
      box(bx + 9, OFFICE_FLOOR - 10, 14, 5, C.gold);
      p(bx + 11, OFFICE_FLOOR - 8, 10, 1, C.orange);
      box(bx + 25, OFFICE_FLOOR - 19, 5, 5, C.white);
      p(bx + 26, OFFICE_FLOOR - 18, 3, 1, '#8b5a3c');
      if (Math.floor(t * 2) % 3 === 0) p(bx + 27, OFFICE_FLOOR - 21, 1, 1, C.white);
    }

    function shadow(x, y) {
      p(x - 6, y - 1, 12, 2, '#74adc5');
    }

    // ---- cleanroom ----
    function bayLayout(slots) {
      const pitch = slots > 6 ? 26 : 30;
      return { pitch, x: (i) => BAY_LEFT + i * pitch + Math.floor((pitch - 26) / 2), right: BAY_LEFT + slots * pitch };
    }

    function cleanroom(s, t) {
      const b = shownBuilding(s);
      const lines = s.lines.filter((l) => E.NODES[l.node].building === b);
      const slots = E.BUILDINGS[b].slots;
      const bay = bayLayout(slots);
      const kindOf = (i) => (b === 'euv' ? (i % 2 ? 'etch' : 'litho') : KINDS[i % KINDS.length]);

      p(0, CR_TOP, W, TOOL_FLOOR - CR_TOP, '#e4f2fb');
      // Lithography bays sit under yellow light, which does not expose the photoresist.
      for (let i = 0; i < slots; i++) {
        if (kindOf(i) === 'litho' && lines[i] && lines[i].ready <= s.day) p(BAY_LEFT + i * bay.pitch, CR_TOP + 5, bay.pitch, TOOL_FLOOR - CR_TOP - 5, '#fff3c2');
      }
      for (let x = 12; x < W; x += 24) p(x, CR_TOP + 5, 1, TOOL_FLOOR - CR_TOP - 5, '#cfe4f2');
      // ceiling fan-filter units and the clean air flowing down
      p(0, CR_TOP, W, 5, C.white);
      for (let x = 0; x < W; x += 16) {
        p(x, CR_TOP + 4, 16, 1, '#9fc0d8');
        p(x + 15, CR_TOP, 1, 4, '#c3d9e8');
        for (let k = 0; k < 3; k++) p(x + 3 + k * 4, CR_TOP + 1, 2, 2, '#e2eef8');
      }
      const span = TOOL_FLOOR - CR_TOP - 12;
      for (let x = 8; x < W; x += 16) {
        for (let k = 0; k < 2; k++) {
          const y = CR_TOP + 7 + ((t * 9 + x * 1.7 + k * span * 0.5) % span);
          p(x, Math.round(y), 1, 3, '#d1e7f6');
        }
      }
      // raised floor with perforated tiles: darker than the suits so people stand out
      p(0, TOOL_FLOOR, W, CR_BOTTOM - TOOL_FLOOR, '#a9c8de');
      for (let y = TOOL_FLOOR; y < CR_BOTTOM; y += 5) {
        for (let x = 0; x < W; x += 10) {
          const odd = ((x / 10) + (y - TOOL_FLOOR) / 5) % 2;
          p(x, y, 10, 5, odd ? '#9dbfd7' : '#b5d2e6');
          p(x + 3, y + 2, 1, 1, '#87abc6');
          p(x + 6, y + 2, 1, 1, '#87abc6');
        }
      }
      p(0, TOOL_FLOOR, W, 1, '#7d9fba');

      airShower(4, TOOL_FLOOR, t, s);
      const right = bay.right;
      if (W - right >= 26) waferMap(s, right + 3, t);

      if (s.facilities.amhs) {
        p(0, CR_TOP + 7, W, 1, C.steelDark);
        p(0, CR_TOP + 8, W, 2, C.steel);
        for (let x = 10; x < W; x += 40) p(x, CR_TOP + 5, 1, 2, C.steelDark);
      }

      const busyNodes = new Set(s.wip.map((w) => w.node));
      const stops = [];
      const empties = [];
      for (let i = 0; i < slots; i++) {
        const x = bay.x(i);
        const l = lines[i];
        if (!l) {
          // free floor for a future line: tape only, no tool
          for (let k = 0; k < 6; k++) p(x + 1 + k * 4, TOOL_FLOOR + 1, 2, 1, C.gold);
          empties.push(i);
          continue;
        }
        if (l.ready > s.day) {
          const done = 1 - Math.max(0, l.ready - s.day) / E.lineLead(l.node);
          S.install(p, x, TOOL_FLOOR, done, t);
          continue;
        }
        const state = s.halt > 0 ? 'stop' : busyNodes.has(l.node) ? 'run' : 'idle';
        S.machine(p, kindOf(i), x, TOOL_FLOOR, t + i * 0.37, state, HUES[l.node] || C.mint, b === 'euv');
        stops.push(x + 13);
      }
      if (empties.length) emptyBays(s, t, bay, empties, lines, slots, busyNodes);

      // lots on the overhead track; the prototype ("hot lot") wears a gold tag
      const hot = s.project && s.project.phase === 'fab';
      if (s.facilities.amhs) {
        const lots = Math.min(6, Math.ceil(s.wip.length / 2)) + (hot ? 1 : 0);
        for (let i = 0; i < lots; i++) {
          const x = Math.round(((t * 20 + i * 41) % (W + 24)) - 12);
          const isHot = hot && i === lots - 1;
          box(x, CR_TOP + 9, 11, 5, C.white);
          p(x + 1, CR_TOP + 11, 9, 1, C.blue);
          p(x + 5, CR_TOP + 14, 1, 1, C.ink);
          S.foup(p, x + 1, CR_TOP + 15, isHot ? C.gold : i % 3 ? C.orange : C.mint);
          if (isHot && Math.floor(t * 4) % 2) p(x + 11, CR_TOP + 15, 1, 1, C.gold);
        }
      }
      const visits = empties.length >= 2 ? [bay.x(empties[0]) + bay.pitch] : [];
      fabPeople(s, t, stops.concat(visits), right, hot, stops.length);
    }

    // Empty bays get fixtures that are clearly not tools: a "+" stand where the next line goes, the
    // line-status board on the wall (one lamp per bay, lots in process, yield) and a supplies shelf.
    function emptyBays(s, t, bay, empties, lines, slots, busyNodes) {
      const first = bay.x(empties[0]);
      box(first + 8, TOOL_FLOOR - 13, 11, 10, C.white, C.steelDark);
      p(first + 13, TOOL_FLOOR - 11, 1, 6, C.mint);
      p(first + 10, TOOL_FLOOR - 8, 7, 1, C.mint);
      p(first + 9, TOOL_FLOOR - 3, 1, 3, C.steelDark);
      p(first + 17, TOOL_FLOOR - 3, 1, 3, C.steelDark);
      if (empties.length >= 2) {
        const w = Math.max(44, slots * 6 + 6);
        const x = Math.round(first + bay.pitch - w / 2);
        const y = 80;
        p(x + 8, y - 6, 1, 6, C.steelDark);
        p(x + w - 9, y - 6, 1, 6, C.steelDark);
        box(x, y, w, 24, C.navy);
        p(x + 2, y + 2, w - 4, 20, C.screen);
        p(x + 2, y + 2, w - 4, 2, '#4b6c96');
        for (let i = 0; i < slots; i++) {
          const l = lines[i];
          let col = '#3d5a7a';
          if (l && l.ready > s.day) col = C.orange;
          else if (l) col = s.halt > 0 ? (Math.floor(t * 3) % 2 ? C.red : '#7a3b4a') : busyNodes.has(l.node) ? C.mint : C.gold;
          p(x + 4 + i * 6, y + 6, 4, 4, col);
        }
        const lots = Math.round(s.wip.reduce((a, l) => a + l.wafers, 0) / (E.LOT || 25));
        S.foup(p, x + 3, y + 12, C.orange);
        S.digits(p, x + 14, y + 15, Math.min(99, lots), C.gold);
        const nodes = s.lines.map((l) => l.node);
        const yieldPct = Math.min(99, Math.round(100 * E.yieldOf(s, nodes.length ? Math.max(...nodes) : 0, 100)));
        S.digits(p, x + w - 15, y + 15, yieldPct, C.mint);
        p(x + w - 7, y + 15, 1, 1, C.mint);
        p(x + w - 5, y + 19, 1, 1, C.mint);
        for (let k = 0; k < 3; k++) p(x + w - 7 + k, y + 18 - k, 1, 1, C.mint);
      }
      if (empties.length >= 3) {
        // cleanroom supplies: gloves, wipers and masks on a wire shelf
        const x = bay.x(empties[empties.length - 1]) + 3;
        p(x, TOOL_FLOOR - 24, 1, 24, C.steelDark);
        p(x + 19, TOOL_FLOOR - 24, 1, 24, C.steelDark);
        for (const y of [TOOL_FLOOR - 24, TOOL_FLOOR - 14, TOOL_FLOOR - 4]) p(x, y, 20, 1, C.steelDark);
        box(x + 2, TOOL_FLOOR - 21, 8, 7, '#8fc7ff');
        p(x + 4, TOOL_FLOOR - 19, 4, 1, C.white);
        box(x + 11, TOOL_FLOOR - 20, 7, 6, C.white);
        box(x + 2, TOOL_FLOOR - 11, 7, 7, C.white);
        p(x + 3, TOOL_FLOOR - 9, 5, 1, C.mint);
        box(x + 10, TOOL_FLOOR - 10, 8, 6, C.lilac);
      }
    }

    function airShower(x, y, t, s) {
      box(x, y - 44, 24, 44, '#d2e8f6');
      p(x + 1, y - 43, 22, 2, C.white);
      box(x + 5, y - 36, 14, 36, C.white);
      box(x + 7, y - 33, 10, 10, C.glass, C.navy);
      p(x + 8, y - 32, 3, 1, C.white);
      p(x + 8, y - 31, 1, 2, C.white);
      p(x + 15, y - 18, 2, 4, C.steelDark);
      for (let k = 0; k < 5; k++) {
        p(x + 2, y - 33 + k * 6, 2, 2, C.steelDark);
        p(x + 20, y - 33 + k * 6, 2, 2, C.steelDark);
      }
      const lamp = s.halt > 0 ? (Math.floor(t * 3) % 2 ? C.red : '#7a3b4a') : C.green;
      box(x + 9, y - 48, 6, 5, C.ink);
      p(x + 10, y - 47, 4, 3, lamp);
      // sticky mat at the door
      p(x - 2, y + 1, 28, 2, '#7fd0b0');
    }

    function waferMap(s, x, t) {
      const nodes = s.lines.map((l) => l.node);
      const node = nodes.length ? Math.max(...nodes) : 0;
      const y0 = E.yieldOf(s, node, 100);
      box(x, 80, 24, 22, C.navy);
      p(x + 1, 81, 22, 2, '#4b6c96');
      p(x + 2, 83, 20, 17, C.screen);
      const month = Math.floor(s.day / 30);
      S.wafer(p, x + 4, 84, 15, (i, j) => hash(i * 7 + j * 13 + month, node + 1) < y0);
      p(x + 11, 102, 2, 4, C.steelDark);
      // fire extinguisher by the wall
      box(x + 16, TOOL_FLOOR - 11, 6, 11, C.red);
      p(x + 17, TOOL_FLOOR - 10, 2, 4, '#ff9b9b');
      p(x + 17, TOOL_FLOOR - 13, 3, 2, C.ink);
      if (Math.floor(t) % 6 === 0) p(x + 2, 83, 20, 1, C.mint);
    }

    function fabPeople(s, t, stops, right, hot, tools) {
      const fab = s.staff.filter((x) => !x.away && FAB_ROLES.includes(x.role)).slice(0, 8);
      const pool = tools ? stops.slice() : [70, 130, 180].concat(stops);
      if (W - right >= 26) pool.push(right + 14);
      pool.push(16);
      const lots = s.wip.length > 0;
      let hotCarried = false;
      const drawn = fab.map((who, i) => {
        const tired = who.stamina < E.TIRED;
        const D = 11 + (i % 3) * 2;
        const u = (t + i * 3.1) / D;
        const k = Math.floor(u);
        const at = (n) => {
          const base = pool[Math.floor(hash(n, who.id) * pool.length)];
          return Math.max(10, Math.min(W - 10, base + ((i % 3) - 1) * 10 + (i % 2 ? 2 : -2)));
        };
        const from = at(k - 1);
        const to = at(k);
        const d = to - from;
        const wt = Math.min(D * 0.7, Math.abs(d) / 22);
        const tau = (u - k) * D;
        const walking = !tired && Math.abs(d) > 2 && tau < wt;
        const x = tired ? from : walking ? from + d * (tau / wt) : to;
        const y = WALK - (i % 2) * 3;
        let carry = false;
        if (walking && lots && !s.facilities.amhs && who.role !== 'equip') {
          carry = hot && !hotCarried ? C.gold : true;
          if (carry === C.gold) hotCarried = true;
        }
        return { who, x: Math.round(x), y, tired, walking, carry, working: !walking && !tired };
      });
      drawn.sort((a, b) => a.y - b.y);
      for (const d of drawn) {
        shadow(d.x, d.y);
        S.drawPerson(p, d.x, d.y, d.who.look, {
          suit: true, step: d.walking && Math.floor(t * 5 + d.who.id) % 2 === 0, tired: d.tired,
          blink: blinkOf(t, d.who.id), carry: d.carry,
        });
        heads.set(d.who.id, { x: d.x, y: d.y - 30 });
        if (d.working && d.who.role === 'equip' && Math.floor(t * 4 + d.who.id) % 4 === 0) {
          const sx = d.x + 9;
          p(sx, d.y - 15, 1, 3, C.gold);
          p(sx - 1, d.y - 14, 3, 1, C.gold);
        }
      }
    }

    // ---- road ----
    function ground(t) {
      p(0, CR_BOTTOM, W, 2, C.ink);
      p(0, CR_BOTTOM + 2, W, ROAD - CR_BOTTOM - 2, C.grass);
      p(0, CR_BOTTOM + 2, W, 1, '#9be8a6');
      for (const [x, col] of [[36, C.pink], [44, C.white], [92, C.gold], [140, C.pink], [148, C.white], [196, C.gold], [232, C.pink]]) {
        p(x, CR_BOTTOM + 4, 2, 2, col);
        p(x, CR_BOTTOM + 6, 1, 1, C.grassDark);
      }
      for (const x of [8, 110, 214]) {
        box(x, CR_BOTTOM + 2, 14, 6, C.green, '#126969');
        box(x + 3, CR_BOTTOM, 8, 4, C.green, '#126969');
        p(x + 4, CR_BOTTOM + 1, 4, 1, C.leaf);
        p(x + 2, CR_BOTTOM + 3, 2, 1, C.leaf);
      }
      p(0, ROAD, W, H - ROAD, C.road);
      p(0, ROAD, W, 1, '#8aa5c0');
      for (let x = 2; x < W; x += 16) p(x, ROAD + 9, 8, 1, '#d9e6f2');
      if (truckAt >= 0) {
        const x = -40 + (t - truckAt) * 55;
        if (x > W + 4) truckAt = -1;
        else S.truck(p, Math.round(x), H - 3);
      }
    }

    function drawEmotes(t) {
      for (let i = emotes.length - 1; i >= 0; i--) {
        const e = emotes[i];
        const age = t - (e.t0 < 0 ? (e.t0 = t) : e.t0);
        if (age > 2.2) {
          emotes.splice(i, 1);
          continue;
        }
        const h = heads.get(e.id);
        if (!h) continue;
        const x = Math.round(h.x - 6);
        const y = Math.round(h.y - 12 - Math.min(3, age * 4));
        box(x, y, 13, 11, C.white);
        p(x + 5, y + 11, 3, 1, C.ink);
        p(x + 6, y + 10, 1, 2, C.white);
        if (e.kind === 'star') {
          p(x + 6, y + 2, 1, 7, C.gold);
          p(x + 3, y + 5, 7, 1, C.gold);
          p(x + 5, y + 4, 3, 3, C.gold);
          p(x + 6, y + 5, 1, 1, C.white);
        } else if (e.kind === 'sweat') {
          p(x + 6, y + 3, 2, 4, '#5bc8ff');
          p(x + 6, y + 2, 1, 1, '#5bc8ff');
        } else {
          p(x + 7, y + 2, 1, 6, C.navy);
          p(x + 8, y + 2, 2, 1, C.navy);
          p(x + 5, y + 6, 3, 2, C.coral);
        }
      }
    }

    function draw(s, t) {
      heads.clear();
      sky(s, t);
      roof();
      office(s, t);
      cleanroom(s, t);
      ground(t);
      if (s.halt > 0 && Math.floor(t * 2) % 2 === 0) p(0, CR_TOP + 5, W, 2, C.red);
      drawEmotes(t);
    }

    return {
      draw,
      shownBuilding,
      cycleView,
      ship(t) {
        truckAt = t;
      },
      emote(id, kind) {
        emotes.push({ id, kind, t0: -1 });
      },
      // Positions (as fractions of the stage) for floating numbers.
      spot(name) {
        if (name === 'office') return { x: 0.3, y: 0.18 };
        if (name === 'road') return { x: 0.5, y: 0.84 };
        return { x: 0.5, y: 0.55 };
      },
    };
  }

  root.FabScene = { create, W, H };
})(window);
