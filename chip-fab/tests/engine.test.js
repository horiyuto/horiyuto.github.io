// node --test "chip-fab/tests/*.test.js"
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');

const run = (s, days) => {
  const events = [];
  for (let i = 0; i < days; i++) events.push(...E.tick(s));
  return events;
};
const foundryOffer = (s, qty) => {
  const o = { id: s.nextId++, kind: 'foundry', customer: 'テスト', node: 0, qty, price: 6, months: 3, posted: s.day, prepay: 0 };
  s.offers.push(o);
  return o;
};

test('a new company starts with two paid-off 350nm lines, three people and open offers', () => {
  const s = E.newGame(1);
  assert.equal(s.lines.length, 2);
  assert.ok(s.lines.every((l) => l.node === 0 && l.ready === 0));
  assert.equal(s.staff.length, 3);
  assert.ok(s.offers.length >= 5);
  assert.equal(s.cash, 12);
});

test('the first delivery of an order that fits is complete, and the contract ends on time', () => {
  const s = E.newGame(2);
  s.offers = [];
  const o = foundryOffer(s, 400);
  const r = E.accept(s, o.id);
  assert.ok(r.ok);
  const c = r.contract;
  assert.equal(c.firstDue % E.MONTH, 0);
  assert.ok(c.firstDue - s.day >= E.leadDays(s, 0, 'foundry'), 'first shipment waits for one fab cycle');
  const events = run(s, c.firstDue + E.MONTH * 3);
  const mine = (type) => events.filter((e) => e.type === type && e.contract.id === c.id);
  assert.equal(mine('short').length, 0);
  assert.equal(mine('ship').length, 3);
  assert.equal(mine('contractDone').length, 1);
  assert.equal(c.shipped, 400 * 3);
});

test('half an order halves the volume (foundry wafers stay in whole lots)', () => {
  const s = E.newGame(3);
  s.offers = [];
  const o = foundryOffer(s, 350);
  const r = E.accept(s, o.id, null, true);
  assert.ok(r.ok && r.contract.half);
  assert.equal(r.contract.qty % E.LOT, 0);
  assert.equal(r.contract.qty, 175);
});

test('an old line can be re-tooled for a newer generation at 75% of a new line, and stops meanwhile', () => {
  const s = E.newGame(4);
  s.cash = 100;
  const line = s.lines[0];
  assert.equal(E.convertLine(s, line.id, 1).ok, false, 'needs the generation first');
  s.unlocked.push(1);
  const before = s.cash;
  const r = E.convertLine(s, line.id, 1);
  assert.ok(r.ok);
  assert.equal(r.cost, E.NODES[1].line * E.CONVERT);
  assert.equal(before - s.cash, r.cost);
  assert.equal(line.node, 1);
  assert.equal(line.from, 0);
  assert.equal(line.ready, s.day + E.lineLead(1));
  assert.equal(E.capacity(s, 1), 0);
  assert.equal(E.convertLine(s, s.lines[1].id, 2).ok, false, '300mm generations need the 300mm building');
});

test('chip prices follow wafer cost per good die: cents for old MCUs, far more for AI chips', () => {
  const mcu = E.listPrice('mcu', 0);
  const ai = E.listPrice('ai', 5);
  assert.ok(mcu > 50 && mcu < 400, `MCU ${mcu} yen`);
  assert.ok(ai > 100000, `AI ${ai} yen`);
  for (const t of E.TYPE_KEYS) for (const n of E.TYPES[t].nodes) assert.ok(Number.isFinite(E.listPrice(t, n)) && E.listPrice(t, n) > 0);
});

test('net profit takes penalties, interest and disasters off and adds subsidies', () => {
  const s = E.newGame(5);
  s.offers = [];
  s.debt = 100;
  s.cash = 200;
  run(s, 10);
  s.ledger.penalty += 1;
  s.ledger.other += 0.5;
  s.ledger.subsidy += 2;
  const month = run(s, 20).find((e) => e.type === 'month').report;
  assert.ok(month.interest > 0);
  assert.ok(Math.abs(month.net - (month.op - month.penalty - month.interest - month.other + month.subsidy)) < 1e-9);
  assert.ok(Math.abs(month.cashIn - (month.net + month.depr)) < 1e-9);
});

test('three month ends in the red close the company, and nothing moves after that', () => {
  const s = E.newGame(6);
  s.cash = -5;
  s.offers = [];
  const months = run(s, E.MONTH * 3).filter((e) => e.type === 'month');
  assert.equal(months.length, 3);
  assert.deepEqual(months.map((m) => m.red), [1, 2, 3]);
  assert.equal(s.over, true);
  assert.deepEqual(E.tick(s), []);
  assert.equal(E.hire(s, s.candidates[0].id).ok, false);
});

test('saves load back to the same game and continue identically; other versions are refused', () => {
  const a = E.newGame(7);
  run(a, 75);
  const b = E.load(E.save(a));
  run(a, 200);
  run(b, 200);
  assert.equal(E.save(a), E.save(b));
  assert.equal(E.load(JSON.stringify(Object.assign(JSON.parse(E.save(a)), { v: 1 }))), null);
  assert.equal(E.load('not json'), null);
});

test('a simple player runs five years without NaN and its numbers stay sane', () => {
  const s = E.newGame(8);
  for (let day = 0; day < E.MONTH * 60 && !s.over; day++) {
    E.tick(s);
    if (s.pending) E.decide(s, true);
    if (day % 10 === 0) {
      for (const o of s.offers.slice()) {
        const node = o.kind === 'own' ? (E.bestChip(s, o) || {}).node : o.node;
        if (node == null) continue;
        const need = o.kind === 'own' ? 0 : o.qty;
        if (E.committed(s, node) + need < E.effCap(s, node) * 0.9) E.accept(s, o.id);
      }
      if (!s.project && s.cash > 5) E.startDesign(s, 'mcu', Math.max(...s.unlocked.filter((n) => E.TYPES.mcu.nodes.includes(n))), 'ind');
    }
  }
  const nums = [s.cash, s.rep, s.debt, ...s.history.flatMap((h) => Object.values(h).filter((v) => typeof v === 'number'))];
  assert.ok(nums.every(Number.isFinite));
  assert.ok(s.chips.length > 0 && s.stats.shipped > 0);
});
