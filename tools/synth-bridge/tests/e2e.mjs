// Bridge test: node tools/synth-bridge/tests/e2e.mjs
// Starts the bridge on a free port, opens both editors with ?ai in headless Chrome against virtual instruments
// (the minilogue xd mock from mock-device.js and a small PRO-800 stub injected before page scripts) and drives
// every command through the CLI. Nothing here talks to real MIDI hardware.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from '../../../minesweeper/tests/cdp.mjs';
import { startBridge, checkCommand } from '../bridge.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tool = path.resolve(here, '..');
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

const bridge = await startBridge({ port: 0, log: () => {} });
const origin = `http://127.0.0.1:${bridge.port}`;

function cli(...args) {
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(tool, 'synth.mjs'), ...args, '--bridge', String(bridge.port)], { cwd: tool, timeout: 60000 }, (err, stdout) => {
      let json = null;
      try { json = JSON.parse(stdout); } catch { /* --brief text */ }
      resolve({ code: err ? err.code ?? 1 : 0, json, text: stdout });
    });
  });
}
async function ok(...args) {
  const r = await cli(...args);
  assert.equal(r.code, 0, `${args.join(' ')} → ${r.text}`);
  return r.json ?? r.text;
}
async function refused(pattern, ...args) {
  const r = await cli(...args);
  assert.equal(r.code, 1, `${args.join(' ')} should fail: ${r.text}`);
  assert.match(r.json.error, pattern);
  return r.json;
}
function raw(pathname, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: bridge.port, path: pathname, method, headers: { host: `127.0.0.1:${bridge.port}`, ...headers } }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
      if (res.headers['content-type']?.startsWith('text/event-stream')) { res.destroy(); resolve(res.statusCode); }
    });
    req.on('error', reject);
    req.end(body);
  });
}
const linked = (page, model) => page.waitFor(`window.synthLink && document.getElementById('status').textContent.length > 0`, 5000)
  .then(() => waitPages(model));
async function waitPages(model, n = 1) {
  for (let i = 0; i < 100; i++) {
    if ([...bridge.pages.values()].filter((p) => p.model === model).length === n) return;
    await sleep(50);
  }
  throw new Error(`${model} did not register`);
}

async function reloaded(page, before) {
  for (let i = 0; i < 200; i++) {
    try { if (await page.eval(`performance.timeOrigin !== ${before} && !!window.synthLink`)) return; } catch { /* navigating */ }
    await sleep(50);
  }
  throw new Error('page did not reload');
}

const P8_STUB = `(() => {
  const header = [0xf0, 0, 0x20, 0x32, 0, 1, 0x24, 0];
  const dev = window.__p8 = { log: [], writes: [], slot: 7, closed: 0 };
  const port = (id, type) => ({ id, name: 'PRO 800', manufacturer: 'stub', type, state: 'connected', connection: 'closed', onmidimessage: null,
    open() { this.connection = 'open'; return Promise.resolve(this); }, close() { this.connection = 'closed'; dev.closed++; return Promise.resolve(this); },
    addEventListener() {}, removeEventListener() {} });
  const input = port('p8-in', 'input'), output = port('p8-out', 'output');
  const deliver = (bytes) => setTimeout(() => input.onmidimessage && input.onmidimessage({ data: Uint8Array.from(bytes) }), 3);
  dev.deliver = deliver;
  function dump(addr, raw) {
    const msg = [...header, 0x78, addr & 127, addr >> 7];
    for (let i = 0; i < raw.length; i += 7) {
      const mask = msg.length;
      msg.push(0);
      for (let j = 0; j < 7 && i + j < raw.length; j++) { msg[mask] |= (raw[i + j] >> 7) << j; msg.push(raw[i + j] & 127); }
    }
    return [...msg, 0xf7];
  }
  output.send = (data) => {
    const m = Array.from(data);
    dev.log.push(m);
    if (m[0] !== 0xf0 || !header.every((v, i) => m[i] === v)) return;
    if (m[8] === 0x78) { dev.writes.push(m); return; }
    if (m[8] === 0x77) {
      const addr = m[9] + 128 * m[10], raw = new Uint8Array(173);
      raw.set([0xa5, 0x16, 0x61, 0x00], 0);
      raw[4] = 111;
      if (addr === 510) { raw[5] = dev.slot & 255; raw[6] = dev.slot >> 8; }
      deliver(dump(addr, raw));
    }
  };
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => ({
    sysexEnabled: true, inputs: new Map([[input.id, input]]), outputs: new Map([[output.id, output]]), onstatechange: null }) });
})();`;
const XD_STUB = `Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => {
  window.__xd = window.__xd || new XDMock.MockMinilogueXD({ channel: 0 });
  return window.__xd.access();
} });`;
// Same mock with the port names and channel of the hand-off example (minilogue xd SOUND, ch4).
const XD_STUB_SOUND = `Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => {
  if (!window.__xd) {
    window.__xd = new XDMock.MockMinilogueXD({ channel: 3 });
    window.__xd.output.name = 'minilogue xd SOUND';
    window.__xd.input.name = 'minilogue xd KBD/KNOB';
  }
  return window.__xd.access();
} });`;
// A read-back that differs from what was written (one AI parameter, or the sequence area).
const XD_SPOIL = (what, dev = 'xdMock') => `${dev}.sysex = function (m) {
  const r = XDMock.MockMinilogueXD.prototype.sysex.call(this, m);
  if (m[6] === 0x40) ${what === 'seq' ? 'this.edit[300] ^= 1' : "XD.set(this.edit, 'cutoff', (XD.get(this.edit, 'cutoff') + 1) % 1024)"};
  return r;
}; true`;
const XD_UNSPOIL = (dev = 'xdMock') => `delete ${dev}.sysex; true`;

const browser = await launch();
const XD_OUT = 'minilogue xd SOUND (DEMO)';
try {
  await scenario('bridge: shape check, token, host, origin, files', async () => {
    for (const bad of [{ cmd: 'save', model: 'PRO-800' }, { cmd: 'write' }, { cmd: 'midi' }, { cmd: 'eval' }, { cmd: 'apply', model: 'PRO-800', mode: 'new', values: {}, raw: [240] },
      { cmd: 'apply', model: 'Prophet-5', mode: 'new' }, { cmd: 'apply', model: 'PRO-800', mode: 'adjust', values: { cutoff: { x: 1 } } },
      { cmd: 'apply', model: 'PRO-800', mode: 'adjust', values: { cutoff: 1 }, send: { port: 'PRO 800', ch: 17 } }, { cmd: 'take', model: 'minilogue xd', port: 'x', ch: 0 },
      { cmd: 'apply', model: 'PRO-800', mode: 'adjust', values: JSON.parse('{"__proto__":1}') }, { cmd: 'undo', model: 'PRO-800', force: 'yes' }]) {
      assert.throws(() => checkCommand(bad), undefined, q(bad));
    }
    assert.equal(checkCommand({ cmd: 'apply', model: 'PRO-800', mode: 'adjust', values: { cutoff: 4 }, send: { port: 'PRO 800', ch: 1 } }).args.send.ch, 1);
    const body = q({ cmd: 'status' });
    assert.equal(await raw('/ai/cmd', { method: 'POST', body }), 401);
    assert.equal(await raw('/ai/cmd', { method: 'POST', body, headers: { authorization: 'Bearer ' + bridge.token, origin: 'http://evil.example' } }), 403);
    assert.equal(await raw('/ai/cmd', { method: 'POST', body, headers: { authorization: 'Bearer ' + bridge.token, 'sec-fetch-site': 'cross-site' } }), 403);
    assert.equal(await raw('/ai/cmd', { method: 'POST', body, headers: { authorization: 'Bearer ' + bridge.token, host: 'evil.example' } }), 421);
    assert.equal(await raw('/ai/cmd', { method: 'POST', body, headers: { authorization: 'Bearer ' + bridge.token } }), 200);
    assert.equal(await raw('/ai/events?model=PRO-800&page=abcdefgh'), 403);
    assert.equal(await raw('/ai/events?model=PRO-800&page=abcdefgh', { headers: { 'sec-fetch-site': 'cross-site' } }), 403);
    assert.equal(await raw('/ai/reply', { method: 'POST', body: '{}', headers: { 'sec-fetch-site': 'same-origin', origin: 'http://evil.example' } }), 403);
    assert.equal(await raw('/minilogue-xd/'), 200);
    assert.equal(await raw('/pro800/index.html'), 200);
    assert.equal(await raw('/.git/config'), 404);
    assert.equal(await raw('/%2e%2e/%2e%2e/Windows/win.ini'), 404);
    assert.equal(await raw('/minilogue-xd'), 301);
    const st = await ok('status');
    assert.deepEqual(st.pages, []);
    await refused(/開いていません/, 'describe', 'xd');
    await refused(/機種が不明/, 'describe', 'prophet');
    await refused(/不明な命令/, 'save', 'xd');
    await refused(/--send/, 'apply', 'xd', '--set', 'cutoff=1', '--port', XD_OUT, '--ch', '1');
  });

  // ---------- minilogue xd (demo mock, connected through the panel like a user) ----------
  const xd = await browser.newPage();
  await xd.emulate({ width: 1500, height: 940 });
  await scenario('xd: plain page stays offline; ?ai links', async () => {
    await xd.goto(`${origin}/minilogue-xd/?demo`);
    await xd.waitFor('window.xdApp');
    assert.equal(await xd.eval('typeof window.synthAdapter + typeof window.synthLink'), 'undefinedundefined');
    await xd.goto(`${origin}/minilogue-xd/?ai&demo`);
    await linked(xd, 'minilogue xd');
    await xd.eval(`window.xdMock = new XDMock.MockMinilogueXD({ channel: 3 }); true`);
    for (const id of ['connect', 'ports']) await xd.eval(`document.getElementById(${q(id)}).click()`);
    await xd.waitFor(`!document.getElementById('portBox').hidden`);
    await xd.eval(`document.getElementById('go').click()`);
    await xd.waitFor(`document.getElementById('connection').textContent === 'xd · 4' && xdApp.source === 'MIDI'`, 5000);
    const st = await ok('status', 'xd');
    const p = st.pages[0];
    assert.equal(p.model, 'minilogue xd');
    assert.deepEqual([p.midi.connected, p.midi.out, p.midi.ch, p.midi.live, p.ai.steps], [true, XD_OUT, 4, true, 0]);
    const text = await ok('status', '--brief');
    assert.match(text, /minilogue xd .*⇄ minilogue xd SOUND \(DEMO\) ch4 送信オン {2}AI 0手/);
  });

  await scenario('xd: describe lists names, ranges, options and current values', async () => {
    const d = await ok('describe', 'xd');
    const by = Object.fromEntries(d.params.map((p) => [p.name, p]));
    assert.equal(d.model, 'minilogue xd');
    assert.ok(d.params.length > 90);
    assert.deepEqual([by.cutoff.kind, by.cutoff.min, by.cutoff.max, by.cutoff.step], ['number', 0, 1023, 1]);
    assert.deepEqual(by.vco1Wave.options, ['SQR', 'TRI', 'SAW']);
    assert.equal(by.cutoff.value, await xd.eval(`XD.get(xdApp.cur, 'cutoff')`));
    assert.ok(!by.arpGate && !by.arpRate, 'sequence-area parameters are not offered');
    assert.match(await ok('describe', 'xd', '--brief'), /\[FILTER\]\n {2}cutoff/);
  });

  await scenario('xd: new sound shows on screen only, even with ⇄ on; sequence untouched', async () => {
    const before = await xd.eval(`({ seq: Array.from(xdApp.cur.slice(156)), log: xdMock.log.length, edit: Array.from(xdMock.edit) })`);
    const r = await ok('apply', '--file', path.join(tool, 'examples', 'xd-warm-pad.json'));
    assert.equal(r.step.mode, 'new');
    assert.equal(r.step.sent, null);
    assert.equal(r.step.name, 'Warm Pad 3');
    assert.ok(r.step.count > 20);
    const after = await xd.eval(`({ seq: Array.from(xdApp.cur.slice(156)), log: xdMock.log.length, edit: Array.from(xdMock.edit),
      cutoff: XD.get(xdApp.cur, 'cutoff'), wave: XD.format('vco2Wave', xdApp.cur), mod: XD.format('modChorus', xdApp.cur), name: XD.getName(xdApp.cur),
      status: document.getElementById('status').textContent })`);
    assert.deepEqual(after.seq, before.seq);
    assert.equal(after.log, before.log, 'nothing was sent to the instrument');
    assert.deepEqual(after.edit, before.edit);
    assert.deepEqual([after.cutoff, after.wave, after.mod, after.name], [560, 'SAW', 'STEREO', 'Warm Pad 3']);
    assert.match(after.status, /AI ＋\d+ 画面のみ/);
  });

  await scenario('xd: every value is checked; nothing changes on any error', async () => {
    const snap = `Array.from(xdApp.cur).join()`;
    const before = await xd.eval(snap);
    await refused(/cutoffz：minilogue xd にない名前/, 'apply', 'xd', '--set', 'cutoff=100', '--set', 'cutoffz=1');
    await refused(/cutoff：2000 は範囲外/, 'apply', 'xd', '--set', 'cutoff=2000');
    await refused(/cutoff：1 刻み/, 'apply', 'xd', '--set', 'cutoff=10.5');
    await refused(/vco1Wave：SINE は使えません/, 'apply', 'xd', '--set', 'vco1Wave=SINE');
    await refused(/cutoff：数値/, 'apply', 'xd', '--set', 'cutoff=high');
    await refused(/name は 12 文字まで/, 'apply', 'xd', '--set', 'cutoff=100', '--name', 'TooLongName13');
    await refused(/接続先が違います/, 'apply', 'xd', '--set', 'cutoff=100', '--send', '--port', 'Other Port', '--ch', '4');
    await refused(/接続先が違います.*ch1/, 'apply', 'xd', '--set', 'cutoff=100', '--send', '--port', XD_OUT, '--ch', '1');
    await refused(/ファイルは minilogue xd 用/, 'apply', 'pro800', '--file', path.join(tool, 'examples', 'xd-warm-pad.json'));
    assert.equal(await xd.eval(snap), before);
    assert.equal((await ok('status', 'xd')).pages[0].ai.steps, 1);
  });

  let xdPre = null;
  await scenario('xd: explicit send writes the edit buffer only, reads it back, keeps the sequence', async () => {
    const seq = await xd.eval(`Array.from(xdMock.edit.slice(156))`);
    xdPre = await xd.eval(`Array.from(xdMock.edit)`);
    const r = await ok('apply', 'xd', '--set', 'cutoff=700', '--set', 'vco1Wave=sqr', '--send', '--port', XD_OUT, '--ch', '4');
    assert.deepEqual(r.values, { vco1Wave: 'SQR', cutoff: 700 });
    assert.deepEqual([r.step.sent.ok, r.step.sent.verified, r.step.sent.sequenceKept, r.step.sent.port, r.step.sent.ch], [true, true, true, XD_OUT, 4]);
    assert.equal(r.step.undo, '画面と本体');
    const dev = await xd.eval(`({ same: synthAdapter.same(xdApp.cur, xdMock.edit), writes: xdMock.writes.length, seq: Array.from(xdMock.edit.slice(156)), name: XD.getName(xdMock.edit) })`);
    assert.deepEqual([dev.same, dev.writes, dev.name], [true, 0, 'Warm Pad 3']);
    assert.deepEqual(dev.seq, seq);
    const st = (await ok('status', 'xd')).pages[0];
    assert.deepEqual([st.ai.steps, st.ai.last.sent.ok, st.ai.last.sent.port, st.ai.last.sent.ch], [2, true, XD_OUT, 4]);
    assert.equal(st.hwrec, undefined);
    assert.match(st.hwrecBlocked, /デモ/);
  });

  await scenario('xd: undo returns the instrument to the sound read before the send, not to the unsent screen', async () => {
    assert.notEqual(await xd.eval(`XD.get(Uint8Array.from(${q(xdPre)}), 'cutoff')`), 560, 'the preview differs from the instrument');
    const u1 = await ok('undo', 'xd');
    assert.deepEqual([u1.device.restored, u1.device.ok, u1.device.verified], [true, true, true]);
    assert.equal(await xd.eval(`XD.get(xdApp.cur, 'cutoff')`), 560);
    assert.equal(await xd.eval(`synthAdapter.same(xdMock.edit, Uint8Array.from(${q(xdPre)}))`), true);
    const log = await xd.eval('xdMock.log.length');
    const u2 = await ok('undo', 'xd');
    assert.equal(u2.device, null);
    assert.equal(u2.left, 0);
    assert.equal(await xd.eval('xdMock.log.length'), log);
    assert.equal(await xd.eval(`XD.getName(xdApp.cur)`), await xd.eval(`XD.getName(xdApp.base)`));
    await refused(/AI で変えた操作はありません/, 'undo', 'xd');
  });

  await scenario('xd: a screen-only sound sent as it is; undo restores what the instrument had before', async () => {
    await ok('apply', 'xd', '--set', 'cutoff=333', '--name', 'Preview');
    const pre = await xd.eval(`Array.from(xdMock.edit)`);
    assert.equal(await xd.eval(`synthAdapter.same(xdApp.cur, Uint8Array.from(${q(pre)}))`), false);
    const r = await ok('apply', 'xd', '--send', '--port', XD_OUT, '--ch', '4');
    assert.deepEqual([r.step.count, r.step.sent.ok, r.step.sent.verified], [0, true, true]);
    assert.equal(await xd.eval(`synthAdapter.same(xdApp.cur, xdMock.edit)`), true);
    const u = await ok('undo', 'xd');
    assert.equal(u.device.restored, true);
    assert.equal(await xd.eval(`synthAdapter.same(xdMock.edit, Uint8Array.from(${q(pre)}))`), true, 'instrument back to its own sound');
    assert.equal(await xd.eval(`XD.get(xdApp.cur, 'cutoff') + XD.getName(xdApp.cur)`), '333Preview', 'screen keeps the preview');
    await ok('undo', 'xd');
  });

  await scenario('xd: a read-back mismatch or a changed sequence fails in the CLI, on screen and in status', async () => {
    for (const [what, pattern] of [['param', /読み返しが一致しません（cutoff）/], ['seq', /シーケンスが変わりました/]]) {
      const pre = await xd.eval(`Array.from(xdMock.edit)`);
      await xd.eval(XD_SPOIL(what));
      const r = await refused(pattern, 'apply', 'xd', '--set', 'cutoff=420', '--send', '--port', XD_OUT, '--ch', '4');
      assert.match(r.error, /本体への送信は失敗/);
      assert.deepEqual([r.model, r.step.sent.ok, r.step.sent.written, r.step.sent.verified, r.step.sent.sequenceKept], ['minilogue xd', false, true, what !== 'param', what !== 'seq']);
      assert.match(await xd.eval(`document.getElementById('status').textContent`), /✗/);
      const st = (await ok('status', 'xd')).pages[0];
      assert.equal(st.ai.last.sent.ok, false);
      assert.equal(st.hwrec, undefined);
      assert.match(st.hwrecBlocked, /デモ|送信に失敗/);
      assert.match(await ok('status', '--brief'), /⇡✗ minilogue xd SOUND \(DEMO\) ch4/);
      await xd.eval(XD_UNSPOIL());
      const u = await ok('undo', 'xd');
      assert.equal(u.device.restored, true);
      const back = await xd.eval(`synthAdapter.same(xdMock.edit, Uint8Array.from(${q(pre)}))`);
      assert.equal(back, true);
    }
  });

  await scenario('xd: undo refuses after a later change unless forced', async () => {
    await ok('apply', 'xd', '--set', 'resonance=300');
    await xd.eval(`xdMock.turn('cutoff', 111); true`);
    await xd.waitFor(`XD.get(xdApp.cur, 'cutoff') === 111`);
    await refused(/AI の後に画面が変わっています/, 'undo', 'xd');
    const r = await ok('undo', 'xd', '--force');
    assert.equal(r.undone.names[0], 'resonance');
    assert.notEqual(await xd.eval(`XD.get(xdApp.cur, 'resonance')`), 300);
  });

  await scenario('xd: release closes ports; take reconnects without replacing the screen; wrong ch refused', async () => {
    await ok('apply', 'xd', '--set', 'cutoff=640', '--send', '--port', XD_OUT, '--ch', '4');
    const rel = await ok('release', 'xd');
    const p = rel.pages[0];
    assert.deepEqual([p.released, p.from.out, p.from.ch, p.reload], [true, XD_OUT, 4, false]);
    let st = (await ok('status', 'xd')).pages[0];
    assert.deepEqual([st.midi.connected, st.midi.released, st.releasedFrom.out, st.releasedFrom.ch], [false, true, XD_OUT, 4]);
    assert.match(await ok('status', '--brief'), /⏏ 解放（minilogue xd SOUND \(DEMO\) ch4）/);
    await refused(/本体に接続していません/, 'apply', 'xd', '--set', 'cutoff=100', '--send', '--port', XD_OUT, '--ch', '4');
    await refused(/接続していません.*screen/, 'undo', 'xd');
    await refused(/チャンネルは 4 です（指定 1）/, 'take', 'xd', '--port', XD_OUT, '--ch', '1');
    assert.equal((await ok('status', 'xd')).pages[0].midi.connected, false);
    await refused(/見つかりません/, 'take', 'xd', '--port', 'No Such Port', '--ch', '4');
    const screen = await xd.eval(`Array.from(xdApp.cur).join()`);
    const t = await ok('take', 'xd', '--port', XD_OUT, '--ch', '4');
    assert.deepEqual([t.out, t.ch, t.sameAsScreen], [XD_OUT, 4, true]);
    assert.equal(await xd.eval(`Array.from(xdApp.cur).join()`), screen);
    st = (await ok('status', 'xd')).pages[0];
    assert.deepEqual([st.midi.connected, st.midi.live, st.releasedFrom], [true, false, undefined]);
    const u = await ok('undo', 'xd');
    assert.equal(u.device.restored, true);
  });

  // ---------- minilogue xd with a Web MIDI stub: the release reload keeps the screen ----------
  const xd2 = await browser.newPage();
  await xd2.emulate({ width: 1300, height: 900 });
  await xd2.beforeLoad(XD_STUB);
  await scenario('xd: release after Web MIDI reloads the page and restores screen and AI steps', async () => {
    await xd.goto('about:blank');
    await xd2.goto(`${origin}/minilogue-xd/?ai`);
    await linked(xd2, 'minilogue xd');
    const t = await ok('take', 'xd', '--port', XD_OUT, '--ch', '1');
    assert.equal(t.ch, 1);
    await ok('apply', 'xd', '--set', 'cutoff=777', '--name', 'Kept');
    const loads = await xd2.eval('performance.timeOrigin');
    const rel = (await ok('release', 'xd')).pages[0];
    assert.deepEqual([rel.reload, rel.from.out, rel.from.ch], [true, XD_OUT, 1]);
    await reloaded(xd2, loads);
    await waitPages('minilogue xd');
    assert.equal(await xd2.eval(`XD.get(xdApp.cur, 'cutoff') + XD.getName(xdApp.cur)`), '777Kept');
    assert.match(await xd2.eval(`document.getElementById('status').textContent`), /MIDI を解放しました/);
    const st = (await ok('status', 'xd')).pages[0];
    assert.deepEqual([st.midi.connected, st.midi.session, st.midi.released, st.releasedFrom.ch, st.ai.steps, st.name], [false, false, true, 1, 1, 'Kept']);
    assert.match(st.hwrecBlocked, /画面だけ/);
    await ok('undo', 'xd');
    assert.notEqual(await xd2.eval(`XD.getName(xdApp.cur)`), 'Kept');
    assert.deepEqual([...xd.errors, ...xd2.errors].filter((e) => !/favicon/.test(e)), []);
  });

  await scenario('xd: hwrec only after a verified send and a release of that same output and channel', async () => {
    const blocked = async (pattern) => {
      const st = (await ok('status', 'xd')).pages[0];
      assert.equal(st.hwrec, undefined, q(st.hwrec));
      assert.match(st.hwrecBlocked, pattern);
      return st;
    };
    await blocked(/AI の操作がありません/);
    // A failed send stays a failure after the release too.
    await ok('take', 'xd', '--port', XD_OUT, '--ch', '1');
    await xd2.eval(XD_SPOIL('param', '__xd'));
    await refused(/読み返しが一致しません/, 'apply', 'xd', '--set', 'cutoff=480', '--send', '--port', XD_OUT, '--ch', '1');
    await xd2.eval(XD_UNSPOIL('__xd'));
    let loads = await xd2.eval('performance.timeOrigin');
    await ok('release', 'xd');
    await reloaded(xd2, loads);
    await waitPages('minilogue xd');
    await blocked(/送信に失敗しました/);
    await ok('undo', 'xd', '--screen');
    await ok('take', 'xd', '--port', XD_OUT, '--ch', '1');
    await ok('apply', 'xd', '--set', 'cutoff=500', '--send', '--port', XD_OUT, '--ch', '1');
    await blocked(/まだポートを解放していません/);
    await ok('apply', 'xd', '--set', 'cutoff=510');
    await blocked(/画面だけ/);
    await ok('undo', 'xd');
    await blocked(/取り消しか接続し直し/);
    await ok('apply', 'xd', '--send', '--port', XD_OUT, '--ch', '1');
    loads = await xd2.eval('performance.timeOrigin');
    await ok('release', 'xd');
    await reloaded(xd2, loads);
    await waitPages('minilogue xd');
    const st = (await ok('status', 'xd')).pages[0];
    assert.deepEqual(st.hwrec, { synth: 'minilogue xd', midi_out: XD_OUT, midi_channel: 1 });
    assert.equal(st.ai.last.sent.verified, true);
    assert.match(await ok('status', '--brief'), /● hwrec minilogue xd SOUND \(DEMO\) ch1 ✓/);
    // A screen change after the release, a reconnect, or an undo withdraws it.
    await xd2.eval(`xdApp.controls.get('cutoff').el.firstElementChild.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); true`);
    await blocked(/画面の音が変わりました/);
    await xd2.eval(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); true`);
    assert.ok((await ok('status', 'xd')).pages[0].hwrec);
    await ok('take', 'xd', '--port', XD_OUT, '--ch', '1');
    loads = await xd2.eval('performance.timeOrigin');
    await ok('release', 'xd');
    await reloaded(xd2, loads);
    await waitPages('minilogue xd');
    await blocked(/取り消しか接続し直し/);
    await ok('undo', 'xd', '--screen');
    await ok('undo', 'xd', '--screen');
    await blocked(/AI の操作がありません/);
    assert.deepEqual(xd2.errors.filter((e) => !/favicon/.test(e)), []);
  });
  await xd2.goto('about:blank');

  // ---------- PRO-800 with the stub ----------
  const p8 = await browser.newPage();
  await p8.emulate({ width: 1500, height: 940 });
  await p8.beforeLoad(P8_STUB);
  const live = (cc) => p8.eval(`live[${cc}]`);
  await scenario('PRO-800: describe, new sound on screen only', async () => {
    await p8.goto(`${origin}/pro800/?ai`);
    await linked(p8, 'PRO-800');
    const d = await ok('describe', 'pro800');
    const by = Object.fromEntries(d.params.map((p) => [p.name, p]));
    assert.equal(d.params.length, 39);
    assert.deepEqual([by.cutoff.min, by.cutoff.max, by.cutoff.step, by.oscBFine.min, by.oscBFine.center], [0, 10, 0.1, -5, 0]);
    assert.deepEqual(by.lfoShape.options, ['PULSE', 'TRI', 'RAND', 'SINE', 'NOISE', 'SAW']);
    const r = await ok('apply', '--file', path.join(tool, 'examples', 'pro800-arp-pluck.json'));
    assert.equal(r.step.name, 'Arp Pluck');
    assert.equal(r.values.cutoff, 3.2);
    assert.equal(await live(15), Math.round(0.32 * 127) / 127);
    assert.equal(await live(60), 1);
    assert.equal(await p8.eval('params.get(15).valueEl.textContent'), '3.2');
    assert.equal(await p8.eval('__p8.log.length'), 0);
    await refused(/oscBFine：-5.1 は範囲外/, 'apply', 'pro800', '--set', 'oscBFine=-5.1');
    await refused(/cutoff：0.1 刻み/, 'apply', 'pro800', '--set', 'cutoff=3.25');
    await refused(/keyTrack：HALF は使えません/, 'apply', 'pro800', '--set', 'keyTrack=HALF');
    await refused(/本体に接続していません/, 'apply', 'pro800', '--set', 'cutoff=4', '--send', '--port', 'PRO 800', '--ch', '2');
  });

  await scenario('PRO-800: take keeps the screen; CC send only on explicit target; no writes', async () => {
    const t = await ok('take', 'pro800', '--port', 'PRO 800', '--ch', '2');
    assert.deepEqual([t.out, t.in, t.ch, t.program], ['PRO 800', 'PRO 800', 2, 'A-07']);
    assert.equal(await live(15), Math.round(0.32 * 127) / 127);
    await p8.eval(`document.getElementById('send').click(); true`);
    assert.equal(await p8.eval('tx'), true);
    const n = await p8.eval('__p8.log.length');
    await ok('apply', 'pro800', '--set', 'cutoff=5', '--set', 'filterEnvAmount=-2.5');
    assert.equal(await p8.eval('__p8.log.length'), n, 'preview only while CC送信 is on');
    assert.equal(await live(17), Math.round(0.25 * 127) / 127);
    await refused(/接続先が違います/, 'apply', 'pro800', '--set', 'resonance=2', '--send', '--port', 'PRO 800', '--ch', '3');
    const r = await ok('apply', 'pro800', '--set', 'resonance=2', '--send', '--port', 'PRO 800', '--ch', '2');
    assert.deepEqual([r.step.sent.ok, r.step.sent.params, r.step.sent.verified], [true, 39, null]);
    const sent = await p8.eval(`__p8.log.slice(${n})`);
    assert.equal(sent.length, 39);
    assert.ok(sent.every((m) => m[0] === 0xb1 && m.length === 3));
    const cc = Object.fromEntries(sent.map((m) => [m[1], m[2]]));
    assert.deepEqual([cc[15], cc[16], cc[17], cc[60]], [64, Math.round(0.2 * 127), 32, 43]);
    assert.equal(await p8.eval('__p8.writes.length'), 0);
    const u = await ok('undo', 'pro800');
    assert.deepEqual([u.device.restored, u.undone.undo], [false, '画面のみ（送る前の本体の音が不明）']);
    assert.match(u.device.reason, /送る前の本体の音が分からないため/);
    assert.equal(await p8.eval(`__p8.log.length`), n + 39, 'nothing guessed is sent back');
    assert.match(await p8.eval(`document.getElementById('status').textContent`), /画面のみ/);
    assert.equal(await p8.eval('__p8.writes.length'), 0);
  });

  await scenario('PRO-800: undo sends back only a sound it knows the instrument had', async () => {
    const cc15 = async (from) => (await p8.eval(`__p8.log.slice(${from})`)).filter((m) => m[1] === 15).map((m) => m[2]);
    // A knob touched on the instrument (same value, so the screen stays): its sound counts as unknown, so a
    // screen-only preview sent as it is can't be undone there.
    const knob = async () => {
      const m = await p8.eval('devMark');
      await p8.eval(`__p8.deliver([0xb1, 16, Math.round(live[16] * 127)]); true`);
      await p8.waitFor(`devMark !== ${m}`);
    };
    await knob();
    await ok('apply', 'pro800', '--set', 'cutoff=6');
    let n = await p8.eval('__p8.log.length');
    const r = await ok('apply', 'pro800', '--send', '--port', 'PRO 800', '--ch', '2');
    assert.deepEqual([r.step.count, r.step.sent.ok, r.step.sent.verified, r.step.undo], [0, true, null, '画面のみ（送る前の本体の音が不明）']);
    assert.match(r.step.sent.check, /未照合/);
    assert.deepEqual(await cc15(n), [76]);
    n = await p8.eval('__p8.log.length');
    assert.equal((await ok('undo', 'pro800')).device.restored, false);
    assert.equal(await p8.eval('__p8.log.length'), n);
    assert.equal(await live(15), 76 / 127, 'screen keeps the preview');
    // Sounds this page sent itself, with nothing else reaching the instrument since, are known.
    await ok('apply', 'pro800', '--set', 'cutoff=7', '--send', '--port', 'PRO 800', '--ch', '2');
    await ok('apply', 'pro800', '--set', 'cutoff=8', '--send', '--port', 'PRO 800', '--ch', '2');
    n = await p8.eval('__p8.log.length');
    let u = await ok('undo', 'pro800');
    assert.deepEqual([u.device.restored, u.device.ok, u.undone.undo], [true, true, '画面と本体']);
    assert.deepEqual(await cc15(n), [89]);
    n = await p8.eval('__p8.log.length');
    u = await ok('undo', 'pro800');
    assert.deepEqual(await cc15(n), [76], 'back to the sound sent as it is');
    // A knob touched on the instrument makes its sound unknown again for the next send.
    await knob();
    const c = await ok('apply', 'pro800', '--set', 'cutoff=9', '--send', '--port', 'PRO 800', '--ch', '2');
    assert.equal(c.step.undo, '画面のみ（送る前の本体の音が不明）');
    n = await p8.eval('__p8.log.length');
    u = await ok('undo', 'pro800');
    assert.equal(u.device.restored, false);
    assert.equal(await p8.eval('__p8.log.length'), n);
    assert.equal((await ok('status', 'pro800')).pages[0].ai.steps, 3);
    await ok('undo', 'pro800');
    assert.equal(await p8.eval('__p8.writes.length'), 0);
  });

  await scenario('PRO-800: release reloads to free the ports and keeps the screen', async () => {
    const values = await p8.eval('JSON.stringify(live)');
    const loads = await p8.eval('performance.timeOrigin');
    const rel = (await ok('release')).pages.find((p) => p.model === 'PRO-800');
    assert.deepEqual([rel.released, rel.reload, rel.from.out, rel.from.ch], [true, true, 'PRO 800', 2]);
    await reloaded(p8, loads);
    await waitPages('PRO-800');
    assert.equal(await p8.eval('JSON.stringify(live)'), values);
    assert.equal(await p8.eval('panelName'), 'Arp Pluck');
    const st = (await ok('status', 'pro800')).pages[0];
    assert.deepEqual([st.midi.connected, st.midi.released, st.releasedFrom.out, st.releasedFrom.ch, st.ai.steps], [false, true, 'PRO 800', 2, 2]);
    assert.match(st.hwrecBlocked, /画面だけ/);
    assert.match(await ok('status', '--brief'), /PRO-800 .*「Arp Pluck」 {2}⏏ 解放（PRO 800 ch2）/);
    await ok('undo', 'pro800');
    await ok('undo', 'pro800');
    assert.equal(await p8.eval('panelName'), 'Velvet Pad');
    assert.deepEqual(p8.errors.filter((e) => !/favicon/.test(e)), []);
  });
  await p8.goto('about:blank');

  // ---------- hand-off run for the recorder: each example on its own page with a Web MIDI stub ----------
  // take → example on screen only → send as it is → release → reload → status. HWREC_OUT=<folder> keeps the
  // raw status output per model (pages[0] is that model, as `hwrec.py make-spec --page 0` reads it) and a run log.
  const runs = [], statuses = {};
  async function handoffRun({ stub, url, model, alias, example, port, ch, log, hwrec, sent }) {
    const page = await browser.newPage();
    await page.beforeLoad(stub);
    try {
      await page.goto(`${origin}${url}`);
      await linked(page, model);
      const run = { synth: model, example: path.basename(example), port, ch, commands: [] };
      const step = async (...args) => {
        const r = await ok(...args);
        run.commands.push({ cmd: ['synth', ...args.map((a) => (a === example ? `examples/${path.basename(a)}` : /\s/.test(a) ? q(a) : a))].join(' '), result: r });
        return r;
      };
      await step('take', alias, '--port', port, '--ch', String(ch));
      const quiet = await page.eval(log);
      const r = await step('apply', '--file', example);
      assert.equal(r.step.sent, null);
      assert.equal(await page.eval(log), quiet, 'the example is only on screen');
      const s = await step('apply', alias, '--send', '--port', port, '--ch', String(ch));
      assert.equal(s.step.sent.ok, true);
      const loads = await page.eval('performance.timeOrigin');
      await step('release', alias);
      await reloaded(page, loads);
      await waitPages(model);
      const st = await step('status', alias);
      const brief = await ok('status', alias, '--brief');
      run.commands.push({ cmd: `synth status ${alias} --brief`, result: brief.trim() });
      assert.deepEqual(st.pages[0].hwrec, hwrec);
      assert.deepEqual(Object.keys(st.pages[0].hwrec), ['synth', 'midi_out', 'midi_channel']);
      assert.equal(st.pages.length, 1);
      for (const [k, v] of Object.entries(sent)) assert.deepEqual(st.pages[0].ai.last.sent[k], v, k);
      assert.equal(st.pages[0].midi.released, true);
      assert.deepEqual(page.errors.filter((e) => !/favicon/.test(e)), []);
      runs.push(run);
      statuses[alias] = st;
    } finally {
      await page.goto('about:blank');
    }
  }
  await scenario('hand-off: PRO-800 example → PRO 800 ch2 → hwrec after release (unverified)', () => handoffRun({
    stub: P8_STUB, url: '/pro800/?ai', model: 'PRO-800', alias: 'pro800', example: path.join(tool, 'examples', 'pro800-arp-pluck.json'),
    port: 'PRO 800', ch: 2, log: '__p8.log.length',
    hwrec: { synth: 'PRO-800', midi_out: 'PRO 800', midi_channel: 2 },
    sent: { ok: true, verified: null, check: '未照合（この機種は編集中の音を読み返せません）' },
  }));
  await scenario('hand-off: minilogue xd example → minilogue xd SOUND ch4 → hwrec after release (verified)', () => handoffRun({
    stub: XD_STUB_SOUND, url: '/minilogue-xd/?ai', model: 'minilogue xd', alias: 'xd', example: path.join(tool, 'examples', 'xd-warm-pad.json'),
    port: 'minilogue xd SOUND', ch: 4, log: 'window.__xd ? __xd.log.length : 0',
    hwrec: { synth: 'minilogue xd', midi_out: 'minilogue xd SOUND', midi_channel: 4 },
    sent: { ok: true, verified: true, sequenceKept: true },
  }));
  if (process.env.HWREC_OUT) {
    const dir = process.env.HWREC_OUT;
    await mkdir(dir, { recursive: true });
    for (const [alias, st] of Object.entries(statuses)) await writeFile(path.join(dir, `status-${alias}.json`), JSON.stringify(st, null, 2) + '\n');
    await writeFile(path.join(dir, 'run-log.json'), JSON.stringify({
      note: 'Web MIDI スタブ（仮想機器）での実行結果。本物の MIDI・Live・録音は使っていません。ブリッジのポート番号はテスト用',
      at: new Date().toISOString(), runs,
    }, null, 2) + '\n');
    console.log(`→ ${dir}`);
  }
} finally {
  await browser.close();
  await bridge.close();
}
const failed = results.filter(([pass]) => !pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exitCode = failed.length ? 1 : 0;
