// Run: node --test minesweeper/tests/engine.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');

// 5x5 index map:
//  0  1  2  3  4
//  5  6  7  8  9
// 10 11 12 13 14
// 15 16 17 18 19
// 20 21 22 23 24
function boardWith(mines, size = 5) {
  const game = E.createGame({ width: size, height: size, mines: mines.length });
  const mask = new Uint8Array(size * size);
  for (const i of mines) mask[i] = 1;
  return E.startWithMines(game, mask, 1000);
}

const sorted = (list) => [...list].sort((a, b) => a - b);

test('validateConfig accepts presets and the edges of the custom range', () => {
  for (const level of Object.values(E.LEVELS)) assert.equal(E.validateConfig(level).ok, true);
  assert.deepEqual(E.validateConfig({ width: '5', height: ' 30 ', mines: '1' }), {
    ok: true,
    config: { width: 5, height: 30, mines: 1 },
  });
  assert.equal(E.validateConfig({ width: 30, height: 30, mines: 891 }).ok, true);
});

test('validateConfig reports every invalid field instead of clamping', () => {
  const out = E.validateConfig({ width: 4, height: 31, mines: 0 });
  assert.equal(out.ok, false);
  assert.match(out.errors.width, /5〜30/);
  assert.match(out.errors.height, /5〜30/);
  assert.match(out.errors.mines, /1以上/);

  const tooMany = E.validateConfig({ width: 5, height: 5, mines: 17 });
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.errors.mines, /1〜16/);

  for (const bad of ['', 'abc', '8.5', null, undefined, 7.5, NaN, Infinity]) {
    assert.equal(E.validateConfig({ width: bad, height: 9, mines: 10 }).ok, false, `width ${bad}`);
  }
  assert.throws(() => E.createGame({ width: 9, height: 9, mines: 73 }), RangeError);
});

test('neighbors handles corners, edges and the interior', () => {
  assert.deepEqual(sorted(E.neighbors(5, 5, 0)), [1, 5, 6]);
  assert.deepEqual(sorted(E.neighbors(5, 5, 4)), [3, 8, 9]);
  assert.deepEqual(sorted(E.neighbors(5, 5, 24)), [18, 19, 23]);
  assert.deepEqual(sorted(E.neighbors(5, 5, 2)), [1, 3, 6, 7, 8]);
  assert.deepEqual(sorted(E.neighbors(5, 5, 12)), [6, 7, 8, 11, 13, 16, 17, 18]);
  assert.deepEqual(sorted(E.neighbors(7, 5, 13)), [5, 6, 12, 19, 20]);
});

test('placeMines keeps the first cell and its neighbours clear', () => {
  const { width, height, mines } = E.LEVELS.hard;
  const positions = [0, width - 1, width * height - 1, width * (height - 1), 7 * width + 12, 31];
  for (let seed = 1; seed <= 150; seed++) {
    for (const safe of positions) {
      const mask = E.placeMines(width, height, mines, safe, E.createRng(seed));
      assert.equal(mask.reduce((a, b) => a + b, 0), mines);
      assert.equal(mask[safe], 0);
      for (const n of E.neighbors(width, height, safe)) assert.equal(mask[n], 0);
    }
  }
});

test('placeMines falls back to one safe cell when the board is too dense', () => {
  const mask = E.placeMines(3, 3, 8, 4, E.createRng(9));
  assert.equal(mask[4], 0);
  assert.equal(mask.reduce((a, b) => a + b, 0), 8);
  assert.throws(() => E.placeMines(3, 3, 9, 4), RangeError);
  assert.throws(() => E.placeMines(3, 3, 1, 9), RangeError);
  assert.throws(() => E.placeMines(3, 3, 1, -1), RangeError);
});

test('placeMines is reproducible and tolerates an rng that returns 1', () => {
  const a = E.placeMines(16, 16, 40, 100, E.createRng('abc'));
  const b = E.placeMines(16, 16, 40, 100, E.createRng('abc'));
  assert.deepEqual(a, b);
  const edge = E.placeMines(9, 9, 10, 40, () => 1);
  assert.equal(edge.reduce((x, y) => x + y, 0), 10);
});

test('countAdjacent counts the eight surrounding mines', () => {
  const mask = new Uint8Array(25);
  for (const i of [0, 2, 12]) mask[i] = 1;
  const counts = E.countAdjacent(5, 5, mask);
  assert.equal(counts[1], 2);
  assert.equal(counts[6], 3);
  assert.equal(counts[7], 2);
  assert.equal(counts[24], 0);
});

test('the first dig never loses and opens a blank area on every preset', () => {
  for (const [name, level] of Object.entries(E.LEVELS)) {
    for (let seed = 0; seed < 60; seed++) {
      const game = E.createGame(level);
      const first = (seed * 37) % game.total;
      const result = E.reveal(game, first, { rng: E.createRng(seed), now: 5 });
      assert.notEqual(result.outcome, 'lost', `${name} seed ${seed}`);
      assert.equal(game.counts[first], 0);
      assert.ok(game.opened >= 4, `${name} opened ${game.opened}`);
      assert.equal(game.startedAt, 5);
    }
  }
});

test('the densest custom board can be cleared by the first dig', () => {
  const game = E.createGame({ width: 5, height: 5, mines: 16 });
  const result = E.reveal(game, 12, { rng: E.createRng(3), now: 0 });
  assert.equal(result.outcome, 'won');
  assert.equal(game.opened, 9);
});

test('flood fill stops at numbers and does not open flagged cells', () => {
  const game = boardWith([2, 7, 12, 17, 22]);
  const flood = E.reveal(game, 0);
  assert.equal(flood.outcome, 'opened');
  assert.deepEqual(sorted(flood.changed), [0, 1, 5, 6, 10, 11, 15, 16, 20, 21]);

  const blocked = boardWith([2, 7, 12, 17, 22]);
  E.toggleFlag(blocked, 5);
  assert.deepEqual(sorted(E.reveal(blocked, 0).changed), [0, 1, 6]);
  assert.equal(E.cellView(blocked, 5).kind, 'flag');
});

test('reveal explains why an action was ignored', () => {
  const game = boardWith([2, 7, 12, 17, 22]);
  E.toggleFlag(game, 3);
  assert.equal(E.reveal(game, 3).reason, 'flagged');
  E.reveal(game, 0);
  assert.equal(E.reveal(game, 0).reason, 'open');
  assert.equal(E.reveal(game, 25).reason, 'range');
  assert.equal(E.reveal(game, -1).reason, 'range');
  assert.equal(E.reveal(game, 1.5).reason, 'range');
});

test('flags toggle, may exceed the mine count, and cannot go on open cells', () => {
  const game = E.createGame({ width: 5, height: 5, mines: 1 });
  assert.equal(E.toggleFlag(game, 0).outcome, 'flagged');
  assert.equal(E.toggleFlag(game, 1).outcome, 'flagged');
  assert.equal(E.remainingMines(game), -1);
  assert.equal(E.toggleFlag(game, 1).outcome, 'unflagged');
  assert.equal(E.remainingMines(game), 0);
  assert.equal(game.status, 'ready', 'flagging does not start the clock');

  const started = boardWith([0, 2]);
  E.reveal(started, 1);
  assert.equal(E.toggleFlag(started, 1).reason, 'open');
});

test('chord opens neighbours only when the flags match the number', () => {
  const game = boardWith([0, 2]);
  E.reveal(game, 1);
  E.toggleFlag(game, 0);
  const short = E.chord(game, 1);
  assert.equal(short.reason, 'flag-mismatch');
  assert.equal(short.flagged, 1);
  assert.equal(short.count, 2);
  E.toggleFlag(game, 2);
  const opened = E.chord(game, 1);
  assert.equal(opened.outcome, 'opened');
  assert.deepEqual(sorted(opened.changed), [5, 6, 7]);
  assert.equal(E.chord(game, 1).reason, 'nothing');
  assert.equal(E.chord(game, 3).reason, 'not-open');
});

test('chord with a wrong flag loses and shows the mistake', () => {
  const game = boardWith([0, 2]);
  E.reveal(game, 1);
  E.toggleFlag(game, 0);
  E.toggleFlag(game, 5);
  const result = E.chord(game, 1, { now: 4000 });
  assert.equal(result.outcome, 'lost');
  assert.equal(game.exploded, 2);
  assert.equal(E.cellView(game, 2).kind, 'boom');
  assert.equal(E.cellView(game, 0).kind, 'flag');
  assert.equal(E.cellView(game, 5).kind, 'wrong');
  assert.equal(E.cellView(game, 6).kind, 'hidden');
  assert.deepEqual(sorted(result.changed), [0, 2, 5]);
});

test('chord on a blank cell does nothing', () => {
  const game = boardWith([2, 7, 12, 17, 22]);
  E.reveal(game, 0);
  assert.equal(E.chord(game, 0).reason, 'blank');
});

test('digging a mine loses, reveals every mine and freezes the board', () => {
  const game = boardWith([2, 7, 12, 17, 22]);
  E.reveal(game, 0, { now: 1500 });
  const result = E.reveal(game, 12, { now: 2500 });
  assert.equal(result.outcome, 'lost');
  assert.deepEqual(sorted(result.changed), [2, 7, 12, 17, 22]);
  assert.equal(E.cellView(game, 12).kind, 'boom');
  assert.equal(E.cellView(game, 2).kind, 'mine');
  assert.equal(E.reveal(game, 3).reason, 'finished');
  assert.equal(E.toggleFlag(game, 3).reason, 'finished');
  assert.equal(E.chord(game, 1).reason, 'finished');
});

test('opening every safe cell wins and auto-flags the mines', () => {
  const game = boardWith([2, 7, 12, 17, 22]);
  E.reveal(game, 0);
  E.toggleFlag(game, 7);
  const result = E.reveal(game, 4, { now: 9000 });
  assert.equal(result.outcome, 'won');
  assert.equal(game.status, 'won');
  assert.equal(E.remainingMines(game), 0);
  assert.deepEqual(sorted(result.changed.filter((i) => game.mine[i])), [2, 12, 17, 22]);
  for (const i of [2, 7, 12, 17, 22]) assert.equal(E.cellView(game, i).kind, 'flag');
  assert.equal(E.reveal(game, 2).reason, 'finished');
});

test('elapsedMs starts with the first dig and stops when the game ends', () => {
  const game = E.createGame(E.LEVELS.easy);
  assert.equal(E.elapsedMs(game, 50_000), 0);
  E.reveal(game, 40, { rng: E.createRng(2), now: 1000 });
  assert.equal(E.elapsedMs(game, 4500), 3500);
  const mine = game.mine.indexOf(1);
  E.reveal(game, mine, { now: 6000 });
  assert.equal(E.elapsedMs(game, 99_999), 5000);
});

test('orient stands wide boards up on tall screens without mutating presets', () => {
  assert.deepEqual(E.orient(E.LEVELS.hard, true), { width: 16, height: 30, mines: 99 });
  assert.deepEqual(E.orient(E.LEVELS.hard, false), { width: 30, height: 16, mines: 99 });
  assert.deepEqual(E.orient({ width: 8, height: 12, mines: 9 }, true), { width: 8, height: 12, mines: 9 });
  assert.equal(E.LEVELS.hard.width, 30);
});

test('startWithMines rejects masks that do not match the game', () => {
  const game = E.createGame({ width: 5, height: 5, mines: 2 });
  assert.throws(() => E.startWithMines(game, new Uint8Array(24)), RangeError);
  assert.throws(() => E.startWithMines(game, new Uint8Array(25)), RangeError);
  const mask = new Uint8Array(25);
  mask[0] = mask[1] = 1;
  E.startWithMines(game, mask, 0);
  assert.throws(() => E.startWithMines(game, mask, 0), /already started/);
});
