// node kenpaku/tests/e2e.mjs — two real-time performances in headless Chrome/Edge
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, serve, sleep } from '../../minesweeper/tests/cdp.mjs';
import { beat, Duel, loopStart, loopEnd, loopBeats, noteAt } from '../score.js';

const server = await serve(path.resolve(import.meta.dirname, '../..'));
const browser = await launch();
const page = await browser.newPage();
const capture = async name => {
  if (process.env.ARTIFACTS_DIR) await page.screenshot(path.join(process.env.ARTIFACTS_DIR, `${name}.png`));
};
const center = selector => page.eval(`(() => {
  const node = document.querySelector('${selector}');
  const {x,y,width,height} = node.getBoundingClientRect();
  if (x < 0 || y < 0 || width < 1 || x + width > innerWidth || y + height > innerHeight) throw Error('offscreen: ${selector}');
  if (!node.contains(document.elementFromPoint(x + width / 2, y + height / 2))) throw Error('covered: ${selector}');
  return [x + width / 2, y + height / 2];
})()`);
const tap = async selector => page.tap(...await center(selector));
const checkRest = async parent => {
  const selector = `${parent} .rest:not([hidden])`;
  await center(selector);
  assert.ok(await page.eval(`(() => {
    const rest = document.querySelector('${selector}');
    const dots = getComputedStyle(rest, '::before');
    return !rest.textContent && dots.content === '""' && parseFloat(dots.width) > 0 && dots.boxShadow !== 'none';
  })()`), `missing text-free rest in ${parent}`);
};
const notePosition = kind => page.eval(`(() => {
  const lane = document.querySelector('#rail').getBoundingClientRect();
  const note = document.querySelector('#rail .token:not([hidden])');
  const rect = note.getBoundingClientRect();
  if (!rect.width || !rect.height || !note.classList.contains('${kind === '弾' ? 'guard' : 'slash'}') ||
      getComputedStyle(note, '::after').clipPath === 'none' ||
      !note.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))) {
    throw Error('note not visible: ${kind} at ' + playhead() + ': ' + note.className + ', ' +
      document.querySelector('#hud').innerText);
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
        const position = offset ? tracks.at(-1).stoppedAt : 0;
        tracks.push({ node:this, at, offset, position, ended:false });
        const track = tracks.at(-1);
        this.onended = () => track.ended = true;
      } else hits++;
    };
    function playhead() {
      const { node, at, position } = tracks.at(-1);
      const ctx = node.context;
      return ctx.currentTime - at + position - ctx.baseLatency - (ctx.outputLatency || 0);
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
  await checkRest('.example');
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
  assert.ok(await page.eval(`(() => {
    const {node, offset} = tracks[0];
    const audio = node.buffer.getChannelData(0);
    const rate = node.buffer.sampleRate;
    const attack = t => audio.subarray(Math.round(t * rate), Math.round((t + 0.08) * rate))
      .some(x => Math.abs(x) > 0.45);
    return node.loop && offset === 0 && node.buffer.numberOfChannels === 2 &&
      Math.abs(node.loopStart - ${loopStart * beat}) < 0.0001 &&
      Math.abs(node.loopEnd - ${loopEnd * beat}) < 0.0001 &&
      node.loopEnd === node.buffer.duration && attack(0) && attack(node.loopStart);
  })()`));
  await waitForBeat(-2.8 * beat);
  assert.ok(await notePosition('弾') > 0.7);
  await waitForBeat(-0.5 * beat);
  assert.ok(await notePosition('弾') < 0.32);
  const keys = { 弾: await center('.pads .guard'), 斬: await center('.pads .slash') };
  // Win, drop the second round through the first wrap, then strike on the second wrap.
  const duel = new Duel();
  const secondWrap = loopEnd + loopBeats;
  while (!duel.over) {
    if (duel.roundEnd) {
      await page.waitFor(`document.querySelector('#roundScore').textContent === '${duel.wins} : ${duel.losses}'`, 2000);
      duel.advance(duel.roundEnd.restart * beat);
      await page.waitFor(`document.querySelector('#phase').textContent === '第${duel.round}戦'`, 5000);
      assert.deepEqual(await page.eval(`Array.from(document.querySelectorAll('.status b'), b => b.textContent)`), ['100','100']);
      if (duel.round === 2) {
        while (!duel.roundEnd) duel.advance(duel.next.time + 0.14);
        await waitForBeat((loopEnd - 0.8) * beat);
        assert.ok(await notePosition('斬') < 0.4);
        await page.waitFor(`document.querySelector('#rail .guard.special:not([hidden])') &&
          document.querySelector('.pads .guard.charged') && document.querySelector('#player .stance i').style.width === '100%'`);
        await capture('danger');
        await page.waitFor(`document.querySelector('#roundScore').textContent === '1 : 1'`, 24000);
        continue;
      }
    }
    const note = duel.next;
    if (note.at === 4 || note.at === secondWrap + 3) {
      const afterLoop = note.at > loopEnd;
      await tap('#pause');
      await page.waitFor('tracks.at(-1).ended && document.querySelector("dialog").open');
      const before = await page.eval('tracks.at(-1).stoppedAt');
      const hits = await page.eval('hits');
      if (!afterLoop) {
        await page.emulate({ width: 667, height: 307, mobile: true, touch: true, dpr: 2 });
        await sleep(200);
        await center('#resume');
        await center('dialog .back');
        await page.emulate({ width: 320, height: 568, mobile: true, touch: true, dpr: 2 });
      }
      await sleep(280);
      assert.equal(await page.eval('hits'), hits);
      await tap('#resume');
      await page.waitFor(`tracks.length === ${afterLoop ? 3 : 2}`);
      const offset = await page.eval('tracks.at(-1).offset');
      const expected = before - (afterLoop ? 2 * loopBeats * beat : 0);
      assert.ok(Math.abs(offset - expected) < 0.02, `resume ${offset} vs ${expected}`);
      assert.ok(await notePosition(note.kind) < 0.7);
    }
    if (note.at === 2 || note.special || note.at === secondWrap) {
      await waitForBeat(note.time - beat);
      assert.ok(await notePosition(note.kind) < 0.45);
      if (note.special) {
        assert.ok(await page.eval(`!!document.querySelector('#rail .slash.special:not([hidden])') &&
          document.querySelector('#enemy .stance i').style.width === '100%'`));
        await capture('charged');
      }
    }
    await waitForBeat(note.time - 0.025);
    await page.tap(...keys[note.kind]);
    await page.waitFor(`document.querySelector('#combo').textContent === '${duel.combo + 1}'`, 150);
    duel.press(note.kind, note.time);
    if (note.at === 0) {
      await checkRest('#rail');
      await capture('parry');
    }
    if (note.special) {
      await page.waitFor(`document.querySelector('#judge').innerText.startsWith('一閃')`, 400);
      assert.equal(await page.eval(`document.querySelector('#enemy b').textContent`), String(duel.enemy.hp));
      await capture('strike');
    }
    if (note.at === secondWrap) assert.ok(await page.eval('tracks.length === 2 && !tracks[1].ended'));
  }
  await page.waitFor('!document.querySelector("#result").hidden', 4000);
  const result = await page.eval('document.querySelector("#result").innerText');
  console.log('タッチ操作・一時停止と再開:', result);
  assert.equal(await page.eval('document.querySelector("#verdict").innerText'), '勝利');
  assert.equal(await page.eval('document.querySelector("#total").textContent'), '2 : 1');
  assert.equal(await page.eval('hits'), duel.perfect + duel.miss);
  assert.equal(await page.eval('tracks.length'), 3);
  await capture('victory');
  await page.emulate({ width: 1280, height: 800 });
  await sleep(150);
  await page.click(...await center('#retry'));
  await page.waitFor('tracks.length === 4');
  assert.equal(await page.eval('document.querySelector("#roundScore").textContent'), '0 : 0');
  await waitForBeat(-2.8 * beat);
  assert.ok(await notePosition('弾') > 0.7);
  for (const [i, key, delta, expect] of [[0, 'f', -0.09, '良・早い'], [1, 'f', 0.08, '良・遅い'], [2, 'j', 0, '極'], [3, 'j', 0, '逆の手']]) {
    const code = `Key${key.toUpperCase()}`;
    // For the narrow early/late windows, avoid a DevTools round-trip between clock read and keydown.
    await waitForBeat(noteAt(i).time + delta, delta ? code : '');
    if (!delta) await page.key(key, code);
    await page.waitFor(`document.querySelector('#judge').innerText === '${expect}'`, 350);
  }
  await page.waitFor(`document.querySelector('#judge').innerText === '見逃し'`, 1500);
  await page.key('p', 'KeyP');
  await page.waitFor('document.querySelector("dialog").open');
  await page.click(...await center('#resume'));
  await page.waitFor('tracks.length === 5');
  await page.waitFor('!document.querySelector("#result").hidden', 45000);
  assert.equal(await page.eval('document.querySelector("#verdict").innerText'), '敗北');
  assert.equal(await page.eval('document.querySelector("#total").textContent'), '0 : 2');
  console.log('PC・再戦・早遅・逆の手・見逃し:', await page.eval('document.querySelector("#result").innerText'));
  await capture('defeat');
  await page.click(...await center('#result .back'));
  await page.waitFor('!document.querySelector("#home").hidden');
  assert.deepEqual(page.errors, []);
} finally {
  await browser.close();
  await server.close();
}
