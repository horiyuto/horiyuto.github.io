// minilogue xd panel editor. The editor state is the 1024-byte program itself (xd-core.js), so bytes this page
// does not edit (sequencer, reserved) are kept exactly as loaded.
(function () {
'use strict';
const $ = (id) => document.getElementById(id);
const P = XD.BY;
const DEMO = new URLSearchParams(location.search).has('demo');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const num = (n) => (n === null || n === undefined ? '---' : String(n + 1).padStart(3, '0'));
const nameOf = (d) => XD.getName(d) || '（名前なし）';

// ---------- state ----------
let cur = XD.initProgram(), base = cur.slice();
let list = [], index = 0, source = 'DEMO', libFiles = null;
let selected = 'cutoff', locked = false, fxTab = 'mod';
const history = [], future = [];
let lastKey = '', lastTime = 0;

// ---------- panel: an original drawing of the instrument seen from above (no logo, no photo) ----------
// Panel units: 1000 × 609 = the whole minilogue xd. Positions were measured from the front-panel drawing in the
// Owner's Manual p.5 (knob grid 56.8 units) and checked against KORG's top-view product photo.
const PW = 1000, PH = 609, R1 = 92, R2 = 148.8, R3 = 206.1, LB = 23.5, KR = 15;
const C = { m1: 96.1, m2: 152.5, w: 196.1, o: 223.8, v1: 278.9, v2: 335.7, v3: 392.5, mx: 449.3, f: 506.6, a1: 563, a2: 619.8, a3: 676.6, a4: 733.4, x1: 776.5, x2: 804.6, e1: 847, e2: 903.9 };
const lv = (y) => y - 2.5;
const vcoLeds = (y) => [3, 2, 1, 0].map((v, i) => ({ v, x: 245.9, y: y + (i - 1.5) * 10.9 }));
const SPOTS = [
  { kind: 'knob', ids: ['portamento'], x: C.m2, y: R1, label: 'PORTAMENTO' },
  { kind: 'knob', ids: ['vmDepth'], x: C.m2, y: R2, label: 'VOICE MODE|DEPTH' },
  { kind: 'mlever', ids: ['octave'], x: C.m1, y: 214.4, ly: 229.9, label: 'OCTAVE', horiz: true, leds: [73.9, 85.2, 96.1, 107, 118].map((x, v) => ({ v, x, y: 192 })) },
  { kind: 'mlever', ids: ['vmType'], x: 138.2, y: 204.8, leds: [189.3, 200.7, 211.6, 222.5].map((y, i) => ({ v: 4 - i, x: 159.8, y })),
    texts: [['POLY', 189.3], ['UNISON', 200.7], ['CHORD', 211.6], ['ARP/|LATCH', 220.2]].map(([s, y]) => [s, 164.6, y]) },
  { kind: 'lever', ids: ['vco1Wave'], x: C.w, y: lv(R1), label: 'WAVE', icons: ['saw', 'tri', 'sqr'] },
  { kind: 'mlever', ids: ['vco1Oct'], x: C.o, y: lv(R1), label: 'OCTAVE', leds: vcoLeds(R1) },
  { kind: 'knob', ids: ['vco1Pitch'], x: C.v1, y: R1, label: 'PITCH' },
  { kind: 'knob', ids: ['vco1Shape'], x: C.v2, y: R1, label: 'SHAPE' },
  { kind: 'lever', ids: ['sync'], x: 378.9, y: lv(R1), label: 'SYNC' },
  { kind: 'lever', ids: ['ring'], x: 407, y: lv(R1), label: 'RING' },
  { kind: 'lever', ids: ['vco2Wave'], x: C.w, y: lv(R2), label: 'WAVE', icons: ['saw', 'tri', 'sqr'] },
  { kind: 'mlever', ids: ['vco2Oct'], x: C.o, y: lv(R2), label: 'OCTAVE', leds: vcoLeds(R2) },
  { kind: 'knob', ids: ['vco2Pitch'], x: C.v1, y: R2, label: 'PITCH' },
  { kind: 'knob', ids: ['vco2Shape'], x: C.v2, y: R2, label: 'SHAPE' },
  { kind: 'knob', ids: ['crossMod'], x: C.v3, y: R2, label: 'CROSS MOD|DEPTH' },
  { kind: 'lever', ids: ['multiType'], x: C.w, y: lv(R3), icons: ['usr', 'vpm', 'noise'] },
  { kind: 'enc', ids: ['multiSelNoise', 'multiSelVpm', 'multiSelUser'], x: C.v2, y: R3, r: 15.2, label: 'TYPE' },
  { kind: 'knob', ids: ['multiShapeNoise', 'multiShapeVpm', 'multiShapeUser', 'multiShiftNoise', 'multiShiftVpm', 'multiShiftUser'], x: C.v3, y: R3, label: 'SHAPE' },
  { kind: 'knob', ids: ['vco1Level'], x: C.mx, y: R1, label: 'VCO 1' },
  { kind: 'knob', ids: ['vco2Level'], x: C.mx, y: R2, label: 'VCO 2' },
  { kind: 'knob', ids: ['multiLevel'], x: C.mx, y: R3, label: 'MULTI' },
  { kind: 'knob', ids: ['cutoff'], x: C.f, y: R1, label: 'CUTOFF' },
  { kind: 'knob', ids: ['resonance'], x: C.f, y: R2, label: 'RESONANCE' },
  { kind: 'lever', ids: ['drive'], x: 492.6, y: lv(R3), label: 'DRIVE' },
  { kind: 'lever', ids: ['keytrack'], x: 520.7, y: lv(R3), label: 'KEY|TRACK' },
  { kind: 'knob', ids: ['ampA'], x: C.a1, y: R1, label: 'ATTACK' },
  { kind: 'knob', ids: ['ampD'], x: C.a2, y: R1, label: 'DECAY' },
  { kind: 'knob', ids: ['ampS'], x: C.a3, y: R1, label: 'SUSTAIN' },
  { kind: 'knob', ids: ['ampR'], x: C.a4, y: R1, label: 'RELEASE' },
  { kind: 'knob', ids: ['egA'], x: C.a1, y: R2, label: 'ATTACK' },
  { kind: 'knob', ids: ['egD'], x: C.a2, y: R2, label: 'DECAY' },
  { kind: 'knob', ids: ['egInt'], x: C.a3, y: R2, label: 'EG INT' },
  { kind: 'lever', ids: ['egTarget'], x: 733.6, y: lv(R2), label: 'TARGET', side: ['PITCH', 'PITCH 2', 'CUTOFF'] },
  { kind: 'lever', ids: ['lfoWave'], x: 549.6, y: lv(R3), label: 'WAVE', icons: ['saw', 'tri', 'sqr'] },
  { kind: 'lever', ids: ['lfoMode'], x: 577.3, y: lv(R3), label: 'MODE', side: ['BPM', 'NORMAL', '1-SHOT'] },
  { kind: 'knob', ids: ['lfoRate'], x: C.a2, y: R3, label: 'RATE' },
  { kind: 'knob', ids: ['lfoInt'], x: C.a3, y: R3, label: 'INT' },
  { kind: 'lever', ids: ['lfoTarget'], x: 733.6, y: lv(R3), label: 'TARGET', side: ['PITCH', 'SHAPE', 'CUTOFF'] },
  { kind: 'fxsel', x: C.x1, y: lv(R1), side: ['MOD', 'REV', 'DEL'] },
  { kind: 'fxon', ids: ['modOn', 'revOn', 'delOn'], x: C.x2, y: lv(R1), side: ['SELECT', 'ON', 'OFF'] },
  { kind: 'knob', ids: ['modTime', 'revTime', 'delTime'], x: C.e1, y: R1, label: 'TIME' },
  { kind: 'knob', ids: ['modDepth', 'revDepth', 'delDepth'], x: C.e2, y: R1, label: 'DEPTH' },
];
const STATIC = [
  { id: 'master', x: C.m1, y: R1, label: 'MASTER', angle: 25, title: 'MASTER（本体のみ）' },
  { id: 'tempo', x: C.m1, y: R2, label: 'TEMPO', title: 'TEMPO（シーケンスのデータ・保持のみ）' },
];
const TITLES = [['VCO 1', 307.8, 69.7], ['VCO 2', 307.8, 127.3], ['MULTI ENGINE', 307.8, 184.5], ['MIXER', 449.6, 69.7], ['FILTER', 506.6, 69.7],
  ['AMP EG', 648.4, 69.7], ['EG', 648.4, 127.3], ['LFO', 648.4, 184.5], ['EFFECTS', 847.3, 69.7]];
const RULES = [125, 182, 419.5, 479, 535.5, 764.4];
const SCREWS = [[41.1, 56.2], [41.6, 232.9], [364.3, 56.2], [648.4, 56.2], [958.9, 56.2], [958.9, 232.9], [364.8, 232.9], [648.4, 232.9], [364.8, 292.9], [648.4, 292.9]];
const BX = [805, 833.5, 862.5, 890.6];
const HW = [['hwEdit', 'EDIT|MODE', 205.9], ['hwWrite', 'WRITE', 205.9], ['hwExit', 'EXIT', 205.9], ['hwShift', 'SHIFT', 205.9],
  ['hwMotion', 'MOTION|MODE', 263], ['hwPlay', 'PLAY', 263], ['hwRec', 'REC', 263], ['hwRest', 'REST', 263]];
const STEP_X = (i) => 292.6 + i * 28.42;
const ICONS = {
  saw: 'M-4 2.4V-2.4L4 2.4V-2.4', tri: 'M-4.2 2.2 0 -2.4 4.2 2.2', sqr: 'M-4.6 2.4V-2.4H0V2.4H4.6V-2.4',
  vpm: 'M-5 2-3.6-2.4-2.6 1.2-1.6-1.4-.6 2 .8-2.4 1.8 1 2.8-1.4 4.4 2',
  noise: 'M-5 .3-4.1-2.4-3.4 1.8-2.5-1-1.7 2.4-.9-2 0 1 .8-2.4 1.6 2 2.4-1.2 3.2 2.2 4.1-1.7 5 .6',
};
const FX = { mod: ['modOn', 'modTime', 'modDepth'], rev: ['revOn', 'revTime', 'revDepth'], del: ['delOn', 'delTime', 'delDepth'] };
const MOD_SUB = ['modChorus', 'modEnsemble', 'modPhaser', 'modFlanger', 'modUser'];
const MULTI_SEL = ['multiSelNoise', 'multiSelVpm', 'multiSelUser'];
const TITLE = { voice: 'VOICE', vco1: 'VCO 1', vco2: 'VCO 2', multi: 'MULTI ENGINE', mixer: 'MIXER', filter: 'FILTER', ampeg: 'AMP EG', eg: 'EG', lfo: 'LFO', fxmod: 'MOD FX', fxdel: 'DELAY', fxrev: 'REVERB', fx: 'EFFECTS', program: 'PROGRAM', control: 'CONTROL', vpm: 'VPM', user: 'USER OSC' };
const MORE = [
  ['fx', ['modType', ...MOD_SUB, 'delSub', 'delMix', 'revSub', 'revMix']],
  ['program', ['level', 'transpose', 'tuning', 'micro', 'scaleKey', 'keyTrig', 'cutoffVel', 'ampVel', 'portaMode', 'portaBpm', 'egLegato', 'multiOct', 'multiRouting', 'lfoKeySync', 'lfoVoiceSync', 'lfoTargetOsc', 'arpGate', 'arpRate']],
  ['control', ['bendUp', 'bendDown', 'joyUpAssign', 'joyUpRange', 'joyDownAssign', 'joyDownRange', 'atAssign', 'cvMode', 'cv1Assign', 'cv1Range', 'cv2Assign', 'cv2Range']],
  ['vpm', ['vpm1', 'vpm2', 'vpm3', 'vpm4', 'vpm5', 'vpm6']],
  ['user', ['user1', 'user2', 'user3', 'user4', 'user5', 'user6']],
];
const controls = new Map();
let shift = false, keyBase = 48;
const isEnum = (p) => !!p.opts;
const posOf = (p, v) => (isEnum(p) ? Math.max(0, p.values.indexOf(v)) / Math.max(1, p.values.length - 1) : (v - p.min) / (p.max - p.min));
const groupTitle = (p) => TITLE[p.group] || p.group.toUpperCase();
const at = (el, x, y) => { el.style.setProperty('--x', x); el.style.setProperty('--y', y); return el; };
const SLOT = '<div class="slot"><i class="shaft"></i><i class="tip"></i></div><i class="rmark"></i>';

// A recessed part: dark well whose upper inner wall is in shadow and lower lip catches the light (light from the top).
const well = (x, y, w, h, r, fill = '#0b0b0c') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="url(#gWell)" stroke-width=".8"/>`;
function art() {
  const txt = (s, x, y, c = 'l', a = 'middle', gap = 5.6) => s.split('|').map((line, i) =>
    `<text x="${x}" y="${(y + i * gap).toFixed(1)}" class="${c}" text-anchor="${a}">${esc(line)}</text>`).join('');
  let s = `<defs>
    <linearGradient id="gBody" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="#444"/><stop offset=".5" stop-color="#3f3f3f"/><stop offset="1" stop-color="#3a3a3a"/></linearGradient>
    <radialGradient id="gFall" cx=".38" cy=".12" r="1.05"><stop offset="0" stop-color="#fff" stop-opacity=".045"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></radialGradient>
    <linearGradient id="gRim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6a6a6a"/><stop offset=".08" stop-color="#4b4b4b"/><stop offset=".92" stop-color="#2e2e2e"/><stop offset="1" stop-color="#1c1c1c"/></linearGradient>
    <radialGradient id="gScrew" cx=".36" cy=".3" r=".75"><stop offset="0" stop-color="#5d5e60"/><stop offset=".55" stop-color="#2f3031"/><stop offset="1" stop-color="#18191a"/></radialGradient>
    <linearGradient id="gGlass" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".07"/><stop offset=".45" stop-color="#fff" stop-opacity=".015"/><stop offset=".46" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="gWell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#030303"/><stop offset=".55" stop-color="#121212"/><stop offset="1" stop-color="#5b5b5b"/></linearGradient>
    <filter id="fSoft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation=".9"/></filter>
    <clipPath id="cBody"><rect width="${PW}" height="${PH}" rx="13"/></clipPath>
    <filter id="fPaint" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="2.6" numOctaves="2" seed="11"/>
      <feDiffuseLighting surfaceScale="1.1" diffuseConstant="1" lighting-color="#fff"><feDistantLight azimuth="250" elevation="55"/></feDiffuseLighting>
      <feComponentTransfer><feFuncR type="linear" slope=".13" intercept=".395"/><feFuncG type="linear" slope=".13" intercept=".395"/><feFuncB type="linear" slope=".13" intercept=".395"/></feComponentTransfer>
      <feBlend in2="SourceGraphic" mode="overlay" result="fine"/>
      <feTurbulence type="fractalNoise" baseFrequency=".011 .016" numOctaves="3" seed="4"/>
      <feColorMatrix values="0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 .55 0 0 0 -.2"/>
      <feBlend in2="fine" mode="soft-light" result="mottle"/>
      <feComposite in="mottle" in2="SourceGraphic" operator="in"/>
    </filter>
    <filter id="fInk" x="-1%" y="-1%" width="102%" height="102%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="1.9" numOctaves="2" seed="3" result="t"/>
      <feDisplacementMap in="SourceGraphic" in2="t" scale=".32" xChannelSelector="R" yChannelSelector="G" result="d"/>
      <feGaussianBlur in="d" stdDeviation=".09" result="b"/>
      <feColorMatrix in="t" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.4 -.25" result="a"/>
      <feComposite in="b" in2="a" operator="arithmetic" k1=".16" k2=".86"/>
    </filter>
  </defs>
  <rect width="${PW}" height="${PH}" rx="13" fill="url(#gBody)" filter="url(#fPaint)"/>
  <rect width="${PW}" height="${PH}" rx="13" fill="url(#gFall)"/>
  <rect x=".7" y=".7" width="${PW - 1.4}" height="${PH - 1.4}" rx="12.4" fill="none" stroke="url(#gRim)" stroke-width="1.4"/>
  <rect x=".2" y=".2" width="${PW - .4}" height="${PH - .4}" rx="13" fill="none" stroke="#141415" stroke-width=".6"/>
`;
  let ink = '';
  // jack legends printed along the back edge
  ink += txt('L/MONO', 238.3, 9.3, 't') + txt('R', 274.2, 9.3, 't') + txt('OUTPUT', 256.2, 15.2, 't') + txt('DAMPER', 310.1, 9.3, 't')
    + txt('1 — CV IN — 2', 404.3, 9.3, 't') + txt('IN – SYNC – OUT', 461.3, 9.3, 't') + txt('IN ——— MIDI ——— OUT', 567.5, 9.3, 't') + txt('DC 9V', 803, 9.3, 't')
    + '<path class="ln" d="M242 12.6v2.6h7M263.4 15.2h7v-2.6"/>'
    + '<path class="ic" d="M199.3 11V9.2a2.7 2.7 0 0 1 5.4 0V11M198.8 9.8h1.2v2.2h-1.2zM204 9.8h1.2v2.2H204z"/>'
    + '<path class="ic" d="M684 9.3h7.6m-2-1.6 2 1.6-2 1.6M686.5 9.3l1.6-1.8h1.4M687.6 9.3l1.4 1.8h1.2"/>'
    + '<path class="ic" d="M724.3 7.4a2.7 2.7 0 1 0 3 0M725.8 6.3v3"/>'
    + '<path class="ic" d="M814 9.3h3m1.2 0h1.6m1.2 0h3"/><circle class="ic" cx="815.5" cy="9.3" r="1.3"/><circle class="ic" cx="819" cy="9.3" r="1.3"/><circle class="ic" cx="822.5" cy="9.3" r="1.3"/>';
  for (const [x, y] of SCREWS) s += `<g transform="translate(${x} ${y})"><circle r="4.9" cx=".3" cy="1" fill="#000" opacity=".45" filter="url(#fSoft)"/><circle r="4.7" fill="#202020"/><circle r="3.95" fill="url(#gScrew)"/><path d="M-1.7 0h3.4M0-1.7v3.4" stroke="#121212" stroke-width=".7" stroke-linecap="round"/><path d="M-1.5.45h3M.45-1.5v3" stroke="#fff" stroke-opacity=".06" stroke-width=".25"/><path d="M-3.3-1.4a3.6 3.6 0 0 1 4.6-2.1" stroke="#fff" stroke-opacity=".16" stroke-width=".45" fill="none" stroke-linecap="round"/></g>`;
  for (const x of RULES) ink += `<line class="rule" x1="${x}" y1="63" x2="${x}" y2="240"/>`;
  for (const [t, x, y] of TITLES) ink += txt(t, x, y, 'h');
  for (const sp of [...SPOTS, ...STATIC]) {
    const lever = /lever|fx/.test(sp.kind || '');
    if (sp.label) ink += txt(sp.label, sp.x, sp.ly || (lever ? sp.y + 2.5 : sp.y) + LB);
    (sp.side || []).forEach((t, i) => { ink += txt(t, sp.x + 8.6, sp.y + (i - 1) * 11.2, 's', 'start'); });
    (sp.icons || []).forEach((k, i) => {
      const x = sp.x + 12.6, y = sp.y + (i - 1) * 11.2;
      ink += k === 'usr' ? txt('USR', x - 4, y, 's', 'start') : `<path class="ic" transform="translate(${x} ${y})" d="${ICONS[k]}"/>`;
    });
    for (const [t, x, y] of sp.texts || []) ink += txt(t, x, y, 's', 'start', 4.6);
  }
  ink += txt('PROGRAM/VALUE', C.e2, R2 + LB);
  // displays
  s += well(225.8, 191.1, 80.4, 29, 1.6, '#141415');
  s += well(780.4, 124.5, 76.9, 52.5, 2.2, '#121213') + '<rect x="782" y="126.1" width="73.7" height="49.3" rx="1.6" fill="none" stroke="#2a2b2d" stroke-width=".5"/>';
  // EDIT / SEQUENCER and the 16 steps
  ink += txt('EDIT', 847.2, 192.3) + '<path class="rule" d="M792.2 192.3h42.2M860.8 192.3h42.2"/>';
  ink += txt('SEQUENCER', 847.2, 249.5) + '<path class="rule" d="M792.2 249.5h30.4M872.2 249.5h30.8"/>';
  s += well(790.6, 198, 114.4, 15.8, 1.8) + well(790.6, 255.1, 114.4, 15.8, 1.8);
  HW.forEach(([, t, y], i) => { ink += txt(t, BX[i % 4], y + 11.5, 'l sm', 'middle', 4.6); });
  s += well(277, 254.6, 458.4, 16.8, 1.8);
  for (let g = 0; g < 4; g++) ink += `<line class="rule" x1="${(STEP_X(g * 4) - 12).toFixed(1)}" y1="248.7" x2="${(STEP_X(g * 4 + 3) + 12).toFixed(1)}" y2="248.7"/>`;
  s += '<circle cx="95.7" cy="262.9" r="27.4" fill="#262626" stroke="url(#gWell)" stroke-width=".9"/>';
  // name (plain text in place of the printed wordmark; the maker's logo area is left blank)
  ink += txt('minilogue xd', 151.6, 312.5, 'b', 'start') + txt('POLYPHONIC ANALOGUE SYNTHESIZER', 152, 326.2, 'sub', 'start');
  // key bed
  s += '<rect x="60" y="340.5" width="880" height="241" rx="1.6" fill="#0c0c0d"/><rect x="60" y="340.5" width="880" height="3.5" fill="#000"/><path d="M60 340.3h880" stroke="#5a5a5a" stroke-opacity=".5" stroke-width=".5"/>';
  s += `<g class="print" filter="url(#fInk)">${ink}</g>`;
  return s;
}
function makeCell(id, s) {
  const p = P[id], el = at(document.createElement('div'), s.x, s.y);
  el.className = 'cell k-' + s.kind + (s.horiz ? ' h' : '');
  el.dataset.id = id;
  const name = `${groupTitle(p)} ${p.label}`;
  if (s.kind === 'knob' || s.kind === 'enc') {
    el.style.setProperty('--r', s.r || KR);
    el.innerHTML = `<div class="dial" tabindex="0" role="slider" aria-label="${name}"><i class="face"></i>${s.kind === 'knob' ? '<i class="ptr"></i><i class="refw"></i>' : ''}</div><span class="val"></span>`;
    bindDial(el.firstElementChild, id);
  } else if (s.kind === 'lever' || s.kind === 'fxon') {
    const vals = s.kind === 'fxon' ? ['sel', 1, 0] : [...p.values].reverse();
    el.innerHTML = `${SLOT}<div class="zones" role="radiogroup" aria-label="${name}">${vals.map((v) => (v === 'sel'
      ? '<button type="button" data-sel aria-label="SELECT" title="SELECT"></button>'
      : `<button type="button" data-v="${v}" role="radio" aria-label="${p.opts[p.values.indexOf(v)]}" title="${p.opts[p.values.indexOf(v)]}"></button>`)).join('')}</div><span class="val"></span>`;
    for (const b of el.querySelectorAll('[data-v]')) b.onclick = () => { focusParam(id); edit(id, Number(b.dataset.v)); };
    el.querySelector('[data-sel]')?.addEventListener('click', () => fxSelect(id));
  } else if (s.kind === 'mlever') {
    const [a, b] = s.horiz ? [-1, 1] : [1, -1];
    el.innerHTML = `${SLOT}<div class="zones"><button type="button" data-d="${a}" aria-label="${name} ${a > 0 ? '＋' : '−'}"></button><button type="button" data-d="${b}" aria-label="${name} ${b > 0 ? '＋' : '−'}"></button></div>${s.leds.map((l) =>
      `<button type="button" class="lamp" data-v="${l.v}" style="--dx:${(l.x - s.x).toFixed(1)};--dy:${(l.y - s.y).toFixed(1)}" aria-label="${name} ${p.opts[p.values.indexOf(l.v)]}" title="${p.opts[p.values.indexOf(l.v)]}"></button>`).join('')}<span class="val"></span>`;
    for (const z of el.querySelectorAll('[data-d]')) z.onclick = () => { focusParam(id); flick(el, Number(z.dataset.d)); mstep(id, Number(z.dataset.d)); };
    for (const l of el.querySelectorAll('.lamp')) l.onclick = () => { focusParam(id); edit(id, Number(l.dataset.v)); };
  }
  for (const b of el.querySelectorAll('button')) b.addEventListener('focus', () => focusParam(id));
  $('ctl').append(el);
  controls.set(id, { p, el, kind: s.kind, spot: s, val: el.querySelector('.val') });
}
function makeRow(id, host) {
  const p = P[id], el = document.createElement('div');
  el.className = 'prow';
  el.dataset.id = id;
  el.innerHTML = `<span class="lbl" title="${p.tip || ''}">${p.label}</span>${isEnum(p)
    ? `<select aria-label="${p.label}">${p.values.map((v, i) => `<option value="${v}">${p.opts[i]}</option>`).join('')}</select>`
    : `<input type="range" min="${p.min}" max="${p.max}" step="1" aria-label="${p.label}">`}<span class="val"></span>`;
  const input = el.children[1];
  input.oninput = () => edit(id, Number(input.value));
  input.onfocus = () => focusParam(id);
  el.onclick = () => focusParam(id);
  host.append(el);
  controls.set(id, { p, el, kind: 'row', input, val: el.querySelector('.val') });
}
function flick(el, d) {
  el.classList.remove('up', 'down');
  void el.offsetWidth;
  el.classList.add(d > 0 ? 'up' : 'down');
  clearTimeout(el.flickTimer);
  el.flickTimer = setTimeout(() => el.classList.remove('up', 'down'), 170);
}
// Spring levers: OCTAVE, VOICE MODE TYPE (down at ARP turns LATCH on, up turns it off).
function mstep(id, d) {
  const p = P[id], v = XD.get(cur, p);
  if (id === 'vmType') return edit(id, Math.max(0, Math.min(4, v + d)), 'flick' + id);
  stepEnum(id, d, 'flick' + id);
}
// OFF/ON/SELECT flicked to SELECT: next sub type (DEL/REV) or next MOD type; with SHIFT, the MOD sub type.
function fxSelect(onId) {
  if (locked) return;
  const tab = onId.slice(0, 3), c = controls.get(onId);
  flick(c.el, 1);
  const target = tab !== 'mod' ? tab + 'Sub' : shift ? MOD_SUB.find((id) => XD.active(P[id], cur)) || 'modType' : 'modType';
  const p = P[target], i = p.values.indexOf(XD.get(cur, p));
  focusParam(target);
  edit(target, p.values[(i + 1) % p.values.length], 'select' + target);
}
function makeStatic(s) {
  const el = at(document.createElement('div'), s.x, s.y);
  el.className = 'cell k-knob static';
  el.id = s.id;
  el.title = s.title;
  el.style.setProperty('--r', KR);
  el.style.setProperty('--angle', (s.angle || 0) + 'deg');
  el.innerHTML = '<div class="dial"><i class="face"></i><i class="ptr"></i></div>';
  $('ctl').append(el);
}
function build() {
  $('art').innerHTML = art();
  for (const s of SPOTS) {
    if (s.kind === 'fxsel') {
      const el = at(document.createElement('div'), s.x, s.y);
      el.className = 'cell k-lever';
      el.id = 'fxSel';
      el.innerHTML = `${SLOT}<div class="zones" role="radiogroup" aria-label="DEL/REV/MOD">${['mod', 'rev', 'del'].map((t) => `<button type="button" data-tab="${t}" role="radio" aria-label="${t.toUpperCase()}" title="${t.toUpperCase()}"></button>`).join('')}</div>`;
      for (const b of el.querySelectorAll('[data-tab]')) b.onclick = () => { fxTab = b.dataset.tab; visibility(); focusParam(fxTab + 'On'); };
      $('ctl').append(el);
    } else for (const id of s.ids) makeCell(id, s);
  }
  for (const s of STATIC) makeStatic(s);
  const prog = at(document.createElement('div'), C.e2, R2);
  prog.className = 'cell k-enc prog';
  prog.style.setProperty('--r', 15.6);
  prog.innerHTML = '<div class="dial" id="progKnob" tabindex="0" role="spinbutton" aria-label="PROGRAM/VALUE"><i class="face"></i><button type="button" id="prev" aria-label="前の音色"></button><button type="button" id="next" aria-label="次の音色"></button></div>';
  $('ctl').append(prog);
  for (let i = 0; i < 16; i++) {
    const b = at(document.createElement('i'), STEP_X(i), 263);
    b.className = 'stepbtn';
    $('steps').append(b);
  }
  HW.forEach(([id, t, y], i) => {
    const b = at(document.createElement('button'), BX[i % 4], y);
    b.type = 'button';
    b.className = 'hwbtn';
    b.id = id;
    b.setAttribute('aria-label', t.replace('|', ' '));
    $('hw').append(b);
  });
  const WHITE = [0, 2, 4, 5, 7, 9, 11], SHIFT_B = { 1: -0.09, 3: 0.09, 6: -0.11, 8: 0, 10: 0.11 };
  let w = 0;
  for (let k = 0; k < 37; k++) {
    const el = document.createElement('i'), pc = k % 12;
    el.dataset.k = k;
    if (WHITE.includes(pc)) { el.className = 'kw'; el.style.setProperty('--i', w++); }
    else { el.className = 'kb'; el.style.setProperty('--i', (w + SHIFT_B[pc]).toFixed(2)); }
    $('keys').append(el);
  }
  for (const [group, ids] of MORE) {
    const h = document.createElement('h4');
    h.textContent = TITLE[group];
    $('more').append(h);
    for (const id of ids) makeRow(id, $('more'));
  }
}

// ---------- knob gestures ----------
let drag = null;
function bindDial(dial, id) {
  const p = P[id];
  dial.addEventListener('focus', () => focusParam(id));
  dial.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag || locked) return;
    dial.focus({ preventScroll: true });
    const mouse = e.pointerType === 'mouse';
    drag = { pid: e.pointerId, id, x: e.clientX, y: e.clientY, acc: isEnum(p) ? 0 : XD.get(cur, p), mouse, active: mouse, key: 'drag' + e.timeStamp };
    if (mouse) { dial.setPointerCapture(e.pointerId); dial.closest('.cell').classList.add('moving'); e.preventDefault(); }
  });
  dial.addEventListener('pointermove', (e) => {
    if (!drag || drag.pid !== e.pointerId || drag.id !== id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.active) {
      if (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(dy)) return; // touch: vertical swipes keep scrolling
      drag.active = true;
      dial.closest('.cell').classList.add('moving');
    }
    drag.x = e.clientX; drag.y = e.clientY;
    const d = drag.mouse ? dx - dy : dx;
    if (isEnum(p)) {
      drag.acc += d;
      const step = Math.trunc(drag.acc / 14);
      if (step) { drag.acc -= step * 14; stepEnum(id, step, drag.key); }
    } else {
      const span = p.max - p.min, px = (drag.mouse ? 200 : 260) * (e.shiftKey || shift ? 4.5 : 1);
      drag.acc = Math.min(p.max, Math.max(p.min, drag.acc + (d * span) / px));
      edit(id, Math.round(drag.acc), drag.key);
    }
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) dial.addEventListener(t, (e) => {
    if (drag?.pid === e.pointerId) { dial.closest('.cell').classList.remove('moving'); drag = null; }
  });
  dial.addEventListener('dblclick', () => edit(id, XD.get(base, p)));
  dial.addEventListener('wheel', (e) => {
    if (document.activeElement !== dial) return;
    e.preventDefault();
    nudge(id, e.deltaY < 0 ? 1 : -1, e.shiftKey || shift);
  }, { passive: false });
  dial.addEventListener('keydown', (e) => {
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (step) { e.preventDefault(); nudge(id, step, e.shiftKey || shift); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); edit(id, e.key === 'Home' ? (isEnum(p) ? p.values[0] : p.min) : isEnum(p) ? p.values.at(-1) : p.max); }
  });
}
function stepEnum(id, d, key) {
  const p = P[id], i = p.values.indexOf(XD.get(cur, p));
  edit(id, p.values[Math.min(p.values.length - 1, Math.max(0, (i < 0 ? 0 : i) + d))], key);
}
function nudge(id, d, fine) {
  const p = P[id];
  if (isEnum(p)) return stepEnum(id, Math.sign(d), 'nudge' + id);
  const unit = p.max - p.min > 300 && !fine ? 8 : 1;
  edit(id, XD.get(cur, p) + d * unit, 'nudge' + id);
}

// ---------- drawing ----------
const LEVER_POS = (n) => (n === 2 ? [-1, 1] : [-1, 0, 1]);
function draw(id) {
  const c = controls.get(id);
  if (!c) return;
  const { p, el } = c, v = XD.get(cur, p), b = XD.get(base, p), dirty = v !== b;
  el.classList.toggle('dirty', dirty);
  c.val.textContent = XD.format(p, cur);
  if (c.kind === 'row') {
    c.input.value = String(v);
    return;
  }
  el.title = `${label(id)}  ${XD.format(p, cur)}`;
  if (c.kind === 'knob' || c.kind === 'enc') {
    el.style.setProperty('--angle', (300 * posOf(p, v) - 150).toFixed(1) + 'deg');
    el.style.setProperty('--ref', (300 * posOf(p, b) - 150).toFixed(1) + 'deg');
    const dial = el.firstElementChild;
    dial.setAttribute('aria-valuemin', isEnum(p) ? 0 : p.min);
    dial.setAttribute('aria-valuemax', isEnum(p) ? p.values.length - 1 : p.max);
    dial.setAttribute('aria-valuenow', isEnum(p) ? p.values.indexOf(v) : v);
    dial.setAttribute('aria-valuetext', XD.format(p, cur));
  } else if (c.kind === 'lever' || c.kind === 'fxon') {
    const order = c.kind === 'fxon' ? [null, 1, 0] : [...p.values].reverse(), pos = LEVER_POS(order.length);
    el.style.setProperty('--p', pos[Math.max(0, order.indexOf(v))]);
    el.style.setProperty('--rp', pos[Math.max(0, order.indexOf(b))]);
    for (const z of el.querySelectorAll('[data-v]')) z.setAttribute('aria-checked', String(Number(z.dataset.v) === v));
  } else if (c.kind === 'mlever') {
    const led = (x) => (id === 'vmType' && x === 0 ? 1 : x);
    for (const l of el.querySelectorAll('.lamp')) {
      const n = Number(l.dataset.v);
      l.classList.toggle('on', n === led(v));
      l.classList.toggle('blink', n === 1 && id === 'vmType' && v === 0);
      l.classList.toggle('ref', dirty && n === led(b));
      l.setAttribute('aria-pressed', String(n === led(v)));
    }
  }
}
function visibility() {
  for (const [id, c] of controls) {
    if (c.kind === 'row') continue;
    let show = XD.active(c.p, cur);
    for (const [tab, ids] of Object.entries(FX)) if (ids.includes(id)) show = show && tab === fxTab;
    if (/^multiShift/.test(id)) show = show && shift;
    if (/^multiShape/.test(id)) show = show && !shift;
    c.el.hidden = !show;
  }
  const sel = $('fxSel');
  sel.style.setProperty('--p', { mod: -1, rev: 0, del: 1 }[fxTab]);
  for (const b of sel.querySelectorAll('[data-tab]')) b.setAttribute('aria-checked', String(b.dataset.tab === fxTab));
  $('hwShift').classList.toggle('lit', shift);
  $('hwShift').setAttribute('aria-pressed', String(shift));
}
// Panel parts that show program data but are not edited here: TEMPO and the 16 step LEDs (sequence data, kept as is).
function drawExtras() {
  const bpm = (cur[164] | ((cur[165] & 15) << 8)) / 10;
  const t = $('tempo');
  t.style.setProperty('--angle', (300 * Math.min(1, Math.max(0, (bpm - 56) / 184)) - 150).toFixed(1) + 'deg');
  t.title = `TEMPO ${bpm.toFixed(1)}（シーケンスのデータ・保持のみ）`;
  const len = cur[166] >= 1 && cur[166] <= 16 ? cur[166] : 16, on = cur[170] | (cur[171] << 8);
  [...$('steps').children].forEach((b, i) => b.classList.toggle('on', i < len && !!(on & (1 << i))));
  const type = XD.get(cur, P.multiType), sel = P[MULTI_SEL[type]] || P.multiSelNoise;
  $('multiDisp').textContent = XD.format(sel, cur);
  $('multiDisp').classList.toggle('dirty', XD.get(cur, sel) !== XD.get(base, sel) || type !== XD.get(base, P.multiType));
  keyBase = 48 + 12 * ((XD.get(cur, P.octave) ?? 2) - 2);
}
function drawName() {
  const n = $('name');
  if (document.activeElement !== n) n.value = XD.getName(cur);
  $('oledName').textContent = XD.getName(cur) || ' ';
  $('oled').classList.toggle('dirtyname', XD.getName(cur) !== XD.getName(base));
  drawInfo();
}
function drawAll() {
  for (const id of controls.keys()) draw(id);
  drawName();
  visibility();
  drawExtras();
  drawProgram();
  counts();
  inspect();
}
function programNumber() { return source === 'MIDI' ? devProgram : list[index]?.number; }
function drawProgram() {
  $('oledNum').textContent = num(programNumber());
  $('source').textContent = source === 'MIDI' ? 'xd' + (version ? ' ' + version : '') : source;
  drawInfo();
}
function drawInfo() { $('progInfo').textContent = `${num(programNumber())} ${XD.getName(cur)}`; }
let oledTimer = 0;
function oled(html) {
  $('oledMsg').innerHTML = html;
  $('oled').classList.add('msg');
  clearTimeout(oledTimer);
  oledTimer = setTimeout(() => $('oled').classList.remove('msg'), 2600);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function counts() {
  const n = XD.diff(base, cur).length;
  $('changeCount').textContent = n ? String(n) : '';
  $('undo').disabled = locked || !history.length;
  $('redo').disabled = locked || !future.length;
  if ($('diffDlg').open) fillDiff();
}
function label(id) {
  if (id === 'name') return 'NAME';
  if (id === 'other') return 'SEQUENCE ほか';
  if (id === 'sequence') return 'SEQUENCE';
  const p = P[id];
  return p ? `${groupTitle(p)} ${p.label}` : id;
}
function inspect() {
  const p = P[selected];
  $('topic').textContent = label(selected);
  $('topic').title = p.tip || '';
  $('before').textContent = XD.format(p, base);
  $('after').textContent = XD.format(p, cur);
  const dirty = XD.get(cur, p) !== XD.get(base, p);
  $('after').classList.toggle('amber', dirty);
  $('revert').disabled = !dirty || locked;
  const en = isEnum(p);
  $('knobCtl').hidden = en;
  $('choices').hidden = !en;
  if (en) {
    if ($('choices').dataset.id !== selected) {
      $('choices').dataset.id = selected;
      $('choices').replaceChildren(...p.values.map((v, i) => {
        const b = document.createElement('button');
        b.textContent = p.opts[i];
        b.dataset.v = v;
        b.onclick = () => edit(p.id, v);
        return b;
      }));
    }
    for (const b of $('choices').children) b.setAttribute('aria-pressed', String(Number(b.dataset.v) === XD.get(cur, p)));
  } else {
    const r = $('range');
    r.min = p.min; r.max = p.max; r.value = XD.get(cur, p);
  }
}
function focusParam(id) {
  controls.get(selected)?.el.classList.remove('selected');
  selected = id;
  controls.get(id)?.el.classList.add('selected');
  inspect();
}
function changed(ids, fromDevice = false) {
  for (const id of ids) draw(id);
  if (ids.some((id) => ['multiType', 'modType', 'vmType', 'lfoMode', 'modOn', 'delOn', 'revOn', 'user1', 'user2'].includes(id) || id === 'name')) {
    for (const id of ['vmDepth', 'lfoRate', ...['user1', 'user2', 'user3', 'user4', 'user5', 'user6']]) draw(id);
    visibility();
  }
  if (ids.includes('name')) drawName();
  drawExtras();
  const last = ids.filter((id) => P[id]).at(-1);
  if (last) {
    oled(`${esc(label(last))} <b>${esc(XD.format(last, cur))}</b>${fromDevice ? ' ⇠' : ''}`);
    if (fromDevice && P[last].group !== 'program' && P[last].group !== 'control') focusParam(last);
  }
  counts();
  inspect();
}

// ---------- editing, undo ----------
function remember(key, snapshot = cur.slice()) {
  const t = performance.now();
  if (key && key === lastKey && t - lastTime < 1500) { lastTime = t; return; }
  history.push(snapshot);
  if (history.length > 300) history.shift();
  future.length = 0;
  lastKey = key; lastTime = t;
}
function edit(id, v, key = id) {
  if (locked) return;
  const p = P[id], next = cur.slice();
  XD.set(next, p, v);
  if (XD.get(next, p) === XD.get(cur, p)) return;
  remember(key);
  cur = next;
  changed([id]);
  if (linked()) queue(id);
}
function replace(next, key) {
  const prev = cur;
  remember(key);
  cur = next;
  drawAll();
  if (linked()) sendDiff(prev, cur);
}
function undo() {
  if (locked || !history.length) return;
  const prev = cur;
  future.push(cur.slice());
  cur = history.pop();
  lastKey = '';
  drawAll();
  oled('↶');
  if (linked()) sendDiff(prev, cur);
}
function redo() {
  if (locked || !future.length) return;
  const prev = cur;
  history.push(cur.slice());
  cur = future.pop();
  lastKey = '';
  drawAll();
  oled('↷');
  if (linked()) sendDiff(prev, cur);
}
function fillDiff() {
  const ids = XD.diff(base, cur);
  $('diffList').replaceChildren(...ids.map((id) => {
    const b = document.createElement('button'), s = document.createElement('span');
    b.textContent = label(id);
    s.textContent = id === 'name' ? `${XD.getName(base)} → ${XD.getName(cur)}` : P[id] ? `${XD.format(id, base)} → ${XD.format(id, cur)}` : '';
    b.append(s);
    b.onclick = () => revertOne(id);
    return b;
  }));
  if (!ids.length) $('diffList').textContent = '変更はありません';
  $('revertAll').disabled = !ids.length || locked;
}
function revertOne(id) {
  if (id === 'name') { remember('name'); XD.setName(cur, XD.getName(base)); changed(['name']); if (linked()) queue('name'); return; }
  if (id === 'other') {
    const next = cur.slice();
    const known = new Set([...Array(16).keys()]);
    for (const p of XD.PARAMS) { known.add(p.off); if (p.type === 'u10') known.add(p.off + 1); }
    for (let i = 0; i < next.length; i++) if (!known.has(i)) next[i] = base[i];
    return replace(next, 'revert-other');
  }
  edit(id, XD.get(base, P[id]), 'revert' + id);
}

// ---------- MIDI ----------
let access = null, input = null, output = null, channel = 0, live = false, version = '', globalInfo = null;
let devProgram = null, bankLsb = 0, readTimer = 0, blinkTimer = 0, rxOff = false;
const rx = XD.createReceiver();
let waiters = [];
let chain = Promise.resolve();
const linked = () => !!(output && live && !locked);
function exclusive(fn) {
  const run = chain.then(() => fn());
  chain = run.catch(() => {});
  return run;
}
function rejectWaiters(err) {
  for (const w of waiters) { clearTimeout(w.timer); w.reject(err); }
  waiters = [];
}
function expect(test, ms, what) {
  return new Promise((resolve, reject) => {
    const w = { test, resolve, reject };
    w.timer = setTimeout(() => { waiters = waiters.filter((x) => x !== w); reject(new Error(what + ' の応答がありません')); }, ms);
    waiters.push(w);
  });
}
function send(bytes) {
  if (!output) throw new Error('接続していません');
  output.send(bytes);
}
async function request(bytes, want, what, ms = 4000) {
  const promise = expect((r) => r.kind === 'bad' || (r.channel === channel && (want(r) || (r.kind === 'status' && !r.ok))), ms, what);
  send(bytes);
  const r = await promise;
  if (r.kind === 'bad') throw r.error;
  if (r.kind === 'status' && !r.ok && !want(r)) throw new Error(`${what}：本体がエラーを返しました（${r.text}）`);
  return r;
}
const readCurrent = async () => (await request(XD.request.current(channel), (r) => r.kind === 'current', '今の音')).data;
const readProgram = async (n) => (await request(XD.request.program(channel, n), (r) => r.kind === 'program' && r.number === n, '#' + num(n))).data;
const writeCurrent = (d) => request(XD.dumpCurrent(channel, XD.normalize(d)), (r) => r.kind === 'status', '送信');
const writeProgram = (n, d) => request(XD.dumpProgram(channel, n, XD.normalize(d)), (r) => r.kind === 'status', '書き込み', 8000);

function onSysex(data) {
  let r;
  try { r = XD.parseSysex(data); } catch (error) { r = { kind: 'bad', error }; }
  for (const w of waiters) if (w.test(r)) { clearTimeout(w.timer); waiters = waiters.filter((x) => x !== w); w.resolve(r); return; }
}
function onMessage(e) {
  const d = e.data;
  $('connect').classList.add('blink');
  clearTimeout(blinkTimer);
  blinkTimer = setTimeout(() => $('connect').classList.remove('blink'), 80);
  if (d[0] === 0xf0) return onSysex(d);
  if ((d[0] & 15) !== channel) return;
  const st = d[0] & 0xf0;
  if (st === 0x90 || st === 0x80) return keyLight(d[1] - keyBase, st === 0x90 && d[2] > 0);
  if (st === 0xe0) return showJoy(((d[1] | (d[2] << 7)) - 8192) / 8191, null);
  if (st === 0xb0) {
    if (d[1] === 32) { bankLsb = d[2]; return; }
    if (d[1] === 0) return;
    if (d[1] === 1) return showJoy(null, d[2] / 127);
    if (d[1] === 2) return showJoy(null, -d[2] / 127);
    deviceCC(d[1], d[2]);
  } else if (st === 0xc0) {
    devProgram = Math.min(4, bankLsb) * 100 + d[1];
    drawProgram();
    clearTimeout(readTimer);
    readTimer = setTimeout(readDevice, 150);
  }
}
function deviceCC(cc, x) {
  if (locked) return;
  const before = cur.slice();
  const ids = rx(cur, cc, x);
  if (!ids.length || same(before, cur)) return;
  remember('device', before);
  changed(ids, true);
}
const ccQueue = new Set(), sxQueue = new Set();
let ccTimer = 0, sxTimer = 0;
function queue(id) {
  const p = P[id];
  if (rxOff || (p && (p.sysex || (p.modType !== undefined && !XD.active(p, cur))))) {
    sxQueue.add(id);
    clearTimeout(sxTimer);
    sxTimer = setTimeout(flushSysex, 300);
    return;
  }
  ccQueue.add(id);
  if (!ccTimer) ccTimer = setTimeout(flushCC, 15);
}
function flushCC() {
  ccTimer = 0;
  const ids = [...ccQueue];
  ccQueue.clear();
  if (!linked()) return;
  const out = [];
  for (const id of ids) for (const m of (id === 'name' ? XD.nameMessages(cur, channel) : XD.messages(id, cur, channel)) || []) out.push(...m);
  try { if (out.length) send(out); } catch (err) { fault('送信できません：' + err.message); }
}
// Parameters without CC: read the instrument's edit buffer, change only them, send it back (40).
function flushSysex() {
  const ids = [...sxQueue];
  sxQueue.clear();
  if (!linked() || !ids.length) return;
  exclusive(async () => {
    const dev = await readCurrent();
    for (const id of ids) {
      if (id === 'name') XD.setName(dev, XD.getName(cur));
      else XD.set(dev, P[id], XD.get(cur, P[id]));
    }
    const r = await writeCurrent(dev);
    if (!r.ok) throw new Error(r.text);
    const last = ids.at(-1);
    oled(`${esc(label(last))} <b>${esc(last === 'name' ? XD.getName(cur) : XD.format(last, cur))}</b> SysEx`);
  }).catch((err) => status('SysEx 送信：' + err.message, true));
}
function sendDiff(a, b) {
  const ids = XD.diff(a, b);
  if (ids.includes('other')) return pushWhole(true);
  for (const id of ids) queue(id);
}
function pushWhole(quiet = false) {
  return exclusive(async () => {
    const r = await writeCurrent(cur);
    if (!r.ok) throw new Error(r.text);
    if (!quiet) status('⇡ 本体の編集中の音に送りました（保存はしていません）');
  }).catch((err) => status('⇡ ' + err.message, true));
}
function readDevice() {
  return exclusive(async () => {
    const data = await readCurrent();
    loadItems('MIDI', [{ data, number: devProgram }], 0, {}, false);
    status(`⇣ 本体の今の音を読みました${devProgram === null ? '' : '（#' + num(devProgram) + '）'}`);
  }).catch((err) => status('⇣ ' + err.message, true));
}
async function changeProgram(n) {
  if (!output) return;
  n = (n + 500) % 500;
  if (XD.diff(base, cur).length && !(await ask('音色を切り替え', '本体の編集中の変更は消えます。', '切り替え'))) return;
  try {
    send([0xb0 | channel, 0, 0]);
    send([0xb0 | channel, 32, Math.floor(n / 100)]);
    send([0xc0 | channel, n % 100]);
  } catch (err) { return fault(err.message); }
  devProgram = n;
  drawProgram();
  await wait(200);
  await readDevice();
}
function fault(msg) {
  disconnect();
  status(msg + '　● から接続し直してください', true);
}
function disconnect() {
  releaseAll();
  joySent = [8192, 0, 0];
  rejectWaiters(new Error('切断しました'));
  if (input) input.onmidimessage = null;
  if (!DEMO) { input?.close?.().catch(() => {}); output?.close?.().catch(() => {}); }
  input = output = null;
  live = false;
  version = '';
  syncUI();
}
function choosePorts() {
  const pick = (ports, prefer) => {
    const found = [...ports.values()].filter((p) => p.state !== 'disconnected');
    const xd = found.filter((p) => /minilogue\s*xd/i.test(p.name));
    return (xd.find((p) => prefer.test(p.name)) || xd[0] || null)?.id || '';
  };
  for (const [sel, ports, prefer] of [[$('inPort'), access.inputs, /KBD|KNOB/i], [$('outPort'), access.outputs, /SOUND/i]]) {
    const found = [...ports.values()].filter((p) => p.state !== 'disconnected');
    sel.replaceChildren(new Option('—', ''), ...found.map((p) => new Option(p.name, p.id)));
    sel.value = pick(ports, prefer);
  }
  $('found').textContent = $('inPort').value && $('outPort').value ? '✓ minilogue xd' : '入出力を選んでください';
  $('go').disabled = $('inPort').length < 2 || $('outPort').length < 2;
}
let midiSession = false;
async function getAccess() {
  if (DEMO) {
    window.xdMock = window.xdMock || new XDMock.MockMinilogueXD();
    return window.xdMock.access();
  }
  if (!navigator.requestMIDIAccess) throw new Error('このブラウザは Web MIDI に対応していません（PC の Chrome / Edge で開いてください）');
  const a = await navigator.requestMIDIAccess({ sysex: true });
  midiSession = true;
  return a;
}
function watchPorts() {
  access.onstatechange = (e) => { if ((e.port === input || e.port === output) && e.port.state === 'disconnected') fault('機器が外れました'); };
}
// keep: connect without reading the instrument (the screen stays) and with ⇄ off.
async function connect(keep = false) {
  const i = access.inputs.get($('inPort').value), o = access.outputs.get($('outPort').value);
  if (!i || !o) throw new Error('入力と出力を選んでください');
  disconnect();
  await Promise.all([i.open?.(), o.open?.()]);
  input = i; output = o;
  input.onmidimessage = onMessage;
  // Search Device finds the Global Channel; the chosen channel is the fallback.
  const echo = 0x10 + Math.floor(Math.random() * 0x60);
  const found = expect((r) => r.kind === 'search' && r.echo === echo && r.isXD, 1500, 'minilogue xd');
  send(XD.request.search(echo));
  try {
    const r = await found;
    channel = r.channel;
    version = r.version;
  } catch {
    channel = Number($('chSel').value);
  }
  $('chSel').value = String(channel);
  try {
    globalInfo = (await request(XD.request.global(channel), (r) => r.kind === 'global', 'Global', 3000)).global;
  } catch (err) {
    disconnect();
    throw new Error('minilogue xd が応答しません。入出力・チャンネル・ケーブルを確認してください');
  }
  rxOff = !!globalInfo && !globalInfo.rxCC;
  live = !keep;
  syncUI();
  if (!keep) await readDevice();
  const warn = [];
  if (rxOff) warn.push('本体の MIDI Rx CC がオフです（操作は SysEx で送ります）');
  if (globalInfo && !globalInfo.txCC) warn.push('本体の Tx CC がオフです（本体のつまみは画面に出ません）');
  if (warn.length) status(warn.join('　'), true);
}
function syncUI() {
  const on = !!output;
  $('connect').classList.toggle('online', on);
  $('connection').textContent = on ? `xd · ${channel + 1}` : 'MIDI';
  for (const id of ['read', 'push', 'live', 'save']) $(id).disabled = !on || locked;
  $('live').setAttribute('aria-pressed', String(on && live));
  $('disconnect').hidden = !on;
  $('libBackup').disabled = $('libRestore').disabled = !on || locked;
  if ($('measureBox')) $('measureBox').hidden = !on;
  for (const id of ['open', 'export', 'library', 'morph', 'match']) $(id).disabled = locked;
  $('ctl').inert = $('more').inert = locked;
  drawProgram();
  counts();
}

// ---------- programs: lists, files ----------
function loadItems(kind, items, i = 0, extra = {}, push = true) {
  source = kind;
  libFiles = extra.files || null;
  list = items.map((it) => ({ ...it, data: Uint8Array.from(it.data), orig: Uint8Array.from(it.orig || it.data) }));
  $('progSel').replaceChildren(...list.map((it, k) => new Option(`${num(it.number)}  ${nameOf(it.data)}`, String(k))));
  index = -1;
  choose(i, push);
}
function choose(i, push = true) {
  if (list[index]) list[index].data = cur.slice();
  index = i;
  const it = list[i];
  cur = it.data.slice();
  base = it.orig;
  history.length = future.length = 0;
  lastKey = '';
  $('progSel').value = String(i);
  $('progSel').disabled = list.length < 2;
  drawAll();
  oled(`${esc(source)} ${list.length > 1 ? `${i + 1}/${list.length}` : ''}`);
  if (push && linked() && source !== 'MIDI') pushWhole(true);
}
function step(d) {
  if (locked) return;
  if (source === 'MIDI' && output) return changeProgram((devProgram ?? 0) + d);
  if (list.length > 1) choose((index + d + list.length) % list.length);
}
function download(bytes, name) {
  window.xdLastDownload = { name, bytes };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
const fileName = (s) => (s || 'program').replace(/[\\/:*?"<>|]/g, '_').trim() || 'program';
async function readFiles(files) {
  const out = [];
  for (const f of files) {
    if (f.size > 16 * 1024 * 1024) throw new Error(f.name + '：大きすぎます');
    const r = await XD.readAny(f.name, new Uint8Array(await f.arrayBuffer()));
    out.push({ ...r, name: f.name });
  }
  return out;
}
async function openFile(f) {
  const [r] = await readFiles([f]);
  const items = r.programs.map((p) => ({ data: p.data, number: p.number, programmer: p.programmer, comment: p.comment }));
  loadItems('FILE', items, 0, { files: r.kind === 'lib' && items.length === XD.PROGRAM_COUNT ? r.files : null });
  status(`📂 ${f.name}　${items.length} 音${linked() ? '　（本体の編集中の音に送りました）' : ''}`);
}

// ---------- dialogs and jobs ----------
function status(msg, error = false) {
  $('status').textContent = msg;
  $('status').classList.toggle('error', error);
}
function ask(title, text, yes) {
  return new Promise((resolve) => {
    $('askTitle').textContent = title;
    $('askText').textContent = text;
    $('askYes').textContent = yes;
    const done = (v) => { $('askDlg').onclose = null; $('askDlg').close(); resolve(v); };
    $('askYes').onclick = () => done(true);
    $('askNo').onclick = () => done(false);
    $('askDlg').onclose = () => resolve(false);
    $('askDlg').showModal();
    $('askNo').focus();
  });
}
let job = null;
class Cancelled extends Error { constructor() { super('中止しました'); this.cancel = true; } }
function runJob(title, fn, midi = true) {
  if (job) return Promise.reject(new Error('処理中です'));
  const work = async () => {
    job = {
      cancelled: false, sent: false, answer: null,
      check() { if (this.cancelled) throw new Cancelled(); },
      say(t) { $('jobText').textContent = t; },
      progress(v, t) { if (v === null) $('progress').removeAttribute('value'); else $('progress').value = v; if (t) this.say(t); },
      noCancel() { $('cancel').disabled = true; },
      confirm(text, yes) {
        $('question').textContent = text;
        $('confirm').textContent = yes;
        $('confirm').hidden = false;
        const was = $('cancel').disabled;
        $('cancel').disabled = false;
        $('cancel').focus();
        return new Promise((resolve) => {
          this.answer = (v) => { this.answer = null; $('confirm').hidden = true; $('question').textContent = ''; $('cancel').disabled = was; resolve(v); };
          $('confirm').onclick = () => this.answer(true);
        });
      },
    };
    locked = true;
    syncUI();
    $('jobTitle').textContent = title;
    $('jobText').textContent = $('question').textContent = '';
    $('progress').removeAttribute('value');
    $('cancel').disabled = false;
    $('confirm').hidden = true;
    $('jobDlg').showModal();
    try {
      return await fn(job);
    } catch (err) {
      if (err.cancel) { status('× 中止しました'); return undefined; }
      throw new Error((job.sent ? '送信済み・未確認です。本体を確認してください。' : '') + err.message);
    } finally {
      $('jobDlg').close();
      job = null;
      locked = false;
      syncUI();
      drawAll();
    }
  };
  return midi ? exclusive(work) : work();
}
$('cancel').onclick = () => {
  if (!job) return;
  if (job.answer) return job.answer(false);
  job.cancelled = true;
  rejectWaiters(new Cancelled());
};
$('jobDlg').oncancel = (e) => { e.preventDefault(); if (!$('cancel').disabled) $('cancel').click(); };
function action(id, fn) {
  $(id).onclick = async () => {
    try { await fn(); } catch (err) { status(err.message, true); }
  };
}

// ---------- verified save ----------
async function saveToDevice(n, data, title) {
  const target = XD.normalize(XD.checkProgram(data));
  let ok = false;
  await runJob(title || `💾 #${num(n)}`, async (j) => {
    j.say('保存先を読んでいます…');
    const original = XD.normalize(await readProgram(n));
    j.check();
    await libAdd([{ data: original, number: n }], '上書き前');
    const yes = await j.confirm(`#${num(n)}\n今　${nameOf(original)}\n後　${nameOf(target)}\n\n今の音は ▤「上書き前」に控えました。`, '💾 上書き');
    if (!yes) throw new Cancelled();
    j.say('保存先を確認中…');
    const again = XD.normalize(await readProgram(n));
    if (!same(again, original)) throw new Error('保存先の中身が変わったため中止しました');
    j.noCancel();
    j.sent = true;
    j.say('書き込み中…');
    const st = await writeProgram(n, target);
    if (!st.ok) throw new Error('本体が受け付けませんでした（' + st.text + '）');
    j.say('読み返して照合中…');
    const back = XD.normalize(await readProgram(n));
    j.sent = false;
    const bad = XD.changedOffsets(back, target);
    if (bad.length) {
      const what = XD.describeOffsets(bad).map(label).join('、');
      let note = '';
      if (await j.confirm(`照合で違いがありました：${what}\n控えた元の音に戻しますか？`, '↺ 元に戻す')) {
        j.noCancel();
        j.sent = true;
        const st2 = await writeProgram(n, original);
        const chk = XD.normalize(await readProgram(n));
        j.sent = false;
        note = st2.ok && same(chk, original) ? '元の音に戻しました。' : '元に戻せませんでした。▤「上書き前」から戻してください。';
      }
      throw new Error(`#${num(n)} の照合が一致しません（${what}）。${note}`);
    }
    ok = true;
  });
  if (ok) status(`💾 #${num(n)}「${nameOf(target)}」を保存・照合しました。元の音は ▤「上書き前」にあります`);
  return ok;
}
action('saveGo', async () => {
  const n = Number($('slot').value) - 1;
  if (!(Number.isInteger(n) && n >= 0 && n < XD.PROGRAM_COUNT)) throw new Error('番号は 1〜500 です');
  $('saveDlg').close();
  const data = cur.slice();
  XD.setName(data, $('saveName').value);
  if (await saveToDevice(n, data)) {
    remember('save');
    cur = XD.normalize(data);
    base = cur.slice();
    if (list[index]) { list[index].orig = base; list[index].number = n; }
    if (source === 'MIDI') devProgram = n;
    drawAll();
  }
});
$('save').onclick = () => {
  const n = (source === 'MIDI' ? devProgram : list[index]?.number) ?? 0;
  $('slot').value = String(n + 1);
  $('saveName').value = XD.getName(cur);
  $('saveInfo').textContent = '';
  $('saveDlg').showModal();
};
$('slot').oninput = $('saveName').oninput = () => {
  const n = Number($('slot').value);
  $('saveInfo').textContent = n >= 1 && n <= 500 ? `#${num(n - 1)} ← ${XD.cleanName($('saveName').value) || '（名前なし）'}` : '1〜500';
};

// ---------- library (IndexedDB) ----------
let db = null, records = [], visible = [];
function openDB() {
  if (db) return Promise.resolve(db);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('minilogue-xd', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('programs', { keyPath: 'id', autoIncrement: true });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => { db = req.result; db.onversionchange = () => { db.close(); db = null; }; resolve(db); };
  });
}
async function tx(mode, fn) {
  const d = await openDB();
  return new Promise((resolve, reject) => {
    const t = d.transaction('programs', mode, { durability: 'strict' });
    const req = fn(t.objectStore('programs'));
    t.oncomplete = () => resolve(req?.result);
    t.onabort = t.onerror = () => reject(t.error || new Error('ライブラリに保存できません'));
  });
}
function libAdd(items, group, stamp = new Date().toISOString()) {
  return tx('readwrite', (s) => {
    for (const it of items) s.add({ name: XD.getName(it.data), number: it.number ?? null, data: Uint8Array.from(it.data), group, stamp, star: false, programmer: it.programmer || '', comment: it.comment || '' });
  });
}
const selectedRecord = () => visible.find((r) => String(r.id) === $('libList').value);
const batchKey = (r) => r.group + '|' + r.stamp;
function fillLibrary() {
  const q = $('query').value.trim().toLowerCase(), batch = $('batch').value;
  visible = records.filter((r) => (!batch || batchKey(r) === batch) && (!$('starOnly').checked || r.star) && `${r.name} ${num(r.number)} ${r.group}`.toLowerCase().includes(q));
  $('libList').replaceChildren(...visible.map((r) => new Option(`${r.star ? '★' : '　'} ${num(r.number)}  ${r.name.padEnd(12)}  ${r.group}  ${new Date(r.stamp).toLocaleString()}`, r.id)));
  $('count').textContent = `${visible.length} / ${records.length}`;
  const full = batch && visible.length === XD.PROGRAM_COUNT && new Set(visible.map((r) => r.number)).size === XD.PROGRAM_COUNT && visible.every((r) => r.number !== null);
  $('libLib').disabled = !full;
  $('libSyx').disabled = !visible.length;
  $('libOpenBatch').disabled = !batch || !visible.length;
  librarySelection();
}
function librarySelection() {
  const r = selectedRecord();
  for (const id of ['libLoad', 'libStar', 'libDelete']) $(id).disabled = !r;
  $('libRestore').disabled = !r || r.number === null || !output || locked;
}
async function refreshLibrary() {
  records = await tx('readonly', (s) => s.getAll());
  records.sort((a, b) => b.stamp.localeCompare(a.stamp) || (a.number ?? 999) - (b.number ?? 999));
  const keep = $('batch').value;
  const batches = new Map(records.map((r) => [batchKey(r), r]));
  $('batch').replaceChildren(new Option('すべて', ''), ...[...batches].map(([k, r]) => new Option(`${r.group}  ${new Date(r.stamp).toLocaleString()}`, k)));
  if (batches.has(keep)) $('batch').value = keep;
  fillLibrary();
}
for (const id of ['query', 'batch', 'starOnly']) $(id).oninput = fillLibrary;
$('libList').onchange = librarySelection;
$('libList').ondblclick = () => $('libLoad').click();
action('library', async () => { $('libDlg').showModal(); await refreshLibrary(); });
action('libLoad', () => {
  const r = selectedRecord();
  loadItems('LIB', [{ data: r.data, number: r.number, programmer: r.programmer, comment: r.comment }]);
  $('libDlg').close();
  status(`▤ ${r.name || '（名前なし）'} を開きました${linked() ? '（本体の編集中の音に送りました）' : ''}`);
});
action('libOpenBatch', () => {
  const items = [...visible].sort((a, b) => (a.number ?? 999) - (b.number ?? 999));
  loadItems('LIB', items.map((r) => ({ data: r.data, number: r.number, programmer: r.programmer, comment: r.comment })));
  $('libDlg').close();
  status(`▤ ${items.length} 音を一覧で開きました（‹ › で切り替え）`);
});
action('libAdd', async () => {
  await libAdd([{ data: cur, number: list[index]?.number ?? null }], '手動');
  await refreshLibrary();
  status(`▤ ${nameOf(cur)} を追加しました`);
});
action('libStar', async () => {
  const r = selectedRecord();
  await tx('readwrite', (s) => s.put({ ...r, star: !r.star }));
  await refreshLibrary();
  $('libList').value = String(r.id);
  librarySelection();
});
action('libDelete', async () => {
  const r = selectedRecord();
  if (!(await ask('🗑 削除', `${num(r.number)} ${r.name}（${r.group}）`, '削除'))) return;
  await tx('readwrite', (s) => s.delete(r.id));
  await refreshLibrary();
});
action('libBackup', () => runJob(`⇊ 全 ${XD.PROGRAM_COUNT} 音を控える`, async (j) => {
  const items = [];
  for (let n = 0; n < XD.PROGRAM_COUNT; n++) {
    j.check();
    j.progress(n / XD.PROGRAM_COUNT, `#${num(n)}　${n} / ${XD.PROGRAM_COUNT}`);
    let data;
    try { data = await readProgram(n); } catch (err) { if (err.cancel) throw err; j.check(); data = await readProgram(n); }
    items.push({ data, number: n });
  }
  j.noCancel();
  j.progress(1, '保存中…');
  await libAdd(items, '全体');
  await refreshLibrary();
  $('batch').value = batchKey(records[0]);
  fillLibrary();
  status(`⇊ ${items.length} 音をライブラリに控えました`);
}));
action('libRestore', async () => {
  const r = selectedRecord();
  $('libDlg').close();
  await saveToDevice(r.number, r.data, `↺💾 #${num(r.number)}`);
});
$('libImport').onclick = () => $('libFile').click();
$('libFile').onchange = async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  try {
    let n = 0;
    for (const r of await readFiles(files)) { await libAdd(r.programs, '📥 ' + r.name); n += r.programs.length; }
    await refreshLibrary();
    status(`📥 ${n} 音を追加しました`);
  } catch (err) { status('📥 ' + err.message, true); }
};
action('libSyx', () => {
  const items = [...visible].sort((a, b) => (a.number ?? 999) - (b.number ?? 999)).map((r) => ({ data: r.data, number: r.number }));
  download(XD.writeSyx(items, channel), visible.length === 1 ? fileName(visible[0].name) + '.syx' : 'minilogue-xd-' + items.length + '.syx');
});
action('libLib', async () => {
  const items = [...visible].sort((a, b) => a.number - b.number);
  download(await XD.writeLibraryFile(items), 'minilogue-xd-backup.mnlgxdlib');
});

// ---------- export ----------
$('export').onclick = () => {
  const lib = !!libFiles && list.length === XD.PROGRAM_COUNT;
  $('exLib').hidden = !lib;
  $('exNote').textContent = lib ? '.mnlgxdlib はお気に入り・音律を元のファイルのまま保ちます。' : '';
  $('exportDlg').showModal();
};
action('exProg', async () => {
  const it = list[index] || {};
  download(await XD.writeProgramFile(cur, { programmer: it.programmer, comment: it.comment }), fileName(XD.getName(cur)) + '.mnlgxdprog');
  $('exportDlg').close();
});
action('exSyx', () => {
  download(Uint8Array.from(XD.dumpCurrent(channel, cur)), fileName(XD.getName(cur)) + '.syx');
  $('exportDlg').close();
});
action('exLib', async () => {
  list[index].data = cur.slice();
  download(await XD.writeLibraryFile(list.map((it) => ({ data: it.data, programmer: it.programmer, comment: it.comment })), libFiles), 'minilogue-xd.mnlgxdlib');
  $('exportDlg').close();
});

// ---------- morph ----------
let A = null, B = null, morphBase = null;
function morphReady() {
  $('nameA').textContent = A ? nameOf(A.data) + (A.tag ? ' · ' + A.tag : '') : '—';
  $('nameB').textContent = B ? nameOf(B.data) + (B.tag ? ' · ' + B.tag : '') : '—';
  $('mix').disabled = !A || !B;
}
$('morph').onclick = () => {
  if (!A) A = { data: base.slice(), tag: '読込時' };
  if (!B) B = { data: cur.slice(), tag: '今' };
  morphBase = null;
  morphReady();
  $('morphDlg').showModal();
};
$('setA').onclick = () => { A = { data: cur.slice(), tag: '' }; $('mix').value = 0; $('ratio').textContent = '0%'; morphReady(); };
$('setB').onclick = () => { B = { data: cur.slice(), tag: '' }; $('mix').value = 100; $('ratio').textContent = '100%'; morphReady(); };
$('mix').oninput = () => {
  if (!A || !B || locked) return;
  const t = Number($('mix').value) / 100;
  $('ratio').textContent = $('mix').value + '%';
  morphBase = morphBase || cur.slice();
  replace(XD.morph(A.data, B.data, t, morphBase), 'morph');
  oled(`◐ ${$('mix').value}%`);
};
$('mix').onchange = () => { morphBase = null; };

// ---------- sound matching ----------
let audio = null, buffer = null, fit = null, viewStart = 0, viewEnd = 0, anchor = null, playing = null;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (window.XDMatch) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(src + ' を読めません'));
    document.head.append(s);
  });
}
async function audioReady(resume = true) {
  audio = audio || new AudioContext();
  if (resume && audio.state === 'suspended') await audio.resume();
}
action('match', async () => { await loadScript('match.js'); $('matchDlg').showModal(); syncUI(); });
$('audioOpen').onclick = () => $('audioFile').click();
function waveTime(e) {
  const r = $('wave').getBoundingClientRect();
  return viewStart + clamp01((e.clientX - r.left) / r.width) * (viewEnd - viewStart);
}
function drawWave(full = true) {
  const c = $('wave'), g = c.getContext('2d'), w = c.width, h = c.height, span = viewEnd - viewStart;
  if (full) {
    const d = buffer.getChannelData(0);
    g.fillStyle = '#101113'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#6fe3d6';
    const stride = (span * buffer.sampleRate) / w;
    for (let i = 0; i < w; i++) {
      let peak = 0;
      const s0 = Math.floor(viewStart * buffer.sampleRate + i * stride);
      for (let j = 0; j < stride && s0 + j < d.length; j += Math.max(1, Math.floor(stride / 100))) peak = Math.max(peak, Math.abs(d[s0 + j]));
      g.fillRect(i, ((1 - peak) * h) / 2, 1, Math.max(1, peak * h));
    }
    drawWave.bg = g.getImageData(0, 0, w, h);
  } else g.putImageData(drawWave.bg, 0, 0);
  const x = ((Number($('from').value) - viewStart) / span) * w, x2 = ((Number($('to').value) - viewStart) / span) * w;
  g.fillStyle = '#ffad6650'; g.fillRect(x, 0, x2 - x, h);
  g.strokeStyle = '#ffad66'; g.lineWidth = 3; g.strokeRect(x, 0, Math.max(2, x2 - x), h);
}
function clearFit() { fit = null; $('result').textContent = ''; $('preview').disabled = $('applyFit').disabled = $('measure').disabled = true; }
function setClip(a, b) {
  clearFit();
  $('from').value = Math.min(a, b).toFixed(2);
  $('to').value = Math.max(a, b).toFixed(2);
  drawWave(false);
}
$('wave').onpointerdown = (e) => { if (!buffer || e.button !== 0) return; $('wave').setPointerCapture(e.pointerId); anchor = waveTime(e); };
$('wave').onpointermove = (e) => { if (anchor !== null) setClip(anchor, waveTime(e)); };
$('wave').onlostpointercapture = () => { anchor = null; };
for (const id of ['from', 'to']) $(id).oninput = () => { clearFit(); drawWave(false); };
function clipRange(limit = true) {
  const a = $('from').valueAsNumber, b = $('to').valueAsNumber;
  if (!(a >= 0 && b <= buffer.duration + 1e-6 && b - a >= 0.2) || (limit && b - a > 2.00001)) throw new Error('0.2〜2 秒の区間を選んでください');
  return [a, b];
}
action('zoom', () => { [viewStart, viewEnd] = clipRange(false); drawWave(); });
action('whole', () => { viewStart = 0; viewEnd = buffer.duration; drawWave(); });
$('audioFile').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  clearFit();
  try {
    await audioReady(false);
    const decoded = await audio.decodeAudioData(await f.arrayBuffer());
    if (decoded.duration < 0.2) throw new Error('0.2 秒以上の音源を選んでください');
    buffer = decoded;
    viewStart = 0; viewEnd = buffer.duration;
    $('clip').hidden = false;
    $('audioName').textContent = `${f.name}　${buffer.duration.toFixed(2)} s`;
    drawWave();
    setClip(0, Math.min(1.5, buffer.duration));
  } catch (err) { e.target.value = ''; status('〰 ' + err.message, true); }
};
async function play(data, offset, duration, gain) {
  await audioReady();
  playing?.stop();
  const src = audio.createBufferSource(), g = audio.createGain();
  src.buffer = data; g.gain.value = gain;
  src.connect(g).connect(audio.destination);
  src.start(0, offset, duration);
  playing = src;
}
async function resample(data, start, length, ch = 0) {
  const ctx = new OfflineAudioContext(1, length, XDMatch.RATE);
  const src = ctx.createBufferSource(), split = ctx.createChannelSplitter(data.numberOfChannels);
  src.buffer = data;
  src.connect(split);
  split.connect(ctx.destination, Math.min(ch, data.numberOfChannels - 1));
  src.start(0, start);
  return (await ctx.startRendering()).getChannelData(0);
}
action('listen', () => { const [a, b] = clipRange(); return play(buffer, a, b - a, 0.55); });
action('preview', () => {
  const s = XDMatch.render(fit.params, fit.hz, fit.length);
  const d = audio.createBuffer(1, s.length, XDMatch.RATE);
  d.copyToChannel(s, 0);
  const peak = s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return play(d, 0, d.duration, 0.4 / Math.max(0.01, peak));
});
function applyFit() {
  const next = XDMatch.apply(cur, fit.params);
  XD.setName(next, 'Match ' + fit.note.name);
  replace(next, 'match');
  status(`〰 ${fit.note.name}（${Math.round(fit.hz)} Hz）の鍵盤で近い音になります。目安です`);
}
action('applyFit', applyFit);
async function analyzeSamples(samples, stereo = 0) {
  const result = await runJob('〰 推定中', async (j) => XDMatch.estimate(samples, (n) => { j.check(); j.say(`${n} 候補を比較`); }), false);
  if (!result) return null;
  fit = result;
  $('result').textContent = `${fit.note.name} · ${Math.round(fit.hz)} Hz · ${fit.steps} 候補\n${XDMatch.notes(fit, stereo)}`;
  $('preview').disabled = $('applyFit').disabled = false;
  $('measure').disabled = !output || !$('mic').value;
  applyFit();
  return fit;
}
action('analyze', async () => {
  const [a, b] = clipRange(), length = Math.round((b - a) * XDMatch.RATE);
  let samples = await resample(buffer, a, length), stereo = 0;
  if (buffer.numberOfChannels > 1) {
    const right = await resample(buffer, a, length, 1);
    let l = 0, r = 0, d = 0;
    for (let i = 0; i < length; i++) { l += samples[i] ** 2; r += right[i] ** 2; d += (samples[i] - right[i]) ** 2; }
    stereo = d / (l + r || 1);
    if (r > l) samples = right;
  }
  await analyzeSamples(samples, stereo);
});
function recordingInput(deviceId) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('録音には HTTPS または localhost で開いてください');
  return navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
}
action('inputs', async () => {
  const s = await recordingInput();
  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    $('mic').replaceChildren(...devs.map((d, i) => new Option(d.label || `入力 ${i + 1}`, d.deviceId)));
    $('measure').disabled = !fit || !output;
  } finally { s.getTracks().forEach((t) => t.stop()); }
});
// Plays the estimate on the instrument (edit buffer only), records it and nudges CUTOFF toward the source brightness.
action('measure', () => runJob('🎙 実機で補正', async (j) => {
  if (!fit || !output || !$('mic').value) throw new Error('推定・接続・録音入力が必要です');
  if (!window.MediaRecorder) throw new Error('このブラウザは録音できません');
  await audioReady(false);
  playing?.stop();
  const stream = await recordingInput($('mic').value), note = fit.note.midi, lines = [];
  let sounding = false, unsent = true;
  try {
    for (let round = 1; round <= 3; round++) {
      j.check();
      const st = await writeCurrent(cur);
      if (!st.ok) throw new Error(st.text);
      unsent = false;
      await wait(150);
      const chunks = [], rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => chunks.push(e.data);
      j.say(`ノート ${fit.note.name} を録音中… ${round}/3`);
      rec.start();
      send([0x90 | channel, note, 96]); sounding = true;
      await wait((1000 * fit.length * XDMatch.GATE) / XDMatch.RATE);
      send([0x80 | channel, note, 0]); sounding = false;
      await wait((1000 * fit.length * (1 - XDMatch.GATE)) / XDMatch.RATE + 150);
      await new Promise((resolve, reject) => { rec.onstop = resolve; rec.onerror = (e) => reject(e.error); rec.stop(); });
      j.check();
      const take = await audio.decodeAudioData(await new Blob(chunks).arrayBuffer());
      let best = null;
      for (let ch = 0; ch < take.numberOfChannels; ch++) {
        const d = await resample(take, 0, fit.length, ch), power = d.reduce((s, v) => s + v * v, 0);
        if (!best || power > best.power) best = { d, power };
      }
      const pitch = XDMatch.pitchOf(best.d);
      if (pitch.clarity < 0.5 || Math.abs(Math.log2(pitch.hz / fit.hz)) > 0.12) throw new Error('録音の音程が合いません。配線と入力を確認してください（補正していません）');
      const got = XDMatch.features(best.d, pitch.hz), ratio = Math.log2(fit.target.brightness / got.brightness);
      lines.push(`明るさ ${Math.round(fit.target.brightness)} / 実機 ${Math.round(got.brightness)} Hz`);
      if (Math.abs(ratio) < 0.06) break;
      remember('measure');
      XD.set(cur, P.cutoff, XD.get(cur, P.cutoff) + Math.max(-160, Math.min(160, Math.round(ratio * 110))));
      changed(['cutoff']);
      unsent = true;
    }
    if (unsent) { const st = await writeCurrent(cur); if (!st.ok) throw new Error(st.text); }
  } finally {
    stream.getTracks().forEach((t) => t.stop());
    if (sounding) send([0x80 | channel, note, 0]);
  }
  $('result').textContent += '\n' + lines.join('\n') + '\nCUTOFF を実機に合わせました';
}));

// ---------- hardware-only parts: PROGRAM/VALUE, EDIT MODE, keyboard, joystick ----------
let progTurned = false;
function bindProgramKnob() {
  const k = $('progKnob');
  let g = null;
  k.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    progTurned = false;
    g = { pid: e.pointerId, x: e.clientX, y: e.clientY, acc: 0, mouse: e.pointerType === 'mouse' };
  });
  k.addEventListener('pointermove', (e) => {
    if (!g || g.pid !== e.pointerId) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    g.x = e.clientX; g.y = e.clientY;
    g.acc += g.mouse ? dx - dy : dx;
    // Capture only once it turns, so a plain press still clicks the left/right half (prev/next).
    if (!g.captured && Math.abs(g.acc) > 4) { g.captured = true; try { k.setPointerCapture(e.pointerId); } catch { /* gone */ } }
    const n = Math.trunc(g.acc / 22);
    if (n) { g.acc -= n * 22; progTurned = true; spin(k, n); step(Math.sign(n)); }
  });
  for (const t of ['pointerup', 'pointercancel']) k.addEventListener(t, () => { g = null; setTimeout(() => { progTurned = false; }, 0); });
  k.addEventListener('wheel', (e) => {
    if (document.activeElement !== k && !k.contains(document.activeElement)) return;
    e.preventDefault();
    spin(k, e.deltaY < 0 ? 1 : -1);
    step(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  k.addEventListener('keydown', (e) => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); spin(k, d); step(d); }
  });
}
function spin(k, n) {
  k.spun = (k.spun || 0) + n * 18;
  k.style.setProperty('--angle', k.spun + 'deg');
}
function toggleEdit(open = $('moreBox').hidden) {
  $('moreBox').hidden = !open;
  $('hwEdit').classList.toggle('lit', open);
  $('hwEdit').setAttribute('aria-pressed', String(open));
  if (open) $('moreBox').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
// Keys and joystick play the instrument (notes, pitch bend, CC1/CC2); they never change stored data.
// A key remembers the note and channel it started, so OCTAVE or program changes while held cannot strand a note.
const held = new Map();
let joyX = 0, joyY = 0, joySent = [8192, 0, 0], joyFrame = 0, joyPid = null;
function keyLight(k, on) {
  const el = $('keys').children[k];
  if (el) el.classList.toggle('down', on);
}
function play(bytes, quiet) {
  if (!output) return;
  try { send(bytes); } catch (err) { if (!quiet) fault(err.message); }
}
function press(pid, k) {
  const n = keyBase + k;
  held.set(pid, { k, n, ch: channel });
  keyLight(k, true);
  if (n >= 0 && n <= 127) play([0x90 | channel, n, 100]);
}
function lift(pid, quiet = false) {
  const h = held.get(pid);
  if (!h) return;
  held.delete(pid);
  keyLight(h.k, false);
  if (h.n >= 0 && h.n <= 127) play([0x80 | h.ch, h.n, 64], quiet);
}
// Before disconnecting or when the page loses focus: stop our own notes and return the stick.
function releaseAll() {
  for (const pid of [...held.keys()]) lift(pid, true);
  if (joyPid !== null || joyX || joyY) {
    joyPid = null;
    $('joy').classList.remove('held');
    showJoy(0, 0);
    cancelAnimationFrame(joyFrame);
    sendJoy(true);
  }
}
function bindKeys() {
  const host = $('keys');
  const keyAt = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#keys [data-k]');
    return el ? Number(el.dataset.k) : null;
  };
  host.addEventListener('pointerdown', (e) => {
    const k = keyAt(e);
    if (k === null || e.button > 0) return;
    try { host.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    lift(e.pointerId);
    press(e.pointerId, k);
  });
  host.addEventListener('pointermove', (e) => {
    if (!held.has(e.pointerId)) return;
    const k = keyAt(e);
    if (k === held.get(e.pointerId).k) return;
    lift(e.pointerId);
    if (k !== null) press(e.pointerId, k);
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) host.addEventListener(t, (e) => lift(e.pointerId));
}
function showJoy(x, y) {
  if (x !== null) joyX = Math.max(-1, Math.min(1, x));
  if (y !== null) joyY = Math.max(-1, Math.min(1, y));
  $('joy').style.setProperty('--jx', joyX.toFixed(3));
  $('joy').style.setProperty('--jy', (-joyY).toFixed(3));
}
function sendJoy(quiet = false) {
  joyFrame = 0;
  if (!output) return;
  const pb = Math.max(0, Math.min(16383, Math.round(8192 + joyX * 8191))), up = Math.round(Math.max(0, joyY) * 127), dn = Math.round(Math.max(0, -joyY) * 127);
  if (pb !== joySent[0]) play([0xe0 | channel, pb & 127, pb >> 7], quiet);
  if (up !== joySent[1]) play([0xb0 | channel, 1, up], quiet);
  if (dn !== joySent[2]) play([0xb0 | channel, 2, dn], quiet);
  joySent = [pb, up, dn];
}
function bindJoystick() {
  const j = $('joy');
  const move = (e) => {
    const r = j.getBoundingClientRect(), half = r.width / 2;
    let x = (e.clientX - r.left - half) / (half * 0.62), y = -(e.clientY - r.top - half) / (half * 0.62);
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    showJoy(x, y);
    if (!joyFrame) joyFrame = requestAnimationFrame(() => sendJoy());
  };
  j.addEventListener('pointerdown', (e) => { joyPid = e.pointerId; j.setPointerCapture(joyPid); j.classList.add('held'); move(e); e.preventDefault(); });
  j.addEventListener('pointermove', (e) => { if (e.pointerId === joyPid) move(e); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) j.addEventListener(t, (e) => {
    if (e.pointerId !== joyPid) return;
    joyPid = null;
    j.classList.remove('held');
    showJoy(0, 0);
    if (!joyFrame) joyFrame = requestAnimationFrame(() => sendJoy());
  });
  window.addEventListener('blur', releaseAll);
  window.addEventListener('pagehide', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
}

// ---------- wiring ----------
build();
for (let i = 0; i < 16; i++) $('chSel').add(new Option(String(i + 1), String(i)));
$('prev').onclick = () => { if (!progTurned) step(-1); };
$('next').onclick = () => { if (!progTurned) step(1); };
bindProgramKnob();
bindKeys();
bindJoystick();
$('hwEdit').onclick = () => toggleEdit();
$('hwExit').onclick = () => { toggleEdit(false); if (shift) { shift = false; visibility(); } document.activeElement?.blur?.(); };
$('hwShift').onclick = () => { shift = !shift; visibility(); oled(shift ? 'SHIFT' : ''); };
$('hwWrite').onclick = () => ($('save').disabled ? status('💾 WRITE は本体と接続中に使えます', true) : $('save').click());
for (const id of ['hwMotion', 'hwPlay', 'hwRec', 'hwRest']) $(id).onclick = () => status('シーケンスは保持のみです（この画面では再生・編集しません）');
$('moreClose').onclick = () => toggleEdit(false);
$('progSel').onchange = (e) => (source === 'MIDI' ? null : choose(Number(e.target.value)));
$('name').oninput = () => {
  if (locked) return;
  remember('name');
  XD.setName(cur, $('name').value);
  changed(['name']);
  if (linked()) queue('name');
};
$('name').onblur = drawName;
$('range').oninput = () => edit(selected, Number($('range').value), 'range' + selected);
$('minus').onclick = () => nudge(selected, -1, true);
$('plus').onclick = () => nudge(selected, 1, true);
$('revert').onclick = () => revertOne(selected);
$('undo').onclick = undo;
$('redo').onclick = redo;
$('changes').onclick = () => { fillDiff(); $('diffDlg').showModal(); };
$('revertAll').onclick = () => { replace(base.slice(), 'revert-all'); fillDiff(); };
$('helpBtn').onclick = () => $('help').showModal();
for (const c of document.querySelectorAll('.close')) c.onclick = () => c.closest('dialog').close();
$('open').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try { await openFile(f); } catch (err) { status('📂 ' + err.message, true); }
};
$('connect').onclick = () => { $('midiError').textContent = ''; $('midiDlg').showModal(); };
$('ports').onclick = async () => {
  $('midiError').textContent = '';
  $('ports').disabled = true;
  try {
    access = await getAccess();
    watchPorts();
    choosePorts();
    $('portBox').hidden = false;
  } catch (err) { $('midiError').textContent = err.message; }
  finally { $('ports').disabled = false; }
};
for (const id of ['inPort', 'outPort']) $(id).onchange = () => { $('go').disabled = !$('inPort').value || !$('outPort').value; };
$('go').onclick = async () => {
  $('go').disabled = true;
  $('midiError').textContent = '';
  try { await connect(); $('midiDlg').close(); } catch (err) { $('midiError').textContent = err.message; }
  finally { $('go').disabled = false; }
};
$('disconnect').onclick = () => { disconnect(); $('midiDlg').close(); status('切断しました'); };
$('read').onclick = async () => {
  if (XD.diff(base, cur).length && !(await ask('⇣ 読み直す', '画面の変更は消えます（↶ で戻せません）。', '読む'))) return;
  readDevice();
};
$('push').onclick = () => pushWhole();
$('live').onclick = () => {
  live = !live;
  syncUI();
  status(live ? '⇄ 操作をそのまま本体の編集中の音へ送ります' : '⇄ 送信を止めました（本体の操作は表示します）');
};
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input[type=text],input[type=search],input[type=number]') || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); }
});

const demos = XDMock.demoPrograms().slice(0, 10).map((data, i) => ({ data, number: i }));
loadItems('DEMO', demos);
focusParam('cutoff');
syncUI();
status(DEMO ? 'デモ：● → 🔍 → 接続 で仮想の minilogue xd につながります' : '● から minilogue xd と接続します。📂 でファイルも開けます');

// ---------- local AI link: only with ?ai on this computer (tools/synth-bridge/link.js) ----------
// Program parameters before the sequence area only (offset < 156): the sequence and arpeggio data stay as they are.
// Changes show on screen; the instrument gets them only through push(), for an explicit, matching send target.
if (new URLSearchParams(location.search).has('ai') && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) {
  const AI = XD.PARAMS.filter((p) => p.off < 156);
  const valueOf = (p, b) => {
    const v = XD.get(b, p);
    if (!p.opts) return v;
    const i = p.values.indexOf(v);
    return i >= 0 ? p.opts[i] : XD.format(p, b);
  };
  const idle = () => { if (locked) throw new Error('エディターが処理中です'); };
  const alive = (ports) => [...ports.values()].filter((p) => p.state !== 'disconnected');
  window.synthAdapter = {
    model: 'minilogue xd',
    notes: [
      '数値は本体の内部値（多くは 0〜1023、PITCH / EG INT / LFO INT は 512 が中央）。display は画面の表示',
      'シーケンスとアルペジオの設定（156 バイト目以降）は変えません',
      '送信は SysEx 40（本体の編集中の音）で全パラメーターを送り、読み返して照合します。保存はしません',
    ],
    params: () => AI.map((p) => ({
      name: p.id, group: groupTitle(p), label: p.label, tip: p.tip,
      ...(p.opts ? { kind: 'enum', options: [...p.opts] } : { kind: 'number', min: p.min, max: p.max, step: 1, ...(p.center !== undefined && { center: p.center }) }),
      ...(!XD.active(p, cur) && { active: false }),
    })),
    read: (b = cur) => Object.fromEntries(AI.map((p) => [p.id, valueOf(p, b)])),
    display: (id, b = cur) => XD.format(id, b),
    name: (b = cur) => XD.getName(b),
    snapshot: () => cur.slice(),
    baseline: () => base,
    same: (a, b) => XD.getName(a) === XD.getName(b) && AI.every((p) => XD.get(a, p) === XD.get(b, p)),
    compose(mode, values, name) {
      const next = cur.slice();
      if (mode === 'new') next.set(XD.initProgram().subarray(0, 156));
      for (const [id, v] of Object.entries(values)) {
        const p = P[id];
        XD.set(next, p, p.opts ? p.values[p.opts.indexOf(v)] : v);
      }
      if (name !== undefined) {
        if (XD.cleanName(name) !== name) throw new Error('name は 12 文字まで（英数字と一部の記号）');
        XD.setName(next, name);
      }
      return next;
    },
    show(next) {
      idle();
      remember('');
      cur = next;
      drawAll();
    },
    connection: () => ({
      connected: !!output, out: output?.name ?? null, in: input?.name ?? null, ch: output ? channel + 1 : null,
      live: !!(output && live), busy: locked, session: midiSession, ...(DEMO && { demo: true }),
    }),
    verifies: true,
    // Whole sound into the edit buffer: read it, replace the parameters and the name, write, read back.
    // deviceBefore is the sound actually read just before writing (undo returns the instrument to it).
    push(snap) {
      idle();
      if (!output) throw new Error('本体に接続していません');
      return exclusive(async () => {
        let dev;
        try { dev = await readCurrent(); } catch (err) { throw Object.assign(err, { written: false }); }
        const next = dev.slice();
        for (const p of AI) XD.set(next, p, XD.get(snap, p));
        XD.setName(next, XD.getName(snap));
        let r;
        try { r = await writeCurrent(next); } catch (err) { throw Object.assign(err, { written: true, deviceBefore: dev }); }
        if (!r.ok) throw Object.assign(new Error('本体がエラーを返しました（' + r.text + '）'), { written: false, deviceBefore: dev });
        let back;
        try { back = await readCurrent(); } catch (err) { throw Object.assign(new Error('読み返せません：' + err.message), { written: true, deviceBefore: dev }); }
        const mismatch = AI.filter((p) => XD.get(back, p) !== XD.get(snap, p)).map((p) => p.id);
        if (XD.getName(back) !== XD.getName(snap)) mismatch.push('name');
        const sequenceKept = same(back.subarray(156), XD.normalize(dev).subarray(156));
        const good = !mismatch.length && sequenceKept;
        status(`⇡ AI の音を本体の編集中の音へ（保存なし）${good ? ' ✓' : ' ✗ 照合不一致'}`, !good);
        return {
          method: 'SysEx 40（編集中の音・保存なし）', params: AI.length, verified: !mismatch.length, ...(mismatch.length && { mismatch }),
          sequenceKept, deviceBefore: dev,
        };
      });
    },
    async release() {
      idle();
      disconnect();
      return { reload: midiSession };
    },
    async take({ port, in: inName, ch }) {
      idle();
      access = await getAccess();
      watchPorts();
      choosePorts();
      const outs = alive(access.outputs).filter((p) => p.name === port);
      if (outs.length !== 1) throw new Error(`出力「${port}」が見つかりません（${alive(access.outputs).map((p) => p.name).join(' / ') || 'なし'}）`);
      let ins = alive(access.inputs).filter((p) => (inName ? p.name === inName : /minilogue\s*xd/i.test(p.name)));
      if (!inName && ins.length > 1) ins = ins.filter((p) => /KBD|KNOB/i.test(p.name));
      if (ins.length !== 1) throw new Error(inName ? `入力「${inName}」が見つかりません` : '入力を --in で指定してください');
      $('outPort').value = outs[0].id;
      $('inPort').value = ins[0].id;
      $('chSel').value = String(ch - 1);
      await connect(true);
      if (channel !== ch - 1) {
        const actual = channel + 1;
        disconnect();
        throw new Error(`本体の MIDI チャンネルは ${actual} です（指定 ${ch}）`);
      }
      const dev = await exclusive(readCurrent);
      const differs = AI.filter((p) => XD.get(dev, p) !== XD.get(cur, p)).length + (XD.getName(dev) === XD.getName(cur) ? 0 : 1);
      status(`⇄ ${output.name} · ch ${ch}（画面はそのまま・送信は AI の指定時だけ）`);
      return { out: output.name, in: input.name, ch, sameAsScreen: !differs, differs };
    },
    save: () => ({ cur: Array.from(cur), base: Array.from(base), source, number: programNumber() ?? null }),
    restore(s) {
      if (s.cur.length !== XD.PROGRAM_SIZE || s.base.length !== XD.PROGRAM_SIZE) throw new Error('保存データの長さが違います');
      loadItems(s.source, [{ data: Uint8Array.from(s.cur), orig: Uint8Array.from(s.base), number: s.number }], 0, {}, false);
      if (s.source === 'MIDI') { devProgram = s.number; drawProgram(); }
    },
    pack: (b) => Array.from(b),
    unpack: (a) => Uint8Array.from(a),
    note: (msg, error = false) => status(msg, error),
  };
  const s = document.createElement('script');
  s.src = '/ai/link.js';
  document.head.append(s);
}
window.xdApp = { get cur() { return cur; }, get base() { return base; }, get list() { return list; }, controls, get channel() { return channel; }, get source() { return source; } };
})();
