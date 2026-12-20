import test from 'node:test';
import assert from 'node:assert/strict';
import { accept, cancel, closeMonth, goal, invest, ledger, newGame, nextMonth } from '../engine.js';

test('不足中は決算できず、設備と人員を補えば投資を二重計上せずに入金する', () => {
  const s = newGame();
  assert.ok(accept(s, 2));
  assert.deepEqual(ledger(s).short, [1, 2, 2, 1]);
  assert.equal(accept(s, 0), false);
  for (let i = 0; i < 3; i++) {
    assert.equal(closeMonth(s), false);
    assert.ok(invest(s, 'build', i));
  }
  assert.equal(closeMonth(s), false);
  assert.ok(invest(s, 'train', 0));
  assert.ok(closeMonth(s));
  assert.equal(s.report.balance, 300 - 60 - 40 - 45 - 28 + 148 - 24 - 24 - 16);
  assert.equal(closeMonth(s), false);
  assert.equal(invest(s, 'hire'), false);
  const resume = structuredClone(s);
  assert.ok(nextMonth(resume));
  assert.equal(resume.cash, s.report.balance);
  assert.equal(resume.spent, 0);
  assert.equal(cancel(resume), false);
});

test('受注の変更で設備投資を巻き戻さず、資金不足なら購入できない', () => {
  const s = newGame();
  accept(s, 2);
  for (let i = 0; i < 5; i++) invest(s, 'build', 0);
  assert.equal(invest(s, 'hire'), false);
  assert.ok(cancel(s));
  assert.equal(s.cash, 0);
  assert.equal(s.units[0], 6);
  assert.ok(accept(s, 0));
  assert.deepEqual(ledger(s).load, [2, 3, 2, 1]);
});

test('契約最終月も売上と経験が入り、翌月は空き容量だけが増える', () => {
  const s = newGame();
  accept(s, 0);
  for (let i = 0; i < 3; i++) {
    closeMonth(s);
    assert.equal(s.report.sales, 64);
    assert.equal(s.report.expired.length, i === 2 ? 1 : 0);
    nextMonth(s);
  }
  assert.deepEqual(ledger(s).load, [0, 0, 0, 0]);
  assert.equal(ledger(s).capacity[3], 4);
  closeMonth(s);
  assert.equal(s.report.sales, 0);
  assert.deepEqual(s.xp, [3]);
});

test('12月の決算で目標を達成でき、資金が尽きた場合も経営を終了する', () => {
  const s = newGame();
  for (let month = 1; month <= 12; month++) {
    assert.ok(accept(s, 1));
    if (month === 12) assert.equal(s.contracts.at(-1).remaining, 1);
    for (let i = 0; i < 4; i++) {
      while (ledger(s).short[i]) assert.ok(invest(s, i === 3 ? 'hire' : 'build', i));
    }
    assert.ok(closeMonth(s));
    assert.equal(nextMonth(s), month < 12);
  }
  assert.ok(s.report.final && s.report.balance >= goal);
  const lost = newGame();
  lost.cash = 1;
  closeMonth(lost);
  assert.ok(lost.report.final && lost.report.balance < 0);
  assert.equal(nextMonth(lost), false);
});
