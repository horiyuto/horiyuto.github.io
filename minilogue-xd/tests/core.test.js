// Run: node --test "minilogue-xd/tests/*.test.js"
// Optional: XD_FACTORY_DIR=<folder with Prog_NNN.prog_bin> also checks real KORG program data (not in this repo).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const XD = require('../xd-core.js');

const ch = 2, s = 0xb0 | ch;
const program = (values = {}, name = 'Test') => {
  const b = XD.initProgram(name);
  for (const [id, v] of Object.entries(values)) XD.set(b, id, v);
  return b;
};

test('7-bit conversion: MSB byte first, 1024 -> 1171 bytes', () => {
  assert.deepEqual([...XD.pack7([0x80, 1, 0xff, 3, 4, 5, 0x86, 0x7f])], [0b1000101, 0, 1, 0x7f, 3, 4, 5, 6, 0, 0x7f]);
  const b = program();
  const packed = XD.pack7(b);
  assert.equal(packed.length, XD.PACKED_SIZE);
  assert.ok(packed.every((x) => x < 0x80));
  assert.deepEqual(XD.unpack7(packed), b);
});

test('requests and dumps use the Global Channel and a 9-bit program number', () => {
  assert.deepEqual(XD.request.current(ch), [0xf0, 0x42, 0x32, 0x00, 0x01, 0x51, 0x10, 0xf7]);
  assert.deepEqual(XD.request.program(ch, 499), [0xf0, 0x42, 0x32, 0x00, 0x01, 0x51, 0x1c, 0x73, 0x03, 0xf7]);
  assert.deepEqual(XD.request.global(ch), [0xf0, 0x42, 0x32, 0x00, 0x01, 0x51, 0x0e, 0xf7]);
  const b = program({}, 'Dump');
  const cur = XD.dumpCurrent(ch, b), prog = XD.dumpProgram(ch, 499, b);
  assert.equal(cur.length, 1179);
  assert.equal(prog.length, 1181);
  assert.deepEqual(prog.slice(6, 9), [0x4c, 0x73, 0x03]);
  const r = XD.parseSysex(prog);
  assert.equal(r.kind, 'program');
  assert.equal(r.number, 499);
  assert.equal(r.channel, ch);
  assert.deepEqual(r.data, b);
  assert.equal(XD.parseSysex(cur).kind, 'current');
  assert.throws(() => XD.dumpProgram(ch, 500, b));
  assert.throws(() => XD.dumpCurrent(ch, new Uint8Array(1024)), /minilogue xd/);
});

test('status, search and inquiry replies', () => {
  assert.deepEqual(XD.parseSysex([0xf0, 0x42, 0x32, 0x00, 0x01, 0x51, 0x23, 0xf7]).ok, true);
  const nak = XD.parseSysex([0xf0, 0x42, 0x32, 0x00, 0x01, 0x51, 0x24, 0xf7]);
  assert.equal(nak.kind, 'status');
  assert.equal(nak.ok, false);
  const search = XD.parseSysex([0xf0, 0x42, 0x50, 0x01, 0x05, 0x11, 0x51, 0x01, 0x00, 0x00, 10, 0, 2, 0, 0xf7]);
  assert.equal(search.kind, 'search');
  assert.equal(search.channel, 5);
  assert.equal(search.isXD, true);
  assert.equal(search.version, '2.10');
  const inq = XD.parseSysex([0xf0, 0x7e, 0x05, 0x06, 0x02, 0x42, 0x51, 0x01, 0x00, 0x00, 10, 0, 2, 0, 0xf7]);
  assert.equal(inq.kind, 'inquiry');
  assert.equal(inq.isXD, true);
});

test('10-bit values are little-endian; SYNC/RING store 1 = ON', () => {
  const b = program({ cutoff: 1023, sync: 1 });
  assert.deepEqual([b[60], b[61]], [0xff, 0x03]);
  assert.equal(b[34], 1);
  assert.equal(XD.format('sync', b), 'ON');
  assert.deepEqual(XD.messages('sync', b, ch), [[s, 80, 127]]);
});

test('10-bit CC sends CC63 (low 3 bits) first', () => {
  const b = program({ cutoff: 1021 });
  assert.deepEqual(XD.messages('cutoff', b, ch), [[s, 63, 5], [s, 43, 127]]);
  assert.deepEqual(XD.messages('portamento', program({ portamento: 99 }), ch), [[s, 5, 99]]);
});

test('NRPN: 7-bit, 8-bit and 10-bit values, level and micro tuning offsets', () => {
  assert.deepEqual(XD.messages('level', program(), ch), [[s, 99, 0], [s, 98, 0x3f], [s, 6, 90]]);
  assert.deepEqual(XD.messages('micro', program({ micro: 129 }), ch), [[s, 99, 0], [s, 98, 0x30], [s, 6, 113]]);
  assert.deepEqual(XD.messages('joyUpRange', program({ joyUpRange: 199 }), ch), [[s, 99, 0], [s, 98, 0x23], [s, 63, 7], [s, 6, 24]]);
  assert.deepEqual(XD.messages('multiShapeVpm', program({ multiShapeVpm: 1023 }), ch), [[s, 99, 0], [s, 98, 0x15], [s, 63, 7], [s, 6, 127]]);
  assert.equal(XD.messages('octave', program(), ch), null);
});

test('MOD FX sub type uses CC96 only for the current type', () => {
  const b = program({ modType: 3, modPhaser: 5, modChorus: 2 });
  assert.deepEqual(XD.messages('modPhaser', b, ch), [[s, 96, 80]]);
  assert.equal(XD.messages('modChorus', b, ch), null);
});

test('every CC and NRPN value survives send -> receive', () => {
  const rx = XD.createReceiver();
  for (const p of XD.PARAMS) {
    if (p.sysex || (p.cc === undefined && p.nrpn === undefined)) continue;
    const values = p.values || [p.min, p.min + 1, Math.round((p.min + p.max) / 2), p.max - 1, Math.min(p.max, 1023)];
    for (const v of values) {
      const a = program({ multiType: p.multi ?? 1, modType: p.modType ?? 1 });
      XD.set(a, p, v);
      const b = program({ multiType: p.multi ?? 1, modType: p.modType ?? 1 });
      for (const [, cc, x] of XD.messages(p, a, ch)) rx(b, cc, x);
      assert.equal(XD.get(b, p), XD.get(a, p), `${p.id} = ${v}`);
    }
  }
});

test('received enum CCs use equal ranges; panel CC 103/54/104 follow the current engine', () => {
  const rx = XD.createReceiver();
  const b = program({ multiType: 0 });
  rx(b, 53, 100);
  assert.equal(b[38], 2);
  rx(b, 53, 63);
  assert.equal(b[38], 1);
  rx(b, 103, 127);
  assert.equal(XD.get(b, 'multiSelVpm'), 15);
  assert.equal(XD.get(b, 'multiSelNoise'), 0);
  rx(b, 63, 3); rx(b, 54, 100);
  assert.equal(XD.get(b, 'multiShapeVpm'), 803);
  rx(b, 99, 0); rx(b, 98, 1); rx(b, 6, 0x41);
  assert.equal(b[4], 0x41);
});

test('names keep the instrument character set', () => {
  const b = program();
  XD.setName(b, 'Söft <Pad> #1 too long');
  assert.equal(XD.getName(b), 'Sft Pad #1 t');
  assert.equal(XD.nameMessages(b, ch).length, 36);
});

test('old SEQD header is normalized the way the instrument stores it', () => {
  const b = program();
  b.set([0x53, 0x45, 0x51, 0x44], 160);
  assert.equal(XD.programError(b), '');
  const n = XD.normalize(b);
  assert.deepEqual([...n.subarray(160, 164)], [0x53, 0x51, 0xff, 0xff]);
  assert.deepEqual([...b.subarray(160, 164)], [0x53, 0x45, 0x51, 0x44]);
});

test('diff, describeOffsets and morph', () => {
  const a = program({ cutoff: 0, vco1Wave: 0, octave: 0 }, 'A');
  const b = program({ cutoff: 1000, vco1Wave: 2, octave: 4 }, 'B');
  b[500] = 9;
  assert.deepEqual(XD.diff(a, b), ['name', 'octave', 'vco1Wave', 'cutoff', 'other']);
  assert.deepEqual(XD.describeOffsets([60, 61, 5, 500]), ['cutoff', 'name', 'sequence']);
  const m = XD.morph(a, b, 0.5);
  assert.equal(XD.get(m, 'cutoff'), 500);
  assert.equal(XD.get(m, 'vco1Wave'), 2);
  assert.equal(XD.get(m, 'octave'), 0);
  assert.equal(XD.getName(m), 'A');
  assert.deepEqual(XD.morph(a, b, 0), a);
});

test('.syx write/read keeps numbers and data', () => {
  const list = [{ data: program({}, 'One'), number: 7 }, { data: program({}, 'Two'), number: null }];
  const back = XD.readSyx(XD.writeSyx(list, ch));
  assert.deepEqual(back.map((p) => [p.name, p.number]), [['One', 7], ['Two', null]]);
  assert.throws(() => XD.readSyx(Uint8Array.from([0xf0, 0x7e, 0xf7])));
});

test('.mnlgxdprog / .mnlgxdlib round trip and keep favorites and tunings', async () => {
  const one = await XD.writeProgramFile(program({}, 'Solo'), { programmer: 'me', comment: 'a<b&c' });
  const r1 = await XD.readAny('x.mnlgxdprog', one);
  assert.equal(r1.programs[0].name, 'Solo');
  assert.equal(r1.programs[0].comment, 'a<b&c');
  assert.equal(r1.kind, 'prog');

  const programs = [program({}, 'P0'), program({}, 'P1')].map((data) => ({ data }));
  const original = new Map(await XD.unzip(await XD.writeLibraryFile(programs)));
  const fav = Uint8Array.from([1, 2, 3]);
  original.set('FavoriteData.fav_data', fav);
  const xml = new TextDecoder().decode(original.get('FileInformation.xml'))
    .replace('NumFavoriteData="0"', 'NumFavoriteData="1"')
    .replace('    <ProgramData>', '    <FavoriteData>\r\n      <File>FavoriteData.fav_data</File>\r\n    </FavoriteData>\r\n    <ProgramData>');
  original.set('FileInformation.xml', new TextEncoder().encode(xml));
  programs[1].data = program({}, 'Changed');
  const lib = await XD.readAny('x.mnlgxdlib', await XD.writeLibraryFile(programs, original));
  assert.deepEqual(lib.programs.map((p) => p.name), ['P0', 'Changed']);
  assert.deepEqual(lib.files.get('FavoriteData.fav_data'), fav);
  const info = new TextDecoder().decode(lib.files.get('FileInformation.xml'));
  assert.match(info, /NumFavoriteData="1"/);
  assert.match(info, /<File>FavoriteData.fav_data<\/File>/);
  assert.ok(!/[^\r]\n/.test(info), 'CRLF line ends');
});

test('display helpers follow the MIDI Implementation notes', () => {
  assert.equal(XD.pitchCents(512), 0);
  assert.equal(XD.pitchCents(0), -1200);
  assert.equal(XD.pitchCents(1023), 1200);
  assert.equal(XD.pitchCents(668), 256);
  assert.equal(XD.centsToPitch(0), 512);
  assert.equal(Math.round(XD.egIntPercent(1013)), 100);
  assert.equal(XD.format('level', program()), '0.0dB');
  assert.equal(XD.format('vmType', program({ vmType: 0 })), 'ARP LATCH');
  assert.equal(XD.format('vmDepth', program({ vmType: 2, vmDepth: 250 })), 'Maj');
});

const factory = process.env.XD_FACTORY_DIR;
test('KORG factory programs: codec round trips and parameter ranges', { skip: !factory && 'XD_FACTORY_DIR not set' }, () => {
  const files = fs.readdirSync(factory).filter((f) => /Prog_\d+\.prog_bin$/.test(f));
  assert.ok(files.length > 0);
  const rx = XD.createReceiver();
  for (const f of files) {
    const p = new Uint8Array(fs.readFileSync(path.join(factory, f)));
    assert.equal(XD.programError(p), '', f);
    assert.deepEqual(XD.parseSysex(XD.dumpProgram(0, 123, p)).data, p, f);
    const same = Uint8Array.from(p);
    for (const q of XD.PARAMS) {
      const v = XD.get(p, q);
      assert.ok(q.values ? q.values.includes(v) || (q.extra && q.extra[v]) : v >= q.min && v <= q.max, `${f} ${q.id}=${v}`);
      XD.set(same, q, v);
      const msgs = XD.messages(q, p, 0);
      if (msgs) {
        const c = Uint8Array.from(p);
        XD.set(c, q, q.values ? q.values[0] === v ? q.values[1] : q.values[0] : v === q.min ? q.max : q.min);
        for (const [, cc, x] of msgs) rx(c, cc, x);
        assert.equal(XD.get(c, q), Math.min(v, 1023), `${f} ${q.id} via MIDI`);
      }
    }
    assert.deepEqual(same, p, f);
  }
});
