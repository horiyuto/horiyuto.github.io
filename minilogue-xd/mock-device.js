// Virtual minilogue xd for ?demo and the browser tests. Behaves like the instrument as documented in the
// MIDI Implementation: Search Device / Inquiry replies, 10/1C/0E requests, 40 (edit buffer) and 4C (memory)
// dumps with ACK/NAK, CC/NRPN, Bank Select LSB + Program Change. Programs are made here; no factory data.
(function (root) {
'use strict';
const XD = root.XD || (typeof require === 'function' ? require('./xd-core.js') : null);

const DEMO = [
  ['Warm Pad', { vco1Wave: 2, vco2Wave: 2, vco2Pitch: 540, cutoff: 520, resonance: 180, ampA: 620, ampD: 700, ampS: 900, ampR: 640, egInt: 640, egA: 500, egD: 700, revOn: 1, revDepth: 700, modOn: 1 }],
  ['Saw Lead', { vmType: 3, vmDepth: 300, vco1Wave: 2, vco2Wave: 2, vco2Pitch: 560, cutoff: 760, resonance: 260, ampR: 200, delOn: 1, delDepth: 420 }],
  ['Sub Bass', { vco1Wave: 0, vco1Oct: 0, vco1Shape: 300, vco2Wave: 1, vco2Oct: 0, vco2Level: 700, cutoff: 330, resonance: 120, ampD: 600, ampS: 700, ampR: 60, egInt: 700, egD: 420 }],
  ['Glass Pluck', { vco1Wave: 1, vco1Shape: 600, vco2Wave: 0, vco2Oct: 2, vco2Level: 500, cutoff: 260, resonance: 520, egInt: 860, egD: 380, ampD: 420, ampS: 0, ampR: 420, delOn: 1 }],
  ['Sync Scream', { sync: 1, vco2Pitch: 820, vco1Level: 0, vco2Level: 1023, cutoff: 840, egTarget: 2, egInt: 600, egD: 600, lfoTarget: 1, lfoInt: 620 }],
  ['Ring Bell', { ring: 1, vco1Wave: 1, vco2Wave: 1, vco2Pitch: 760, vco1Level: 200, vco2Level: 900, cutoff: 900, ampD: 760, ampS: 0, ampR: 700, revOn: 1 }],
  ['VPM Keys', { multiType: 1, multiSelVpm: 4, multiShapeVpm: 420, multiLevel: 800, vco1Level: 300, vco2Level: 0, cutoff: 820, ampD: 640, ampS: 400, ampR: 380 }],
  ['Noise Hit', { multiType: 0, multiSelNoise: 2, multiShapeNoise: 600, multiLevel: 900, vco1Level: 0, cutoff: 700, ampD: 300, ampS: 0, ampR: 260 }],
  ['Chord Stab', { vmType: 2, vmDepth: 250, vco1Wave: 2, cutoff: 600, egInt: 760, egD: 300, ampD: 360, ampS: 0, ampR: 180, revOn: 1 }],
  ['Arp Glide', { vmType: 1, vmDepth: 200, portamento: 40, vco1Wave: 0, cutoff: 540, resonance: 400, lfoMode: 2, lfoRate: 640, lfoInt: 600, delOn: 1, delSub: 6 }],
];
const STEPS = [0xffff, 0x5555, 0x1111, 0x7fff, 0xffff, 0x1fff, 0xffdf, 0x1111, 0xfffd, 0xffff];
function demoPrograms() {
  const list = [];
  for (let i = 0; i < XD.PROGRAM_COUNT; i++) {
    const [name, values] = DEMO[i] || ['Init Program', {}];
    const b = XD.initProgram(name);
    for (const [id, v] of Object.entries(values)) XD.set(b, id, v);
    // Step On/Off bits (bytes 170-171), patterns that occur in the factory programs; the sequence is only displayed.
    const steps = STEPS[i] ?? 0;
    b[170] = steps & 255;
    b[171] = steps >> 8;
    list.push(b);
  }
  return list;
}

class MockMinilogueXD {
  constructor(opt = {}) {
    this.channel = opt.channel ?? 0;
    this.programs = opt.programs || demoPrograms();
    this.number = 0;
    this.edit = Uint8Array.from(this.programs[0]);
    this.fault = opt.fault || {};      // { nak, corrupt, silent, ignoreWrite }
    this.latency = opt.latency ?? 4;
    this.version = [10, 0, 2, 0];      // 2.10
    this.global = { rxCC: 1, txCC: 1, rxProgChange: 1, txProgChange: 1 };
    this.log = [];                     // everything the editor sent, as arrays
    this.writes = [];                  // 4C program numbers written
    this.notes = [];
    this.receiver = XD.createReceiver();
    this.bank = 0;
    const dev = this;
    const listeners = new Set();
    this.input = {
      id: 'demo-in', name: 'minilogue xd KBD/KNOB (DEMO)', manufacturer: 'KORG (demo)', type: 'input', state: 'connected', connection: 'open',
      onmidimessage: null,
      addEventListener(t, f) { if (t === 'midimessage') listeners.add(f); },
      removeEventListener(t, f) { listeners.delete(f); },
      open() { return Promise.resolve(this); }, close() { return Promise.resolve(this); },
    };
    this.deliver = (data) => {
      const e = { data: Uint8Array.from(data), timeStamp: Date.now() };
      setTimeout(() => {
        dev.input.onmidimessage?.(e);
        for (const f of listeners) f(e);
      }, dev.latency);
    };
    this.output = {
      id: 'demo-out', name: 'minilogue xd SOUND (DEMO)', manufacturer: 'KORG (demo)', type: 'output', state: 'connected', connection: 'open',
      send(data) { dev.receive(Uint8Array.from(data)); },
      open() { return Promise.resolve(this); }, close() { return Promise.resolve(this); },
    };
  }

  access() {
    return Promise.resolve({
      sysexEnabled: true,
      inputs: new Map([[this.input.id, this.input]]),
      outputs: new Map([[this.output.id, this.output]]),
      onstatechange: null,
      addEventListener() {}, removeEventListener() {},
    });
  }

  reply(fn, body = []) { this.deliver([...XD.HEADER.slice(0, 2), 0x30 | this.channel, 0x00, 0x01, 0x51, fn, ...body, 0xf7]); }
  ack(ok = true) { this.reply(ok ? 0x23 : 0x24); }

  receive(m) {
    this.log.push([...m]);
    if (this.fault.silent) return;
    if (m[0] === 0xf0) return this.sysex(m);
    for (let i = 0; i < m.length;) {
      const st = m[i], len = (st & 0xf0) === 0xc0 || (st & 0xf0) === 0xd0 ? 2 : 3;
      this.channelMessage(m.subarray(i, i + len));
      i += len;
    }
  }

  sysex(m) {
    if (m[1] === 0x42 && m[2] === 0x50 && m[3] === 0x00) {
      return this.deliver([0xf0, 0x42, 0x50, 0x01, this.channel, m[4], 0x51, 0x01, 0x00, 0x00, ...this.version, 0xf7]);
    }
    if (m[1] === 0x7e && m[3] === 0x06 && m[4] === 0x01 && (m[2] === 0x7f || m[2] === this.channel)) {
      return this.deliver([0xf0, 0x7e, this.channel, 0x06, 0x02, 0x42, 0x51, 0x01, 0x00, 0x00, ...this.version, 0xf7]);
    }
    if (m[1] !== 0x42 || m[2] !== (0x30 | this.channel) || m[3] !== 0 || m[4] !== 1 || m[5] !== 0x51) return;
    const fn = m[6];
    if (fn === 0x10) return this.reply(0x40, [...XD.pack7(this.edit)]);
    if (fn === 0x1c) {
      const n = m[7] | (m[8] << 7);
      if (n >= XD.PROGRAM_COUNT) return this.ack(false);
      return this.reply(0x4c, [m[7], m[8], ...XD.pack7(this.programs[n])]);
    }
    if (fn === 0x0e) {
      const g = new Uint8Array(63);
      g.set([0x47, 0x4c, 0x4f, 0x42], 0);
      g[16] = this.channel; g[19] = this.global.rxProgChange; g[20] = this.global.rxCC; g[22] = this.global.txProgChange; g[23] = this.global.txCC;
      return this.reply(0x51, [...XD.pack7(g)]);
    }
    if (fn === 0x40 || fn === 0x4c) {
      let data;
      try { data = XD.unpack7(m.subarray(fn === 0x40 ? 7 : 9, m.length - 1)).slice(0, XD.PROGRAM_SIZE); XD.checkProgram(data); }
      catch { return this.reply(0x26); }
      if (this.fault.nak) return this.ack(false);
      data = XD.normalize(data);
      if (fn === 0x40) { this.edit = data; return this.ack(true); }
      const n = m[7] | (m[8] << 7);
      if (this.fault.corrupt) data[60] ^= 1;
      if (!this.fault.ignoreWrite) this.programs[n] = data;
      this.writes.push(n);
      return this.ack(true);
    }
  }

  channelMessage(m) {
    const kind = m[0] & 0xf0;
    if ((m[0] & 15) !== this.channel) return;
    if (kind === 0x90 && m[2]) this.notes.push(m[1]);
    if (kind === 0xb0) {
      if (m[1] === 32) { this.bank = m[2]; return; }
      if (this.global.rxCC) this.receiver(this.edit, m[1], m[2]);
    }
    if (kind === 0xc0 && this.global.rxProgChange) this.select(this.bank * 100 + m[1], false);
  }

  // Simulated front-panel actions (used by tests and the demo).
  turn(id, value) {
    const p = XD.BY[id];
    XD.set(this.edit, p, value);
    if (!this.global.txCC) return;
    const msgs = XD.messages(p, this.edit, this.channel);
    if (msgs && p.cc !== undefined) for (const msg of msgs) this.deliver(msg);
  }
  select(n, transmit = true) {
    this.number = n;
    this.edit = Uint8Array.from(this.programs[n]);
    if (transmit && this.global.txProgChange) {
      this.deliver([0xb0 | this.channel, 32, Math.floor(n / 100)]);
      this.deliver([0xc0 | this.channel, n % 100]);
    }
  }
  programDump() { this.reply(0x40, [...XD.pack7(this.edit)]); }
}

const api = { MockMinilogueXD, demoPrograms };
root.XDMock = api;
if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
