import test from 'node:test';
import assert from 'node:assert/strict';
import { Duel, beat, end, notes } from '../score.js';
import { compose } from '../music.js';

test('全音符を旋律に合わせて演奏でき、最後の一太刀で満点になる', () => {
  const duel = new Duel();
  for (const note of notes) {
    assert.ok(Number.isFinite(note.key));
    assert.equal(duel.press(note.kind, note.time).mark, 'perfect');
  }
  assert.equal(duel.score, 100);
  assert.equal(duel.best, notes.length);
  assert.equal(duel.won, true);
  assert.equal(duel.press('斬', end), undefined);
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

test('放置・片手だけ・交互の連打では勝てない', () => {
  for (const mode of ['silent', 'single', 'repeat']) {
    const duel = new Duel();
    if (mode === 'single') for (const { time } of notes) duel.press('弾', time);
    if (mode === 'repeat') for (let i = 0; i * 0.06 < end; i++) duel.press(i % 2 ? '弾' : '斬', i * 0.06);
    duel.advance(end);
    assert.equal(duel.won, false);
    assert.equal(duel.index, notes.length);
  }
});

test('伴奏のブレイクで音を抜き、ベースが戻る頭で斬り返す', () => {
  const mix = compose();
  const peak = (time, length) => mix.subarray(Math.round((time + 4) * beat * 32000),
    Math.round((time + 4 + length) * beat * 32000)).reduce((v, x) => Math.max(v, Math.abs(x)), 0);
  for (const downbeat of [16, 64, 96]) {
    assert.equal(peak(downbeat - 0.65, 0.6), 0);
    assert.ok(peak(downbeat, 0.2) > 0.48);
    assert.equal(notes.find(n => n.time === downbeat * beat)?.kind, '斬');
  }
});
