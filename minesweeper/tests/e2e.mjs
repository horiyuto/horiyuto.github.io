// Browser test: node minesweeper/tests/e2e.mjs
// Serves the repository root like GitHub Pages (/minesweeper/), drives Chrome or Edge through the
// DevTools protocol with mouse, touch and keyboard, and saves screenshots to ARTIFACTS_DIR
// (default: <tmp>/minesweeper-e2e). Boards are made reproducible with ?seed= and replayed in Node.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, serve, sleep } from './cdp.mjs';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
const Fx = require('../fx.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const artifacts = process.env.ARTIFACTS_DIR || path.join(tmpdir(), 'minesweeper-e2e');

const results = [];
async function scenario(name, fn) {
  try {
    await fn();
    results.push([true, name]);
    console.log(`✔ ${name}`);
  } catch (error) {
    results.push([false, name]);
    console.log(`✘ ${name}\n  ${error.stack || error}`);
  }
}

// Mirrors the page: same seed, same first dig -> same mines.
function replay(level, seed, first, portrait = false) {
  const game = E.createGame(E.orient(E.LEVELS[level] || level, portrait));
  E.reveal(game, first, { rng: E.createRng(seed), now: 0 });
  return game;
}

const q = JSON.stringify;
const state = (page) => page.eval(`(() => {
  const cells = [...document.querySelectorAll('#board .cell')];
  const pick = (cls) => cells.filter((c) => c.classList.contains(cls)).map((c) => +c.dataset.i);
  return {
    total: cells.length,
    cols: document.querySelector('#board .row').children.length,
    open: pick('open'), flag: pick('flag'), mine: pick('mine'), boom: pick('boom'), wrong: pick('wrong'),
    mines: document.querySelector('#mines-left').textContent,
    timer: document.querySelector('#timer').textContent,
    mood: document.querySelector('#restart').dataset.mood,
    message: document.querySelector('#message').textContent,
    tone: document.querySelector('#message').dataset.tone,
    again: !document.querySelector('#again').hidden,
    cell: parseFloat(getComputedStyle(document.querySelector('#board')).getPropertyValue('--cell')),
    level: document.querySelector('[data-level][aria-pressed="true"]')?.dataset.level,
  };
})()`);

async function center(page, selector) {
  const point = await page.eval(`(() => {
    const el = document.querySelector(${q(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  })()`);
  assert.ok(point, `missing element ${selector}`);
  return point;
}
const cellAt = (page, i) => center(page, `#board [data-i="${i}"]`);
const clickCell = async (page, i, button = 'left') => page.click(...(await cellAt(page, i)), button);
const tapCell = async (page, i) => page.tap(...(await cellAt(page, i)));
const tapEl = async (page, selector) => page.tap(...(await center(page, selector)));
const clickEl = async (page, selector) => page.click(...(await center(page, selector)));

async function open(browser, server, { width, height, mobile = false, seed, query = '', reducedMotion = false, prefs }) {
  const page = await browser.newPage();
  await page.emulate({ width, height, mobile, touch: mobile, dpr: mobile ? 2 : 1, reducedMotion });
  const url = `${server.origin}/minesweeper/?seed=${seed}${query}`;
  await page.goto(url);
  if (prefs) {
    await page.eval(`localStorage.setItem('horiyuto-minesweeper', ${q(JSON.stringify(prefs))})`);
    await page.goto(url);
  }
  await page.waitFor(`document.querySelectorAll('#board .cell').length > 0`);
  return page;
}

// What the player hears and sees besides the board itself.
const effects = (page) => page.eval(`(() => {
  const cells = (cls) => [...document.querySelectorAll('#board .cell.' + cls)];
  const layer = document.querySelector('#board canvas.tufts');
  return {
    sounds: MinesSound.recent.slice(),
    audio: MinesSound.state,
    wave: layer && {
      drawing: !layer.hidden,
      origin: layer.dataset.origin === undefined ? null : +layer.dataset.origin,
      count: +(layer.dataset.count || 0),
      span: +(layer.dataset.span || 0),
    },
    plant: cells('plant').map((c) => +c.dataset.i),
    burst: cells('burst').map((c) => +c.dataset.i),
    board: document.querySelector('#board').className,
    boardAnimation: getComputedStyle(document.querySelector('#board')).animationName,
    rowAnimation: getComputedStyle(document.querySelector('#board .row')).animationName,
    confetti: document.querySelectorAll('.confetti i').length,
  };
})()`);
const lastSound = async (page) => (await effects(page)).sounds.at(-1);

// Runs before the page: notes every long buffer source (the BGM) and taps what goes to the speakers.
const AUDIO_PROBE = `(() => {
  const probe = { started: [], tap: null };
  window.__bgm = probe;
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (this.buffer && this.buffer.duration > 30) {
      const record = { node: this, ended: false };
      this.addEventListener('ended', () => { record.ended = true; });
      probe.started.push(record);
    }
    return start.apply(this, args);
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target, ...rest) {
    const out = connect.call(this, target, ...rest);
    if (target instanceof AudioDestinationNode) {
      if (!probe.tap) {
        probe.tap = this.context.createAnalyser();
        probe.tap.fftSize = 2048;
      }
      connect.call(this, probe.tap);
    }
    return out;
  };
})()`;
const bgm = (page) => page.eval(`(() => {
  const live = window.__bgm.started.filter((s) => !s.ended);
  return Object.assign(MinesSound.music, {
    started: window.__bgm.started.length,
    live: live.length,
    loops: live.map((s) => [s.node.loop, s.node.loopStart, s.node.loopEnd]),
  });
})()`);
// Output level (dBFS RMS) over about 0.2 s.
const level = (page) => page.eval(`new Promise((resolve) => {
  const tap = window.__bgm.tap;
  const block = new Float32Array(tap.fftSize);
  let sum = 0, count = 0, reads = 0;
  const timer = setInterval(() => {
    tap.getFloatTimeDomainData(block);
    for (const v of block) { sum += v * v; count++; }
    if (++reads === 5) { clearInterval(timer); resolve(10 * Math.log10(sum / count + 1e-12)); }
  }, 40);
})`);
const waveOf = (indexes, origin, width) => ({
  drawing: true, origin, count: indexes.length, span: Math.max(...Fx.waveDelays(indexes, origin, width)),
});

function noErrors(page) {
  assert.deepEqual(page.errors, [], 'console errors / exceptions');
}

async function noHorizontalOverflow(page) {
  const sizes = await page.eval(`[document.documentElement.scrollWidth, innerWidth]`);
  assert.ok(sizes[0] <= sizes[1], `page is wider than the screen: ${sizes}`);
}

await mkdir(artifacts, { recursive: true });
const server = await serve(repoRoot);
const browser = await launch();

try {
  await scenario('PC: first click is safe, flags, chord, loss and restart', async () => {
    const seed = 11;
    const page = await open(browser, server, { width: 1280, height: 800, seed });
    let s = await state(page);
    assert.equal(s.total, 81);
    assert.equal(s.mines, '010');
    assert.equal(s.timer, '000');
    assert.equal(s.level, 'easy');
    assert.ok(s.cell >= 22 && s.cell <= 44, `cell ${s.cell}`);

    const first = 40;
    const sim = replay('easy', seed, first);
    await clickCell(page, first);
    s = await state(page);
    assert.deepEqual(s.open.sort((a, b) => a - b), [...sim.view.keys()].filter((i) => sim.view[i] === E.OPEN));
    assert.ok(s.open.length >= 9);
    assert.match(s.message, /いいスタート/);

    await sleep(1150);
    assert.notEqual((await state(page)).timer, '000', 'timer runs after the first dig');

    const hidden = (i) => sim.view[i] === E.HIDDEN;
    const safeHidden = [...sim.view.keys()].find((i) => hidden(i) && !sim.mine[i]);
    await clickCell(page, safeHidden, 'right');
    s = await state(page);
    assert.ok(s.flag.includes(safeHidden));
    assert.equal(s.mines, '009');
    await clickCell(page, safeHidden);
    s = await state(page);
    assert.ok(s.flag.includes(safeHidden), 'a flagged cell is not dug');
    assert.equal(s.tone, 'warn');
    assert.match(s.message, /旗のあるマスはほれません/);
    await clickCell(page, safeHidden, 'right');
    assert.equal((await state(page)).mines, '010');

    // A number whose hidden neighbours include a mine.
    const number = [...sim.view.keys()].find((i) => sim.view[i] === E.OPEN && sim.counts[i] > 0
      && E.neighbors(9, 9, i).some((n) => hidden(n) && !sim.mine[n]));
    assert.ok(number !== undefined, 'test board has a useful number');
    await clickCell(page, number);
    s = await state(page);
    assert.match(s.message, /旗の数をそろえる/);
    assert.equal(s.tone, 'warn');

    for (const n of E.neighbors(9, 9, number)) {
      if (sim.mine[n] && hidden(n)) {
        await clickCell(page, n, 'right');
        E.toggleFlag(sim, n);
      }
    }
    const chorded = E.chord(sim, number, { now: 1 });
    assert.equal(chorded.outcome, 'opened');
    assert.equal(sim.status, 'playing');
    await page.mouse('mouseMoved', ...(await cellAt(page, number)));
    await page.mouse('mousePressed', ...(await cellAt(page, number)), 'middle', 1);
    await page.mouse('mouseReleased', ...(await cellAt(page, number)), 'middle', 1);
    s = await state(page);
    for (const i of chorded.changed) assert.ok(s.open.includes(i), `middle-click chord opened ${i}`);

    const mine = [...sim.mine.keys()].find((i) => sim.mine[i] && sim.view[i] === E.HIDDEN);
    await clickCell(page, mine);
    s = await state(page);
    assert.equal(s.mood, 'lose');
    assert.equal(s.tone, 'lose');
    assert.deepEqual(s.boom, [mine]);
    assert.equal(s.mine.length + s.flag.length + s.boom.length, 10);
    assert.ok(s.again);
    await page.screenshot(path.join(artifacts, 'pc-lost.png'));
    const frozen = s.timer;
    await sleep(1100);
    assert.equal((await state(page)).timer, frozen, 'timer stops after a loss');

    const stillHidden = [...sim.view.keys()].find((i) => hidden(i) && !sim.mine[i]);
    await clickCell(page, stillHidden);
    s = await state(page);
    assert.equal(s.tone, 'warn');
    assert.ok(!s.open.includes(stillHidden), 'board is frozen after a loss');

    await clickEl(page, '#again');
    s = await state(page);
    assert.equal(s.open.length + s.flag.length + s.mine.length, 0);
    assert.equal(s.timer, '000');
    assert.equal(s.mood, 'idle');
    assert.ok(!s.again);
    noErrors(page);
  });

  await scenario('PC: clearing the board wins, auto-flags and keeps a best time', async () => {
    const seed = 5;
    const page = await open(browser, server, { width: 1280, height: 800, seed });
    const sim = replay('easy', seed, 0);
    await clickCell(page, 0);
    for (let i = 0; i < sim.total; i++) {
      if (sim.mine[i] || sim.view[i] !== E.HIDDEN) continue;
      await clickCell(page, i);
      E.reveal(sim, i, { now: 1 });
    }
    assert.equal(sim.status, 'won');
    const s = await state(page);
    assert.equal(s.mood, 'win');
    assert.equal(s.tone, 'win');
    assert.match(s.message, /クリア！ \d+\.\d秒　はじめての記録！/);
    assert.equal(s.mines, '000');
    assert.equal(s.flag.length, 10);
    assert.equal(s.open.length, 71);
    const saved = await page.eval(`JSON.parse(localStorage.getItem('horiyuto-minesweeper')).best.easy`);
    assert.ok(saved > 0);
    const fx = await effects(page);
    assert.deepEqual(fx.sounds.slice(-2), ['win', 'best'], 'clear jingle, then the new-record sparkle');
    assert.ok(fx.confetti >= 60, `confetti ${fx.confetti}`);
    assert.match(fx.board, /cleared/);
    assert.deepEqual(fx.plant.sort((a, b) => a - b), [...sim.mine.keys()].filter((i) => sim.mine[i]), 'auto-flags bounce in');
    await sleep(400);
    await page.screenshot(path.join(artifacts, 'pc-won.png'));
    assert.equal(await page.eval(`getComputedStyle(document.querySelector('.confetti')).pointerEvents`), 'none');
    await sleep(3200);
    assert.equal((await effects(page)).confetti, 0, 'confetti cleans itself up');
    noErrors(page);
  });

  await scenario('Sound and effects: every move has its sound and animation, and mute is saved', async () => {
    const seed = 11;
    const page = await open(browser, server, { width: 1280, height: 800, seed });
    let fx = await effects(page);
    assert.equal(fx.audio, 'waiting', 'no audio before the player touches anything');
    assert.equal(await page.eval(`document.querySelector('#sound-toggle').getAttribute('aria-pressed')`), 'true');

    const sim = replay('easy', seed, 40);
    await clickCell(page, 40);
    fx = await effects(page);
    const opened = [...sim.view.keys()].filter((i) => sim.view[i] === E.OPEN);
    assert.deepEqual(fx.wave, waveOf(opened, 40, 9), 'grass flies off ring by ring from the first dig');
    await page.waitFor(`MinesSound.state === 'running'`);
    assert.deepEqual((await effects(page)).sounds, ['cascade']);
    await sleep(Fx.WAVE_MAX + 400);
    assert.equal((await effects(page)).wave.drawing, false, 'the wave layer goes away when done');

    const hidden = (i) => sim.view[i] === E.HIDDEN;
    const safe = [...sim.view.keys()].filter((i) => hidden(i) && !sim.mine[i]);
    const flagged = safe[0];
    await clickCell(page, flagged, 'right');
    fx = await effects(page);
    assert.equal(fx.sounds.at(-1), 'flag');
    assert.deepEqual(fx.plant, [flagged]);
    await clickCell(page, flagged);
    assert.equal(await lastSound(page), 'nope', 'digging a flag is refused with a sound');
    assert.equal(
      await page.eval(`document.querySelector('#board [data-i="${flagged}"]').getAnimations().map((a) => a.animationName).join()`),
      'flash', 'the refused flag flashes even right after it bounced in');
    await clickCell(page, flagged, 'right');
    assert.equal(await lastSound(page), 'unflag');

    const number = safe.find((i) => sim.counts[i] > 0);
    await clickCell(page, number);
    fx = await effects(page);
    assert.equal(fx.sounds.at(-1), 'dig');
    assert.deepEqual(fx.wave, waveOf([number], number, 9));
    E.reveal(sim, number, { now: 1 });

    await clickEl(page, '#sound-toggle');
    assert.equal(await page.eval(`document.querySelector('#sound-toggle').getAttribute('aria-pressed')`), 'false');
    assert.equal(await page.eval(`JSON.parse(localStorage.getItem('horiyuto-minesweeper')).sound`), false);
    const heard = (await effects(page)).sounds.length;
    await clickCell(page, safe.find((i) => hidden(i) && i !== flagged && i !== number), 'right');
    assert.equal((await effects(page)).sounds.length, heard, 'muted: nothing plays');

    await page.goto(`${server.origin}/minesweeper/?seed=${seed}`);
    assert.equal(await page.eval(`document.querySelector('#sound-toggle').getAttribute('aria-pressed')`), 'false', 'mute survives a reload');
    await clickEl(page, '#open-settings');
    assert.equal(await page.eval(`document.querySelector('#opt-sound').checked`), false);
    assert.ok(await page.eval(`document.querySelector('#opt-volume').disabled`));
    await clickEl(page, '#opt-sound');
    await page.eval(`(() => {
      const range = document.querySelector('#opt-volume');
      range.value = '30';
      range.dispatchEvent(new Event('input', { bubbles: true }));
      range.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    const saved = await page.eval(`JSON.parse(localStorage.getItem('horiyuto-minesweeper'))`);
    assert.equal(saved.sound, true);
    assert.equal(saved.volume, 30);
    assert.equal(await page.eval(`document.querySelector('#volume-value').textContent`), '30%');
    assert.equal(await page.eval(`document.querySelector('#sound-error').textContent`), '');
    await page.screenshot(path.join(artifacts, 'settings-sound.png'));
    await clickEl(page, '#settings .actions button');

    await clickCell(page, 40);
    const mine = [...sim.mine.keys()].find((i) => sim.mine[i]);
    await clickCell(page, mine);
    fx = await effects(page);
    assert.equal(fx.sounds.at(-1), 'boom');
    assert.deepEqual(fx.burst, [mine]);
    assert.match(fx.board, /shake/);
    assert.equal(fx.rowAnimation, 'shake', 'what is on the board shakes');
    const others = [...sim.mine.keys()].filter((i) => sim.mine[i] && i !== mine);
    assert.deepEqual(fx.wave, waveOf(others, mine, 9), 'bombs wake up in a ripple from the blast');
    await sleep(200);
    await page.screenshot(path.join(artifacts, 'pc-boom.png'));
    noErrors(page);
  });

  await scenario('No Web Audio: the game still plays and says once why it is silent', async () => {
    const page = await browser.newPage();
    await page.emulate({ width: 1024, height: 768 });
    await page.beforeLoad('delete window.AudioContext; delete window.webkitAudioContext;');
    await page.goto(`${server.origin}/minesweeper/?seed=11`);
    await page.waitFor(`document.querySelectorAll('#board .cell').length > 0`);
    await clickCell(page, 40);
    let s = await state(page);
    assert.ok(s.open.length >= 9, 'digging still works');
    assert.match(s.message, /いいスタート/);
    assert.match(s.message, /音を鳴らせませんでした：このブラウザは Web Audio に対応していません/);
    assert.equal(await page.eval(`document.querySelector('#sound-toggle').dataset.problem`), 'true');
    const sim = replay('easy', 11, 40);
    const hidden = [...sim.view.keys()].find((i) => sim.view[i] === E.HIDDEN);
    await clickCell(page, hidden, 'right');
    s = await state(page);
    assert.ok(s.flag.includes(hidden));
    assert.doesNotMatch(s.message, /音を鳴らせません/, 'the notice is not repeated on every move');
    await clickEl(page, '#open-settings');
    assert.match(await page.eval(`document.querySelector('#sound-error').textContent`), /Web Audio に対応していません/);
    assert.equal(page.errors.length, 1);
    assert.match(page.errors[0], /音を鳴らせませんでした/);
  });

  await scenario('BGM on a phone: the first tap starts it, the loop has no seam, and it never plays twice', async () => {
    const seed = 21;
    const page = await browser.newPage();
    await page.emulate({ width: 390, height: 844, mobile: true, touch: true, dpr: 3 });
    await page.beforeLoad(AUDIO_PROBE);
    await page.goto(`${server.origin}/minesweeper/?seed=${seed}`);
    await page.waitFor(`document.querySelectorAll('#board .cell').length > 0`);
    let m = await bgm(page);
    assert.equal(m.started, 0, 'nothing plays before the first tap');
    assert.equal(m.state, 'loading', 'the file is already on its way');

    await tapCell(page, 40);
    await page.waitFor(`MinesSound.music.state === 'playing'`, 10000);
    m = await bgm(page);
    assert.equal(m.live, 1);
    assert.equal(m.sources, 1);
    assert.deepEqual(m.loops, [[true, m.loopStart, m.loopEnd]], 'one looping source');
    assert.ok(Math.abs(m.loopStart - 16) < 1e-3 && Math.abs(m.loopEnd - 304 / 3) < 1e-3, `loop ${m.loopStart}-${m.loopEnd}`);
    assert.ok(m.duration >= m.loopEnd, `file ${m.duration}s`);
    await sleep(700);
    const heard = await level(page);
    assert.ok(heard > -45, `the music reaches the output: ${heard.toFixed(1)} dBFS`);
    const seam = await page.eval(`(() => {
      const node = window.__bgm.started[0].node;
      const b = node.buffer;
      const s = Math.round(node.loopStart * b.sampleRate);
      const e = Math.round(node.loopEnd * b.sampleRate);
      const n = Math.round(0.5 * b.sampleRate);
      let splice = 0, music = 0;
      for (let ch = 0; ch < b.numberOfChannels; ch++) {
        const d = b.getChannelData(ch);
        // What is played around the jump: ..., d[e - 1], d[s], ...
        const x = [...d.subarray(e - n, e), ...d.subarray(s, s + n)];
        for (let i = 1; i < x.length - 1; i++) {
          const bend = Math.abs(x[i + 1] - 2 * x[i] + x[i - 1]);
          if (Math.abs(i - n) <= 2) splice = Math.max(splice, bend);
          else music = Math.max(music, bend);
        }
      }
      return { splice, music };
    })()`);
    assert.ok(seam.splice < seam.music * 0.5, `the jump is smoother than the music around it: ${JSON.stringify(seam)}`);

    // Losing, the big effect and "もういちど" leave the same music running.
    const sim = replay('easy', seed, 40);
    const mine = [...sim.mine.keys()].find((i) => sim.mine[i]);
    await tapCell(page, mine);
    assert.equal((await state(page)).mood, 'lose');
    await tapEl(page, '#again');
    m = await bgm(page);
    assert.deepEqual([m.started, m.live], [1, 1], 'a new game does not start the music again');
    const before = m.position;
    assert.ok(before > 0.7);

    await tapEl(page, '#sound-toggle');
    await sleep(500);
    m = await bgm(page);
    assert.deepEqual([m.state, m.live], ['stopped', 0], 'the speaker silences the music too');
    await tapEl(page, '#sound-toggle');
    await page.waitFor(`MinesSound.music.state === 'playing'`);
    m = await bgm(page);
    assert.deepEqual([m.started, m.live], [2, 1]);
    assert.ok(m.position >= before && m.position < before + 3, `it carries on from ${before} (${m.position})`);

    // Leaving the page pauses it in place; coming back continues the same source.
    const setHidden = (hidden) => page.eval(`(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => '${hidden ? 'hidden' : 'visible'}' });
      document.dispatchEvent(new Event('visibilitychange'));
    })()`);
    await setHidden(true);
    await page.waitFor(`MinesSound.state === 'suspended'`);
    const paused = (await bgm(page)).position;
    await sleep(400);
    m = await bgm(page);
    assert.ok(Math.abs(m.position - paused) < 0.05, 'paused while away');
    await setHidden(false);
    await page.waitFor(`MinesSound.state === 'running'`);
    await sleep(400);
    m = await bgm(page);
    assert.deepEqual([m.started, m.live], [2, 1], 'back: still one source');
    assert.ok(m.position > paused);

    await tapEl(page, '#open-settings');
    await tapEl(page, '#opt-music');
    await sleep(500);
    m = await bgm(page);
    assert.equal(m.live, 0, 'BGM off in the settings');
    assert.ok(await page.eval(`document.querySelector('#opt-music-volume').disabled`));
    assert.equal(await page.eval(`JSON.parse(localStorage.getItem('horiyuto-minesweeper')).music`), false);
    await tapEl(page, '#opt-music');
    await page.waitFor(`MinesSound.music.state === 'playing'`);
    await page.eval(`(() => {
      const range = document.querySelector('#opt-music-volume');
      range.value = '30';
      range.dispatchEvent(new Event('input', { bubbles: true }));
      range.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    const saved = await page.eval(`JSON.parse(localStorage.getItem('horiyuto-minesweeper'))`);
    assert.deepEqual([saved.music, saved.musicVolume, saved.sound], [true, 30, true]);
    assert.equal(await page.eval(`document.querySelector('#music-volume-value').textContent`), '30%');
    assert.equal((await bgm(page)).live, 1);
    await page.screenshot(path.join(artifacts, 'settings-music.png'));
    await tapEl(page, '#opt-music');
    await tapEl(page, '#settings .actions button');
    noErrors(page);

    // With the BGM off, a fresh visit does not even download it.
    await page.goto(`${server.origin}/minesweeper/?seed=${seed}`);
    await page.waitFor(`document.querySelectorAll('#board .cell').length > 0`);
    await tapCell(page, 40);
    await page.waitFor(`MinesSound.state === 'running'`);
    await sleep(300);
    m = await bgm(page);
    assert.deepEqual([m.started, m.state], [0, 'idle']);
    assert.equal(await page.eval(`performance.getEntriesByType('resource').some((e) => e.name.includes('bgm.mp3'))`), false);
    noErrors(page);
  });

  await scenario('BGM missing: the game, its effects and the settings still work', async () => {
    const seed = 21;
    const page = await browser.newPage();
    await page.emulate({ width: 375, height: 667, mobile: true, touch: true, dpr: 2 });
    await page.beforeLoad(`(() => {
      const real = window.fetch;
      window.fetch = (url, ...rest) => String(url).includes('bgm.mp3') ? Promise.reject(new TypeError('Failed to fetch')) : real(url, ...rest);
    })()`);
    await page.goto(`${server.origin}/minesweeper/?seed=${seed}`);
    await page.waitFor(`document.querySelectorAll('#board .cell').length > 0`);
    await tapCell(page, 40);
    await page.waitFor(`MinesSound.music.state === 'error'`);
    await page.waitFor(`MinesSound.state === 'running'`);
    const s = await state(page);
    assert.equal(s.open.length, replay('easy', seed, 40).opened, 'digging works');
    assert.deepEqual((await effects(page)).sounds, ['cascade'], 'effects still play');
    assert.equal(await page.eval(`document.querySelector('#sound-toggle').dataset.problem`), 'false');
    assert.doesNotMatch(s.message, /BGM/, 'the board message stays about the game');
    await tapEl(page, '#open-settings');
    assert.match(await page.eval(`document.querySelector('#music-error').textContent`), /BGM を読みこめませんでした.*BGM なしで遊べます/);
    assert.equal(page.errors.length, 1);
    assert.match(page.errors[0], /BGM/);
  });

  await scenario('Reduced motion: no waves, shakes or confetti, but sounds and results stay', async () => {
    const page = await open(browser, server, {
      width: 1024, height: 768, seed: 3, reducedMotion: true,
      prefs: { level: 'custom', custom: { width: 5, height: 5, mines: 16 } },
    });
    assert.ok(await page.eval(`matchMedia('(prefers-reduced-motion: reduce)').matches`));
    await clickCell(page, 12);
    const s = await state(page);
    assert.equal(s.mood, 'win');
    const fx = await effects(page);
    assert.deepEqual(fx.sounds, ['win'], 'custom boards keep no record, so no best sparkle');
    assert.equal(fx.wave.drawing, false);
    assert.equal(fx.wave.count, 0, 'no wave was ever drawn');
    assert.deepEqual(fx.plant, []);
    assert.equal(fx.confetti, 0);
    assert.equal(fx.boardAnimation, 'none');
    noErrors(page);
  });

  await scenario('Big boards stay quick: 30×30 opening at once and the hard board', async () => {
    const page = await open(browser, server, {
      width: 1280, height: 900, seed: 1,
      prefs: { level: 'custom', custom: { width: 30, height: 30, mines: 1 } },
    });
    await clickEl(page, '[data-mode="dig"]');
    const run = (i) => page.eval(`(async () => {
      const cell = document.querySelector('#board [data-i="${i}"]');
      const t = performance.now();
      cell.click();
      const handler = performance.now() - t;
      const frames = [];
      const end = performance.now() + 700;
      await new Promise((done) => {
        const tick = (now) => { frames.push(now); if (now < end) requestAnimationFrame(tick); else done(); };
        requestAnimationFrame(tick);
      });
      let gap = 0;
      for (let n = 1; n < frames.length; n++) gap = Math.max(gap, frames[n] - frames[n - 1]);
      return { handler, gap, frames: frames.length };
    })()`);
    const big = await run(465);
    let s = await state(page);
    assert.equal(s.mood, 'win', 'one bomb: the first dig clears 899 cells');
    let fx = await effects(page);
    assert.equal(fx.wave.count, 899);
    assert.equal(fx.wave.span, Fx.WAVE_MAX);
    assert.deepEqual(fx.sounds, ['win']);
    assert.equal(fx.wave.drawing, false, 'the wave has finished by the end of the measurement');
    console.log(`  30×30: click handler ${big.handler.toFixed(1)}ms, longest frame ${big.gap.toFixed(1)}ms over ${big.frames} frames`);
    assert.ok(big.handler < 50, `click handler took ${big.handler}ms`);
    assert.ok(big.gap < 100, `a frame took ${big.gap}ms`);
    assert.ok(big.frames >= 30, `only ${big.frames} frames in 700ms`);

    await clickEl(page, '[data-level="hard"]');
    s = await state(page);
    assert.equal(s.total, 480);
    const hard = await run(8 * 30 + 15);
    fx = await effects(page);
    console.log(`  30×16: opened ${fx.wave.count} cells, click handler ${hard.handler.toFixed(1)}ms, longest frame ${hard.gap.toFixed(1)}ms`);
    assert.ok(hard.handler < 50, `click handler took ${hard.handler}ms`);
    assert.ok(hard.gap < 100, `a frame took ${hard.gap}ms`);
    noErrors(page);
  });

  await scenario('PC: restart and level change mid-game need a second press', async () => {
    const page = await open(browser, server, { width: 1280, height: 800, seed: 8 });
    await clickCell(page, 40);
    const opened = (await state(page)).open.length;
    await clickEl(page, '#restart');
    let s = await state(page);
    assert.equal(s.open.length, opened, 'first press keeps the game');
    assert.match(s.message, /もう一度押すとはじめから/);
    await clickEl(page, '[data-level="normal"]');
    s = await state(page);
    assert.equal(s.total, 81);
    assert.match(s.message, /「ふつう」で/);
    await clickEl(page, '[data-level="normal"]');
    s = await state(page);
    assert.equal(s.total, 256);
    assert.equal(s.level, 'normal');
    assert.equal(s.mines, '040');
    await clickEl(page, '[data-level="hard"]');
    s = await state(page);
    assert.equal(s.cols, 30, 'nothing to lose before the first dig, so it switches at once');
    noErrors(page);
  });

  await scenario('Keyboard: arrows move, F flags, Enter digs', async () => {
    const page = await open(browser, server, { width: 1024, height: 768, seed: 4 });
    await page.eval(`document.querySelector('#board [tabindex="0"]').focus()`);
    assert.equal(await page.eval(`document.activeElement.dataset.i`), '40');
    await page.key('ArrowRight', 'ArrowRight', 39);
    await page.key('ArrowDown', 'ArrowDown', 40);
    assert.equal(await page.eval(`document.activeElement.dataset.i`), '50');
    await page.key('f', 'KeyF', 70);
    let s = await state(page);
    assert.deepEqual(s.flag, [50]);
    await page.key('f', 'KeyF', 70);
    await page.key('Enter', 'Enter', 13);
    s = await state(page);
    assert.ok(s.open.includes(50));
    assert.equal(await page.eval(`document.querySelectorAll('#board [tabindex="0"]').length`), 1);
    noErrors(page);
  });

  await scenario('Settings: invalid custom boards show errors, valid ones start', async () => {
    const page = await open(browser, server, { width: 1024, height: 768, seed: 3 });
    await clickEl(page, '[data-level="custom"]');
    assert.ok(await page.eval(`document.querySelector('#settings').open`));
    const fill = (w, h, m) => page.eval(`(() => {
      for (const [id, v] of [['custom-width', ${q(w)}], ['custom-height', ${q(h)}], ['custom-mines', ${q(m)}]]) {
        const input = document.getElementById(id);
        input.value = v;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()`);
    await fill('5', '5', '17');
    let err = await page.eval(`document.querySelector('#custom-error').textContent`);
    assert.match(err, /1〜16/);
    assert.equal(await page.eval(`document.querySelector('#custom-mines').getAttribute('aria-invalid')`), 'true');
    await clickEl(page, '#start-custom');
    assert.ok(await page.eval(`document.querySelector('#settings').open`), 'stays open while invalid');
    await fill('4', '31', '');
    err = await page.eval(`document.querySelector('#custom-error').textContent`);
    assert.match(err, /横のマスは5〜30/);
    assert.match(err, /縦のマスは5〜30/);
    assert.match(err, /ボムの数は整数/);
    await page.screenshot(path.join(artifacts, 'settings-error.png'));
    await fill('5', '5', '16');
    assert.equal(await page.eval(`document.querySelector('#custom-error').textContent`), '');
    await clickEl(page, '#start-custom');
    let s = await state(page);
    assert.ok(!(await page.eval(`document.querySelector('#settings').open`)));
    assert.equal(s.total, 25);
    assert.equal(s.level, 'custom');
    assert.equal(await page.eval(`document.querySelector('#custom-size').textContent`), '5×5');
    await clickCell(page, 12);
    s = await state(page);
    assert.equal(s.mood, 'win', 'the densest board is cleared by the safe first dig');
    noErrors(page);
  });

  await scenario('Phone 375px: tap digs, long-press flags, drags and flagged cells do not dig', async () => {
    const seed = 21;
    const page = await open(browser, server, { width: 375, height: 667, mobile: true, seed });
    assert.ok(await page.eval(`matchMedia('(pointer: coarse)').matches`));
    let s = await state(page);
    assert.ok(s.cell >= 30, `tap target ${s.cell}px`);
    assert.match(await page.eval(`document.querySelector('#hint').textContent`), /長押し：旗/);
    await noHorizontalOverflow(page);

    const sim = replay('easy', seed, 40);
    await tapCell(page, 40);
    s = await state(page);
    assert.equal(s.open.length, sim.opened, 'tap digs');
    await page.waitFor(`MinesSound.state === 'running'`);
    assert.deepEqual((await effects(page)).sounds, ['cascade'], 'the very first tap is heard');

    const hidden = [...sim.view.keys()].filter((i) => sim.view[i] === E.HIDDEN);
    const [a, b] = hidden;
    await page.longPress(...(await cellAt(page, a)), 700);
    await sleep(100);
    s = await state(page);
    assert.ok(s.flag.includes(a), 'long-press flags');
    assert.ok(!s.open.includes(a));
    assert.equal(s.mines, '009');

    await tapCell(page, a);
    s = await state(page);
    assert.ok(s.flag.includes(a), 'tapping a flag does not dig');
    assert.match(s.message, /旗のあるマスはほれません/);

    await page.longPress(...(await cellAt(page, a)), 700);
    await sleep(100);
    assert.ok(!(await state(page)).flag.includes(a), 'long-press again removes the flag');

    const [x, y] = await cellAt(page, b);
    await page.touch('touchStart', [[x, y]]);
    await sleep(30);
    await page.touch('touchMove', [[x + 8, y + 22]]);
    await sleep(30);
    await page.touch('touchMove', [[x + 16, y + 40]]);
    await page.touch('touchEnd', []);
    await sleep(100);
    s = await state(page);
    assert.ok(!s.open.includes(b) && !s.flag.includes(b), 'a drag is not a tap');

    await tapEl(page, '[data-mode="flag"]');
    assert.equal(await page.eval(`document.querySelector('#wrap').dataset.mode`), 'flag');
    await tapCell(page, b);
    s = await state(page);
    assert.ok(s.flag.includes(b), 'tap flags in flag mode');
    await tapCell(page, b);
    assert.ok(!(await state(page)).flag.includes(b));
    await tapEl(page, '[data-mode="dig"]');
    await page.screenshot(path.join(artifacts, 'phone-375.png'));

    // A blast in the corner must not make the board frame scrollable or resize the cells.
    const fits = () => page.eval(`(() => {
      const w = document.querySelector('#wrap');
      return [w.scrollWidth - w.clientWidth, w.scrollHeight - w.clientHeight];
    })()`);
    assert.deepEqual(await fits(), [0, 0]);
    const cellBefore = (await state(page)).cell;
    const reach = (i) => (i % 9) + Math.floor(i / 9);
    const corner = [...sim.mine.keys()].filter((i) => sim.mine[i]).sort((i, j) => reach(j) - reach(i))[0];
    assert.ok(corner % 9 === 8 || corner >= 72, `the blast is on an edge (${corner})`);
    await tapCell(page, corner);
    assert.equal((await state(page)).mood, 'lose');
    for (const at of [0, 150, 300, 700]) {
      assert.deepEqual(await fits(), [0, 0], `scrollable ${at}ms after the blast`);
      await sleep(at === 300 ? 400 : 150);
    }
    assert.equal((await state(page)).cell, cellBefore, 'cells keep their size after the blast');
    await page.screenshot(path.join(artifacts, 'phone-375-boom.png'));
    noErrors(page);
  });

  await scenario('Phone 320px: hard board stands up, keeps 30px cells and scrolls inside its frame', async () => {
    const seed = 9;
    const page = await open(browser, server, { width: 320, height: 568, mobile: true, seed });
    await noHorizontalOverflow(page);
    await tapEl(page, '[data-level="hard"]');
    let s = await state(page);
    assert.equal(s.cols, 16);
    assert.equal(s.total, 480);
    assert.ok(s.cell >= 30);
    assert.match(s.message, /縦向き/);
    await noHorizontalOverflow(page);
    const scroll = await page.eval(`(() => { const w = document.querySelector('#wrap'); return [w.scrollWidth > w.clientWidth, w.scrollHeight > w.clientHeight]; })()`);
    assert.deepEqual(scroll, [true, true]);

    const first = 16 * 25 + 12;
    const sim = replay('hard', seed, first, true);
    await tapCell(page, first);
    s = await state(page);
    assert.equal(s.open.length, sim.opened, 'tap after scrolling the board digs the right cell');
    await page.screenshot(path.join(artifacts, 'phone-320-hard.png'));
    noErrors(page);
  });

  await scenario('Landscape phone: board sits beside the controls', async () => {
    const page = await open(browser, server, { width: 740, height: 360, mobile: true, seed: 2 });
    await noHorizontalOverflow(page);
    const s = await state(page);
    assert.ok(s.cell >= 30);
    const sideBySide = await page.eval(`document.querySelector('#wrap').getBoundingClientRect().left > document.querySelector('.hud').getBoundingClientRect().right`);
    assert.ok(sideBySide);
    await page.screenshot(path.join(artifacts, 'phone-landscape.png'));
    noErrors(page);
  });

  await scenario('Game list and top page link to the new game, and the game links back to the list', async () => {
    let count;
    for (const [width, height, mobile] of [[1280, 800, false], [320, 640, true]]) {
      const page = await browser.newPage();
      await page.emulate({ width, height, mobile, touch: mobile, dpr: mobile ? 2 : 1 });
      await page.goto(`${server.origin}/games/`);
      const card = await page.eval(`(() => {
        const a = document.querySelector('a.game[href="https://horiyuto.github.io/minesweeper/"]');
        const img = a && a.querySelector('img');
        return a && { name: a.querySelector('h2').textContent, img: img.complete && img.naturalWidth, cards: document.querySelectorAll('li[data-kind]').length, all: document.querySelector('[data-kind="all"] b').textContent, lead: document.querySelector('.lead').textContent };
      })()`);
      assert.ok(card, 'card exists');
      assert.equal(card.name, 'ほりほりスイーパー');
      assert.equal(card.img, 160);
      count = card.cards;
      assert.equal(card.all, String(count));
      assert.ok(card.lead.includes(`全${count}本`));
      await noHorizontalOverflow(page);
      await page.screenshot(path.join(artifacts, `collection-${width}.png`));
      noErrors(page);
    }
    const page = await browser.newPage();
    await page.goto(`${server.origin}/`);
    const top = await page.eval(`document.querySelector('a[href="/games/"]').closest('li').textContent`);
    assert.ok(top.includes(`全${count}本`));
    await page.goto(`${server.origin}/minesweeper/`);
    assert.equal(await page.eval(`document.querySelector('a.back').href`), `${server.origin}/games/`);
    noErrors(page);
  });
} finally {
  await browser.close();
  await server.close();
}

const failed = results.filter(([ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed. Screenshots: ${artifacts}`);
process.exitCode = failed ? 1 : 0;
