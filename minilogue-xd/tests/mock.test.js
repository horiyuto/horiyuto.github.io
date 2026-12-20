// Run: node --test "minilogue-xd/tests/*.test.js"
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const XD = require('../xd-core.js');
const { MockMinilogueXD } = require('../mock-device.js');

function connect(opt) {
  const dev = new MockMinilogueXD({ latency: 0, ...opt });
  const inbox = [];
  dev.input.onmidimessage = (e) => inbox.push(e.data);
  const next = async () => {
    for (let i = 0; i < 50 && !inbox.length; i++) await new Promise((r) => setTimeout(r, 1));
    return inbox.shift();
  };
  return { dev, send: (m) => dev.output.send(m), next };
}

test('mock answers Search Device on its Global Channel', async () => {
  const { send, next } = connect({ channel: 4 });
  send(XD.request.search(0x22));
  const r = XD.parseSysex(await next());
  assert.equal(r.kind, 'search');
  assert.equal(r.channel, 4);
  assert.equal(r.echo, 0x22);
  assert.ok(r.isXD);
});

test('mock dumps current and numbered programs; 40 only changes the edit buffer', async () => {
  const { dev, send, next } = connect();
  send(XD.request.program(0, 1));
  const one = XD.parseSysex(await next());
  assert.equal(one.number, 1);
  assert.equal(XD.getName(one.data), 'Saw Lead');
  const edited = XD.initProgram('Edited');
  send(XD.dumpCurrent(0, edited));
  assert.equal(XD.parseSysex(await next()).ok, true);
  send(XD.request.current(0));
  assert.equal(XD.getName(XD.parseSysex(await next()).data), 'Edited');
  assert.equal(XD.getName(dev.programs[0]), 'Warm Pad');
  assert.deepEqual(dev.writes, []);
});

test('mock applies CC/NRPN and reports 4C writes, NAK and corruption', async () => {
  const { dev, send, next } = connect();
  const b = Uint8Array.from(dev.edit);
  XD.set(b, 'cutoff', 777);
  XD.set(b, 'level', 90);
  for (const id of ['cutoff', 'level']) for (const m of XD.messages(id, b, 0)) send(m);
  assert.equal(XD.get(dev.edit, 'cutoff'), 777);
  assert.equal(XD.get(dev.edit, 'level'), 90);

  send(XD.dumpProgram(0, 42, b));
  assert.equal(XD.parseSysex(await next()).ok, true);
  assert.deepEqual(dev.programs[42], b);
  dev.fault.nak = true;
  send(XD.dumpProgram(0, 43, b));
  assert.equal(XD.parseSysex(await next()).ok, false);
  dev.fault = { corrupt: true };
  send(XD.dumpProgram(0, 44, b));
  assert.equal(XD.parseSysex(await next()).ok, true);
  assert.notDeepEqual(dev.programs[44], b);
  assert.deepEqual(dev.writes, [42, 44]);
});

test('mock panel moves are sent like the instrument', async () => {
  const { dev, next } = connect();
  dev.turn('cutoff', 1001);
  const rx = XD.createReceiver(), b = XD.initProgram();
  for (let i = 0; i < 2; i++) { const [, cc, x] = await next(); rx(b, cc, x); }
  assert.equal(XD.get(b, 'cutoff'), 1001);
  dev.select(123);
  assert.deepEqual([...(await next())], [0xb0, 32, 1]);
  assert.deepEqual([...(await next())], [0xc0, 23]);
});
