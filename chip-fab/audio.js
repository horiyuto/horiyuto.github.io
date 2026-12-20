// Sound for ナノ町工場: effects synthesised with Web Audio, and a looping BGM (bgm-nonbiri.mp3).
(function (root) {
  'use strict';

  // 「ひだまりの作業台」, a calm piece for felt piano and soft wood made by tools/make_bgm.py:
  // 72 BPM, a 2-bar intro, then a 32-bar loop.
  // The file holds the loop's first 2 bars again after loopEnd, so jumping back is seamless.
  const BAR = 240 / 72;
  const BGM = { url: 'bgm-nonbiri.mp3', loopStart: 2 * BAR, loopEnd: 34 * BAR };
  const DUCK = { fanfare: 0.35, levelUp: 0.5, month: 0.5, rank: 0.35, bad: 0.5 };
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

  let ctx = null;
  let master = null;
  let noise = null;
  let musicBus = null;
  let duckBus = null;
  let source = null;
  let buffer = null;
  let loading = null;
  let started = 0;
  let offset = 0;
  const settings = { sound: true, music: true };

  function init() {
    if (ctx) return true;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
    } catch {
      return false;
    }
    master = ctx.createGain();
    master.gain.value = 0.6;
    master.connect(ctx.destination);
    duckBus = ctx.createGain();
    duckBus.connect(ctx.destination);
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.45;
    musicBus.connect(duckBus);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  // Called from taps and key presses: browsers only start audio after a user gesture.
  function unlock() {
    if (!settings.sound && !settings.music) return;
    if (!init()) return;
    if (ctx.state !== 'running') ctx.resume().then(syncMusic, () => {});
    else syncMusic();
  }

  function tone({ freq, type = 'square', start = 0, dur = 0.1, vol = 0.2, slide = 0, attack = 0.004, pan = 0 }) {
    const t = ctx.currentTime + start;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = g;
    if (ctx.createStereoPanner && pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      out = p;
    }
    o.connect(g);
    out.connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function hiss({ start = 0, dur = 0.08, vol = 0.15, freq = 3000, q = 0.8, type = 'bandpass' }) {
    const t = ctx.currentTime + start;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(master);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  const notes = (list, step, opts = {}) => list.forEach((n, i) => {
    if (n != null) tone(Object.assign({ freq: midi(n), start: i * step, dur: step * 1.6 }, opts));
  });

  const SOUNDS = {
    tap: () => tone({ freq: 1320, dur: 0.035, vol: 0.06, type: 'triangle' }),
    tab: () => { tone({ freq: 880, dur: 0.05, vol: 0.07 }); tone({ freq: 1320, start: 0.04, dur: 0.05, vol: 0.06 }); },
    close: () => tone({ freq: 660, dur: 0.06, vol: 0.06, slide: 0.7, type: 'triangle' }),
    error: () => { tone({ freq: 196, dur: 0.12, vol: 0.12, type: 'sawtooth' }); tone({ freq: 185, start: 0.13, dur: 0.16, vol: 0.12, type: 'sawtooth' }); },
    hire: () => notes([72, 76, 79, 84], 0.07, { vol: 0.1 }),
    train: () => { notes([67, 71, 74, 79, 83], 0.05, { vol: 0.08, type: 'triangle' }); hiss({ start: 0.25, dur: 0.15, vol: 0.05, freq: 6000 }); },
    rest: () => notes([79, 76, 72, 76, 79], 0.09, { vol: 0.08, type: 'sine' }),
    levelUp: () => { notes([72, 76, 79, 84, 88], 0.06, { vol: 0.1 }); tone({ freq: midi(91), start: 0.32, dur: 0.4, vol: 0.08 }); },
    devStart: () => { notes([60, 64, 67], 0.06, { vol: 0.08, type: 'triangle' }); hiss({ start: 0.2, dur: 0.25, vol: 0.05, freq: 1500 }); },
    tapeout: () => notes([67, 72, 76, 79, 84], 0.06, { vol: 0.09, type: 'square' }),
    fanfare: () => {
      notes([72, 72, 72, 76, null, 74, 77, 79, 84], 0.09, { vol: 0.1 });
      notes([48, null, 55, null, 52, null, 55, null, 60], 0.09, { vol: 0.12, type: 'triangle' });
    },
    accept: () => { tone({ freq: 988, dur: 0.06, vol: 0.08 }); tone({ freq: 1319, start: 0.07, dur: 0.12, vol: 0.08 }); },
    coin: () => { tone({ freq: 1976, dur: 0.06, vol: 0.08 }); tone({ freq: 2637, start: 0.06, dur: 0.22, vol: 0.08 }); },
    deliver: () => {
      hiss({ dur: 0.1, vol: 0.12, freq: 1800 });
      notes([84, 88, 91, 96], 0.05, { vol: 0.08 });
      tone({ freq: 2637, start: 0.22, dur: 0.3, vol: 0.06, type: 'triangle' });
    },
    invest: () => {
      tone({ freq: 90, dur: 0.25, vol: 0.25, slide: 0.5, type: 'sine' });
      hiss({ dur: 0.2, vol: 0.12, freq: 900, q: 0.5 });
      notes([79, 84, 88, 91], 0.05, { vol: 0.07, type: 'triangle', start: 0.15 });
    },
    month: () => { hiss({ dur: 0.12, vol: 0.08, freq: 4000 }); notes([76, 79, 84], 0.08, { vol: 0.08, type: 'triangle' }); },
    good: () => notes([72, 76, 79, 84, 79, 84], 0.08, { vol: 0.09 }),
    bad: () => notes([67, 63, 60, 55], 0.12, { vol: 0.09, type: 'triangle' }),
    news: () => { tone({ freq: 1568, dur: 0.05, vol: 0.06 }); tone({ freq: 1568, start: 0.1, dur: 0.05, vol: 0.06 }); },
    late: () => { tone({ freq: 330, dur: 0.18, vol: 0.12, type: 'sawtooth', slide: 0.6 }); },
    rank: () => {
      notes([67, 72, 76, 79, 84, 88, 91, 96], 0.05, { vol: 0.09 });
      notes([60, 64, 67, 72], 0.2, { vol: 0.1, type: 'triangle', start: 0.4 });
    },
    lot: () => tone({ freq: 2200, dur: 0.02, vol: 0.025, type: 'triangle' }),
  };

  function play(name) {
    if (!settings.sound || !ctx || ctx.state !== 'running') return;
    const fn = SOUNDS[name];
    if (!fn) return;
    try {
      fn();
    } catch {
      // A missing sound never stops the game.
    }
    if (DUCK[name] && duckBus) {
      const t = ctx.currentTime;
      duckBus.gain.cancelScheduledValues(t);
      duckBus.gain.setTargetAtTime(DUCK[name], t, 0.03);
      duckBus.gain.setTargetAtTime(1, t + 0.9, 0.25);
    }
  }

  // ---- music ----

  function loadMusic() {
    if (loading || !ctx || typeof fetch !== 'function') return loading;
    loading = fetch(BGM.url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then((bytes) => new Promise((resolve, reject) => {
        const p = ctx.decodeAudioData(bytes, resolve, reject);
        if (p && p.then) p.then(resolve, reject);
      }))
      .then((b) => {
        buffer = b;
        syncMusic();
      })
      .catch((error) => {
        console.warn('ナノ町工場: BGM を流せませんでした（ゲームはそのまま遊べます）', error);
      });
    return loading;
  }

  function startMusic() {
    if (source || !buffer) return;
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = BGM.loopStart;
    source.loopEnd = Math.min(BGM.loopEnd, buffer.duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 0.4);
    source.connect(g);
    g.connect(musicBus);
    source.fade = g;
    source.start(0, offset);
    started = ctx.currentTime - offset;
  }

  function stopMusic() {
    if (!source) return;
    const pos = ctx.currentTime - started;
    const len = BGM.loopEnd - BGM.loopStart;
    offset = pos < BGM.loopEnd ? pos : BGM.loopStart + ((pos - BGM.loopStart) % len);
    const s = source;
    source = null;
    const t = ctx.currentTime;
    s.fade.gain.setTargetAtTime(0.0001, t, 0.08);
    s.stop(t + 0.4);
  }

  function syncMusic() {
    if (!ctx) return;
    const want = settings.music && !document.hidden && ctx.state === 'running';
    if (want) {
      if (!buffer) loadMusic();
      else startMusic();
    } else {
      stopMusic();
    }
  }

  function configure(next) {
    Object.assign(settings, next);
    if (settings.sound || settings.music) unlock();
    syncMusic();
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) {
      stopMusic();
    } else if (ctx.state !== 'running') {
      ctx.resume().then(syncMusic, () => {});
    } else {
      syncMusic();
    }
  });

  root.FabAudio = {
    unlock, play, configure, BGM,
    get playing() { return !!source; },
    get state() { return ctx ? ctx.state : 'none'; },
  };
})(window);
