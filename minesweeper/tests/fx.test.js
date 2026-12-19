// Run: node --test "minesweeper/tests/*.test.js"
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');
const Fx = require('../fx.js');

// 5x5 board, one mine in the bottom-right corner:
//  0  1  2  3  4
//  5  6  7  8  9
// 10 11 12 13 14
// 15 16 17 18 19
// 20 21 22 23 24*
function board(mines) {
  const game = E.createGame({ width: 5, height: 5, mines: mines.length });
  const mask = new Array(25).fill(false);
  for (const i of mines) mask[i] = true;
  E.startWithMines(game, mask, 0);
  return game;
}
const sound = (action, game, index, result) => Fx.soundFor(action, result, E.cellView(game, index));

test('a blank area that floods open is a cascade; a single number is a dig with its count', () => {
  const game = board([24, 22]);
  const number = E.reveal(game, 18, { now: 1 });
  assert.deepEqual(number.changed, [18]);
  assert.deepEqual(sound('dig', game, 18, number), { name: 'dig', arg: 2 });

  const flood = E.reveal(game, 0, { now: 2 });
  assert.ok(flood.changed.length >= Fx.CASCADE_AT);
  assert.deepEqual(sound('dig', game, 0, flood), { name: 'cascade', arg: flood.changed.length });
});

test('flags and unflags have their own sounds; refused moves say no, harmless ones stay quiet', () => {
  const game = board([24, 22]);
  const up = E.toggleFlag(game, 23);
  assert.deepEqual(sound('flag', game, 23, up), { name: 'flag', arg: 0 });
  const blocked = E.reveal(game, 23, { now: 1 });
  assert.equal(blocked.reason, 'flagged');
  assert.deepEqual(Fx.soundFor('dig', blocked, null), { name: 'nope', arg: 0 });
  const down = E.toggleFlag(game, 23);
  assert.deepEqual(sound('flag', game, 23, down), { name: 'unflag', arg: 0 });

  E.reveal(game, 18, { now: 2 });
  assert.deepEqual(Fx.soundFor('flag', E.toggleFlag(game, 18), null), { name: 'nope', arg: 0 });
  assert.deepEqual(Fx.soundFor('chord', E.chord(game, 18, { now: 3 }), null), { name: 'nope', arg: 0 }, 'flag count mismatch');
  E.reveal(game, 0, { now: 4 });
  assert.equal(game.status, 'playing');
  assert.equal(Fx.soundFor('chord', E.chord(game, 0, { now: 5 }), null), null, 'tapping open soil is silent');
});

test('chord, loss and win', () => {
  // Cell 4 sits behind numbers, so the chord below cannot finish the board.
  const game = board([3, 9, 12, 24]);
  E.reveal(game, 18, { now: 1 });
  E.toggleFlag(game, 24);
  E.toggleFlag(game, 12);
  const chorded = E.chord(game, 18, { now: 2 });
  assert.equal(chorded.outcome, 'opened');
  assert.deepEqual(sound('chord', game, 18, chorded), { name: 'chord', arg: chorded.changed.length });

  const lost = board([24, 12]);
  const boom = E.reveal(lost, 12, { now: 1 });
  assert.equal(Fx.soundFor('dig', boom, E.cellView(lost, 12)).name, 'boom');

  const won = board([24]);
  const clear = E.reveal(won, 0, { now: 1 });
  assert.equal(clear.outcome, 'won');
  assert.equal(sound('dig', won, 0, clear).name, 'win');
});

test('the wave grows ring by ring from the touched cell', () => {
  const width = 5;
  const all = [...Array(25).keys()];
  const delays = Fx.waveDelays(all, 12, width);
  assert.equal(delays[12], 0);
  for (const i of [6, 7, 8, 11, 13, 16, 17, 18]) assert.equal(delays[i], Fx.WAVE_STEP);
  for (const i of [0, 4, 20, 24, 2, 10]) assert.equal(delays[i], 2 * Fx.WAVE_STEP);
  assert.deepEqual(Fx.waveDelays([], 0, width), []);
  assert.deepEqual(Fx.waveDelays([3], 3, width), [0]);
});

test('a huge area still finishes its wave within WAVE_MAX', () => {
  const width = 30;
  const all = [...Array(30 * 30).keys()];
  const delays = Fx.waveDelays(all, 0, width);
  assert.equal(Math.max(...delays), Fx.WAVE_MAX);
  assert.ok(delays[1] > 0 && delays[1] < Fx.WAVE_STEP, 'steps shrink to fit');
  assert.ok(delays[31] === delays[1] && delays[2] > delays[1]);
  const short = Fx.waveDelays(all, 0, width, { step: 10, max: 100 });
  assert.equal(Math.max(...short), 100);
});
