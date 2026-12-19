export const BPM = 112;
export const beat = 60 / BPM;
export const countIn = 4;
export const goal = 70;

// BLACK CHROME の小節ごとの基音、八分音符ごとの剣戟音の音高と操作。
export const bars = [
  [38, 'd.d...a.', '弾.弾...斬.'],
  [34, 'g.g...d.', '弾.弾...斬.'],
  [36, 'a.g.fe..', '弾.弾.斬...'],
  [33, 'e.e.a...', '弾.弾.弾...'],

  [38, 'D.D.a.g.', '斬.弾...斬.'],
  [34, 'b.a.g.d.', '弾.弾.斬...'],
  [36, 'g.a.c.ag', '弾.弾.斬...'],
  [33, 'e..ga...', '弾...斬...'],
  [38, 'D.D.a.D.', '弾.弾.弾.斬.'],
  [41, 'F.E.D.a.', '弾.弾.斬.斬.'],
  [36, 'g.agc.a.', '弾.弾弾..斬.'],
  [33, 'e.e.a...', '弾.弾.斬...'],

  [34, 'b...a.g.', '斬...弾.弾.'],
  [36, 'c...D...', '斬...斬...'],
  [34, 'F.E.D.a.', '弾.弾.弾...'],
  [33, 'g.eea...', '弾.弾弾弾...'],

  [38, 'D.D.a.g.', '斬.弾...斬.'],
  [34, 'b.agd.g.', '弾.弾弾斬...'],
  [36, 'g.a.c.ag', '弾.弾.斬.弾弾'],
  [33, 'e..ga...', '斬...斬...'],
  [38, 'D.DaD.E.', '弾.弾弾斬.弾.'],
  [41, 'F.EDa.D.', '斬.弾弾..斬.'],
  [36, 'c.caG.F.', '弾.弾弾斬.斬.'],
  [33, 'E.EDa...', '弾.弾弾弾...'],
  [38, 'D.......', '斬.......'],
];

export const pitch = { d: 62, e: 64, f: 65, g: 67, a: 69, b: 70, c: 72, D: 74, E: 76, F: 77, G: 79 };
export const notes = bars.flatMap(([, melody, moves], bar) =>
  [...moves].flatMap((kind, i) => kind === '.' ? [] : [{
    kind, time: (bar * 4 + i / 2) * beat, key: pitch[melody[i]],
  }])
);
export const finale = notes.at(-1).time;
export const end = finale + 4 * beat;
const windowSec = 0.125; // Shorter than half the spacing of the closest pair.

export class Duel {
  index = 0;
  perfect = 0;
  good = 0;
  miss = 0;
  extra = 0;
  combo = 0;
  best = 0;
  last = null;
  lastPress = -Infinity;

  get next() { return notes[this.index]; }
  get score() {
    return Math.max(0, Math.floor((this.perfect * 100 + this.good * 80 - this.extra * 80) / notes.length));
  }
  get won() { return this.score >= goal; }

  judge(mark, time, note, timeout = false) {
    if (mark === 'perfect' || mark === 'good') {
      this.combo++;
      this.best = Math.max(this.best, this.combo);
    } else {
      this.combo = 0;
    }
    if (note) this.index++;
    this[mark]++;
    this.last = { mark, time, note, timeout };
    return this.last;
  }

  advance(time) {
    let missed;
    while (this.next && time > this.next.time + windowSec) {
      missed = this.judge('miss', this.next.time + windowSec, this.next, true);
    }
    return missed;
  }

  press(kind, time) {
    const missed = this.advance(time);
    const note = this.next;
    if (!note || time < -windowSec || time - this.lastPress < 0.09) return missed;
    if (this.index && time <= notes[this.index - 1].time + windowSec) return missed;
    this.lastPress = time;
    const delta = time - note.time;
    if (delta < -windowSec) {
      if (missed || (this.last?.mark === 'miss' && time - this.last.time < 0.09)) return missed;
      return this.judge('extra', time, null);
    }
    if (kind !== note.kind) return this.judge('miss', time, note);
    return this.judge(Math.abs(delta) <= 0.06 ? 'perfect' : 'good', time, note);
  }
}
