// Browser test: node minilogue-xd/tests/e2e.mjs
// Serves the repository root like GitHub Pages (/minilogue-xd/), opens ?demo (virtual minilogue xd from
// mock-device.js) in Chrome or Edge through the DevTools protocol and checks every editor flow.
// Screenshots go to ARTIFACTS_DIR (default: <tmp>/minilogue-xd-e2e).
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, serve, sleep } from '../../minesweeper/tests/cdp.mjs';

const require = createRequire(import.meta.url);
const XD = require('../xd-core.js');
const M = require('../match.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const artifacts = process.env.ARTIFACTS_DIR || path.join(tmpdir(), 'minilogue-xd-e2e');
const q = JSON.stringify;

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
async function center(page, selector) {
  const p = await page.eval(`(() => { const r = document.querySelector(${q(selector)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width]; })()`);
  return p;
}
async function setFiles(page, selector, files) {
  const { root } = await page.send('DOM.getDocument', {});
  const { nodeId } = await page.send('DOM.querySelector', { nodeId: root.nodeId, selector });
  await page.send('DOM.setFileInputFiles', { nodeId, files });
}
const click = (page, id) => page.eval(`document.getElementById(${q(id)}).click()`);
// A real mouse press at the element's center, so overlapping layers would swallow it.
async function tap(page, selector) {
  const [x, y] = await center(page, selector);
  await page.mouse('mouseMoved', x, y);
  await page.mouse('mousePressed', x, y, 'left', 1);
  await page.mouse('mouseReleased', x, y, 'left', 1);
  await sleep(60);
}
const get = (page, id) => page.eval(`XD.get(xdApp.cur, ${q(id)})`);
const devGet = (page, id, prog) => page.eval(prog === undefined ? `XD.get(xdMock.edit, ${q(id)})` : `XD.get(xdMock.programs[${prog}], ${q(id)})`);
const statusText = (page) => page.eval(`document.getElementById('status').textContent`);

async function connected(browser, origin, opt = '{ channel: 3 }') {
  const page = await browser.newPage();
  await page.emulate({ width: 1500, height: 940 });
  await page.goto(`${origin}/minilogue-xd/?demo`);
  await page.waitFor(`window.xdApp && window.XDMock`);
  await page.eval(`window.xdMock = new XDMock.MockMinilogueXD(${opt}); true`);
  await click(page, 'connect');
  await click(page, 'ports');
  await page.waitFor(`!document.getElementById('portBox').hidden && document.getElementById('outPort').value`);
  await click(page, 'go');
  await page.waitFor(`xdApp.source === 'MIDI' && !document.getElementById('midiDlg').open`, 5000);
  return page;
}

const server = await serve(repoRoot);
const browser = await launch();
await mkdir(artifacts, { recursive: true });
const tmp = path.join(artifacts, 'files');
await mkdir(tmp, { recursive: true });

try {
  await scenario('demo page loads; every parameter has a control', async () => {
    const page = await browser.newPage();
    await page.emulate({ width: 1500, height: 940 });
    await page.goto(`${server.origin}/minilogue-xd/?demo`);
    await page.waitFor('window.xdApp');
    assert.deepEqual(await page.eval(`XD.PARAMS.filter((p) => !xdApp.controls.has(p.id)).map((p) => p.id)`), []);
    assert.equal(await page.eval(`document.getElementById('name').value`), 'Warm Pad');
    assert.equal(await page.eval(`document.querySelectorAll('#ctl .cell:not([hidden])').length > 35`), true);
    assert.equal(await page.eval(`document.documentElement.scrollWidth <= innerWidth`), true);
    await page.screenshot(path.join(artifacts, 'desktop.png'));
    await click(page, 'next');
    assert.equal(await page.eval(`document.getElementById('name').value`), 'Saw Lead');
    assert.deepEqual(page.errors, []);
  });

  await scenario('connects to the virtual xd on its Global Channel and reads the edit buffer', async () => {
    const page = await connected(browser, server.origin);
    assert.equal(await page.eval('xdApp.channel'), 3);
    assert.equal(await page.eval(`document.getElementById('name').value`), 'Warm Pad');
    assert.match(await page.eval(`document.getElementById('connection').textContent`), /xd · 4/);
    assert.equal(await page.eval(`document.getElementById('live').getAttribute('aria-pressed')`), 'true');
    assert.deepEqual(await page.eval('xdMock.writes'), []);
    assert.deepEqual(page.errors, []);
  });

  await scenario('knob drag sends CC; undo/redo follow on the instrument; changes list reverts', async () => {
    const page = await connected(browser, server.origin);
    const before = await get(page, 'cutoff');
    await page.eval(`document.querySelector('[data-id=cutoff]').scrollIntoView({ block: 'center' })`);
    const [x, y] = await center(page, '[data-id=cutoff] .dial');
    await page.mouse('mouseMoved', x, y);
    await page.mouse('mousePressed', x, y, 'left', 1);
    for (let i = 1; i <= 6; i++) await page.mouse('mouseMoved', x, y - i * 8, 'left');
    await page.mouse('mouseReleased', x, y - 48, 'left', 1);
    await sleep(80);
    const after = await get(page, 'cutoff');
    assert.ok(after > before + 100, `${before} -> ${after}`);
    assert.equal(await devGet(page, 'cutoff'), after);
    assert.equal(await page.eval(`document.querySelector('[data-id=cutoff]').classList.contains('dirty')`), true);
    assert.equal(await page.eval(`document.getElementById('changeCount').textContent`), '1');
    await page.eval(`document.getElementById('undo').click()`);
    await sleep(80);
    assert.equal(await get(page, 'cutoff'), before);
    assert.equal(await devGet(page, 'cutoff'), before);
    await click(page, 'redo');
    await sleep(80);
    assert.equal(await devGet(page, 'cutoff'), after);
    await page.eval(`document.querySelector('[data-id=vco2Wave] button[data-v="0"]').click()`);
    await sleep(60);
    assert.equal(await devGet(page, 'vco2Wave'), 0);
    await click(page, 'changes');
    assert.equal(await page.eval(`document.querySelectorAll('#diffList button').length`), 2);
    await page.eval(`[...document.querySelectorAll('#diffList button')].find((b) => b.textContent.includes('CUTOFF')).click()`);
    await sleep(80);
    assert.equal(await get(page, 'cutoff'), before);
    await click(page, 'revertAll');
    await sleep(80);
    assert.equal(await page.eval(`XD.diff(xdApp.base, xdApp.cur).length`), 0);
    assert.equal(await devGet(page, 'vco2Wave'), await get(page, 'vco2Wave'));
    assert.deepEqual(page.errors, []);
  });

  await scenario('instrument knobs, NRPN and program change show on the panel', async () => {
    const page = await connected(browser, server.origin);
    await page.eval(`xdMock.turn('resonance', 901); xdMock.turn('multiType', 1); xdMock.turn('vco1Wave', 0); true`);
    await sleep(80);
    assert.equal(await get(page, 'resonance'), 901);
    assert.equal(await get(page, 'multiType'), 1);
    assert.equal(await page.eval(`document.querySelector('[data-id=multiSelVpm]').hidden`), false);
    assert.equal(await page.eval(`document.querySelector('[data-id=multiSelNoise]').hidden`), true);
    assert.equal(await page.eval(`document.getElementById('topic').textContent`), 'VCO 1 WAVE');
    await page.eval(`xdMock.select(2); true`);
    await page.waitFor(`document.getElementById('name').value === 'Sub Bass'`);
    assert.match(await page.eval(`document.getElementById('oledNum').textContent`), /003/);
    assert.deepEqual(page.errors, []);
  });

  await scenario('panel levers, LEDs, EFFECTS SELECT and SHIFT follow the hardware', async () => {
    const page = await connected(browser, server.origin);
    // PROGRAM/VALUE halves take a plain mouse press (no edits yet, so no confirmation).
    await tap(page, '#next');
    await page.waitFor(`document.getElementById('oledNum').textContent === '002' && XD.getName(xdApp.cur) === XD.getName(xdMock.programs[1]) && !document.getElementById('ctl').inert`, 3000);
    await tap(page, '#prev');
    await page.waitFor(`document.getElementById('oledNum').textContent === '001' && XD.getName(xdApp.cur) === XD.getName(xdMock.programs[0]) && !document.getElementById('ctl').inert`, 3000);
    assert.deepEqual((await page.eval(`xdMock.log.filter((m) => m[0] === 0xc3).map((m) => m[1])`)), [1, 0]);
    await page.eval(`document.querySelector('[data-id=vco1Oct] [data-d="1"]').click()`);
    await sleep(60);
    assert.equal(await devGet(page, 'vco1Oct'), Math.min(3, (await page.eval(`XD.get(xdApp.base, 'vco1Oct')`)) + 1));
    assert.equal(await page.eval(`document.querySelector('[data-id=vco1Oct] .lamp.on').dataset.v`), String(await get(page, 'vco1Oct')));
    await page.eval(`document.querySelector('[data-id=lfoTarget] button[data-v="2"]').click()`);
    await sleep(60);
    assert.equal(await devGet(page, 'lfoTarget'), 2);
    await page.eval(`document.querySelector('[data-id=vmType] .lamp[data-v="1"]').click()`);
    await page.eval(`document.querySelector('[data-id=vmType] [data-d="-1"]').click()`);
    await sleep(60);
    assert.equal(await get(page, 'vmType'), 0, 'down at ARP turns LATCH on');
    assert.equal(await page.eval(`document.querySelector('[data-id=vmType] .lamp[data-v="1"]').classList.contains('blink')`), true);
    await page.eval(`document.querySelector('#fxSel [data-tab=del]').click()`);
    assert.equal(await page.eval(`document.querySelector('[data-id=delTime]').hidden`), false);
    assert.equal(await page.eval(`document.querySelector('[data-id=modTime]').hidden`), true);
    const sub = await get(page, 'delSub');
    await page.eval(`document.querySelector('[data-id=delOn] [data-sel]').click()`);
    await sleep(60);
    assert.equal(await get(page, 'delSub'), sub + 1);
    assert.equal(await page.eval(`document.getElementById('topic').textContent`), 'DELAY TYPE');
    await page.eval(`document.querySelector('[data-id=delOn] button[data-v="1"]').click()`);
    await sleep(60);
    assert.equal(await devGet(page, 'delOn'), 1);
    assert.equal(await page.eval(`document.querySelector('[data-id=multiShiftNoise]').hidden`), true);
    await tap(page, '#hwShift');
    assert.equal(await page.eval(`document.querySelector('[data-id=multiShiftNoise]').hidden`), false);
    assert.equal(await page.eval(`document.querySelector('[data-id=multiShapeNoise]').hidden`), true);
    await click(page, 'hwEdit');
    assert.equal(await page.eval(`document.getElementById('moreBox').hidden`), false);
    await click(page, 'hwExit');
    assert.equal(await page.eval(`document.getElementById('moreBox').hidden`), true);
    assert.equal(await page.eval(`document.querySelectorAll('#steps .stepbtn.on').length`), 16, 'Warm Pad has 16 steps on');
    assert.deepEqual(await page.eval('xdMock.writes'), []);
    assert.deepEqual(page.errors, []);
  });

  await scenario('keys and joystick: note off matches the note on; blur and disconnect release them', async () => {
    const page = await connected(browser, server.origin);
    const sent = (from) => page.eval(`xdMock.log.slice(${from}).filter((m) => (m[0] & 0xf0) !== 0xf0)`);
    const keyAt = async (k) => {
      await page.eval(`document.getElementById('keys').scrollIntoView({ block: 'center' })`);
      return center(page, `#keys [data-k="${k}"]`);
    };
    let mark = await page.eval('xdMock.log.length');
    let [x, y] = await keyAt(0);
    await page.mouse('mouseMoved', x, y + 40);
    await page.mouse('mousePressed', x, y + 40, 'left', 1);
    await page.eval(`document.querySelector('[data-id=octave] .lamp[data-v="4"]').click()`);
    await page.mouse('mouseReleased', x, y + 40, 'left', 1);
    await sleep(60);
    let notes = (await sent(mark)).filter((m) => (m[0] & 0xe0) === 0x80);
    assert.deepEqual(notes.map((m) => [m[0], m[1]]), [[0x93, 48], [0x83, 48]], 'OCTAVE change while held keeps the note number');
    mark = await page.eval('xdMock.log.length');
    [x, y] = await keyAt(4);
    await page.mouse('mouseMoved', x, y + 40);
    await page.mouse('mousePressed', x, y + 40, 'left', 1);
    await page.eval(`window.dispatchEvent(new Event('blur')); true`);
    await sleep(40);
    notes = (await sent(mark)).filter((m) => (m[0] & 0xe0) === 0x80);
    assert.deepEqual(notes.map((m) => [m[0], m[1]]), [[0x93, 76], [0x83, 76]], 'blur releases the held key');
    assert.equal(await page.eval(`document.querySelectorAll('#keys .down').length`), 0);
    await page.mouse('mouseReleased', x, y + 40, 'left', 1);
    await page.eval(`document.getElementById('joy').scrollIntoView({ block: 'center' })`);
    mark = await page.eval('xdMock.log.length');
    const [jx, jy, jw] = await center(page, '#joy');
    await page.mouse('mouseMoved', jx, jy);
    await page.mouse('mousePressed', jx, jy, 'left', 1);
    await page.mouse('mouseMoved', jx + jw / 2, jy - jw / 2, 'left');
    await sleep(80);
    let out = await sent(mark);
    assert.ok(out.some((m) => m[0] === 0xe3 && m[2] > 64), 'pitch bend up');
    assert.ok(out.some((m) => m[0] === 0xb3 && m[1] === 1 && m[2] > 0), 'CC1 up');
    mark = await page.eval('xdMock.log.length');
    [x, y] = await keyAt(2);
    await page.eval(`(() => { const k = document.getElementById('keys'), r = k.children[2].getBoundingClientRect(); k.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, bubbles: true, clientX: r.x + r.width / 2, clientY: r.bottom - 6, button: 0 })); return true; })()`);
    await click(page, 'connect');
    await click(page, 'disconnect');
    out = await sent(mark);
    assert.deepEqual(out.filter((m) => (m[0] & 0xe0) === 0x80).map((m) => [m[0], m[1]]), [[0x93, 74], [0x83, 74]], 'disconnect sends note off first');
    assert.ok(out.some((m) => m[0] === 0xe3 && m[1] === 0 && m[2] === 64), 'pitch bend back to center');
    assert.ok(out.some((m) => m[0] === 0xb3 && m[1] === 1 && m[2] === 0), 'CC1 back to 0');
    await page.mouse('mouseReleased', jx, jy, 'left', 1);
    assert.deepEqual(page.errors, []);
  });

  await scenario('parameters without CC are sent by SysEx to the edit buffer only', async () => {
    const page = await connected(browser, server.origin);
    await page.eval(`document.querySelector('[data-id=octave] button[data-v="4"]').click()`);
    await page.eval(`document.querySelector('[data-id=keyTrig] select').value = '1'; document.querySelector('[data-id=keyTrig] select').dispatchEvent(new Event('input'))`);
    await page.waitFor(`XD.get(xdMock.edit, 'octave') === 4 && XD.get(xdMock.edit, 'keyTrig') === 1`, 3000);
    assert.equal(await page.eval(`xdMock.log.filter((m) => m[0] === 0xf0 && m[6] === 0x40).length`), 1);
    assert.deepEqual(await page.eval('xdMock.writes'), []);
    assert.deepEqual(page.errors, []);
  });

  await scenario('verified save: backup, confirm (cancel first), write, read back', async () => {
    const page = await connected(browser, server.origin);
    await page.eval(`xdMock.turn('cutoff', 333); true`);
    await sleep(50);
    await click(page, 'save');
    await page.eval(`document.getElementById('slot').value = '43'; document.getElementById('saveName').value = 'Saved One'; true`);
    await click(page, 'saveGo');
    await page.waitFor(`!document.getElementById('confirm').hidden`, 4000);
    assert.equal(await page.eval(`document.activeElement.id`), 'cancel');
    assert.match(await page.eval(`document.getElementById('question').textContent`), /#043[\s\S]*Init Program[\s\S]*Saved One/);
    await page.screenshot(path.join(artifacts, 'save-confirm.png'));
    await click(page, 'cancel');
    await page.waitFor(`!document.getElementById('jobDlg').open`);
    assert.deepEqual(await page.eval('xdMock.writes'), []);
    await click(page, 'save');
    await page.eval(`document.getElementById('slot').value = '43'; document.getElementById('saveName').value = 'Saved One'; true`);
    await click(page, 'saveGo');
    await page.waitFor(`!document.getElementById('confirm').hidden`, 4000);
    await click(page, 'confirm');
    await page.waitFor(`!document.getElementById('jobDlg').open`, 6000);
    assert.deepEqual(await page.eval('xdMock.writes'), [42]);
    assert.equal(await page.eval(`XD.getName(xdMock.programs[42])`), 'Saved One');
    assert.equal(await devGet(page, 'cutoff', 42), 333);
    assert.match(await statusText(page), /#043「Saved One」を保存・照合しました/);
    assert.equal(await page.eval(`XD.diff(xdApp.base, xdApp.cur).length`), 0);
    await click(page, 'library');
    await page.waitFor(`document.getElementById('libList').options.length >= 2`);
    assert.match(await page.eval(`[...document.getElementById('libList').options].map((o) => o.text).join('\\n')`), /043 Init Program 上書き前/);
    assert.deepEqual(page.errors, []);
  });

  await scenario('mismatch after write is reported and the original can be restored; NAK stops', async () => {
    const page = await connected(browser, server.origin);
    const original = await page.eval(`[...xdMock.programs[7]]`);
    await page.eval(`xdMock.fault = { corrupt: true }; true`);
    await click(page, 'save');
    await page.eval(`document.getElementById('slot').value = '8'; true`);
    await click(page, 'saveGo');
    await page.waitFor(`!document.getElementById('confirm').hidden`, 4000);
    await click(page, 'confirm');
    await page.waitFor(`document.getElementById('confirm').textContent.includes('元に戻す') && !document.getElementById('confirm').hidden`, 6000);
    assert.match(await page.eval(`document.getElementById('question').textContent`), /CUTOFF/);
    await page.eval(`xdMock.fault = {}; true`);
    await click(page, 'confirm');
    await page.waitFor(`!document.getElementById('jobDlg').open`, 6000);
    assert.deepEqual(await page.eval(`[...xdMock.programs[7]]`), original);
    assert.match(await statusText(page), /照合が一致しません.*元の音に戻しました/);
    await page.eval(`xdMock.fault = { nak: true }; true`);
    await click(page, 'save');
    await click(page, 'saveGo');
    await page.waitFor(`!document.getElementById('confirm').hidden`, 4000);
    await click(page, 'confirm');
    await page.waitFor(`!document.getElementById('jobDlg').open`, 6000);
    assert.match(await statusText(page), /受け付けませんでした/);
    assert.deepEqual(page.errors, []);
  });

  await scenario('backup all 500 programs, browse the batch, export .mnlgxdlib', async () => {
    const page = await connected(browser, server.origin, '{ channel: 0, latency: 0 }');
    await click(page, 'library');
    await click(page, 'libBackup');
    await page.waitFor(`document.getElementById('jobDlg').open`);
    await page.waitFor(`!document.getElementById('jobDlg').open`, 60000);
    assert.match(await statusText(page), /500 音をライブラリに控えました/);
    assert.equal(await page.eval(`document.getElementById('count').textContent`), '500 / 500');
    assert.equal(await page.eval(`document.getElementById('libLib').disabled`), false);
    await click(page, 'libLib');
    await page.waitFor(`window.xdLastDownload && xdLastDownload.name.endsWith('.mnlgxdlib')`);
    const ok = await page.eval(`XD.readLibrary(xdLastDownload.bytes).then((r) => r.programs.length === 500 && r.programs.every((p, i) => p.data.every((v, k) => v === xdMock.programs[i][k])))`);
    assert.equal(ok, true);
    await click(page, 'libOpenBatch');
    assert.equal(await page.eval('xdApp.list.length'), 500);
    assert.equal(await page.eval('xdApp.source'), 'LIB');
    assert.deepEqual(page.errors, []);
  });

  await scenario('open .syx / .mnlgxdprog files and export them again', async () => {
    const page = await connected(browser, server.origin, '{ channel: 0 }');
    const a = XD.initProgram('File A'), b = XD.initProgram('File B');
    XD.set(a, 'cutoff', 111);
    XD.set(b, 'cutoff', 222);
    const syx = path.join(tmp, 'two.syx');
    await writeFile(syx, XD.writeSyx([{ data: a, number: 10 }, { data: b, number: 11 }], 0));
    await setFiles(page, '#file', [syx]);
    await page.waitFor(`xdApp.source === 'FILE'`);
    assert.equal(await page.eval('xdApp.list.length'), 2);
    await page.waitFor(`XD.getName(xdMock.edit) === 'File A'`, 3000);
    await click(page, 'next');
    await page.waitFor(`XD.getName(xdMock.edit) === 'File B'`, 3000);
    assert.deepEqual(await page.eval('xdMock.writes'), []);
    await click(page, 'export');
    await click(page, 'exProg');
    await page.waitFor(`window.xdLastDownload?.name === 'File B.mnlgxdprog'`);
    assert.equal(await page.eval(`XD.readAny('x.mnlgxdprog', xdLastDownload.bytes).then((r) => XD.get(r.programs[0].data, 'cutoff'))`), 222);
    const prog = path.join(tmp, 'one.mnlgxdprog');
    await writeFile(prog, await XD.writeProgramFile(a, { programmer: 'me', comment: 'test' }));
    await setFiles(page, '#file', [prog]);
    await page.waitFor(`document.getElementById('name').value === 'File A' && xdApp.list.length === 1`);
    await click(page, 'export');
    await click(page, 'exSyx');
    await page.waitFor(`xdLastDownload.name === 'File A.syx'`);
    assert.equal(await page.eval(`XD.readSyx(xdLastDownload.bytes)[0].name`), 'File A');
    const bad = path.join(tmp, 'bad.syx');
    await writeFile(bad, Uint8Array.from([0xf0, 0x7e, 0x00, 0xf7]));
    await setFiles(page, '#file', [bad]);
    await page.waitFor(`document.getElementById('status').classList.contains('error')`);
    assert.deepEqual(page.errors, []);
  });

  await scenario('A/B morph blends knobs and switches at the middle', async () => {
    const page = await browser.newPage();
    await page.emulate({ width: 1500, height: 940 });
    await page.goto(`${server.origin}/minilogue-xd/?demo`);
    await page.waitFor('window.xdApp');
    await click(page, 'morph');
    await click(page, 'setA');
    const a = await get(page, 'cutoff');
    await click(page, 'next');
    await click(page, 'setB');
    const b = await get(page, 'cutoff');
    const mix = (v) => page.eval(`(() => { const m = document.getElementById('mix'); m.value = '${v}'; m.dispatchEvent(new Event('input')); return true; })()`);
    await mix(25);
    assert.equal(await get(page, 'cutoff'), Math.round(a + (b - a) * 0.25));
    assert.equal(await get(page, 'vmType'), 4);
    await mix(75);
    assert.equal(await get(page, 'vmType'), 3);
    await page.eval(`document.getElementById('mix').dispatchEvent(new Event('change')); document.getElementById('morphDlg').close(); true`);
    await click(page, 'undo');
    assert.equal(await get(page, 'cutoff'), b);
    assert.deepEqual(page.errors, []);
  });

  await scenario('sound matching from a WAV file sets the analog part', async () => {
    const page = await browser.newPage();
    await page.emulate({ width: 1500, height: 940 });
    await page.goto(`${server.origin}/minilogue-xd/?demo`);
    await page.waitFor('window.xdApp');
    const truth = { ...M.SEED, w1: 0, s1: 0.4, cut: 0.5, res: 0.3, aA: 0.05, aD: 0.45, aS: 0.4, aR: 0.3 };
    const s = M.render(truth, 220, Math.round(1.2 * M.RATE));
    const wav = Buffer.alloc(44 + s.length * 2);
    wav.write('RIFF', 0); wav.writeUInt32LE(36 + s.length * 2, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(M.RATE, 24);
    wav.writeUInt32LE(M.RATE * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(s.length * 2, 40);
    const peak = s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    s.forEach((v, i) => wav.writeInt16LE(Math.round((v / peak) * 0.8 * 32767), 44 + i * 2));
    const file = path.join(tmp, 'a3.wav');
    await writeFile(file, wav);
    await click(page, 'match');
    await page.waitFor(`window.XDMatch && document.getElementById('matchDlg').open`);
    await setFiles(page, '#audioFile', [file]);
    await page.waitFor(`!document.getElementById('clip').hidden`, 5000);
    await page.screenshot(path.join(artifacts, 'match.png'));
    await click(page, 'analyze');
    await page.waitFor(`document.getElementById('result').textContent.includes('Hz')`, 30000);
    assert.match(await page.eval(`document.getElementById('result').textContent`), /A3 · 220 Hz/);
    assert.equal(await get(page, 'vco1Wave'), 0);
    assert.equal(await get(page, 'multiLevel'), 0);
    assert.equal(await get(page, 'revOn'), 0);
    assert.ok(Math.abs((await get(page, 'cutoff')) - 512) < 120);
    assert.equal(await page.eval(`document.getElementById('name').value`), 'Match A3');
    assert.deepEqual(page.errors, []);
  });

  await scenario('help and phone layout', async () => {
    const page = await browser.newPage();
    await page.emulate({ width: 390, height: 844, mobile: true, touch: true, dpr: 2 });
    await page.goto(`${server.origin}/minilogue-xd/?demo`);
    await page.waitFor('window.xdApp');
    assert.equal(await page.eval(`document.documentElement.scrollWidth <= innerWidth`), true);
    await page.screenshot(path.join(artifacts, 'phone.png'));
    await page.eval(`document.querySelector('[data-id=resonance]').scrollIntoView({ block: 'center' })`);
    const [x2, y2] = await center(page, '[data-id=resonance] .dial');
    const before = await get(page, 'resonance');
    await page.touch('touchStart', [[x2, y2]]);
    for (let i = 1; i <= 6; i++) { await page.touch('touchMove', [[x2 + i * 12, y2]]); await sleep(16); }
    await page.touch('touchEnd', []);
    assert.ok((await get(page, 'resonance')) > before, 'swipe right raises the knob');
    await click(page, 'helpBtn');
    assert.equal(await page.eval(`document.getElementById('help').open`), true);
    assert.deepEqual(page.errors, []);
  });

  await scenario('without ?demo the page still works offline', async () => {
    const page = await browser.newPage();
    await page.emulate({ width: 1280, height: 800 });
    await page.goto(`${server.origin}/minilogue-xd/`);
    await page.waitFor('window.xdApp');
    assert.equal(await page.eval('window.xdMock'), undefined);
    assert.equal(await page.eval('xdApp.source'), 'DEMO');
    assert.deepEqual(page.errors, []);
  });
} finally {
  await browser.close();
  await server.close();
}
const failed = results.filter(([ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed · screenshots: ${artifacts}`);
process.exit(failed ? 1 : 0);
