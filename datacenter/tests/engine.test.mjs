import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../engine.js';

function advance(state, months) {
  for (let i = 0; i < months; i++) {
    assert.ok(g.closeMonth(state));
    assert.ok(g.nextMonth(state));
  }
}

function build(state) {
  const s = g.shortfall(state, state.contracts, g.planned(state));
  for (let i = 0; i < Math.ceil(s.racks / 10); i++) g.invest(state, 'hall');
  for (let i = 0; i < Math.ceil(s.power / 100); i++) g.invest(state, 'power');
  for (let i = 0; i < Math.ceil(s.air / 100); i++) g.invest(state, 'air');
  for (let i = 0; i < Math.ceil(s.liquid / 100); i++) g.invest(state, 'liquid');
  if (s.tier >= 2) g.invest(state, 'spare');
  if (s.tier >= 3) g.invest(state, 'paths');
  const grid = g.shortfall(state, state.contracts, g.planned(state)).grid;
  for (let i = 0; i < Math.ceil(grid / 500); i++) g.invest(state, 'grid');
  if (g.shortfall(state, state.contracts, g.planned(state)).engineer) g.hire(state, 'engineer');
}

test('rack prices reproduce the published at+link Ariake list', () => {
  assert.equal(g.monthly({ racks: 1, kva: 3 }), 24);
  assert.equal(Number(g.monthly({ racks: 1, kva: 4 }).toFixed(1)), 26.4);
  assert.equal(g.setupFee({ racks: 4, kva: 3 }), 60);
  assert.equal(Number(g.monthly({ wholesale: true, kw: 100 }).toFixed(1)), 442.1);
});

test('the fiscal year runs from April to March', () => {
  assert.deepEqual([1, 5, 9, 10, 12].map(g.calendar), [4, 8, 12, 1, 3]);
});

test('a signed contract waits for capacity and starts once it is built', () => {
  const idle = g.newGame();
  g.hire(idle, 'sales');
  assert.ok(g.offers(idle).some(c => c.id === 'W1'));
  assert.ok(g.accept(idle, 'W1'));
  assert.equal(g.accept(idle, g.offers(idle)[0].id), false, 'one order per month');
  advance(idle, 8);
  const waiting = idle.contracts.find(c => c.id === 'W1');
  assert.equal(waiting.active, false);
  assert.equal(g.ledger(idle).wholesale, 0);

  const ready = g.newGame();
  g.hire(ready, 'sales');
  g.accept(ready, 'W1');
  build(ready);
  advance(ready, 8);
  const started = ready.contracts.find(c => c.id === 'W1');
  assert.equal(started.active, true);
  assert.equal(started.began, 9);
  assert.ok(g.ledger(ready).passThrough > 0, 'wholesale power is billed at cost');
});

test('cancel only undoes this month\'s order', () => {
  const state = g.newGame();
  const id = g.offers(state)[0].id;
  g.accept(state, id);
  assert.ok(g.cancel(state));
  assert.equal(g.cancel(state), false);
  assert.ok(g.offers(state).some(c => c.id === id));
});

test('facilities are paid at order and depreciate after completion', () => {
  const state = g.newGame();
  const { cash, assets } = state;
  assert.ok(g.invest(state, 'power'));
  assert.equal(state.cash, cash - g.facilities.power.price);
  advance(state, 2);
  assert.equal(state.power, 200);
  assert.equal(state.assets, assets);
  advance(state, 1);
  assert.equal(state.power, 300);
  assert.equal(g.ledger(state).depreciation, (assets + g.facilities.power.price) / g.LIFE);
});

test('investment rules follow redundancy order and the high-voltage limit', () => {
  const state = g.newGame();
  assert.match(g.blocker(state, 'paths'), /N\+1/);
  g.invest(state, 'spare');
  assert.equal(g.blocker(state, 'paths'), '');
  for (let i = 0; i < 3; i++) assert.ok(g.invest(state, 'grid'));
  assert.equal(g.planned(state).grid, 1900);
  assert.match(g.blocker(state, 'grid'), /特別高圧/);
  state.cash = 100;
  assert.equal(g.blocker(state, 'power'), '資金不足');
});

test('the August outage costs an SLA credit unless the generator test is done', () => {
  const state = g.newGame();
  advance(state, 4);
  g.closeMonth(state);
  const fees = state.contracts.filter(c => c.active).reduce((sum, c) => sum + g.monthly(c), 0);
  assert.equal(state.report.outage, 'down');
  assert.equal(state.report.credit, fees * g.OUTAGE_HOURS / 30);

  const tested = g.newGame();
  assert.ok(g.test(tested));
  advance(tested, 4);
  g.closeMonth(tested);
  assert.equal(tested.report.outage, 'safe');
  assert.equal(tested.report.credit, 0);
});

test('PUE falls as load grows and with aisle containment', () => {
  const state = g.newGame();
  const light = g.ledger(state).pue;
  state.contracts.push({ ...g.clients.R4, id: 'R4', active: true, began: 0, start: 1, signed: 0 });
  const busy = g.ledger(state).pue;
  assert.ok(busy < light);
  state.aisle = true;
  assert.ok(Math.abs(busy - g.ledger(state).pue - 0.08) < 1e-9);
});

test('building beyond staff coverage keeps new contracts from starting', () => {
  const state = g.newGame();
  for (let i = 0; i < 3; i++) g.invest(state, 'power');
  advance(state, 3);
  assert.equal(state.power, 500);
  assert.ok(g.shortfall(state, state.contracts).engineer > 0);
  const pick = g.offers(state).find(c => c.lead === 1);
  g.accept(state, pick.id);
  advance(state, 1);
  assert.equal(state.contracts.at(-1).active, false);
  assert.ok(g.hire(state, 'engineer'));
  assert.equal(state.contracts.at(-1).active, true);
});

test('doing nothing loses money, while steady growth can win with all stars', () => {
  const idle = g.newGame();
  advance(idle, 11);
  g.closeMonth(idle);
  assert.equal(idle.report.final, true);
  assert.equal(idle.report.won, false);

  const state = g.newGame();
  g.test(state);
  g.invest(state, 'aisle');
  g.invest(state, 'outside');
  for (let month = 1; month <= 12; month++) {
    const pick = g.offers(state).filter(c => !c.wholesale).sort((a, b) => b.tier - a.tier)[0];
    if (pick) g.accept(state, pick.id);
    build(state);
    g.closeMonth(state);
    if (month < 12) g.nextMonth(state);
  }
  assert.equal(state.report.won, true);
  assert.deepEqual(state.report.stars, [true, true, true]);
});

test('running out of cash ends the year early', () => {
  const state = g.newGame();
  state.cash = 10;
  g.closeMonth(state);
  assert.equal(state.report.final, true);
  assert.equal(g.nextMonth(state), false);
});
