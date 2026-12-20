// ナノ町工場: the factory scene. A 160×100 pixel canvas: the design office upstairs, the cleanroom with
// one machine per line downstairs, lots (FOUPs) on the overhead track, and the delivery truck outside.
(function (root) {
  'use strict';

  const W = 160;
  const H = 100;
  const OFFICE_FLOOR = 40;
  const ROOM_TOP = 44;
  const MACHINE_FLOOR = 82;
  const WALK_FLOOR = 89;
  const ROAD = 92;
  const KINDS = ['litho', 'etch', 'line', 'inspect'];
  const SKY = { normal: '#bfe6ff', boom: '#ffe0a6', slump: '#c9cbd8' };

  function create(canvas, E, S) {
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    const R = S.rect;
    const C = S.C;
    let view = null;
    let truckAt = -1;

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

    function sky(s, t) {
      const col = SKY[s.market.phase] || SKY.normal;
      R(g, 0, 0, W, ROAD, col);
      // clouds drift; more of them in a slump
      const n = s.market.phase === 'slump' ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const x = ((t * (3 + i) + i * 53) % (W + 30)) - 20;
        R(g, x, 2 + (i % 2) * 3, 12, 3, '#ffffff');
        R(g, x + 3, 1 + (i % 2) * 3, 6, 1, '#ffffff');
      }
      if (s.market.phase === 'boom') R(g, 146, 2, 6, 6, '#ffb347');
    }

    function building(s) {
      // walls and floors
      R(g, 0, 9, W, 1, C.ink);
      R(g, 0, 10, W, OFFICE_FLOOR - 10, C.wall);
      R(g, 0, OFFICE_FLOOR, W, 4, C.wallDark);
      R(g, 0, OFFICE_FLOOR + 3, W, 1, C.ink);
      R(g, 0, ROOM_TOP, W, WALK_FLOOR - ROOM_TOP + 1, C.clean);
      R(g, 0, MACHINE_FLOOR, W, 1, C.cleanDark);
      R(g, 0, WALK_FLOOR + 1, W, 1, C.ink);
      // office windows
      for (let x = 6; x < W; x += 26) {
        R(g, x, 13, 14, 9, C.glass);
        R(g, x, 13, 14, 1, C.white);
        R(g, x + 7, 13, 1, 9, C.wallDark);
      }
      // cleanroom ceiling filters (FFU)
      for (let x = 2; x < W; x += 10) R(g, x, ROOM_TOP, 8, 2, C.cleanDark);
      // grass and road
      R(g, 0, WALK_FLOOR + 2, W, 2, C.grass);
      R(g, 0, ROAD, W, H - ROAD, C.road);
      for (let x = 4; x < W; x += 16) R(g, x, ROAD + 4, 7, 1, '#8a8597');
    }

    function office(s, t) {
      const people = s.staff.filter((p) => !p.away && (p.role === 'design' || p.role === 'sales'));
      const seats = Math.min(6, Math.max(people.length, 2));
      let x = 4;
      for (let i = 0; i < seats; i++) {
        const p = people[i];
        const busy = p && (p.role === 'sales' || (s.project && s.project.phase === 'design'));
        S.desk(g, x, OFFICE_FLOOR, t, busy);
        if (p) {
          const pose = p.stamina < E.TIRED ? 'tired' : 'stand';
          const bob = busy && Math.floor(t * 2 + i) % 2 ? 1 : 0;
          g.drawImage(S.person(p.look, pose), x + 13, OFFICE_FLOOR - 12 - bob);
        }
        x += 21;
      }
      const facX = W - 18;
      if (s.facilities.eda) S.machine(g, 'server', facX - 18, OFFICE_FLOOR, t, !!s.project);
      if (s.facilities.lounge) S.machine(g, 'lounge', facX, OFFICE_FLOOR, t, false);
      if (people.length > seats) {
        R(g, 2, 11, 18, 6, C.ink);
        R(g, 3, 12, Math.min(16, (people.length - seats) * 3), 4, C.yellow);
      }
    }

    function cleanroom(s, t) {
      const b = shownBuilding(s);
      const lines = s.lines.filter((l) => E.NODES[l.node].building === b);
      const slots = E.BUILDINGS[b].slots;
      const step = Math.floor((W - 8) / slots);
      const busyNodes = new Set(s.wip.map((w) => w.node));
      // overhead track
      if (s.facilities.amhs) {
        R(g, 0, ROOM_TOP + 4, W, 1, C.steelDark);
        R(g, 0, ROOM_TOP + 5, W, 1, C.steel);
      }
      for (let i = 0; i < slots; i++) {
        const x = 4 + i * step + Math.floor((step - 16) / 2);
        const l = lines[i];
        if (!l) {
          // empty bay: floor marks only
          R(g, x, MACHINE_FLOOR - 1, 16, 1, C.cleanDark);
          R(g, x, MACHINE_FLOOR - 4, 1, 3, C.cleanDark);
          R(g, x + 15, MACHINE_FLOOR - 4, 1, 3, C.cleanDark);
          continue;
        }
        if (l.ready > s.day) {
          // under construction: scaffolding and a progress bar
          const lead = E.lineLead(l.node);
          const done = 1 - Math.max(0, l.ready - s.day) / lead;
          R(g, x, MACHINE_FLOOR - 20, 16, 20, '#f6e7c8');
          for (let k = 0; k < 4; k++) R(g, x + k * 5, MACHINE_FLOOR - 20, 1, 20, C.amber);
          R(g, x, MACHINE_FLOOR - 14, 16, 1, C.amber);
          R(g, x, MACHINE_FLOOR - 7, 16, 1, C.amber);
          R(g, x, MACHINE_FLOOR - 24, 16, 2, C.ink);
          R(g, x + 1, MACHINE_FLOOR - 23, Math.round(14 * done), 1, C.green);
          continue;
        }
        const kind = b === 'euv' ? (i % 2 ? 'litho' : 'etch') : KINDS[i % KINDS.length];
        S.machine(g, kind, x, MACHINE_FLOOR, t + i * 0.37, busyNodes.has(l.node));
        // node color stripe
        const hue = ['#9aa6b8', '#7ee0a1', '#5b8def', '#4fd1c5', '#9b7bff', '#ff8a65', '#ffd166'][l.node];
        R(g, x, MACHINE_FLOOR, 16, 1, hue);
      }
      // lots moving: FOUPs ride the overhead track (or a cart on the floor without AMHS)
      const lots = Math.min(7, Math.ceil(s.wip.length / 2));
      for (let i = 0; i < lots; i++) {
        const x = ((t * (s.facilities.amhs ? 22 : 10) + i * 23) % (W + 10)) - 6;
        if (s.facilities.amhs) S.foup(g, x, ROOM_TOP + 7, i % 3 ? C.amber : C.teal);
        else S.foup(g, x, WALK_FLOOR - 4, i % 3 ? C.amber : C.teal);
      }
      // fab people in bunny suits walk between the tools
      const fab = s.staff.filter((p) => !p.away && (p.role === 'process' || p.role === 'equip' || p.role === 'quality'));
      fab.slice(0, 7).forEach((p, i) => {
        const span = W - 20;
        const speed = 0.12 + (i % 3) * 0.04;
        const phase = (t * speed + i * 0.29) % 2;
        const tired = p.stamina < E.TIRED;
        // Tired people stop and sweat; the cleanroom still needs the suit.
        const x = tired ? 10 + ((i * 37) % (W - 30)) : 6 + (phase < 1 ? phase : 2 - phase) * span;
        const walk = !tired && Math.floor(t * 4 + i) % 2 === 0;
        g.drawImage(S.person(p.look, walk ? 'suitWalk' : 'suit'), Math.round(x), WALK_FLOOR - 12);
        if (tired && Math.floor(t * 2 + i) % 2 === 0) S.rect(g, Math.round(x) + 9, WALK_FLOOR - 14, 1, 2, '#5bc8ff');
      });
    }

    function truck(t) {
      if (truckAt < 0) return;
      const x = -24 + (t - truckAt) * 55;
      if (x > W + 4) {
        truckAt = -1;
        return;
      }
      S.truck(g, x, ROAD + 7);
    }

    function draw(s, t) {
      sky(s, t);
      building(s);
      office(s, t);
      cleanroom(s, t);
      truck(t);
      if (s.halt > 0 && Math.floor(t * 2) % 2 === 0) R(g, 0, ROOM_TOP, W, 2, C.red);
    }

    return {
      draw,
      shownBuilding,
      cycleView,
      ship(t) {
        truckAt = t;
      },
      // Positions (as fractions of the stage) for floating numbers.
      spot(name) {
        if (name === 'office') return { x: 0.32, y: 0.3 };
        if (name === 'road') return { x: 0.5, y: 0.86 };
        return { x: 0.5, y: 0.62 };
      },
    };
  }

  root.FabScene = { create, W, H };
})(window);
