import { bars, beat, countIn, end, pitch } from './score.js';

const rate = 32000;
const tau = Math.PI * 2;
const hz = key => 440 * 2 ** ((key - 69) / 12);
const { sin, exp } = Math;

function sample(seconds, wave) {
  const data = new Float32Array(Math.ceil(seconds * rate));
  let noise = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    noise = noise * 0.55 + (Math.random() - 0.5);
    data[i] = wave(t, noise) * Math.min(1, t * 900, (seconds - t) * 60);
  }
  return data;
}

function string(key) {
  const w = hz(key) * tau;
  return sample(1.35, (t, n) => {
    const p = w * (t - 0.00032 * exp(-55 * t));
    const pick = (sin(3.015 * p) + sin(5.02 * p) * 0.6 + n * 2.1) * exp(-43 * t);
    return (sin(p) + sin(p * 1.004) * 0.55 + sin(p * 2.003) * 0.48 * exp(-7 * t) + pick) * exp(-4.8 * t);
  });
}

function glass(key) {
  const w = hz(key) * tau;
  return sample(1.8, t => {
    const p = w * t;
    return (sin(p + 1.4 * exp(-8 * t) * sin(p * 3.003)) + 0.56 * sin(p * 1.005)) * exp(-3.9 * t);
  });
}

function lead(key) {
  const w = hz(key) * tau;
  return sample(0.65, t => {
    const p = w * (t + 0.00083 * exp(-52 * t)) + 0.12 * sin(t * 36);
    const open = exp(-9 * t);
    const body = sin(p) + 0.62 * sin(0.994 * p) + 0.55 * sin(1.007 * p);
    const edge = sin(2 * p) * 0.76 + sin(3 * p) * 0.52 + sin(5 * p) * 0.32 + sin(7 * p) * 0.19;
    return Math.tanh(body * 0.65 + edge * open) * exp(-3.1 * t) * (1 - 0.62 / (1 + exp((0.19 - t) * 90)));
  });
}

function bass(key) {
  const w = hz(key) * tau;
  return sample(0.26, t => {
    const p = w * (t - 0.002 * exp(-72 * t));
    const growl = sin(2 * p + sin(3 * p) * 1.1 * exp(-14 * t)) + 0.39 * sin(3.01 * p);
    return Math.tanh(1.32 * sin(p) + 0.9 * growl) * exp(-4 * t) * Math.min(1, t * 135);
  });
}

function pad(key) {
  const w = hz(key) * tau;
  return sample(4 * beat, t => {
    const p = w * t;
    const pump = 0.25 + 0.75 * Math.min(1, (t % beat) * 5);
    return (sin(p) + sin(1.009 * p) + 0.65 * sin(1.997 * p)) * pump * sin(Math.PI * t / (4 * beat));
  });
}

// Render the entire backing once. Even an expensive animation frame cannot move the next downbeat.
export function compose() {
  const mix = new Float32Array(Math.ceil((end + countIn * beat) * rate));
  function put(at, sound, gain) {
    const start = Math.round((at + countIn) * beat * rate);
    const length = Math.min(sound.length, mix.length - start);
    for (let i = 0; i < length; i++) mix[start + i] += gain * sound[i];
  }
  const kit = new Map();
  function play(at, voice, key, gain) {
    const id = voice.name + key;
    if (!kit.has(id)) kit.set(id, voice(key));
    put(at, kit.get(id), gain);
  }
  const kick = sample(0.44, (t, n) =>
    Math.tanh(1.9 * sin(328 * t - 8 * exp(-63 * t) - 2 * exp(-550 * t))) * exp(-7.6 * t) + n * exp(-235 * t));
  const clap = sample(0.28, (t, n) =>
    0.62 * sin(t * 1230 - exp(-120 * t) * 4) * exp(-28 * t)
    + n * (1 + (t < 0.034 ? sin(t * 495) : 0)) * exp(-15 * t));
  const rim = sample(0.16, (t, n) => (sin(5640 * t) + 0.7 * sin(8420 * t) + n) * exp(-32 * t));
  let lastNoise = 0;
  const hat = sample(0.22, (t, n) => {
    const high = n - lastNoise;
    lastNoise = n;
    return high * exp(-21 * t);
  });
  const lift = sample(6 * beat, (t, n) => {
    const x = t / (6 * beat);
    return x * x * (n + 0.22 * sin(t * (652 + 530 * x)) + 0.2 * sin(t * (648 + 528 * x)));
  });
  const crash = sample(1.8, (t, n) => n * exp(-2.7 * t));
  for (let i = -countIn; i < 0; i++) {
    put(i, rim, i === -1 ? 0.18 : 0.13);
    if (i === -countIn) play(i, glass, 74, 0.13);
  }
  const drops = [16, 64, 96];
  for (const at of drops) {
    put(at - 7, lift, 0.16);
    put(at, crash, 0.16);
    play(at, bass, bars[at / 4][0], 0.37);
  }
  const chords = { 38: [50, 57, 65], 34: [46, 53, 62], 36: [48, 55, 63], 33: [45, 52, 60], 41: [53, 57, 60] };
  bars.forEach(([root, melody, moves], bar) => {
    const at = bar * 4;
    const bridge = bar >= 12 && bar < 16;
    const drop = bar >= 16;
    const build = bar === 3 || bar === 15 || bar === 23;
    const last = bar === bars.length - 1;
    const chord = chords[root];
    for (const key of chord) play(at, pad, key, bridge ? 0.082 : 0.039);
    if (last) {
      put(at, kick, 0.62);
      play(at, lead, 74, 0.3);
      play(at, string, 62, 0.21);
      play(at, glass, 81, 0.19);
      return;
    }
    for (let i = 0; i < 8; i++) {
      const when = at + i / 2;
      if (build && i > 4) break;
      if (melody[i] !== '.') {
        const key = pitch[melody[i]];
        const accent = moves[i] === '.' ? 0.56 : 1;
        play(when, bridge ? glass : lead, key, accent * (bridge ? 0.21 : 0.32));
        if (drop) play(when, lead, key - 12, accent * 0.15);
        if (moves[i] === '斬') {
          play(when, string, key - 12, 0.09);
          play(when, glass, key + 12, 0.075);
        }
      }
      if (bridge && !build) {
        if (i === 0) put(when, kick, 0.32);
        if (i === 4) put(when, rim, 0.13);
        if (i % 2) play(when, string, chord[i % 3] + 12, 0.059);
        continue;
      }
      if (i % 2 === 0) {
        put(when, kick, bar < 4 ? 0.39 : 0.52);
        if (i % 4 === 2) put(when, clap, 0.32);
      } else {
        put(when, hat, bar < 4 ? 0.12 : 0.23);
        play(when, bass, root + (i === 7 && bar % 2 ? 12 : 0), bar < 2 ? 0.18 : 0.35);
        if (bar >= 4) play(when + 0.25, glass, chord[(bar + i) % 3] + 24, 0.055);
      }
      if (bar >= 4 && (i === 0 || i === 4 || (i === 6 && drop))) {
        play(when + 0.25, bass, root, 0.27);
      }
      if (drop && i % 2) put(when + 0.25, hat, 0.105);
      if (build && i < 4) {
        put(when, clap, 0.12 + i * 0.035);
        put(when + 0.25, clap, 0.105);
      }
      if (drop && !build && (i === 0 || i === 3 || i === 6)) {
        for (const key of chord) play(when, lead, key, 0.076);
      }
    }
    if (!build && bar % 4 === 3) {
      for (let i = 0; i < 4; i++) put(at + 3 + i / 4, clap, 0.08 + i * 0.045);
    }
  });
  const echo = Math.round(beat * 0.75 * rate);
  const gaps = drops.map(at => Math.round((at + countIn) * beat * rate));
  let gap = 0;
  for (let i = 0; i < mix.length; i++) {
    if (i === gaps[gap]) gap++;
    if (i >= echo) mix[i] += mix[i - echo] * 0.145;
    if (i < gaps[gap]) mix[i] *= Math.min(1, Math.max(0, (gaps[gap] - i) / (rate * beat) - 0.73) * 4);
    mix[i] = Math.tanh(mix[i] * 1.6) * 0.76;
  }
  return mix;
}

function steel(kind, key) {
  if (kind === 'miss') return sample(0.28, (t, n) => (sin(585 * t) + n * 1.6) * exp(-18 * t) * 0.33);
  const cut = kind === '斬';
  const w = tau * hz(key) * (cut ? 1 : 2);
  return sample(cut ? 1.15 : 0.7, (t, n) => {
    const p = t * w;
    const ring = sin(p) + 0.66 * sin(1.49 * p) + 0.72 * sin(2.27 * p) + 0.42 * sin(3.83 * p);
    const air = cut ? (n * 1.8 + sin(445 * t + 7 * sin(30 * t))) * exp(-9 * t) : n * exp(-40 * t);
    const hit = 0.143 * ring * exp((cut ? -4.6 : -7.4) * t) + 0.4 * n * exp(-85 * t) + 0.25 * air;
    return 0.48 * Math.tanh(hit * 2.5);
  });
}

export class Music {
  effects = new Map();
  delay = 0;

  buffer(data) {
    const buffer = this.ctx.createBuffer(1, data.length, rate);
    buffer.getChannelData(0).set(data);
    return buffer;
  }

  async unlock(onInterrupt) {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      this.ctx.onstatechange = () => {
        if (this.ctx.state !== 'running') onInterrupt();
      };
    }
    await this.ctx.resume();
    if (this.ctx.state !== 'running') throw new Error('音声を開始できませんでした');
    this.track ??= this.buffer(compose());
  }

  start(from = -countIn * beat, lead = 0.075) {
    this.stop();
    const ctx = this.ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.65;
    this.bus.connect(ctx.destination);
    this.song = ctx.createBufferSource();
    this.song.buffer = this.track;
    this.song.connect(this.bus);
    const start = ctx.currentTime + lead;
    this.origin = start - from;
    this.latency = (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
    this.song.start(start, Math.max(0, from + countIn * beat));
  }

  get time() { return this.ctx.currentTime - this.origin - this.latency - this.delay; }

  strike({ mark, note }) {
    const kind = mark === 'miss' || mark === 'extra' ? 'miss' : note.kind;
    const id = kind === 'miss' ? kind : kind + note.key;
    if (!this.effects.has(id)) this.effects.set(id, this.buffer(steel(kind, note?.key)));
    const source = this.ctx.createBufferSource();
    source.buffer = this.effects.get(id);
    source.connect(this.bus);
    source.start();
  }

  stop() {
    this.song?.stop();
    this.bus?.disconnect();
    this.song = null;
    this.bus = null;
  }
}
