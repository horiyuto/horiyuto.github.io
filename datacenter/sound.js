let audio;
let enabled = true;
const cues = {
  tap: [74, 81],
  accept: [69, 76, 81, 85],
  build: [52, 59, 64, 71],
  up: [76, 79, 83, 86, 91],
  warn: [53, 49],
  close: [72, 76, 79, 84, 83, 86],
  win: [69, 73, 76, 81, 85, 88, 90, 93],
};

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

// 「上昇気流」: eight bars, rendered locally once for a gapless loop.
function song() {
  const beat = 60 / 112;
  const mix = new OfflineAudioContext(1, Math.round(22050 * 32 * beat), 22050);
  const harmony = [
    [38, 57, 61, 66, 69], [40, 56, 59, 62, 68], [37, 56, 59, 64, 68], [42, 57, 61, 64, 69],
    [38, 57, 61, 66, 69], [47, 57, 62, 66, 71], [40, 57, 59, 64, 68], [33, 56, 61, 64, 69],
  ];
  const tune = [
    [0, 73, 76, 0, 78, 0, 81, 80], [76, 0, 71, 0, 0, 68, 71, 0],
    [73, 0, 0, 76, 0, 80, 76, 73], [69, 0, 0, 0, 0, 71, 73, 0],
    [0, 73, 76, 0, 78, 0, 81, 85], [83, 0, 78, 0, 0, 74, 78, 0],
    [76, 0, 0, 73, 71, 0, 68, 0], [69, 0, 0, 0, 0, 64, 68, 69],
  ];
  harmony.forEach(([bass, ...chord], bar) => {
    tune[bar].forEach((note, i) => {
      const t = (bar * 4 + i / 2 + (i % 2) * .045) * beat;
      if (note) {
        tone(mix, t, note, .43, .055, 'triangle');
        tone(mix, t, note + 12, .15, .013, 'sine');
      }
      if (i % 2) chord.forEach(n => tone(mix, t, n, .23, .013, 'triangle'));
      if ([0, 3, 4, 6].includes(i)) tone(mix, t, bass + (i === 3 ? 12 : 0), .42, .065, 'triangle');
      if (i % 4 === 0) tone(mix, t, 50, .14, .09, 'sine', 30);
      if (i % 4 === 2) tone(mix, t, 75, .09, .023, 'triangle', 60);
      tone(mix, t, 104, .036, .007, 'square', 99);
    });
  });
  return mix.startRendering();
}

function audioError(error) {
  console.error(error);
  document.getElementById('notice').textContent = 'サウンドを再生できません。音声なしでも遊べます。';
}

function sync() {
  if (!audio) return;
  if (enabled && !document.hidden) audio.resume().catch(audioError);
  else audio.suspend().catch(audioError);
}

export function setAudio(on) {
  enabled = on;
  sync();
}

export function play(name) {
  if (!enabled) return;
  if (!audio) {
    if (!window.AudioContext || !window.OfflineAudioContext) {
      audioError(new Error('Web Audio unavailable'));
      enabled = false;
      return;
    }
    audio = new AudioContext();
    song().then(buffer => {
      const playing = audio.createBufferSource();
      playing.buffer = buffer;
      playing.loop = true;
      playing.connect(audio.destination);
      playing.start();
    }).catch(audioError);
  }
  if (audio.state !== 'running') sync();
  const step = name === 'tap' ? .035 : .077;
  cues[name].forEach((pitch, i) => {
    const time = audio.currentTime + i * step;
    tone(audio, time, pitch, step * 3, .046, 'square');
    tone(audio, time, pitch + 12, step * 4, .025, 'sine');
  });
}

document.addEventListener('visibilitychange', sync);
