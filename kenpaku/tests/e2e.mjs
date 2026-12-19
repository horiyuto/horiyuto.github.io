// node kenpaku/tests/e2e.mjs — two real-time performances in headless Chrome/Edge
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, serve, sleep } from '../../minesweeper/tests/cdp.mjs';
import { beat, countIn, end, notes } from '../score.js';

const server = await serve(path.resolve(import.meta.dirname, '../..'));
const browser = await launch();
const page = await browser.newPage();
const capture = async name => {
  if (process.env.ARTIFACTS_DIR) await page.screenshot(path.join(process.env.ARTIFACTS_DIR, `${name}.png`));
};
const center = selector => page.eval(`(() => {
  const {x,y,width,height} = document.querySelector('${selector}').getBoundingClientRect();
  if (x < 0 || y < 0 || width < 1 || x + width > innerWidth || y + height > innerHeight) throw Error('offscreen: ${selector}');
  return [x + width / 2, y + height / 2];
})()`);
const tap = async selector => page.tap(...await center(selector));
const notePosition = index => page.eval(`(() => {
  const lane = document.querySelector('#rail').getBoundingClientRect();
  const note = document.querySelectorAll('#rail .token')[${index}];
  const rect = note.getBoundingClientRect();
  if (!rect.width || !rect.height || note.textContent !== '${notes[index].kind}' ||
      !note.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))) {
    throw Error('note not visible: ${index}');
  }
  return (rect.x + rect.width / 2 - lane.x) / lane.width;
})()`);
const waitForBeat = (time, code = '') => page.eval(`new Promise((resolve,reject) => {
  const deadline = performance.now() + 6000;
  function tick() {
    if (playhead() >= ${time}) {
      const code = ${JSON.stringify(code)};
      if (code) document.dispatchEvent(new KeyboardEvent('keydown', { code }));
      resolve();
    }
    else if (performance.now() > deadline) reject(Error('audio clock stalled'));
    else setTimeout(tick, 4);
  }
  tick();
})`);

try {
  await page.emulate({ width: 320, height: 568, mobile: true, touch: true, dpr: 2 });
  await page.goto(`${server.origin}/games/`);
  assert.equal(await page.eval(`document.querySelectorAll('.game').length`), 12);
  const name = await page.eval(`document.querySelector('#kenpaku-name').textContent`);
  assert.equal(name, '斬響（ZANKYO）');
  assert.equal(await page.eval(`document.querySelector('#kenpaku-name').closest('a').href`), 'https://horiyuto.github.io/kenpaku/');
  assert.equal(await page.eval(`document.querySelector('img[src$="kenpaku.webp"]').naturalWidth`), 160);
  for (const kind of ['think', 'action', 'all']) {
    await page.eval(`document.querySelector('button[data-kind="${kind}"]').click()`);
    assert.equal(await page.eval(`document.querySelector('#kenpaku-name').closest('li').hidden`), kind === 'think');
  }
  // Observe Web Audio scheduling without replacing the audio clock, rendering or game logic.
  await page.beforeLoad(`
    // The lane must not rely on a resize notification after #play loses hidden.
    window.ResizeObserver = class extends ResizeObserver {
      observe(node) { if (node.id !== 'rail') super.observe(node); }
    };
    let release;
    const resume = AudioContext.prototype.resume;
    AudioContext.prototype.resume = function() {
      const running = resume.call(this);
      AudioContext.prototype.resume = resume;
      return running.then(() => new Promise(resolve => release = resolve));
    };
    const tracks = [];
    let hits = 0;
    const start = AudioBufferSourceNode.prototype.start;
    const stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.stop = function() {
      if (tracks.at(-1)?.node === this) tracks.at(-1).stoppedAt = playhead();
      stop.call(this);
    };
    AudioBufferSourceNode.prototype.start = function(at = 0, offset = 0) {
      start.call(this, at, offset);
      if (this.buffer.duration > 10) {
        const latency = this.context.baseLatency + (this.context.outputLatency || 0);
        tracks.push({ node:this, at, offset, latency, ended:false });
        const track = tracks.at(-1);
        this.onended = () => track.ended = true;
      } else hits++;
    };
    function playhead() {
      const { node, at, offset, latency } = tracks.at(-1);
      return node.context.currentTime - at + offset - ${countIn * beat} - latency;
    }
  `);
  await page.goto(`${server.origin}/kenpaku/`);
  await page.waitFor(`document.querySelector('#stage').width === 640`);
  assert.ok(await page.eval(`document.title.startsWith(${JSON.stringify(name)}) &&
    document.querySelector('meta[property="og:title"]').content === document.title`));
  // Both kanji must survive the logo's mask, not just the surrounding light streaks.
  assert.ok(await page.eval(`(() => {
    const logo = document.querySelector('#logo').getContext('2d');
    const {data, width} = logo.getImageData(0, 0, 120, 32);
    return [24, 63].every(x => data.filter((v, i) => {
      const column = Math.floor(i / 4) % width;
      return i % 4 === 3 && column >= x && column < x + 32 && v > 0;
    }).length > 270);
  })()`));
  await capture('title');
  assert.equal(await page.eval('tracks.length'), 0);
  await tap('#start');
  await page.waitFor('!!release');
  await page.eval(`document.querySelector('main').hidden = true`);
  await sleep(100);
  await page.eval(`document.querySelector('main').hidden = false`);
  await page.emulate({ width: 320, height: 360, mobile: true, touch: true, dpr: 2 });
  await sleep(150);
  assert.equal(await page.eval('document.querySelector("#hint").innerText'), '音声を準備中…');
  await tap('.pads .guard');
  await tap('.pads .slash');
  assert.equal(await page.eval('tracks.length + hits'), 0);
  await tap('#pause');
  await page.waitFor('!document.querySelector("#home").hidden');
  await page.eval('release()');
  await page.emulate({ width: 320, height: 568, mobile: true, touch: true, dpr: 2 });
  await sleep(150);
  assert.equal(await page.eval('tracks.length'), 0);
  await tap('#start');
  await page.waitFor('tracks.length === 1 && !document.querySelector("#play").hidden', 8000);
  assert.equal(await page.eval('tracks[0].node.context.state'), 'running');
  // Use the browser-decoded track, including any encoder padding.
  for (const downbeat of [16, 64, 96]) {
    assert.equal(notes.find(n => n.time === downbeat * beat)?.kind, '斬');
    const [silence, attack] = await page.eval(`(() => {
      const track = tracks[0].node.buffer;
      const audio = track.getChannelData(0);
      const at = Math.round(${(downbeat + countIn) * beat} * track.sampleRate);
      const peak = (from, to) => audio.subarray(at + from * track.sampleRate, at + to * track.sampleRate)
        .reduce((v, x) => Math.max(v, Math.abs(x)), 0);
      return [peak(-0.32, -0.03), peak(0, 0.015)];
    })()`);
    assert.ok(silence < 0.001 && attack > 0.48, `drop ${downbeat}: ${silence} → ${attack}`);
  }
  await waitForBeat(-2.8 * beat);
  assert.ok(await notePosition(0) > 0.7);
  await waitForBeat(-0.5 * beat);
  assert.ok(await notePosition(0) < 0.32);
  const keys = { 弾: await center('.pads .guard'), 斬: await center('.pads .slash') };
  for (const [index, note] of notes.entries()) {
    if (index === 3) {
      await tap('#pause');
      await page.waitFor('tracks[0].ended && document.querySelector("dialog").open');
      const before = await page.eval('tracks[0].stoppedAt');
      await sleep(480);
      assert.equal(await page.eval('hits'), 3);
      await tap('#resume');
      await page.waitFor('tracks.length === 2');
      const offset = await page.eval('tracks[1].offset');
      assert.ok(Math.abs(offset - countIn * beat - before) < 0.02, `stop ${before}, resume ${offset - countIn * beat}`);
      assert.ok(await notePosition(index) < 0.6);
    }
    if (index === 2) {
      await waitForBeat(note.time - beat);
      assert.ok(await notePosition(index) < 0.45);
    }
    await waitForBeat(note.time - 0.012);
    await page.tap(...keys[note.kind]);
    if (index === 0) await capture('parry');
    if (index === 2) await capture('return');
  }
  await page.waitFor('!document.querySelector("#result").hidden', 4000);
  const result = await page.eval('document.querySelector("#result").innerText');
  console.log('タッチ操作・一時停止と再開:', result);
  assert.equal(await page.eval('document.querySelector("#verdict").innerText'), '勝利');
  assert.equal(await page.eval('hits'), notes.length);
  assert.equal(await page.eval('tracks.length'), 2);
  await capture('victory');
  await page.emulate({ width: 1280, height: 800 });
  await sleep(150);
  await page.click(...await center('#retry'));
  await page.waitFor('tracks.length === 3');
  assert.equal(await page.eval('document.querySelector("#score").innerText'), '0');
  await waitForBeat(-2.8 * beat);
  assert.ok(await notePosition(0) > 0.7);
  for (const [i, key, delta, expect] of [[0, 'f', -0.09, '良・早い'], [1, 'f', 0.08, '良・遅い'], [2, 'j', 0, '極'], [3, 'j', 0, '逆の手']]) {
    const code = `Key${key.toUpperCase()}`;
    // For the narrow early/late windows, avoid a DevTools round-trip between clock read and keydown.
    await waitForBeat(notes[i].time + delta, delta ? code : '');
    if (!delta) await page.key(key, code);
    await page.waitFor(`document.querySelector('#judge').innerText === '${expect}'`, 350);
  }
  await page.waitFor(`document.querySelector('#judge').innerText === '見逃し'`, 1500);
  await page.key('p', 'KeyP');
  await page.waitFor('document.querySelector("dialog").open');
  await page.click(...await center('#resume'));
  await page.waitFor('tracks.length === 4');
  await page.waitFor('!document.querySelector("#result").hidden', end * 1000 + 3000);
  assert.equal(await page.eval('document.querySelector("#verdict").innerText'), '敗北');
  console.log('PC・再戦・早遅・逆の手・見逃し:', await page.eval('document.querySelector("#result").innerText'));
  await capture('defeat');
  await page.click(...await center('#result .back'));
  await page.waitFor('!document.querySelector("#home").hidden');
  assert.deepEqual(page.errors, []);
} finally {
  await browser.close();
  await server.close();
}
