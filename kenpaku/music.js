import { beat, countIn, loopStart, loopEnd, loopBeats } from './score.js?v=4';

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

function steel(kind, key) {
  if (kind === '一閃') return sample(1.35, (t, n) => {
    const edge = sin(5872 * t) + 0.65 * sin(8991 * t) + 0.7 * sin(16283 * t);
    const thud = sin(390 * t - 8 * exp(-38 * t));
    return 0.61 * Math.tanh(edge * 0.42 * exp(-3.3 * t) + thud * 2 * exp(-8 * t) + n * 2.7 * exp(-12 * t));
  });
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

  async loadTrack(signal) {
    const response = await fetch(new URL('./black-chrome.mp3', import.meta.url), { signal });
    if (!response.ok) throw new Error(`BGM: HTTP ${response.status}`);
    const track = await this.ctx.decodeAudioData(await response.arrayBuffer());
    if (track.duration < (loopEnd + countIn) * beat) throw new Error('BGMがループ終端より短くなっています');
    return track;
  }

  async unlock(onInterrupt, signal) {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      this.ctx.onstatechange = () => {
        if (this.song && this.ctx.state !== 'running') onInterrupt();
      };
    }
    // resume() must run inside the gesture, and unlike fetch it can't be aborted.
    const ready = Promise.all([this.ctx.resume(), this.track ?? this.loadTrack(signal)]);
    const [, track] = await Promise.race([
      ready,
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
    ]);
    if (this.ctx.state !== 'running') throw new Error('音声を開始できませんでした');
    this.track = track;
  }

  start(from = -countIn * beat, lead = 0.075) {
    this.stop();
    const ctx = this.ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.65;
    this.bus.connect(ctx.destination);
    this.song = ctx.createBufferSource();
    this.song.buffer = this.track;
    this.song.loop = true;
    this.song.loopStart = (loopStart + countIn) * beat;
    this.song.loopEnd = (loopEnd + countIn) * beat;
    this.song.connect(this.bus);
    const start = ctx.currentTime + lead;
    this.origin = start - from;
    this.latency = (Number.isFinite(ctx.baseLatency) ? ctx.baseLatency : 0)
      + (Number.isFinite(ctx.outputLatency) ? ctx.outputLatency : 0);
    const offset = from < loopEnd * beat ? from : loopStart * beat + (from - loopEnd * beat) % (loopBeats * beat);
    this.song.start(start, Math.max(0, offset + countIn * beat));
  }

  get time() { return this.ctx.currentTime - this.origin - this.latency - this.delay; }

  strike({ mark, note, finisher }) {
    const kind = finisher ? '一閃' : mark === 'miss' || mark === 'extra' ? 'miss' : note.kind;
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
