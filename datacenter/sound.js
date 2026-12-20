let audio;
let music;
let source;
let loading;
let enabled = true;
const LEVEL = 0.65;
// 「くものうえの午後」, rendered by tools/make_bgm.py: 70 BPM, a 32-bar loop.
// The file holds the loop's last beat before loopStart and its first beat after loopEnd.
const BGM = { url: new URL('bgm.mp3', import.meta.url).href, loopStart: 60 / 70, loopEnd: 60 / 70 + 32 * 240 / 70 };
const cues = {
  tap: [74, 81],
  accept: [69, 76, 81, 85],
  build: [52, 59, 64, 71],
  up: [76, 79, 83, 86, 91],
  warn: [53, 49],
  close: [72, 76, 79, 84, 83, 86],
  win: [69, 73, 76, 81, 85, 88, 90, 93],
};

// Fetch early so the music can start right after the first tap.
const download = window.fetch ? fetch(BGM.url).then(response => {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.arrayBuffer();
}) : Promise.reject(new Error('fetch unavailable'));
download.catch(() => {});

function tone(ctx, time, pitch, duration, volume, wave, endPitch = pitch) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  osc.frequency.setValueAtTime(hz(pitch), time);
  osc.frequency.exponentialRampToValueAtTime(hz(endPitch), time + duration);
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(volume, time + .008);
  gain.gain.exponentialRampToValueAtTime(.0001, time + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(time);
  osc.stop(time + duration);
}

function audioError(error) {
  console.error(error);
  document.getElementById('notice').textContent = 'サウンドを再生できません。音声なしでも遊べます。';
}

function startMusic(buffer) {
  if (source) return;
  source = audio.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.loopStart = BGM.loopStart;
  source.loopEnd = BGM.loopEnd;
  source.connect(music);
  const now = audio.currentTime;
  music.gain.setValueAtTime(0, now);
  music.gain.linearRampToValueAtTime(LEVEL, now + 2.5);
  source.start(now, BGM.loopStart);
}

function loadMusic() {
  loading ??= download
    .then(data => new Promise((resolve, reject) => {
      // Older Safari only supports the callback form.
      const decoding = audio.decodeAudioData(data, resolve, reject);
      if (decoding?.then) decoding.then(resolve, reject);
    }))
    .then(startMusic)
    .catch(error => {
      console.warn('BGM could not be loaded; sound effects still play.', error);
      document.getElementById('notice').textContent = 'BGMを読み込めませんでした。効果音はそのまま鳴ります。';
    });
}

// Must run inside a tap or key press the first time: browsers only start audio after a user gesture.
function context() {
  if (audio) return audio;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) {
    audioError(new Error('Web Audio unavailable'));
    enabled = false;
    return null;
  }
  audio = new AC();
  music = audio.createGain();
  music.gain.value = 0;
  music.connect(audio.destination);
  // A silent buffer started inside the gesture unlocks audio on older iOS.
  const silence = audio.createBufferSource();
  silence.buffer = audio.createBuffer(1, 1, audio.sampleRate);
  silence.connect(audio.destination);
  silence.start(0);
  loadMusic();
  return audio;
}

function sync() {
  if (!audio) return;
  // Outside a gesture iOS may refuse to resume; the next tap tries again.
  if (enabled && !document.hidden) audio.resume().catch(() => {});
  else audio.suspend().catch(() => {});
}

function unlock() {
  if (!enabled || document.hidden) return;
  const ctx = context();
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
}

export function setAudio(on) {
  enabled = on;
  sync();
}

export function play(name) {
  if (!enabled) return;
  unlock();
  if (!audio) return;
  const step = name === 'tap' ? .035 : .077;
  cues[name].forEach((pitch, i) => {
    const time = audio.currentTime + i * step;
    tone(audio, time, pitch, step * 3, .046, 'square');
    tone(audio, time, pitch + 12, step * 4, .025, 'sine');
  });
}

for (const type of ['pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(type, unlock, true);
document.addEventListener('visibilitychange', sync);
