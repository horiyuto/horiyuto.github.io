// DOM-free rules for ほりほりスイーパー. Loaded as a classic script in the browser
// (window.MinesEngine) and via require() in Node tests.
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MinesEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LEVELS = Object.freeze({
    easy: Object.freeze({ width: 9, height: 9, mines: 10 }),
    normal: Object.freeze({ width: 16, height: 16, mines: 40 }),
    hard: Object.freeze({ width: 30, height: 16, mines: 99 }),
  });
  const LIMITS = Object.freeze({ minSide: 5, maxSide: 30, minMines: 1 });
  const HIDDEN = 0;
  const FLAGGED = 1;
  const OPEN = 2;

  // Leave room for the first dig and its eight neighbours.
  function maxMines(width, height) {
    return width * height - 9;
  }

  function toInt(value) {
    if (typeof value === 'string') {
      const text = value.trim();
      if (!/^-?\d+$/.test(text)) return null;
      value = Number(text);
    }
    return Number.isSafeInteger(value) ? value : null;
  }

  function validateConfig(input) {
    const source = input || {};
    const width = toInt(source.width);
    const height = toInt(source.height);
    const mines = toInt(source.mines);
    const { minSide, maxSide, minMines } = LIMITS;
    const errors = {};
    if (width === null || width < minSide || width > maxSide) {
      errors.width = `横のマスは${minSide}〜${maxSide}の整数にしてください`;
    }
    if (height === null || height < minSide || height > maxSide) {
      errors.height = `縦のマスは${minSide}〜${maxSide}の整数にしてください`;
    }
    if (mines === null) {
      errors.mines = 'ボムの数は整数にしてください';
    } else if (!errors.width && !errors.height) {
      const max = maxMines(width, height);
      if (mines < minMines || mines > max) errors.mines = `ボムの数は${minMines}〜${max}にしてください`;
    } else if (mines < minMines) {
      errors.mines = `ボムの数は${minMines}以上にしてください`;
    }
    return Object.keys(errors).length
      ? { ok: false, errors }
      : { ok: true, config: { width, height, mines } };
  }

  // Wide boards are turned on their side on tall screens; the game is equivalent.
  function orient(config, preferTall) {
    if (preferTall && config.width > config.height) {
      return { width: config.height, height: config.width, mines: config.mines };
    }
    return { width: config.width, height: config.height, mines: config.mines };
  }

  function neighbors(width, height, index) {
    const x = index % width;
    const y = (index - x) / width;
    const out = [];
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= height) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        if ((dx || dy) && nx >= 0 && nx < width) out.push(ny * width + nx);
      }
    }
    return out;
  }

  // Mulberry32 seeded from a number or string; used for reproducible boards (?seed=).
  function createRng(seed) {
    let a;
    if (typeof seed === 'number' && Number.isFinite(seed)) {
      a = Math.trunc(seed) >>> 0;
    } else {
      a = 0x811c9dc5;
      for (const ch of String(seed)) a = Math.imul(a ^ ch.codePointAt(0), 0x01000193) >>> 0;
    }
    return function rng() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Returns a mine mask. safeIndex and (when there is room) its neighbours stay clear.
  function placeMines(width, height, mines, safeIndex, rng) {
    const total = width * height;
    const random = rng || Math.random;
    if (!Number.isInteger(safeIndex) || safeIndex < 0 || safeIndex >= total) {
      throw new RangeError(`safeIndex ${safeIndex} is outside the ${width}x${height} board`);
    }
    if (!Number.isInteger(mines) || mines < 0 || mines > total - 1) {
      throw new RangeError(`${mines} mines do not fit on a ${width}x${height} board with one safe cell`);
    }
    let clear = new Set([safeIndex, ...neighbors(width, height, safeIndex)]);
    if (total - clear.size < mines) clear = new Set([safeIndex]);
    const pool = [];
    for (let i = 0; i < total; i++) if (!clear.has(i)) pool.push(i);
    for (let i = 0; i < mines; i++) {
      const span = pool.length - i;
      const j = i + Math.min(span - 1, Math.floor(random() * span));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    const mask = new Uint8Array(total);
    for (let i = 0; i < mines; i++) mask[pool[i]] = 1;
    return mask;
  }

  function countAdjacent(width, height, mask) {
    const counts = new Uint8Array(mask.length);
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      for (const n of neighbors(width, height, i)) counts[n]++;
    }
    return counts;
  }

  function createGame(config) {
    const checked = validateConfig(config);
    if (!checked.ok) throw new RangeError(Object.values(checked.errors).join(' / '));
    const { width, height, mines } = checked.config;
    const total = width * height;
    return {
      width,
      height,
      mines,
      total,
      status: 'ready',
      mine: null,
      counts: null,
      view: new Uint8Array(total),
      flags: 0,
      opened: 0,
      exploded: -1,
      startedAt: null,
      endedAt: null,
    };
  }

  // Starts a game from a known mine mask (used by reveal() and by tests/replays).
  function startWithMines(game, mask, now) {
    if (game.status !== 'ready') throw new Error('the game has already started');
    if (!mask || mask.length !== game.total) throw new RangeError('mine mask size does not match the board');
    let count = 0;
    for (let i = 0; i < mask.length; i++) if (mask[i]) count++;
    if (count !== game.mines) throw new RangeError(`mask has ${count} mines, expected ${game.mines}`);
    game.mine = Uint8Array.from(mask, (v) => (v ? 1 : 0));
    game.counts = countAdjacent(game.width, game.height, game.mine);
    game.status = 'playing';
    game.startedAt = now === undefined ? Date.now() : now;
    return game;
  }

  function isFinished(game) {
    return game.status === 'won' || game.status === 'lost';
  }

  function ignored(reason, extra) {
    return Object.assign({ outcome: 'ignored', reason, changed: [] }, extra);
  }

  function inRange(game, index) {
    return Number.isInteger(index) && index >= 0 && index < game.total;
  }

  function clock(opts) {
    return opts && opts.now !== undefined ? opts.now : Date.now();
  }

  function lose(game, hitIndex, opts) {
    game.status = 'lost';
    game.exploded = hitIndex;
    game.endedAt = clock(opts);
    const changed = [];
    for (let i = 0; i < game.total; i++) {
      if (game.mine[i] || game.view[i] === FLAGGED) changed.push(i);
    }
    return { outcome: 'lost', changed };
  }

  function win(game, changed, opts) {
    game.status = 'won';
    game.endedAt = clock(opts);
    for (let i = 0; i < game.total; i++) {
      if (game.mine[i] && game.view[i] !== FLAGGED) {
        game.view[i] = FLAGGED;
        changed.push(i);
      }
    }
    game.flags = game.mines;
    return { outcome: 'won', changed };
  }

  // Opens the given hidden cells and flood-fills from any blank (0) cell.
  function openCells(game, targets, opts) {
    const hitIndex = targets.find((i) => game.mine[i]);
    if (hitIndex !== undefined) return lose(game, hitIndex, opts);
    const changed = [];
    const stack = targets.slice();
    while (stack.length) {
      const i = stack.pop();
      if (game.view[i] !== HIDDEN) continue;
      game.view[i] = OPEN;
      game.opened++;
      changed.push(i);
      if (game.counts[i] === 0) {
        for (const n of neighbors(game.width, game.height, i)) {
          if (game.view[n] === HIDDEN) stack.push(n);
        }
      }
    }
    if (game.opened === game.total - game.mines) return win(game, changed, opts);
    return { outcome: 'opened', changed };
  }

  function reveal(game, index, opts) {
    if (!inRange(game, index)) return ignored('range');
    if (isFinished(game)) return ignored('finished');
    if (game.view[index] === FLAGGED) return ignored('flagged');
    if (game.view[index] === OPEN) return ignored('open');
    if (game.status === 'ready') {
      const mask = placeMines(game.width, game.height, game.mines, index, opts && opts.rng);
      startWithMines(game, mask, clock(opts));
    }
    return openCells(game, [index], opts);
  }

  function toggleFlag(game, index) {
    if (!inRange(game, index)) return ignored('range');
    if (isFinished(game)) return ignored('finished');
    if (game.view[index] === OPEN) return ignored('open');
    const flagging = game.view[index] === HIDDEN;
    game.view[index] = flagging ? FLAGGED : HIDDEN;
    game.flags += flagging ? 1 : -1;
    return { outcome: flagging ? 'flagged' : 'unflagged', changed: [index] };
  }

  // Opens every unflagged neighbour of a number once the flags around it match the number.
  function chord(game, index, opts) {
    if (!inRange(game, index)) return ignored('range');
    if (isFinished(game)) return ignored('finished');
    if (game.view[index] !== OPEN) return ignored('not-open');
    const count = game.counts[index];
    if (count === 0) return ignored('blank');
    const around = neighbors(game.width, game.height, index);
    const flagged = around.filter((n) => game.view[n] === FLAGGED).length;
    const targets = around.filter((n) => game.view[n] === HIDDEN);
    if (flagged !== count) return ignored('flag-mismatch', { flagged, count, targets });
    if (!targets.length) return ignored('nothing');
    return openCells(game, targets, opts);
  }

  // What the player is allowed to see in a cell.
  function cellView(game, index) {
    const v = game.view[index];
    if (game.status === 'lost') {
      if (index === game.exploded) return { kind: 'boom' };
      if (v === FLAGGED) return { kind: game.mine[index] ? 'flag' : 'wrong' };
      if (game.mine[index]) return { kind: 'mine' };
    }
    if (v === FLAGGED) return { kind: 'flag' };
    if (v === OPEN) return { kind: 'open', count: game.counts[index] };
    return { kind: 'hidden' };
  }

  function remainingMines(game) {
    return game.mines - game.flags;
  }

  function elapsedMs(game, now) {
    if (game.startedAt === null) return 0;
    const end = game.endedAt !== null ? game.endedAt : now;
    return Math.max(0, end - game.startedAt);
  }

  return Object.freeze({
    LEVELS,
    LIMITS,
    HIDDEN,
    FLAGGED,
    OPEN,
    maxMines,
    validateConfig,
    orient,
    neighbors,
    createRng,
    placeMines,
    countAdjacent,
    createGame,
    startWithMines,
    isFinished,
    reveal,
    toggleFlag,
    chord,
    cellView,
    remainingMines,
    elapsedMs,
  });
});
