// Sound matching for the analog part of the minilogue xd (VCO1/2, filter, AMP EG, EG -> cutoff).
// An offline approximation for one held note, not an emulation: the instrument's EG time and cutoff
// curves are not published, so results are a starting point (目安). No DOM; also loaded by Node tests.
(function (root) {
'use strict';
const XD = root.XD || (typeof require === 'function' ? require('./xd-core.js') : null);
const RATE = 16000, GATE = 0.75;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const yieldNow = () => new Promise((r) => setTimeout(r, 0));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// Normalized model parameters <-> program values.
const SEED = { w1: 2, s1: 0, w2: 2, s2: 0, l2: 0, o2: 0, d2: 0, cut: 0.62, res: 0.12, drive: 0, aA: 0, aD: 0.5, aS: 1, aR: 0.25, eA: 0, eD: 0.4, eI: 0 };
const egTime = (v) => 0.0015 + 7 * v ** 2.6;           // seconds (assumed curve)
const cutoffHz = (v) => 28 * 2 ** (v * 9.5);           // ~28 Hz .. ~20 kHz (assumed curve)
const pct10 = (v) => Math.round(clamp(v) * 1023);
function egIntValue(x) { // x in -1..1 -> percent curve of NOTE P10
  if (Math.abs(x) < 0.01) return 512;
  const d = Math.round(481 * Math.sqrt(Math.min(1, Math.abs(x))));
  return x > 0 ? 532 + d : 492 - d;
}

function oscillator(x, wave, shape) {
  if (wave === 0) return x < 0.5 - 0.46 * shape ? 1 : -1;                       // SQR: pulse width
  if (wave === 1) { const t = 1 - 4 * Math.abs(x - 0.5); return Math.sin(Math.PI / 2 * t * (1 + 3 * shape)); } // TRI: fold
  const saw = 2 * x - 1, other = 2 * ((x + 0.5) % 1) - 1;                      // SAW: thinned toward a square
  return (saw - 0.85 * shape * other) / (1 + 0.4 * shape);
}
function adsr(a, d, s, r, gate) {
  const A = egTime(a), D = egTime(d), R = egTime(r);
  const held = (t) => (t < A ? t / A : s + (1 - s) * Math.exp(-(t - A) / (D / 3)));
  const end = held(gate);
  return (t) => (t < gate ? held(t) : end * Math.exp(-(t - gate) / (R / 3)));
}
function render(p, hz, length) {
  const out = new Float32Array(length), gate = (length * GATE) / RATE;
  const amp = adsr(p.aA, p.aD, p.aS, p.aR, gate);
  const eA = egTime(p.eA), eD = egTime(p.eD);
  const f1 = hz / RATE, f2 = (hz * 2 ** (p.o2 + p.d2 / 1200)) / RATE;
  const base = cutoffHz(p.cut), damp = 2 - 1.92 * p.res, pre = 1 + 1.6 * p.drive;
  let x1 = 0, x2 = 0.31, lo = 0, band = 0;
  for (let i = 0; i < length; i++) {
    const t = i / RATE;
    x1 = (x1 + f1) % 1; x2 = (x2 + f2) % 1;
    const s = oscillator(x1, p.w1, p.s1) + p.l2 * oscillator(x2, p.w2, p.s2);
    const input = Math.tanh(pre * 0.6 * s);
    const env = t < eA ? t / eA : Math.exp(-(t - eA) / (eD / 3));
    const fc = Math.min(RATE * 0.42, Math.max(20, base * 2 ** (6 * p.eI * env)));
    const g = Math.tan(Math.PI * fc / RATE), k = 1 / (1 + g * (g + damp));
    const v1 = k * (band + g * (input - lo)), v2 = lo + g * v1;
    band = 2 * v1 - band; lo = 2 * v2 - lo;
    out[i] = v2 * amp(t);
  }
  return out;
}

// ---- analysis (shared with the PRO-800 tool) ----
function pitchOf(samples) {
  let best = 0, start = 0;
  for (let i = 0; i + 1024 <= samples.length; i += 256) {
    let sum = 0;
    for (let j = i; j < i + 1024; j++) sum += samples[j] ** 2;
    if (sum > best) { best = sum; start = i; }
  }
  if (best < 1e-7) throw new Error('音が小さすぎます');
  const corr = [];
  for (let lag = 0; lag <= 400; lag++) {
    let xy = 0, power = 0;
    for (let i = start; i < start + 624; i++) { const a = samples[i], b = samples[i + lag] || 0; xy += 2 * a * b; power += a * a + b * b; }
    corr.push(xy / (power || 1));
  }
  const peaks = [];
  for (let i = 11; i < 400; i++) if (corr[i] > corr[i - 1] && corr[i] >= corr[i + 1]) peaks.push(i);
  if (!peaks.length) throw new Error('音程が分かりません。単音を選んでください');
  const max = Math.max(...peaks.map((i) => corr[i]));
  let lag = peaks.find((i) => corr[i] >= max - 0.035), multiple = 1;
  for (const i of peaks) { const n = Math.round(i / lag); if (n > 1 && Math.abs(i / n - lag) < 0.6 && corr[i] >= max - 0.02) multiple = n; }
  if (multiple > 1) lag = peaks.find((i) => Math.round(i / lag) === multiple && Math.abs(i / multiple - lag) < 0.6 && corr[i] >= max - 0.02);
  const delta = (0.5 * (corr[lag - 1] - corr[lag + 1])) / (corr[lag - 1] + corr[lag + 1] - 2 * corr[lag]);
  return { hz: (RATE * multiple) / (lag + (Number.isFinite(delta) ? delta : 0)), clarity: corr[lag] };
}
const N = 1024;
const hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
const COS = Float64Array.from({ length: N }, (_, i) => Math.cos((-2 * Math.PI * i) / N));
const SIN = Float64Array.from({ length: N }, (_, i) => Math.sin((-2 * Math.PI * i) / N));
function spectrum(samples, start) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0, j = 0; i < N; i++) {
    re[j] = (samples[start + i] || 0) * hann[i];
    let bit = N >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j |= bit;
  }
  for (let n = 2; n <= N; n *= 2) for (let i = 0; i < N; i += n) for (let j = 0; j < n / 2; j++) {
    const a = i + j, b = a + n / 2, k = (j * N) / n;
    const x = re[b] * COS[k] - im[b] * SIN[k], y = re[b] * SIN[k] + im[b] * COS[k];
    re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
  }
  const bins = new Float32Array(N / 2);
  for (let i = 1; i < bins.length; i++) bins[i] = Math.hypot(re[i], im[i]);
  return bins;
}
function features(samples, hz) {
  const levels = new Float32Array(40), bins = new Float32Array((8 * N) / 2);
  let energy = 0, weighted = 0, other = 0, peak = 0;
  for (let i = 0; i < samples.length; i++) levels[Math.floor((i * 40) / samples.length)] += samples[i] ** 2;
  const rms = Math.sqrt(Math.max(...levels)) || 1;
  for (let i = 0; i < 40; i++) levels[i] = Math.sqrt(levels[i]) / rms;
  for (let j = 0; j < 8; j++) {
    const frame = spectrum(samples, Math.max(0, Math.round(((samples.length - N) * (j + 0.5)) / 8)));
    for (let i = 1; i < frame.length; i++) {
      const f = (i * RATE) / N, power = frame[i] ** 2;
      energy += power; weighted += power * f; peak = Math.max(peak, frame[i]);
      if (Math.abs(f - Math.round(f / hz) * hz) > Math.max(26, 0.018 * f)) other += power;
    }
    bins.set(frame, j * frame.length);
  }
  for (let i = 0; i < bins.length; i++) bins[i] = Math.log1p((80 * bins[i]) / (peak || 1));
  return { bins, levels, brightness: weighted / (energy || 1), other: other / (energy || 1) };
}
function distance(a, b) {
  let tone = 0, level = 0;
  for (let i = 0; i < a.bins.length; i++) tone += (a.bins[i] - b.bins[i]) ** 2;
  for (let i = 0; i < a.levels.length; i++) level += (a.levels[i] - b.levels[i]) ** 2;
  return tone / 8 + level * 3;
}

const CONT = ['aA', 'aD', 'aS', 'aR', 'cut', 'res', 's1', 'eI', 'eD', 'eA', 'l2', 's2', 'd2'];
const RANGE = { d2: [0, 30], eI: [-1, 1] };
async function estimate(samples, progress = () => {}, signal = {}) {
  if (samples.length < RATE * 0.2) throw new Error('0.2 秒以上を選んでください');
  const { hz, clarity } = pitchOf(samples), target = features(samples, hz), length = samples.length;
  let best = { ...SEED }, score = Infinity, steps = 0, last = now();
  async function test(p) {
    const loss = distance(features(render(p, hz, length), hz), target);
    steps++;
    if (loss < score) { best = p; score = loss; }
    if (now() - last > 40) { if (signal.aborted) throw new Error('中止しました'); await yieldNow(); progress(steps); last = now(); }
  }
  await test(best);
  const initial = score;
  const peakAt = target.levels.indexOf(1) * length / 40 / RATE;
  const start = { ...best, aA: clamp(((Math.max(0, peakAt - 0.0015)) / 7) ** (1 / 2.6)), aS: clamp(target.levels[27]) };
  for (const w1 of [0, 1, 2]) for (const s1 of w1 === 0 ? [0, 0.4, 0.8] : [0, 0.5]) for (const cut of [0.35, 0.48, 0.6, 0.72, 0.84, 0.96]) await test({ ...start, w1, s1, cut });
  for (const delta of [0.16, 0.07, 0.025, 0.01]) {
    for (const k of CONT) {
      if ((k === 'eA' || k === 'eD') && Math.abs(best.eI) < 0.02) continue;
      if ((k === 's2' || k === 'd2') && best.l2 < 0.02) continue;
      const [lo, hi] = RANGE[k] || [0, 1], span = hi - lo;
      for (const o of [-2, -1, 1, 2]) {
        const v = best[k] + o * delta * span;
        if (v >= lo && v <= hi) await test({ ...best, [k]: v });
      }
    }
    if (delta >= 0.07) {
      const prior = best;
      for (const w2 of [0, 1, 2]) for (const o2 of [0, 1]) for (const d2 of [0, 8]) await test({ ...prior, w2, o2, d2, l2: 0.45 });
      for (const drive of [0, 1, 2]) await test({ ...best, drive });
      for (const eI of [-0.5, 0.5]) await test({ ...best, eI, eD: 0.35 });
    }
  }
  progress(steps);
  return { params: best, hz, clarity, target, initial, score, steps, length, note: noteName(hz) };
}
function noteName(hz) {
  const n = Math.round(69 + 12 * Math.log2(hz / 440));
  return { midi: n, name: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1) };
}
// Program values for the estimate. Multi engine, effects, LFO and voice mode tricks are switched off.
function values(p) {
  return {
    vmType: 4, vmDepth: 0, portamento: 0, octave: 2, sync: 0, ring: 0, crossMod: 0,
    vco1Wave: p.w1, vco1Oct: 1, vco1Pitch: 512, vco1Shape: pct10(p.s1), vco1Level: 1023,
    vco2Wave: p.w2, vco2Oct: Math.min(3, 1 + p.o2), vco2Pitch: XD.centsToPitch(Math.round(p.d2)), vco2Shape: pct10(p.s2), vco2Level: pct10(p.l2),
    multiLevel: 0, cutoff: pct10(p.cut), resonance: pct10(p.res), drive: p.drive,
    ampA: pct10(p.aA), ampD: pct10(p.aD), ampS: pct10(p.aS), ampR: pct10(p.aR),
    egA: pct10(p.eA), egD: pct10(p.eD), egInt: egIntValue(p.eI), egTarget: 0,
    lfoInt: 512, modOn: 0, delOn: 0, revOn: 0,
  };
}
function apply(program, p) {
  const out = Uint8Array.from(program);
  for (const [id, v] of Object.entries(values(p))) XD.set(out, id, v);
  return out;
}
function notes(fit, stereo = 0) {
  const out = ['単音・アナログ部だけの目安です。'];
  if (stereo > 0.12 || fit.target.levels[39] > 0.55) out.push('広がりや余韻が強めです（エフェクトは再現しません）。');
  if (fit.clarity < 0.8 || fit.target.other > 0.13) out.push('倍音以外の音が多めです（マルチエンジンや他の楽器の可能性）。');
  if (fit.score > fit.initial * 0.55) out.push('近い音が見つかりにくい区間です。');
  return out.join('\n');
}

const api = { RATE, GATE, SEED, render, pitchOf, features, distance, estimate, values, apply, notes, noteName, cutoffHz, egTime, egIntValue };
root.XDMatch = api;
if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
