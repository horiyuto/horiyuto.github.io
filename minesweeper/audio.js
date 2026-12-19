// Sound for ほりほりスイーパー: effects synthesised with Web Audio, and a looping BGM (bgm.mp3).
(function (root) {
  'use strict';

  const MAX_VOICES = 80;
  const PENTA = [0, 2, 4, 7, 9];
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const note = (step) => 72 + PENTA[step % 5] + 12 * Math.floor(step / 5);
  // 「くさむらの昼さがり」, made by tools/make_bgm.py. 90 BPM, a bar is 8/3 s. The 4-bar intro plays
  // once; bars 6-38 of the file hold the same audio as the bars 32 later, so the loop jumps from
  // loopEnd back to loopStart. The last 0.1 s before loopEnd is blended into what precedes
  // loopStart, which hides the MP3 noise that differs between the two passes.
  const BGM = { url: 'bgm.mp3', loopStart: 6 * 8 / 3, loopEnd: 38 * 8 / 3, crossfade: 0.1 };
  // Big effects get room: the music dips under them and comes back.
  const DUCK = { boom: 0.3, win: 0.4 };

  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let enabled = true;
  let volume = 0.7;
  let problem = '';
  let onProblem = null;
  const voices = new Set();
  const recent = [];

  const music = {
    on: true,
    volume: 0.6,
    data: null,          // Promise of the file's bytes, fetched once
    decoding: null,      // Promise of the prepared AudioBuffer
    buffer: null,
    bus: null,           // volume
    duck: null,          // dips under big effects
    source: null,        // the one playing source
    fade: null,          // that source's own fade in / out
    startedAt: 0,        // context time at which the source was at position 0
    offset: 0,           // where to continue after it was stopped
    loop: null,          // loop points in the decoded buffer
    playing: new Set(),  // sources started and not yet ended (only a fading one may overlap)
    problem: '',
    onProblem: null,
  };

  function report(error) {
    const text = error && error.message ? error.message : String(error);
    if (problem === text) return;
    problem = text;
    console.warn('ほりほりスイーパー: 音を鳴らせませんでした', error);
    if (onProblem) onProblem(text);
  }

  // Browsers only allow audio after a tap, click or key press, so this is called from those events.
  function unlock() {
    if (!enabled || document.hidden) return;
    const activation = navigator.userActivation;
    if (!ctx) {
      if (activation && !activation.isActive) return;
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) {
        report(new Error('このブラウザは Web Audio に対応していません'));
        return;
      }
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = volume;
        master.connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        music.bus = ctx.createGain();
        music.bus.gain.value = music.volume;
        music.duck = ctx.createGain();
        music.bus.connect(music.duck);
        music.duck.connect(ctx.destination);
      } catch (error) {
        ctx = null;
        music.bus = null;
        music.duck = null;
        report(error);
        return;
      }
    }
    if (ctx.state !== 'running') ctx.resume().then(() => { problem = ''; }, report);
    syncMusic();
  }

  // ---- music ----

  function musicFailed(error) {
    const text = error && error.message ? error.message : String(error || 'BGM を読みこめませんでした');
    if (music.problem === text) return;
    music.problem = text;
    console.warn('ほりほりスイーパー: BGM を流せませんでした（ゲームはそのまま遊べます）', error);
    if (music.onProblem) music.onProblem(text);
  }

  // Fetching starts as soon as the BGM is wanted, so it is usually ready by the first tap.
  // The game never waits for it; without it, only the music is missing.
  function fetchMusic() {
    if (music.data || !(root.AudioContext || root.webkitAudioContext) || typeof fetch !== 'function') return;
    music.data = fetch(BGM.url).then((response) => {
      if (!response.ok) throw new Error(`BGM を読みこめませんでした（HTTP ${response.status}）`);
      return response.arrayBuffer();
    }, (error) => {
      throw new Error(`BGM を読みこめませんでした（${error && error.message ? error.message : error}）`);
    });
    music.data.catch(() => {});
  }

  function decode(bytes) {
    return new Promise((resolve, reject) => {
      // Older Safari only has the callback form and may fail with null.
      const fail = (error) => reject(new Error(`BGM を再生できませんでした（${error && error.message ? error.message : 'この形式に対応していません'}）`));
      const done = ctx.decodeAudioData(bytes, resolve, fail);
      if (done && typeof done.then === 'function') done.then(resolve, fail);
    });
  }

  // Blends the last moments before loopEnd into what precedes loopStart (the same music), so the
  // sample before the jump is the one that naturally comes before loopStart.
  function prepareLoop(buffer) {
    const rate = buffer.sampleRate;
    const start = Math.round(BGM.loopStart * rate);
    const end = Math.round(BGM.loopEnd * rate);
    const fade = Math.round(BGM.crossfade * rate);
    if (buffer.length < end) throw new Error('BGM のファイルが途中で切れています');
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < fade; i++) {
        const w = (i + 1) / fade;
        data[end - fade + i] += (data[start - fade + i] - data[end - fade + i]) * w;
      }
    }
    music.loop = { start: start / rate, end: end / rate };
  }

  function prepareMusic() {
    if (music.decoding) return;
    fetchMusic();
    if (!music.data) return;
    music.decoding = music.data.then(decode).then((buffer) => {
      prepareLoop(buffer);
      music.buffer = buffer;
      syncMusic();
    }).catch(musicFailed);
  }

  function musicPosition() {
    if (!music.source) return music.offset;
    const { start, end } = music.loop;
    const at = ctx.currentTime - music.startedAt;
    return at < end ? Math.max(0, at) : start + ((at - start) % (end - start));
  }

  function startMusic() {
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    const fade = ctx.createGain();
    source.buffer = music.buffer;
    source.loop = true;
    source.loopStart = music.loop.start;
    source.loopEnd = music.loop.end;
    // The intro starts softly by itself; picking up in the middle eases in.
    if (music.offset > 0) {
      fade.gain.setValueAtTime(0.0001, now);
      fade.gain.exponentialRampToValueAtTime(1, now + 0.6);
    }
    source.connect(fade);
    fade.connect(music.bus);
    source.onended = () => {
      music.playing.delete(source);
      fade.disconnect();
    };
    source.start(now, music.offset);
    music.playing.add(source);
    music.source = source;
    music.fade = fade;
    music.startedAt = now - music.offset;
  }

  // Fades out and remembers the place, so turning the music back on continues from there.
  function stopMusic() {
    const now = ctx.currentTime;
    const gain = music.fade.gain;
    music.offset = musicPosition();
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(Math.max(gain.value, 0.0001), now);
    gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
    music.source.stop(now + 0.3);
    music.source = null;
    music.fade = null;
  }

  // The one place that starts or stops the music, so it can never play twice.
  function syncMusic() {
    const want = enabled && music.on && ctx !== null;
    if (want && !music.buffer) prepareMusic();
    if (want && music.buffer && !music.source) startMusic();
    else if (!want && music.source) stopMusic();
  }

  // After a failure, turning the music (or all sound) back on tries once more.
  function retryMusic() {
    if (!music.problem) return;
    music.problem = '';
    music.data = null;
    music.decoding = null;
    if (music.onProblem) music.onProblem('');
  }

  function duck(depth) {
    if (!music.duck) return;
    const gain = music.duck.gain;
    const now = ctx.currentTime;
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
    else {
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
    }
    gain.setTargetAtTime(depth, now, 0.04);
    gain.setTargetAtTime(1, now + 1.6, 0.5);
  }

  function track(source, at, until) {
    voices.add(source);
    source.onended = () => voices.delete(source);
    source.start(at);
    source.stop(until);
  }

  function envelope(at, dur, vol, attack) {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(vol, at + Math.min(attack || 0.005, dur * 0.4));
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    env.connect(master);
    return env;
  }

  function tone(at, dur, freq, vol, type, slide) {
    const osc = ctx.createOscillator();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, at);
    if (slide) osc.frequency.exponentialRampToValueAtTime(slide, at + dur * 0.8);
    osc.connect(envelope(at, dur, vol));
    track(osc, at, at + dur + 0.02);
  }

  function noise(at, dur, from, to, vol, q, type) {
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    source.buffer = noiseBuf;
    filter.type = type || 'bandpass';
    filter.Q.value = q || 1;
    filter.frequency.setValueAtTime(from, at);
    if (to) filter.frequency.exponentialRampToValueAtTime(to, at + dur);
    source.connect(filter);
    filter.connect(envelope(at, dur, vol, 0.004));
    track(source, at, at + dur + 0.02);
  }

  function chime(at, step, dur, vol) {
    const f = midi(note(step));
    tone(at, dur, f, vol, 'triangle');
    tone(at, dur * 0.5, f * 2, vol * 0.25, 'sine');
  }

  const RECIPES = {
    // A spadeful of soil; numbers add a pluck that climbs with the count.
    dig(t, count) {
      noise(t, 0.08, 1100, 420, 0.32, 1.2);
      if (count > 0) chime(t + 0.025, count + 1, 0.13, 0.16);
      else tone(t + 0.01, 0.08, 220, 0.12, 'sine', 140);
    },
    // Grass sweeping away, with a run of notes that grows with the area.
    cascade(t, size) {
      noise(t, 0.26, 700, 2600, 0.2, 0.9);
      const notes = Math.min(9, 3 + Math.floor(Math.log2(Math.max(2, size))));
      for (let i = 0; i < notes; i++) chime(t + 0.02 + i * 0.045, i, 0.16, 0.13);
    },
    flag(t) {
      noise(t, 0.04, 2400, 0, 0.12, 2);
      tone(t, 0.07, midi(79), 0.16, 'square');
      tone(t + 0.065, 0.12, midi(86), 0.15, 'triangle');
    },
    unflag(t) {
      tone(t, 0.06, midi(83), 0.12, 'triangle');
      tone(t + 0.055, 0.1, midi(76), 0.11, 'triangle');
    },
    chord(t, size) {
      for (let i = 0; i < 3; i++) {
        noise(t + i * 0.04, 0.05, 1200 - i * 200, 500, 0.2, 1.4);
        chime(t + i * 0.04, 2 + i * 2, 0.1, 0.12);
      }
      if (size >= 6) noise(t + 0.12, 0.22, 800, 2400, 0.14, 0.9);
    },
    nope(t) {
      tone(t, 0.07, 196, 0.07, 'square');
      tone(t + 0.09, 0.09, 165, 0.07, 'square');
    },
    boom(t) {
      noise(t, 0.7, 2200, 90, 0.6, 0.7, 'lowpass');
      noise(t, 0.18, 3000, 600, 0.3, 0.8);
      tone(t, 0.55, 150, 0.45, 'sine', 42);
      [72, 70, 67, 60].forEach((n, i) => tone(t + 0.55 + i * 0.13, 0.2, midi(n), 0.12, 'triangle'));
    },
    win(t) {
      [0, 2, 4, 5, 7].forEach((step, i) => chime(t + i * 0.1, step, 0.22, 0.17));
      for (const step of [5, 7, 9]) tone(t + 0.52, 0.6, midi(note(step)), 0.08, 'sine');
      noise(t + 0.5, 0.4, 4000, 8000, 0.06, 0.8, 'highpass');
    },
    best(t) {
      for (let i = 0; i < 6; i++) {
        const f = midi(note(8 + i));
        tone(t + 0.85 + i * 0.07, 0.3, f, 0.09, 'sine');
        tone(t + 0.85 + i * 0.07, 0.15, f * 3, 0.03, 'sine');
      }
    },
    restart(t) {
      noise(t, 0.05, 900, 300, 0.18, 1.2);
      chime(t + 0.03, 0, 0.09, 0.12);
      chime(t + 0.09, 4, 0.12, 0.12);
    },
  };

  function play(name, arg) {
    if (!enabled || !ctx || document.hidden) return false;
    if (!RECIPES[name]) throw new Error(`unknown sound: ${name}`);
    // A context that is still starting from this tap will play it; one blocked by the browser would
    // pile sounds up, so those are dropped.
    const activation = navigator.userActivation;
    if (ctx.state !== 'running' && activation && !activation.isActive) return false;
    if (voices.size > MAX_VOICES) return false;
    try {
      RECIPES[name](ctx.currentTime + 0.01, arg || 0);
      if (DUCK[name]) duck(DUCK[name]);
    } catch (error) {
      report(error);
      return false;
    }
    recent.push(name);
    if (recent.length > 30) recent.shift();
    return true;
  }

  function silence() {
    for (const source of voices) {
      try { source.stop(); } catch (error) { /* already stopped */ }
    }
    voices.clear();
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) {
      silence();
      ctx.suspend().catch(report);
    } else if (enabled) {
      // Some browsers only resume after the next tap, which unlock() handles; not a failure yet.
      ctx.resume().catch((error) => console.info('ほりほりスイーパー: 次のタップで音を再開します', error));
    }
  });

  root.MinesSound = Object.freeze({
    unlock,
    play,
    recent,
    setEnabled(on) {
      enabled = Boolean(on);
      if (!enabled) silence();
      else if (music.on) retryMusic();
      if (ctx) syncMusic();
    },
    setVolume(value) {
      volume = Math.max(0, Math.min(1, value));
      if (master) master.gain.setTargetAtTime(Math.max(volume, 0.0001), ctx.currentTime, 0.02);
    },
    // BGM on/off and volume; the speaker (setEnabled) silences it too.
    setMusic(on) {
      music.on = Boolean(on);
      if (music.on && enabled) retryMusic();
      if (ctx) syncMusic();
    },
    setMusicVolume(value) {
      music.volume = Math.max(0, Math.min(1, value));
      if (music.bus) music.bus.gain.setTargetAtTime(music.volume, ctx.currentTime, 0.05);
    },
    // Starts downloading the BGM before the first tap.
    preloadMusic() {
      if (enabled && music.on) fetchMusic();
    },
    onProblem(fn) { onProblem = fn; },
    onMusicProblem(fn) { music.onProblem = fn; },
    get state() { return problem ? 'error' : ctx ? ctx.state : 'waiting'; },
    get problem() { return problem; },
    get music() {
      const loop = music.loop || { start: BGM.loopStart, end: BGM.loopEnd };
      return {
        state: music.problem ? 'error' : music.source ? 'playing' : music.buffer ? 'stopped' : music.data ? 'loading' : 'idle',
        sources: music.playing.size,
        position: ctx ? musicPosition() : 0,
        loopStart: loop.start,
        loopEnd: loop.end,
        duration: music.buffer ? music.buffer.duration : 0,
        problem: music.problem,
      };
    },
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
