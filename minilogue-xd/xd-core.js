// KORG minilogue xd: program format, SysEx, CC/NRPN and library files. No DOM; also loaded by Node tests.
// Source: KORG "minilogue xd MIDI Implementation" Revision 1.01 (2020.2.10). Ambiguities in that document
// were checked against KORG's own factory program data (see README.md).
(function (root) {
'use strict';

const PROGRAM_SIZE = 1024;
const PROGRAM_COUNT = 500;
const PACKED_SIZE = 1171; // 1024 bytes -> 146 sets of 7 + 2, each set prefixed by one MSB byte
const HEADER = [0xf0, 0x42, 0x30, 0x00, 0x01, 0x51];
const FUNC = {
  CURRENT_REQ: 0x10, PROGRAM_REQ: 0x1c, GLOBAL_REQ: 0x0e,
  CURRENT: 0x40, PROGRAM: 0x4c, GLOBAL: 0x51,
  ACK: 0x23,
};
const STATUS = {
  0x23: 'DATA LOAD COMPLETED', 0x24: 'DATA LOAD ERROR', 0x26: 'DATA FORMAT ERROR', 0x27: 'USER DATA SIZE ERROR',
  0x28: 'USER DATA CRC ERROR', 0x29: 'USER TARGET ERROR', 0x2a: 'USER API ERROR', 0x2b: 'USER LOAD SIZE ERROR',
  0x2c: 'USER MODULE ERROR', 0x2d: 'USER SLOT ERROR', 0x2e: 'USER FORMAT ERROR', 0x2f: 'USER INTERNAL ERROR',
};

// ---------- 7-bit conversion (NOTE 1) ----------
function pack7(data) {
  const out = [];
  for (let i = 0; i < data.length; i += 7) {
    const n = Math.min(7, data.length - i);
    let msb = 0;
    for (let k = 0; k < n; k++) msb |= ((data[i + k] >> 7) & 1) << k;
    out.push(msb);
    for (let k = 0; k < n; k++) out.push(data[i + k] & 0x7f);
  }
  return Uint8Array.from(out);
}
function unpack7(data) {
  const out = [];
  for (let i = 0; i < data.length; i += 8) {
    const msb = data[i], n = Math.min(7, data.length - i - 1);
    for (let k = 0; k < n; k++) out.push((data[i + 1 + k] & 0x7f) | (((msb >> k) & 1) << 7));
  }
  return Uint8Array.from(out);
}

// ---------- SysEx ----------
const head = (ch) => [0xf0, 0x42, 0x30 | (ch & 15), 0x00, 0x01, 0x51];
const split9 = (n) => [n & 0x7f, (n >> 7) & 0x7f]; // program number 0..499: 7 low bits + 2 high bits
const request = {
  current: (ch) => [...head(ch), FUNC.CURRENT_REQ, 0xf7],
  program: (ch, n) => [...head(ch), FUNC.PROGRAM_REQ, ...split9(n), 0xf7],
  global: (ch) => [...head(ch), FUNC.GLOBAL_REQ, 0xf7],
  search: (echo = 0x11) => [0xf0, 0x42, 0x50, 0x00, echo & 0x7f, 0xf7],
  inquiry: () => [0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7],
};
function dumpCurrent(ch, prog) {
  return [...head(ch), FUNC.CURRENT, ...pack7(checkProgram(prog)), 0xf7];
}
function dumpProgram(ch, n, prog) {
  if (!(n >= 0 && n < PROGRAM_COUNT)) throw new Error('番号は 1〜500 です');
  return [...head(ch), FUNC.PROGRAM, ...split9(n), ...pack7(checkProgram(prog)), 0xf7];
}

function ver(bytes) { return `${bytes[3] * 128 + bytes[2]}.${String(bytes[1] * 128 + bytes[0]).padStart(2, '0')}`; }
function parseSysex(msg) {
  const m = msg instanceof Uint8Array ? msg : Uint8Array.from(msg);
  if (m[0] !== 0xf0 || m[m.length - 1] !== 0xf7) return { kind: 'invalid' };
  if (m[1] === 0x7e && m[3] === 0x06 && m[4] === 0x02 && m[5] === 0x42) {
    const family = m[6] | (m[7] << 7);
    return { kind: 'inquiry', channel: m[2] & 15, family, isXD: family === 0xd1, version: ver(m.subarray(10, 14)) };
  }
  if (m[1] !== 0x42) return { kind: 'other' };
  if (m[2] === 0x50 && m[3] === 0x01) {
    const family = m[6] | (m[7] << 7);
    return { kind: 'search', channel: m[4] & 15, echo: m[5], family, isXD: m[6] === 0x51 && m[7] === 0x01, version: ver(m.subarray(10, 14)) };
  }
  if ((m[2] & 0xf0) !== 0x30 || m[3] !== 0x00 || m[4] !== 0x01 || m[5] !== 0x51) return { kind: 'other' };
  const channel = m[2] & 15, fn = m[6];
  if (fn >= 0x20 && fn <= 0x2f) return { kind: 'status', channel, code: fn, ok: fn === FUNC.ACK, text: STATUS[fn] || 'STATUS ' + fn.toString(16) };
  if (fn === FUNC.CURRENT) return { kind: 'current', channel, data: unpackProgram(m.subarray(7, m.length - 1)) };
  if (fn === FUNC.PROGRAM) return { kind: 'program', channel, number: m[7] | (m[8] << 7), data: unpackProgram(m.subarray(9, m.length - 1)) };
  if (fn === FUNC.GLOBAL) return { kind: 'global', channel, global: decodeGlobal(unpack7(m.subarray(7, m.length - 1))) };
  return { kind: 'xd', channel, fn };
}
function unpackProgram(packed) {
  const data = unpack7(packed);
  if (data.length < PROGRAM_SIZE) throw new Error(`音色データが短すぎます（${data.length} バイト）`);
  return checkProgram(data.slice(0, PROGRAM_SIZE));
}
function splitSysex(bytes) {
  const out = [];
  let start = -1;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0xf0) start = i;
    else if (bytes[i] === 0xf7 && start >= 0) { out.push(bytes.subarray(start, i + 1)); start = -1; }
  }
  return out;
}

// TABLE 1 (read only; this editor never writes global settings)
function decodeGlobal(g) {
  if (g.length < 24 || String.fromCharCode(...g.subarray(0, 4)) !== 'GLOB') return null;
  return {
    channel: g[16] & 15, midiRoute: g[15], local: g[8],
    rxProgChange: g[19], rxCC: g[20], rxPitchBend: g[21], txProgChange: g[22], txCC: g[23], txPitchBend: g[24],
  };
}

// ---------- program bytes ----------
const text = (b, a, z) => String.fromCharCode(...b.subarray(a, z));
function programError(b) {
  if (!b || b.length !== PROGRAM_SIZE) return '1024 バイトではありません';
  if (text(b, 0, 4) !== 'PROG') return "先頭が 'PROG' ではありません";
  if (text(b, 156, 160) !== 'PRED') return "'PRED' が見つかりません";
  if (text(b, 160, 162) !== 'SQ' && text(b, 160, 164) !== 'SEQD') return "シーケンス見出しがありません";
  return '';
}
function checkProgram(b) {
  const bytes = b instanceof Uint8Array ? b : Uint8Array.from(b);
  const err = programError(bytes);
  if (err) throw new Error('minilogue xd の音色ではありません：' + err);
  return bytes;
}
// Data saved by firmware 1.x has a 'SEQD' header; the instrument rewrites it to 'SQ' + active steps (all on).
function normalize(b) {
  const out = Uint8Array.from(b);
  if (text(out, 160, 164) === 'SEQD') out.set([0x53, 0x51, 0xff, 0xff], 160);
  return out;
}
const NAME_OK = /[ !#$%&'()*,\-./0-9:?A-Za-z]/;
function getName(b) {
  let s = '';
  for (let i = 4; i < 16 && b[i]; i++) s += String.fromCharCode(b[i]);
  return s.replace(/\s+$/, '');
}
function cleanName(s) {
  return [...String(s)].filter((c) => NAME_OK.test(c)).join('').slice(0, 12);
}
function setName(b, s) {
  const name = cleanName(s);
  for (let i = 0; i < 12; i++) b[4 + i] = i < name.length ? name.charCodeAt(i) : 0;
  return b;
}

// Values the official "Init Program" uses (numbers only), with the current-firmware 'SQ' header.
function initProgram(name = 'Init Program') {
  const b = new Uint8Array(PROGRAM_SIZE);
  b.set([0x50, 0x52, 0x4f, 0x47], 0);
  setName(b, name);
  const u8 = { 16: 2, 21: 4, 22: 2, 23: 1, 28: 2, 29: 1, 81: 1, 82: 1, 87: 2, 89: 1, 111: 2, 112: 2, 113: 22, 114: 120,
    115: 12, 116: 10, 118: 4, 119: 200, 120: 12, 123: 12, 124: 50, 125: 1, 126: 1, 130: 1, 132: 1, 133: 1, 135: 102,
    136: 100, 137: 100, 138: 100, 139: 100, 140: 100, 141: 100, 150: 13 };
  for (const [o, v] of Object.entries(u8)) b[o] = v;
  const u10 = { 19: 1, 24: 512, 30: 512, 54: 1023, 60: 1023, 68: 512, 70: 1023, 72: 30, 76: 512, 78: 512, 83: 680, 85: 512,
    95: 511, 97: 511, 101: 511, 103: 511, 107: 511, 109: 511, 151: 512, 153: 512 };
  for (const [o, v] of Object.entries(u10)) { b[+o] = v & 255; b[+o + 1] = v >> 8; }
  b.set([0x50, 0x52, 0x45, 0x44, 0x53, 0x51, 0xff, 0xff, 0xb0, 0x04, 16, 0, 75, 54], 156);
  return b;
}

// ---------- parameter table (TABLE 2 + CC/NRPN) ----------
const RAMP = (n) => Array.from({ length: n }, (_, i) => Math.round(i * 127 / (n - 1)));
const CC3 = [0, 64, 127], CC4 = [0, 42, 84, 127], CC2 = [0, 127];
const CC8 = [0, 16, 32, 48, 64, 80, 96, 127];
const CC16 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96, 104, 112, 127];
const CC_DELAY = [0, 7, 13, 20, 26, 32, 39, 45, 52, 58, 64, 71, 77, 84, 90, 96, 103, 109, 116, 127];
const CC_REVERB = [0, 8, 15, 22, 29, 36, 43, 50, 57, 64, 72, 79, 86, 93, 100, 107, 117, 127];
const USERS = (n) => Array.from({ length: n }, (_, i) => 'USER' + (i + 1));
const WAVES = ['SQR', 'TRI', 'SAW'];
const OCT = ["16'", "8'", "4'", "2'"];
const VPM = ['SIN1', 'SIN2', 'SIN3', 'SIN4', 'SAW1', 'SAW2', 'SQU1', 'SQU2', 'FAT1', 'FAT2', 'AIR1', 'AIR2', 'DECAY1', 'DECAY2', 'CREEP', 'THROAT'];
const ASSIGN = ['GATE TIME', 'PORTAMENTO', 'V.M DEPTH', 'VCO1 PITCH', 'VCO1 SHAPE', 'VCO2 PITCH', 'VCO2 SHAPE', 'CROSS MOD',
  'MULTI SHAPE', 'VCO1 LEVEL', 'VCO2 LEVEL', 'MULTI LEVEL', 'CUTOFF', 'RESONANCE', 'A.EG ATTACK', 'A.EG DECAY',
  'A.EG SUSTAIN', 'A.EG RELEASE', 'EG ATTACK', 'EG DECAY', 'EG INT', 'LFO RATE', 'LFO INT', 'MOD FX SPEED',
  'MOD FX DEPTH', 'REVERB TIME', 'REVERB DEPTH', 'DELAY TIME', 'DELAY DEPTH'];
const DELAYS = ['STEREO', 'MONO', 'PING PONG', 'HIPASS', 'TAPE', 'ONE TAP', 'STEREO BPM', 'MONO BPM', 'PING BPM', 'HIPASS BPM', 'TAPE BPM', 'DOUBLING', ...USERS(8)];
const REVERBS = ['HALL', 'SMOOTH', 'ARENA', 'PLATE', 'ROOM', 'EARLY REF', 'SPACE', 'RISER', 'SUBMARINE', 'HORROR', ...USERS(8)];
const MICRO = ['Equal Temp', 'Pure Major', 'Pure Minor', 'Pythagorean', 'Werckmeister', 'Kirnburger', 'Slendro', 'Pelog',
  'Ionian', 'Dorian', 'Aeolian', 'Major Penta', 'Minor Penta', 'Reverse', 'AFX001', 'AFX002', 'AFX003', 'AFX004', 'AFX005',
  'AFX006', 'DC001', 'DC002', 'DC003', ...['SCALE', 'OCTAVE'].flatMap((k) => [1, 2, 3, 4, 5, 6].map((i) => `USER ${k} ${i}`))];
const MICRO_VALUES = [...Array(23).keys(), ...Array.from({ length: 12 }, (_, i) => 128 + i)];

// P5: VCO pitch knob value -> cents (piecewise linear)
const PITCH_PTS = [[0, -1200], [4, -1200], [356, -256], [476, -16], [492, 0], [532, 0], [548, 16], [668, 256], [1020, 1200], [1023, 1200]];
function pitchCents(v) {
  for (let i = 1; i < PITCH_PTS.length; i++) {
    const [x1, y1] = PITCH_PTS[i - 1], [x2, y2] = PITCH_PTS[i];
    if (v <= x2) return Math.round(y1 + (y2 - y1) * (v - x1) / (x2 - x1 || 1));
  }
  return 1200;
}
function centsToPitch(c) {
  let best = 512, err = Infinity;
  for (let v = 0; v < 1024; v++) { const e = Math.abs(pitchCents(v) - c); if (e < err || (e === err && Math.abs(v - 512) < Math.abs(best - 512))) { best = v; err = e; } }
  return best;
}
// P10: EG INT -> percent
function egIntPercent(v) {
  if (v < 11) return -100;
  if (v < 492) return -((492 - v) ** 2 * 4641 * 100) / 0x40000000;
  if (v <= 532) return 0;
  if (v <= 1013) return ((v - 532) ** 2 * 4641 * 100) / 0x40000000;
  return 100;
}
const LFO_BPM = ['4', '2', '1', '3/4', '1/2', '3/8', '1/3', '1/4', '3/16', '1/6', '1/8', '1/12', '1/16', '1/24', '1/32', '1/36'];
const CHORDS = [[73, '5th'], [146, 'sus2'], [219, 'm'], [292, 'Maj'], [365, 'sus4'], [438, 'm7'], [511, '7'], [585, '7sus4'],
  [658, 'Maj7'], [731, 'aug'], [804, 'dim'], [877, 'm7b5'], [950, 'mMaj7'], [1023, 'Maj7b5']];
const ARPS = [[78, 'MANUAL 1'], [156, 'MANUAL 2'], [234, 'RISE 1'], [312, 'RISE 2'], [390, 'FALL 1'], [468, 'FALL 2'],
  [546, 'RISE FALL 1'], [624, 'RISE FALL 2'], [702, 'POLY 1'], [780, 'POLY 2'], [858, 'RANDOM 1'], [936, 'RANDOM 2'], [1023, 'RANDOM 3']];
const pick = (list, v) => (list.find(([max]) => v <= max) || list[list.length - 1])[1];
const signed = (v) => (v > 0 ? '+' : '') + v;
const pct = (v, max = 1023) => (v * 100 / max).toFixed(1) + '%';

const P = [];
const BY = {};
function def(id, label, group, off, o = {}) {
  const p = { id, label, group, off, type: o.type || (o.opts ? 'u8' : 'u10'), ...o };
  if (p.opts && !p.values) p.values = p.opts.map((_, i) => i + (p.base || 0));
  if (p.type === 'u10') { p.min = p.min ?? 0; p.max = p.max ?? 1023; }
  if (p.type === 'u8' && p.opts) { p.min = Math.min(...p.values); p.max = Math.max(...p.values); }
  if (p.cc !== undefined && p.type === 'u10' && p.cc10 === undefined) p.cc10 = true;
  P.push(p); BY[id] = p;
  return p;
}
const T = {
  a: (w) => `鍵盤を押してから${w}が最大になるまでの時間`, d: (w) => `最大からサステインまで${w}が下がる時間`,
};
// ---- panel
def('octave', 'OCTAVE', 'voice', 16, { opts: ['-2', '-1', '0', '+1', '+2'], sysex: true, tip: '鍵盤のオクターブ（CCなし・SysExで送る）' });
def('portamento', 'PORTAMENTO', 'voice', 17, { type: 'u8', min: 0, max: 127, cc: 5, cc10: false, fmt: (v) => (v ? String(v) : 'OFF'), tip: '音から音へ滑らかに移る時間' });
def('vmType', 'VOICE MODE', 'voice', 21, { opts: ['ARP', 'CHORD', 'UNISON', 'POLY'], values: [1, 2, 3, 4], nrpn: 0x10, extra: { 0: 'ARP LATCH' }, tip: 'ボイスの使い方（ポリ・ユニゾン・コード・アルペジオ）' });
def('vmDepth', 'DEPTH', 'voice', 19, { cc: 27, fmt: (v, b) => voiceDepth(v, b ? b[21] : 4), tip: 'ボイスモードごとの効き（DUO・デチューン・コード・アルペジオの種類）' });
for (const n of [1, 2]) {
  const o = n === 1 ? 0 : 6;
  def(`vco${n}Wave`, 'WAVE', `vco${n}`, 22 + o, { opts: WAVES, cc: 49 + n, ccVals: CC3, icons: ['sqr', 'tri', 'saw'], tip: 'VCO の波形（矩形・三角・ノコギリ）' });
  def(`vco${n}Oct`, 'OCTAVE', `vco${n}`, 23 + o, { opts: OCT, cc: 47 + n, ccVals: CC4, tip: 'VCO のオクターブ' });
  def(`vco${n}Pitch`, 'PITCH', `vco${n}`, 24 + o, { cc: 33 + n, center: 512, fmt: (v) => signed(pitchCents(v)) + '¢', tip: 'VCO の音程（±1200 セント）' });
  def(`vco${n}Shape`, 'SHAPE', `vco${n}`, 26 + o, { cc: 35 + n, fmt: (v) => pct(v), tip: '波形の形・複雑さ（矩形はパルス幅）' });
}
def('sync', 'SYNC', 'vco2', 34, { opts: ['OFF', 'ON'], cc: 80, ccVals: CC2, tip: 'VCO2 の位相を VCO1 にそろえ、硬い倍音を作る' });
def('ring', 'RING', 'vco2', 35, { opts: ['OFF', 'ON'], cc: 81, ccVals: CC2, tip: 'VCO1 で VCO2 をリング変調し、金属的な音にする' });
def('crossMod', 'CROSS MOD', 'vco2', 36, { cc: 41, fmt: (v) => pct(v), tip: 'VCO1 で VCO2 の音程を揺らす深さ' });
def('multiType', 'TYPE', 'multi', 38, { opts: ['NOISE', 'VPM', 'USR'], cc: 53, ccVals: CC3, tip: 'マルチエンジンの種類（ノイズ・VPM・ユーザー）' });
// Sent per engine by NRPN (exact even when another engine is selected); the panel's own CC 103/54/104 are received.
def('multiSelNoise', 'SELECT', 'multi', 39, { opts: ['HIGH', 'LOW', 'PEAK', 'DECIM'], nrpn: 0x11, multi: 0, rxcc: 103, rxVals: CC4, tip: 'ノイズの種類' });
def('multiSelVpm', 'SELECT', 'multi', 40, { opts: VPM, nrpn: 0x12, multi: 1, rxcc: 103, rxVals: CC16, tip: 'VPM オシレーターの種類' });
def('multiSelUser', 'SELECT', 'multi', 41, { opts: USERS(16), nrpn: 0x13, multi: 2, rxcc: 103, rxVals: CC16, tip: 'ユーザーオシレーターの番号' });
def('multiShapeNoise', 'SHAPE', 'multi', 42, { nrpn: 0x14, nrpnBits: 10, multi: 0, rxcc: 54, fmt: (v) => pct(v), tip: 'ノイズの音色（フィルター周波数など）' });
def('multiShapeVpm', 'SHAPE', 'multi', 44, { nrpn: 0x15, nrpnBits: 10, multi: 1, rxcc: 54, fmt: (v) => pct(v), tip: 'VPM の変調の深さ' });
def('multiShapeUser', 'SHAPE', 'multi', 46, { nrpn: 0x16, nrpnBits: 10, multi: 2, rxcc: 54, fmt: (v) => pct(v), tip: 'ユーザーオシレーターの SHAPE' });
def('multiShiftNoise', 'SHIFT', 'multi', 48, { nrpn: 0x17, nrpnBits: 10, multi: 0, rxcc: 104, fmt: (v) => pct(v), tip: 'SHIFT+SHAPE（ノイズ：キートラック）' });
def('multiShiftVpm', 'SHIFT', 'multi', 50, { nrpn: 0x18, nrpnBits: 10, multi: 1, rxcc: 104, fmt: (v) => pct(v), tip: 'SHIFT+SHAPE（VPM：比率のずれ）' });
def('multiShiftUser', 'SHIFT', 'multi', 52, { nrpn: 0x19, nrpnBits: 10, multi: 2, rxcc: 104, fmt: (v) => pct(v), tip: 'SHIFT+SHAPE（ユーザーオシレーター）' });
def('vco1Level', 'VCO 1', 'mixer', 54, { cc: 39, fmt: (v) => pct(v), tip: 'VCO1 の音量' });
def('vco2Level', 'VCO 2', 'mixer', 56, { cc: 40, fmt: (v) => pct(v), tip: 'VCO2 の音量' });
def('multiLevel', 'MULTI', 'mixer', 58, { cc: 33, fmt: (v) => pct(v), tip: 'マルチエンジンの音量' });
def('cutoff', 'CUTOFF', 'filter', 60, { cc: 43, fmt: (v) => pct(v), tip: 'ローパスフィルターの開き具合。右ほど明るい' });
def('resonance', 'RESONANCE', 'filter', 62, { cc: 44, fmt: (v) => pct(v), tip: 'カットオフ付近を強調してクセを付ける' });
def('drive', 'DRIVE', 'filter', 64, { opts: ['0%', '50%', '100%'], cc: 84, ccVals: CC3, tip: 'フィルターの歪み（3段階）' });
def('keytrack', 'KEY TRACK', 'filter', 65, { opts: ['0%', '50%', '100%'], cc: 83, ccVals: CC3, tip: '高い鍵盤ほどカットオフを上げる量' });
def('ampA', 'ATTACK', 'ampeg', 66, { cc: 16, tip: T.a('音量') });
def('ampD', 'DECAY', 'ampeg', 68, { cc: 17, tip: T.d('音量') });
def('ampS', 'SUSTAIN', 'ampeg', 70, { cc: 18, fmt: (v) => pct(v), tip: '鍵盤を押している間の音量' });
def('ampR', 'RELEASE', 'ampeg', 72, { cc: 19, tip: '鍵盤を離してから音が消えるまでの時間' });
def('egA', 'ATTACK', 'eg', 74, { cc: 20, tip: T.a('EG') });
def('egD', 'DECAY', 'eg', 76, { cc: 21, tip: 'EG が最大から戻るまでの時間' });
def('egInt', 'EG INT', 'eg', 78, { cc: 22, center: 512, fmt: (v) => signed(Math.round(egIntPercent(v))) + '%', tip: 'EG のかかる深さ。左はマイナス方向' });
def('egTarget', 'TARGET', 'eg', 80, { opts: ['CUTOFF', 'PITCH 2', 'PITCH'], cc: 23, ccVals: CC3, tip: 'EG をかける先' });
def('lfoWave', 'WAVE', 'lfo', 81, { opts: WAVES, cc: 57, ccVals: CC3, icons: ['sqr', 'tri', 'saw'], tip: 'LFO の波形' });
def('lfoMode', 'MODE', 'lfo', 82, { opts: ['1-SHOT', 'NORMAL', 'BPM'], cc: 58, ccVals: CC3, tip: 'LFO の動き（1回・通常・テンポ同期）' });
def('lfoRate', 'RATE', 'lfo', 83, { cc: 24, fmt: (v, b) => (b && b[82] === 2 ? LFO_BPM[v >> 6] : String(v)), tip: 'LFO の速さ' });
def('lfoInt', 'INT', 'lfo', 85, { cc: 26, center: 512, fmt: (v) => signed(v - 512), tip: 'LFO の深さ。左は波形を反転' });
def('lfoTarget', 'TARGET', 'lfo', 87, { opts: ['CUTOFF', 'SHAPE', 'PITCH'], cc: 56, ccVals: CC3, tip: 'LFO をかける先' });
def('modOn', 'ON', 'fxmod', 88, { opts: ['OFF', 'ON'], cc: 92, ccVals: CC2, tip: 'モジュレーション効果のオン・オフ' });
def('modType', 'TYPE', 'fxmod', 89, { opts: ['CHORUS', 'ENSEMBLE', 'PHASER', 'FLANGER', 'USER'], values: [1, 2, 3, 4, 5], cc: 88, ccVals: [0, 38, 64, 84, 127], tip: 'モジュレーション効果の種類' });
const MODSUB = [
  ['modChorus', 90, ['STEREO', 'LIGHT', 'DEEP', 'TRIPHASE', 'HARMONIC', 'MONO', 'FEEDBACK', 'VIBRATO'], CC8],
  ['modEnsemble', 91, ['STEREO', 'LIGHT', 'MONO'], CC3],
  ['modPhaser', 92, ['STEREO', 'FAST', 'ORANGE', 'SMALL', 'SMALL RESO', 'BLACK', 'FORMANT', 'TWINKLE'], CC8],
  ['modFlanger', 93, ['STEREO', 'LIGHT', 'MONO', 'HIGH SWEEP', 'MID SWEEP', 'PAN SWEEP', 'MONO SWEEP', 'TRIPHASE'], CC8],
  ['modUser', 94, USERS(16), CC16],
];
MODSUB.forEach(([id, off, opts, ccVals], i) => def(id, 'SUB', 'fxmod', off, { opts, cc: 96, ccVals, modType: i + 1, tip: '効果の細かい種類' }));
def('modTime', 'TIME', 'fxmod', 95, { cc: 28, fmt: (v) => pct(v), tip: 'モジュレーションの速さ' });
def('modDepth', 'DEPTH', 'fxmod', 97, { cc: 29, fmt: (v) => pct(v), tip: 'モジュレーションの深さ' });
def('delOn', 'ON', 'fxdel', 99, { opts: ['OFF', 'ON'], cc: 93, ccVals: CC2, tip: 'ディレイのオン・オフ' });
def('delSub', 'TYPE', 'fxdel', 100, { opts: DELAYS, cc: 89, ccVals: CC_DELAY, tip: 'ディレイの種類' });
def('delTime', 'TIME', 'fxdel', 101, { cc: 105, fmt: (v) => pct(v), tip: 'ディレイの時間' });
def('delDepth', 'DEPTH', 'fxdel', 103, { cc: 106, fmt: (v) => pct(v), tip: 'ディレイの深さ' });
def('delMix', 'DRY/WET', 'fxdel', 151, { cc: 107, max: 1024, center: 512, fmt: mix, tip: 'ディレイの原音と効果音のバランス（中央で半々）' });
def('revOn', 'ON', 'fxrev', 105, { opts: ['OFF', 'ON'], cc: 94, ccVals: CC2, tip: 'リバーブのオン・オフ' });
def('revSub', 'TYPE', 'fxrev', 106, { opts: REVERBS, cc: 90, ccVals: CC_REVERB, tip: 'リバーブの種類' });
def('revTime', 'TIME', 'fxrev', 107, { cc: 108, fmt: (v) => pct(v), tip: 'リバーブの長さ' });
def('revDepth', 'DEPTH', 'fxrev', 109, { cc: 109, fmt: (v) => pct(v), tip: 'リバーブの深さ' });
def('revMix', 'DRY/WET', 'fxrev', 153, { cc: 110, max: 1024, center: 512, fmt: mix, tip: 'リバーブの原音と効果音のバランス（中央で半々）' });
// ---- program edit (folded "⋯" area)
const range200 = { type: 'u8', min: 0, max: 200, nrpnBits: 8, center: 100, fmt: (v) => signed(v - 100) + '%' };
def('level', 'LEVEL', 'program', 135, { type: 'u8', min: 12, max: 132, center: 102, nrpn: 0x3f, toNrpn: (v) => v - 12, fromNrpn: (v) => v + 12, fmt: (v) => signed(((v - 102) / 5).toFixed(1)) + 'dB', tip: '音色ごとの音量' });
def('transpose', 'TRANSPOSE', 'program', 150, { type: 'u8', min: 1, max: 25, center: 13, nrpn: 0x50, fmt: (v) => signed(v - 13), tip: '音色ごとの移調（半音）' });
def('tuning', 'TUNING', 'program', 124, { type: 'u8', min: 0, max: 100, center: 50, nrpn: 0x32, fmt: (v) => signed(v - 50) + '¢', tip: '音色ごとの微調整（セント）' });
def('micro', 'MICRO TUNING', 'program', 122, { opts: MICRO, values: MICRO_VALUES, nrpn: 0x30, toNrpn: (v) => (v >= 128 ? v - 16 : v), fromNrpn: (v) => (v >= 112 ? v + 16 : v), tip: '音律' });
def('scaleKey', 'SCALE KEY', 'program', 123, { type: 'u8', min: 0, max: 24, center: 12, nrpn: 0x31, fmt: (v) => signed(v - 12), tip: '音律の基準音' });
def('keyTrig', 'KEY TRIG', 'program', 18, { opts: ['OFF', 'ON'], sysex: true, tip: 'キー・トリガー（CCなし・SysExで送る）' });
def('atAssign', 'AFTERTOUCH', 'program', 155, { opts: ASSIGN, sysex: true, tip: 'MIDI アフタータッチの割り当て（CCなし・SysExで送る）' });
def('bendUp', 'BEND +', 'control', 111, { type: 'u8', min: 0, max: 12, nrpn: 0x20, fmt: (v) => (v ? '+' + v : 'OFF'), tip: 'ピッチベンド上の幅（半音）' });
def('bendDown', 'BEND −', 'control', 112, { type: 'u8', min: 0, max: 12, nrpn: 0x21, fmt: (v) => (v ? '−' + v : 'OFF'), tip: 'ピッチベンド下の幅（半音）' });
def('joyUpAssign', 'JOY + →', 'control', 113, { opts: ASSIGN, nrpn: 0x22, tip: 'ジョイスティック上の割り当て' });
def('joyUpRange', 'JOY + %', 'control', 114, { ...range200, nrpn: 0x23, tip: 'ジョイスティック上の幅' });
def('joyDownAssign', 'JOY − →', 'control', 115, { opts: ASSIGN, nrpn: 0x24, tip: 'ジョイスティック下の割り当て' });
def('joyDownRange', 'JOY − %', 'control', 116, { ...range200, nrpn: 0x25, tip: 'ジョイスティック下の幅' });
def('cvMode', 'CV MODE', 'control', 117, { opts: ['MODULATION', 'CV/GATE +', 'CV/GATE −'], nrpn: 0x28, tip: 'CV IN の使い方' });
def('cv1Assign', 'CV1 →', 'control', 118, { opts: ASSIGN, nrpn: 0x29, tip: 'CV IN 1 の割り当て' });
def('cv1Range', 'CV1 %', 'control', 119, { ...range200, nrpn: 0x2a, tip: 'CV IN 1 の幅' });
def('cv2Assign', 'CV2 →', 'control', 120, { opts: ASSIGN, nrpn: 0x2b, tip: 'CV IN 2 の割り当て' });
def('cv2Range', 'CV2 %', 'control', 121, { ...range200, nrpn: 0x2c, tip: 'CV IN 2 の幅' });
def('cutoffVel', 'CUTOFF VEL', 'program', 128, { type: 'u8', min: 0, max: 127, nrpn: 0x38, tip: '強く弾くほどカットオフを上げる量' });
def('ampVel', 'AMP VEL', 'program', 129, { type: 'u8', min: 0, max: 127, nrpn: 0x39, tip: '強く弾くほど音量を上げる量' });
def('lfoKeySync', 'LFO KEY SYNC', 'program', 125, { opts: ['OFF', 'ON'], nrpn: 0x34, tip: '鍵盤を押すたびに LFO を最初から' });
def('lfoVoiceSync', 'LFO VOICE SYNC', 'program', 126, { opts: ['OFF', 'ON'], nrpn: 0x35, tip: '全ボイスの LFO をそろえる' });
def('lfoTargetOsc', 'LFO → OSC', 'program', 127, { opts: ['ALL', 'VCO1+2', 'VCO2', 'MULTI'], nrpn: 0x36, tip: 'LFO の SHAPE/PITCH をかけるオシレーター' });
def('multiOct', 'MULTI OCT', 'program', 130, { opts: OCT, nrpn: 0x3a, tip: 'マルチエンジンのオクターブ' });
def('multiRouting', 'MULTI ROUTE', 'program', 131, { opts: ['PRE VCF', 'POST VCF'], nrpn: 0x3b, tip: 'マルチエンジンをフィルターの前／後に通す' });
def('egLegato', 'EG LEGATO', 'program', 132, { opts: ['OFF', 'ON'], nrpn: 0x3c, tip: 'レガートで EG をかけ直さない' });
def('portaMode', 'PORTA MODE', 'program', 133, { opts: ['AUTO', 'ON'], nrpn: 0x3d, tip: 'ポルタメントをレガート時だけ／常に' });
def('portaBpm', 'PORTA BPM', 'program', 134, { opts: ['OFF', 'ON'], nrpn: 0x3e, tip: 'ポルタメント時間をテンポに合わせる' });
['FEEDBACK', 'NOISE DEPTH', 'SHAPE MOD', 'MOD ATTACK', 'MOD DECAY', 'MOD KEYTRK'].forEach((name, i) =>
  def('vpm' + (i + 1), 'VPM ' + name, 'vpm', 136 + i, { ...range200, nrpn: 0x40 + i, tip: 'VPM オシレーターの詳細設定' }));
for (let i = 0; i < 6; i++) {
  def('user' + (i + 1), 'USER ' + (i + 1), 'user', 142 + i, { type: 'u8', min: 0, max: 200, nrpn: 0x48 + i, nrpnBits: 8, fmt: (v, b) => userParam(v, b ? userType(b, i) : 0), tip: 'ユーザーオシレーターのパラメーター（種類はユニット次第）' });
}
def('arpGate', 'ARP GATE', 'program', 1022, { type: 'u8', min: 0, max: 127, sysex: true, fmt: (v) => (v <= 72 ? Math.round(v * 100 / 72) + '%' : String(v)), tip: 'アルペジオの音の長さ（0〜72＝0〜100%。SysExで送る）' });
def('arpRate', 'ARP RATE', 'program', 1023, { opts: ['64th', '48th', '32th', '24th', '16th', '16.th', '12th', '8th', '8.th', '6th', '4th'], sysex: true, tip: 'アルペジオの細かさ（SysExで送る）' });

function mix(v) { return v === 512 ? 'BAL' : String(v); }
function voiceDepth(v, type) {
  if (type === 4) return v < 256 ? 'POLY' : 'DUO ' + Math.round((v - 256) * 1023 / 767);
  if (type === 3) return (v * 50 / 1023).toFixed(1) + '¢';
  if (type === 2) return pick(CHORDS, v);
  return pick(ARPS, v);
}
function userType(b, i) { return i < 4 ? (b[149] >> (2 * i)) & 3 : (b[148] >> (2 * (i - 4))) & 3; }
function userParam(v, type) {
  if (type === 1) return signed(v - 100);
  if (type === 2) return String(v + 1);
  return v + '%';
}

function get(b, p) {
  if (typeof p === 'string') p = BY[p];
  return p.type === 'u10' ? (b[p.off] | (b[p.off + 1] << 8)) & 0x7ff : b[p.off];
}
function clampValue(p, v) {
  if (p.values) {
    if (p.values.includes(v) || (p.extra && p.extra[v] !== undefined)) return v;
    return p.values.reduce((a, c) => (Math.abs(c - v) < Math.abs(a - v) ? c : a), p.values[0]);
  }
  return Math.min(p.max, Math.max(p.min, Math.round(v)));
}
function set(b, p, v) {
  if (typeof p === 'string') p = BY[p];
  v = clampValue(p, v);
  if (p.type === 'u10') { b[p.off] = v & 255; b[p.off + 1] = v >> 8; } else b[p.off] = v;
  return v;
}
function format(p, b) {
  if (typeof p === 'string') p = BY[p];
  const v = get(b, p);
  if (p.opts) { const i = p.values.indexOf(v); return i >= 0 ? p.opts[i] : (p.extra && p.extra[v]) || String(v); }
  return p.fmt ? p.fmt(v, b) : String(v);
}
// Which control is live for parameters that depend on another switch (multi engine / mod FX type).
function active(p, b) {
  if (p.multi !== undefined) return b[38] === p.multi;
  if (p.modType !== undefined) return b[89] === p.modType;
  return true;
}

// ---------- CC / NRPN ----------
// 10-bit values: CC63 carries the lower 3 bits first, then the control CC the upper 7 (*1-4).
function messages(p, b, ch) {
  if (typeof p === 'string') p = BY[p];
  const s = 0xb0 | (ch & 15), v = get(b, p);
  if (p.sysex) return null;
  if (p.cc !== undefined) {
    if (p.modType !== undefined && !active(p, b)) return null; // CC96 only edits the current MOD FX type
    if (p.ccVals) return [[s, p.cc, p.ccVals[p.values.indexOf(v)] ?? 0]];
    if (p.cc10) { const x = Math.min(1023, v); return [[s, 63, x & 7], [s, p.cc, x >> 3]]; }
    return [[s, p.cc, v & 127]];
  }
  if (p.nrpn !== undefined) {
    const x = p.toNrpn ? p.toNrpn(v) : v, out = [[s, 99, 0], [s, 98, p.nrpn]];
    const bits = p.nrpnBits || 7;
    if (bits === 7) out.push([s, 6, x & 127]);
    else out.push([s, 63, x & 7], [s, 6, (x >> 3) & 127]);
    return out;
  }
  return null;
}
function nameMessages(b, ch) {
  const s = 0xb0 | (ch & 15), out = [];
  for (let i = 0; i < 12; i++) out.push([s, 99, 0], [s, 98, 1 + i], [s, 6, b[4 + i] || 0x20]);
  return out;
}
// Enum CCs: the instrument splits 0..127 into equal ranges (receive tables *6-xx).
const ccIndex = (n, x) => Math.min(n - 1, Math.floor(x * n / 128));
// Decodes CC / NRPN from the instrument and applies them to b. Returns the changed parameter ids.
function createReceiver() {
  let lsb = null, nrpn = null;
  const byCC = new Map(), byNRPN = new Map();
  for (const p of P) {
    const cc = p.cc ?? p.rxcc;
    if (cc !== undefined) { if (!byCC.has(cc)) byCC.set(cc, []); byCC.get(cc).push(p); }
    if (p.nrpn !== undefined) byNRPN.set(p.nrpn, p);
  }
  return function receive(b, cc, x) {
    if (cc === 63) { lsb = x & 7; return []; }
    if (cc === 99) { nrpn = null; return []; }
    if (cc === 98) { nrpn = x; return []; }
    const low = lsb ?? 0;
    lsb = null;
    if (cc === 6 && nrpn !== null) {
      if (nrpn >= 1 && nrpn <= 12) { b[3 + nrpn] = x; return ['name']; }
      const p = byNRPN.get(nrpn);
      if (!p) return [];
      const bits = p.nrpnBits || 7;
      let v = bits === 7 ? x : (x << 3) | low;
      if (p.fromNrpn) v = p.fromNrpn(v);
      set(b, p, v);
      return [p.id];
    }
    const list = byCC.get(cc);
    if (!list) return [];
    const p = list.length > 1 ? list.find((q) => active(q, b)) : list[0];
    if (!p) return [];
    if (p.ccVals || p.rxVals) set(b, p, p.values[ccIndex(p.values.length, x)]);
    else if (p.cc10 || p.rxcc) set(b, p, (x << 3) | low);
    else set(b, p, x);
    return [p.id];
  };
}

// ---------- comparing / morphing ----------
function diff(a, b) {
  const out = P.filter((p) => get(a, p) !== get(b, p)).map((p) => p.id);
  if (getName(a) !== getName(b)) out.unshift('name');
  const known = new Set([...Array(16).keys()]);
  for (const p of P) { known.add(p.off); if (p.type === 'u10') known.add(p.off + 1); }
  for (let i = 0; i < PROGRAM_SIZE; i++) if (!known.has(i) && a[i] !== b[i]) { out.push('other'); break; }
  return out;
}
function changedOffsets(a, b) {
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) out.push(i);
  return out;
}
function describeOffsets(offsets) {
  const names = new Set();
  for (const o of offsets) {
    const p = P.find((q) => o === q.off || (q.type === 'u10' && o === q.off + 1));
    names.add(p ? p.id : o >= 4 && o < 16 ? 'name' : o >= 156 && o < 1022 ? 'sequence' : 'byte ' + o);
  }
  return [...names];
}
const NO_MORPH = new Set(['octave', 'keyTrig', 'atAssign', 'micro', 'joyUpAssign', 'joyDownAssign', 'cv1Assign', 'cv2Assign', 'cvMode']);
function morph(a, b, t, base = a) {
  const out = Uint8Array.from(base);
  for (const p of P) {
    if (NO_MORPH.has(p.id)) continue;
    const x = get(a, p), y = get(b, p);
    set(out, p, p.opts || p.sysex ? (t < 0.5 ? x : y) : x + (y - x) * t);
  }
  return out;
}

// ---------- files: .syx / .mnlgxdprog / .mnlgxdlib / .mnlgxdpreset ----------
function readSyx(bytes) {
  const out = [];
  for (const msg of splitSysex(bytes)) {
    const r = parseSysex(msg);
    if (r.kind === 'current' || r.kind === 'program') out.push({ data: r.data, number: r.kind === 'program' ? r.number : null, name: getName(r.data) });
  }
  if (!out.length) throw new Error('minilogue xd の音色が入っていません');
  return out;
}
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(d) { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
async function stream(data, Kind, format) {
  const s = new Blob([data]).stream().pipeThrough(new Kind(format));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function unzip(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let eocd = -1;
  for (let i = u.length - 22; i >= Math.max(0, u.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('ZIP ではありません');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP の目次が壊れています');
    const method = dv.getUint16(p + 10, true), packedSize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true), extra = dv.getUint16(p + 30, true), comment = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const raw = u.subarray(start, start + packedSize);
    let data;
    if (method === 0) data = raw.slice();
    else if (method === 8) data = await stream(raw, DecompressionStream, 'deflate-raw');
    else throw new Error('未対応の圧縮形式です');
    if (data.length !== size) throw new Error('ZIP の中身の大きさが合いません：' + name);
    files.set(name, data);
    p += 46 + nameLen + extra + comment;
  }
  return files;
}
async function zip(entries) {
  const parts = [], central = [];
  let offset = 0;
  const enc = new TextEncoder();
  for (const [name, data] of entries) {
    const n = enc.encode(name), packed = await stream(data, CompressionStream, 'deflate-raw'), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 8, true);
    h.setUint32(14, crc, true); h.setUint32(18, packed.length, true); h.setUint32(22, data.length, true); h.setUint16(26, n.length, true);
    parts.push(new Uint8Array(h.buffer), n, packed);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(10, 8, true);
    c.setUint32(16, crc, true); c.setUint32(20, packed.length, true); c.setUint32(24, data.length, true); c.setUint16(28, n.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), n);
    offset += 30 + n.length + packed.length;
  }
  const size = central.reduce((s, x) => s + x.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, entries.length, true); e.setUint16(10, entries.length, true);
  e.setUint32(12, size, true); e.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let at = 0;
  for (const x of all) { out.set(x, at); at += x.length; }
  return out;
}
const xmlEscape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xmlText = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const crlf = (s) => new TextEncoder().encode(s.replace(/\n/g, '\r\n'));
const progName = (i, ext) => `Prog_${String(i).padStart(3, '0')}.${ext}`;
function progInfo(programmer = '', comment = '') {
  return crlf(`<?xml version="1.0" encoding="UTF-8"?>\n\n<xd_ProgramInformation>\n  <Programmer>${xmlEscape(programmer)}</Programmer>\n  <Comment>${xmlEscape(comment)}</Comment>\n</xd_ProgramInformation>\n`);
}
function fileInformation(n, counts = {}) {
  const list = Array.from({ length: n }, (_, i) => `    <ProgramData>\n      <Information>${progName(i, 'prog_info')}</Information>\n      <ProgramBinary>${progName(i, 'prog_bin')}</ProgramBinary>\n    </ProgramData>\n`).join('');
  return crlf(`<?xml version="1.0" encoding="UTF-8"?>\n\n<KorgMSLibrarian_Data>\n  <Product>minilogue xd</Product>\n  <Contents NumFavoriteData="${counts.fav || 0}" NumProgramData="${n}" NumPresetInformation="0"\n            NumTuneScaleData="${counts.scale || 0}" NumTuneOctData="${counts.oct || 0}">\n${counts.extraXml || ''}${list}  </Contents>\n</KorgMSLibrarian_Data>\n`);
}
async function readLibrary(bytes) {
  const files = await unzip(bytes);
  const info = files.get('FileInformation.xml');
  const xml = info ? new TextDecoder().decode(info) : '';
  if (xml && !/<Product>\s*minilogue xd\s*<\/Product>/.test(xml)) throw new Error('minilogue xd 用のファイルではありません');
  let bins = [...xml.matchAll(/<ProgramBinary>([^<]+)<\/ProgramBinary>/g)].map((m) => xmlText(m[1]));
  if (!bins.length) bins = [...files.keys()].filter((k) => /\.prog_bin$/.test(k)).sort();
  if (!bins.length) throw new Error('音色が入っていません');
  const programs = bins.map((bin, i) => {
    const data = checkProgram(files.get(bin) || new Uint8Array());
    const infoXml = files.get(bin.replace(/prog_bin$/, 'prog_info'));
    const t = infoXml ? new TextDecoder().decode(infoXml) : '';
    const tag = (k) => xmlText((t.match(new RegExp(`<${k}>([^<]*)</${k}>`)) || [])[1] || '');
    return { data, number: i, name: getName(data), programmer: tag('Programmer'), comment: tag('Comment') };
  });
  return { programs, files, kind: bins.length === 1 ? 'prog' : 'lib' };
}
function writeProgramFile(data, info = {}) {
  return zip([[progName(0, 'prog_bin'), checkProgram(data)], [progName(0, 'prog_info'), progInfo(info.programmer, info.comment)], ['FileInformation.xml', fileInformation(1)]]);
}
// Bank file. With `original` (files of an opened .mnlgxdlib) favorites/tunings and their manifest entries are kept as they were.
function writeLibraryFile(programs, original) {
  const entries = [];
  let counts = {};
  if (original) {
    const xml = new TextDecoder().decode(original.get('FileInformation.xml') || new Uint8Array());
    const attr = (k) => +((xml.match(new RegExp(k + '="(\\d+)"')) || [])[1] || 0);
    const extra = [...xml.matchAll(/ {4}<(FavoriteData|TuneScaleData|TuneOctData)>[\s\S]*?<\/\1>\r?\n/g)].map((m) => m[0].replace(/\r\n/g, '\n')).join('');
    counts = { fav: attr('NumFavoriteData'), scale: attr('NumTuneScaleData'), oct: attr('NumTuneOctData'), extraXml: extra };
    for (const [name, data] of original) if (!/^Prog_\d+\.prog_(bin|info)$/.test(name) && name !== 'FileInformation.xml' && name !== 'PresetInformation.xml') entries.push([name, data]);
  }
  programs.forEach((p, i) => {
    entries.push([progName(i, 'prog_bin'), checkProgram(p.data)]);
    entries.push([progName(i, 'prog_info'), progInfo(p.programmer, p.comment)]);
  });
  entries.push(['FileInformation.xml', fileInformation(programs.length, counts)]);
  return zip(entries);
}
function writeSyx(programs, ch = 0) {
  const parts = programs.map((p) => (p.number === null || p.number === undefined ? dumpCurrent(ch, p.data) : dumpProgram(ch, p.number, p.data)));
  return Uint8Array.from(parts.flat());
}
async function readAny(name, bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u[0] === 0x50 && u[1] === 0x4b) return { ...(await readLibrary(u)), format: /\.mnlgxdpreset$/i.test(name) ? 'preset' : 'zip' };
  if (u[0] === 0xf0) return { programs: readSyx(u), format: 'syx' };
  if (u.length === PROGRAM_SIZE) return { programs: [{ data: checkProgram(u), number: null, name: getName(u) }], format: 'bin' };
  throw new Error('.syx / .mnlgxdprog / .mnlgxdlib を選んでください');
}

const XD = {
  PROGRAM_SIZE, PROGRAM_COUNT, PACKED_SIZE, HEADER, FUNC, STATUS,
  pack7, unpack7, request, dumpCurrent, dumpProgram, parseSysex, splitSysex, decodeGlobal,
  programError, checkProgram, normalize, getName, setName, cleanName, initProgram,
  PARAMS: P, BY, get, set, format, active, messages, nameMessages, createReceiver, ccIndex,
  pitchCents, centsToPitch, egIntPercent, voiceDepth, userType,
  diff, changedOffsets, describeOffsets, morph,
  crc32, zip, unzip, readSyx, readLibrary, readAny, writeProgramFile, writeLibraryFile, writeSyx,
};
root.XD = XD;
if (typeof module === 'object' && module.exports) module.exports = XD;
})(typeof globalThis !== 'undefined' ? globalThis : this);
