export const BPM = 112;
export const beat = 60 / BPM;
export const countIn = 4;
export const loopStart = 16;
export const loopEnd = 96;
export const loopBeats = loopEnd - loopStart;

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
];

export const pitch = { d: 62, e: 64, f: 65, g: 67, a: 69, b: 70, c: 72, D: 74, E: 76, F: 77, G: 79 };
const chart = bars.flatMap(([, melody, moves], bar) =>
  [...moves].flatMap((kind, i) => kind === '.' ? [] : [{
    kind, at: bar * 4 + i / 2, key: pitch[melody[i]],
  }])
);
const intro = chart.findIndex(n => n.at === loopStart);
const length = chart.length - intro;
const windowSec = Math.min(0.125, beat * 0.235);

// The clock never wraps. Only the source samples and the chart lookup do.
export function noteAt(index) {
  const cycle = Math.max(0, Math.floor((index - intro) / length));
  const note = chart[index - cycle * length];
  const at = note.at + cycle * loopBeats;
  return { ...note, at, time: at * beat };
}

function fighter() {
  return { hp: 100, posture: 0 };
}

export class Duel {
  index = 0;
  next = noteAt(0);
  player = fighter();
  enemy = fighter();
  wins = 0;
  losses = 0;
  round = 1;
  startAt = 0;
  roundEnd = null;
  perfect = 0;
  good = 0;
  miss = 0;
  extra = 0;
  finishers = 0;
  combo = 0;
  best = 0;
  last = null;
  lastPress = -Infinity;
  consumedUntil = -Infinity;

  get won() { return this.wins === 2; }
  get over() { return this.won || this.losses === 2; }

  *upcoming(until) {
    if (!this.next) return;
    let i = this.index;
    for (let note = this.next; note.at <= until; note = noteAt(++i)) {
      yield note;
      if (note.special) break;
    }
  }

  seek(at) {
    this.next = noteAt(this.index);
    while (this.next.at < at) this.next = noteAt(++this.index);
  }

  beginRound() {
    this.round++;
    this.startAt = this.roundEnd.restart;
    this.roundEnd = this.last = null;
    this.player = fighter();
    this.enemy = fighter();
    this.combo = 0;
    this.seek(this.startAt);
  }

  judge(mark, time, note, timeout = false) {
    const guard = note?.kind === '弾';
    const special = note?.special;
    const success = mark === 'perfect' || mark === 'good';
    const perfect = mark === 'perfect';
    const { player, enemy } = this;
    if (success) {
      this.combo++;
      this.best = Math.max(this.best, this.combo);
    } else {
      this.combo = 0;
    }
    if (note) {
      this.consumedUntil = note.time + windowSec;
      if (!special) this.index++;
    }
    this[mark]++;

    const target = !guard && success ? enemy : player;
    let damage;
    if (special) {
      (guard ? player : enemy).posture = 0;
      if (!success) damage = guard ? 28 : 5;
      else if (guard) damage = perfect ? 0 : 10;
      else {
        this.finishers++;
        damage = perfect ? 38 : 25;
      }
    } else if (!success) {
      damage = !note ? 6 : guard ? 5 : 3;
      player.posture += guard ? 11 : 8;
    } else if (guard) {
      damage = perfect ? 0 : 2;
      player.posture = Math.max(0, player.posture + (perfect ? -3 : 3));
      enemy.posture += perfect ? 5 : 2;
    } else {
      damage = perfect ? 7 : 4;
      enemy.posture += perfect ? 8 : 5;
    }
    target.hp = Math.max(0, target.hp - damage);
    const finisher = !!special && (guard ? !success : success);
    this.last = { mark, time, note, timeout, damage, finisher };
    const impact = note?.at ?? time / beat;
    if (!target.hp) {
      const won = target === enemy;
      if (won) this.wins++;
      else this.losses++;
      // Leave two beats for the victory pose, then a four-beat count on a bar line.
      this.roundEnd = { won, time, restart: Math.ceil((impact + 6) / 4) * 4 };
      this.next = null;
    } else if (special) {
      this.seek(note.at + 2);
    } else if (!this.next.special && (player.posture >= 100 || enemy.posture >= 100)) {
      const broken = player.posture >= 100;
      const at = Math.ceil((impact + 2.5) / 2) * 2;
      this.next = { kind: broken ? '弾' : '斬', at, time: at * beat, key: 62, special: true };
    } else if (note) {
      this.next = noteAt(this.index);
    }
    player.posture = Math.min(100, player.posture);
    enemy.posture = Math.min(100, enemy.posture);
    return this.last;
  }

  advance(time) {
    let missed;
    while (!this.over) {
      if (this.roundEnd) {
        if (time < (this.roundEnd.restart - countIn) * beat) break;
        this.beginRound();
      }
      if (time <= this.next.time + windowSec) break;
      missed = this.judge('miss', this.next.time + windowSec, this.next, true);
    }
    return missed;
  }

  press(kind, time) {
    const missed = this.advance(time);
    const note = this.next;
    if (!note || time < this.startAt * beat - windowSec || time - this.lastPress < 0.09) return missed;
    if (time <= this.consumedUntil) return missed;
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
