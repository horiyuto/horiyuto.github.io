import test from 'node:test';
import assert from 'node:assert/strict';
import { Duel, beat, loopEnd, loopBeats, noteAt } from '../score.js';

test('譜面はカウントに戻らず、何周しても同じ拍に斬り返せる', () => {
  let i = 0;
  for (let cycle = 0; cycle < 5; cycle++) {
    const at = loopEnd + cycle * loopBeats;
    while (noteAt(i).at < at) {
      assert.ok(Number.isFinite(noteAt(i).key));
      assert.ok(noteAt(i + 1).time - noteAt(i++).time > 0.25);
    }
    assert.equal(noteAt(i).kind, '斬');
    assert.equal(noteAt(i).time, at * beat);
    assert.equal(noteAt(i + 1).time, (at + 1) * beat);
  }
});

test('弾きは精度で被害が減り、斬りは精度でダメージと崩しが増す', () => {
  const [exact, early, late] = [0, -0.095, 0.095].map(delta => {
    const d = new Duel();
    for (const move of ['弾', '弾', '斬']) d.press(move, d.next.time + delta);
    return d;
  });
  assert.equal(exact.player.hp, 100);
  for (const good of [early, late]) {
    assert.ok(good.player.hp < 100 && good.player.posture > 0);
    assert.ok(good.enemy.hp > exact.enemy.hp && good.enemy.posture < exact.enemy.posture);
  }
});

test('早押し・遅押し・押し間違い・空振り・見逃しを区別し、二重入力を採点しない', () => {
  const duel = new Duel();
  assert.equal(duel.press('弾', -0.1).mark, 'good');
  assert.equal(duel.press('斬', -0.08), undefined);
  assert.equal(duel.press('弾', 0.08), undefined);
  assert.equal(duel.press('弾', beat + 0.1).mark, 'good');
  assert.equal(duel.press('斬', beat * 2).mark, 'extra');
  assert.equal(duel.press('弾', beat * 3).mark, 'miss');
  assert.equal(duel.press('斬', beat * 3 + 0.01), undefined);
  assert.equal(duel.advance(beat * 4 + 0.13).mark, 'miss');
  assert.equal(duel.index, 4);
  assert.equal(duel.combo, 0);
  assert.equal(duel.best, 2);
  assert.equal(duel.extra, 1);
});

test('体幹が崩れると強拍に一度だけ必殺の攻防が来る', () => {
  for (const attack of [true, false]) {
    const duel = new Duel();
    const target = attack ? duel.enemy : duel.player;
    while (!duel.next.special) {
      if (attack) duel.press(duel.next.kind, duel.next.time);
      else duel.advance(duel.next.time + 0.14);
    }
    const { at, kind, time } = duel.next;
    assert.equal(target.posture, 100);
    assert.equal(kind, attack ? '斬' : '弾');
    assert.equal(at % 2, 0);
    assert.deepEqual([...duel.upcoming(at + 4)], [duel.next]);
    const before = target.hp;
    duel.press(kind, time);
    assert.equal(target.posture, 0);
    assert.ok(attack ? before - target.hp > 30 : before === target.hp);
    assert.equal(duel.press(kind, time + 0.01), undefined);
    assert.ok(duel.next.at >= at + 2);
  }
});

test('一本ごとに回復し、1対1なら第三戦、決着後は再判定しない', () => {
  const duel = new Duel();
  for (const win of [false, true, true]) {
    assert.deepEqual([duel.player.hp, duel.enemy.hp, duel.combo], [100, 100, 0]);
    while (!duel.roundEnd) {
      const { time, kind } = duel.next;
      if (win) duel.press(kind, time);
      else duel.advance(time + 0.14);
    }
    assert.equal(duel.roundEnd.won, win);
    assert.equal(duel.press('斬', duel.roundEnd.time + 0.2), undefined);
    duel.advance(duel.roundEnd.restart * beat);
  }
  assert.deepEqual([duel.round, duel.wins, duel.losses, duel.won], [3, 2, 1, true]);
  assert.equal(duel.press('斬', 999), undefined);
  assert.equal(duel.next, null);
});

test('放置、片手、同時押し、交互の連打では勝てない', () => {
  for (const mode of ['silent', 'guard', 'slash', 'both', 'repeat']) {
    const duel = new Duel();
    for (let i = 0; i < 2400 && !duel.over; i++) {
      const t = i * 0.06;
      duel.advance(t);
      if (mode === 'guard' || mode === 'slash') {
        if (duel.next && t >= duel.next.time) duel.press(mode === 'guard' ? '弾' : '斬', t);
      }
      if (mode === 'both' || mode === 'repeat') duel.press(i % 2 ? '弾' : '斬', t);
      if (mode === 'both') duel.press(i % 2 ? '斬' : '弾', t);
    }
    assert.equal(duel.losses, 2, mode);
    assert.equal(duel.wins, 0, mode);
  }
});
