#!/usr/bin/env python3
"""Renders the BGM of ナノ町工場, 「ひだまりの作業台」: a slow, easygoing piece for felt piano and soft wood.

    python chip-fab/tools/make_bgm.py [--wav out.wav]   ->  chip-fab/bgm-nonbiri.mp3

Everything is synthesised here (no samples, no existing songs): an additive felt piano
(soft hammers, two slightly detuned strings, two-stage decay), a soft marimba-like wood,
a few very quiet wooden ticks, a round plucked bass, a faint warm pad and a small dark reverb.
There are no drums. Needs Python 3.10+, numpy, scipy and soundfile (libsndfile 1.1+ for MP3).

Form: D major, 72 BPM, 4/4 with a light lilt (a bar is exactly 10/3 s = 147000 samples).
A 2-bar intro plays once, then a 32-bar loop (about 106.7 s): A (8 bars) B (8) A' (8) B' (8).
The piano sings with plenty of rests and the wood answers it; the second half adds ticks,
a fuller pad and small changes to the tune. The loop ends on A9sus4, which leads back to Dmaj7.
The loop is rendered circularly (notes, pad and reverb that ring past its end wrap to its start)
and mastered circularly. The intro is the loop's last two bars (without the tune in its first
bar) and crossfades into the loop's own last samples, so the first pass sounds like every other.
The file holds intro + loop + the first 2 bars of the loop again, so the player can jump from
LOOP_END back to LOOP_START without a seam. Those two times must match BGM in chip-fab/audio.js.
"""
import argparse
import zlib
from collections import defaultdict
from pathlib import Path

import numpy as np
import scipy.signal as ss
import soundfile as sf
from scipy.ndimage import minimum_filter1d, uniform_filter1d

SR = 44100
BPM = 72
BEAT = 60 / BPM
BAR = 4 * BEAT
SWING = 0.56                    # the off-beat eighth falls at 56 % of the beat
INTRO = 2
LOOP = 32
MARGIN = 2
N_BAR = round(BAR * SR)         # 147000
N_LOOP = LOOP * N_BAR
N_INTRO = INTRO * N_BAR
LOOP_START = INTRO * BAR
LOOP_END = LOOP_START + LOOP * BAR
TARGET_LUFS = -16.3
CEILING = 10 ** (-3.6 / 20)     # true-peak ceiling before MP3 coding
OUT = Path(__file__).resolve().parent.parent / 'bgm-nonbiri.mp3'

NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def m(name):
    """'Bb4' -> 70"""
    pc = NAMES[name[0]]
    rest = name[1:]
    while rest and rest[0] in '#b':
        pc += 1 if rest[0] == '#' else -1
        rest = rest[1:]
    return 12 * (int(rest) + 1) + pc


def hz(note):
    return 440.0 * 2 ** ((note - 69) / 12)


def rng_for(*key):
    return np.random.default_rng(zlib.crc32(repr(key).encode()))


def at(pos):
    """Time in seconds of an eighth-note position inside a bar (with the lilt)."""
    return (pos // 2) * BEAT + (pos % 2) * SWING * BEAT


# ---------------------------------------------------------------- score

# chord: piano low note, piano upper voicing, bass root
CHORDS = {
    'Dmaj7': ('D3', 'F#3 A3 C#4 E4', 'D2'),
    'Gmaj7': ('G2', 'F#3 A3 B3 D4', 'G2'),
    'F#m7': ('F#2', 'E3 A3 C#4', 'F#2'),
    'Bm11': ('B2', 'A3 D4 E4 F#4', 'B1'),
    'Em9': ('E3', 'G3 B3 D4 F#4', 'E2'),
    'A9sus': ('A2', 'G3 B3 D4 E4', 'A2'),
    'D6/9': ('D3', 'F#3 A3 B3 E4', 'D2'),
    'Gm6': ('G2', 'Bb3 D4 E4', 'G2'),
}
PART_A = ['Dmaj7', 'Gmaj7', 'F#m7', 'Bm11', 'Em9', 'A9sus', 'Dmaj7', 'D6/9']
PART_B = ['Gmaj7', 'Gm6', 'F#m7', 'Bm11', 'Em9', 'F#m7', 'Gmaj7', 'A9sus']
LOOP_CHORDS = PART_A + PART_B + PART_A + PART_B
SECTIONS = ['A1', 'B1', 'A2', 'B2']

# Piano tune, one bar per string: "note:eighths", "r" is a rest.
MELODY = [
    # A
    'r:2 A4:1 B4:1 C#5:3 A4:1', 'B4:4 r:4',
    'r:2 A4:1 B4:1 C#5:3 E5:1', 'D5:3 C#5:1 B4:2 r:2',
    'r:2 B4:1 A4:1 B4:3 D5:1', 'E5:3 D5:1 B4:2 A4:2',
    'r:2 F#4:1 A4:1 E5:2 C#5:1 A4:1', 'B4:1 A4:5 r:2',
    # B
    'B4:3 D5:1 F#5:4', 'E5:3 D5:1 Bb4:4',
    'A4:3 C#5:1 E5:4', 'D5:3 C#5:1 B4:2 r:2',
    'B4:3 D5:1 F#5:3 E5:1', 'C#5:6 r:2',
    'r:2 B4:1 D5:1 F#5:3 E5:1', 'D5:4 r:4',
    # A'
    'r:2 A4:1 B4:1 C#5:2 E5:1 C#5:1', 'B4:4 r:4',
    'r:2 A4:1 B4:1 C#5:3 F#5:1', 'E5:2 D5:1 C#5:1 B4:2 r:2',
    'r:2 B4:1 A4:1 B4:2 D5:1 F#5:1', 'E5:4 D5:2 B4:2',
    'r:2 F#4:1 A4:1 E5:2 C#5:1 A4:1', 'B4:1 A4:5 r:2',
    # B'
    'r:1 B4:1 D5:2 F#5:4', 'E5:3 D5:1 Bb4:3 A4:1',
    'r:2 A4:1 C#5:1 E5:4', 'F#5:2 E5:1 D5:1 C#5:2 B4:2',
    'B4:3 D5:1 F#5:2 E5:1 F#5:1', 'E5:3 C#5:1 A4:2 r:2',
    'r:2 B4:1 D5:1 F#5:2 E5:1 D5:1', 'E5:4 r:4',
]
# The wood answers the piano (bar number from 1 -> bar).
WOOD = {
    2: 'r:5 D5:1 B4:1 A4:1', 4: 'r:5 F#5:1 D5:1 B4:1', 8: 'r:5 F#5:1 E5:1 D5:1',
    12: 'r:5 C#5:1 D5:1 F#5:1', 14: 'r:5 E5:1 C#5:1 A4:1', 16: 'r:4 B4:1 A4:1 G4:1 E4:1',
    18: 'r:4 F#5:1 D5:1 B4:1 A4:1', 20: 'r:6 D5:1 F#5:1', 24: 'r:4 A4:1 B4:1 D5:1 E5:1',
    26: 'r:6 E5:1 D5:1', 30: 'r:6 A4:1 B4:1', 32: 'r:4 F#5:1 D5:1 B4:1 r:1',
}
# Piano accompaniment: (eighth, what, velocity); held with the pedal to the end of the bar.
ACC = {
    'A1': [(0, 'low', .34), (0, 'up', .30), (5, 'top2', .20)],
    'B1': [(0, 'low', .34), (2, 'up', .30), (5, 'fifth', .20), (6, 'top2', .17)],
    'A2': [(0, 'low', .34), (0, 'up', .30), (3, 'fifth', .18), (6, 'top2', .19)],
    'B2': [(0, 'low', .34), (2, 'up', .30), (4, 'fifth', .18), (7, 'top2', .17)],
}
BASS = {
    'whole': [(0, 'R', 8, .70)],
    'two': [(0, 'R', 6, .70), (6, 'F', 2, .56)],
    'lazy': [(0, 'R', 5, .70), (5, 'F', 3, .54)],
}
PAD = {'A1': 0.0, 'B1': 0.6, 'A2': 0.45, 'B2': 0.75}
TICK_HZ = {'lo': hz(m('A4')), 'hi': hz(m('E5'))}


def parse_bar(text):
    out, pos = [], 0
    for tok in text.split():
        name, length = tok.split(':')
        length = int(length)
        if name != 'r':
            out.append((pos, length, m(name)))
        pos += length
    assert pos == 8, text
    return out


def bass_pattern(b):
    if b in (15, 31):
        return 'whole'
    if b < 8:
        return 'whole' if b % 2 == 0 else 'two'
    if 24 <= b < 30:
        return 'lazy'
    return 'two'


def ticks(b):
    if 16 <= b < 24:
        return [(3, 'lo', .5), (6, 'hi', .35)]
    if 24 <= b < 30:
        return [(6, 'hi', .3)]
    return []


def bar_events(b, t0, tune=True):
    """Events of loop bar b (0-based) starting at t0 s. Humanisation depends on b only."""
    sec = SECTIONS[b // 8]
    low, up, root = CHORDS[LOOP_CHORDS[b]]
    low, root = m(low), m(root)
    up = [m(x) for x in up.split()]
    ev = []

    def jit(*key, sd=0.004):
        return float(np.clip(rng_for('t', b, *key).normal(0, sd), -0.012, 0.012))

    def vj(*key):
        return float(rng_for('v', b, *key).normal(0, 0.025))

    bar_end = t0 + BAR + 0.04
    for pos, what, vel in ACC[sec]:
        notes = {'low': [low], 'up': up, 'top2': up[-2:], 'fifth': [low + 7]}[what]
        for i, note in enumerate(notes):
            roll = (i + 0.6) * 0.022 if what == 'up' else i * 0.014
            t = t0 + at(pos) + roll + jit('acc', pos, note)
            ev.append(dict(kind='piano', group='acc', t=t, note=note, dur=bar_end - t,
                           vel=max(0.1, vel - 0.02 * i + vj('acc', pos, note)), rel=0.3))

    for pos, which, length, vel in BASS[bass_pattern(b)]:
        note = root if which == 'R' else (root - 5 if root - 5 >= 33 else root + 7)
        t = t0 + at(pos) + jit('bass', pos)
        ev.append(dict(kind='bass', group='bass', t=t, note=note,
                       dur=at(pos + length) - at(pos) - 0.03, vel=vel + vj('bass', pos)))

    if PAD[sec]:
        ev.append(dict(kind='pad', t=t0 - 0.05, notes=tuple(up), dur=BAR, level=PAD[sec]))

    for pos, which, vel in ticks(b):
        ev.append(dict(kind='tick', t=t0 + at(pos) + jit('tick', pos, sd=0.003), which=which,
                       vel=vel + vj('tick', pos)))

    if tune:
        for pos, length, note in parse_bar(MELODY[b]):
            vel = 0.5 + 0.012 * (note - 71) + (0.04 if length >= 3 else 0) - (0.05 if pos % 2 else 0)
            t = t0 + at(pos) + jit('mel', pos, sd=0.005)
            ev.append(dict(kind='piano', group='mel', t=t, note=note,
                           dur=at(pos + length) - at(pos), vel=vel + vj('mel', pos), rel=0.2))
        if b + 1 in WOOD:
            for i, (pos, length, note) in enumerate(parse_bar(WOOD[b + 1])):
                t = t0 + at(pos) + jit('wood', pos)
                ev.append(dict(kind='wood', t=t, note=note, vel=0.5 - 0.04 * i + vj('wood', pos)))
    return ev


def cut_overlaps(events, period=None):
    """A re-struck piano key stops the old note; the bass is monophonic."""
    groups = defaultdict(list)
    for e in events:
        if e['kind'] == 'piano':
            groups[(e['group'], e['note'])].append(e)
        elif e['kind'] == 'bass':
            groups['bass'].append(e)
    for key, evs in groups.items():
        evs.sort(key=lambda e: e['t'])
        for i, e in enumerate(evs):
            if i + 1 < len(evs):
                nxt = evs[i + 1]['t']
            elif period:
                nxt = evs[0]['t'] + period
            else:
                continue
            if key == 'bass':
                e['dur'] = min(e['dur'], nxt - e['t'] + 0.015)
            else:
                e['dur'] = min(e['dur'], max(0.05, nxt - e['t'] - 0.005))


# ---------------------------------------------------------------- instruments

def pan(p):
    """-1 left .. 1 right, constant power."""
    a = (np.clip(p, -1, 1) + 1) * np.pi / 4
    return np.array([np.cos(a), np.sin(a)]) * np.sqrt(2)


def smooth_attack(t, length):
    return 0.5 - 0.5 * np.cos(np.pi * np.clip(t / length, 0, 1))


def lowpassed_noise(key, n, cutoff, order=2):
    b, a = ss.butter(order, cutoff / (SR / 2))
    return ss.lfilter(b, a, rng_for(*key).standard_normal(n))


_cache = {}


def piano(note, dur, vel, rel):
    """Felt piano: soft hammer spectrum, stretched partials, two detuned strings, damper."""
    dur, vel = round(dur, 2), round(vel, 2)
    key = ('piano', note, dur, vel, rel)
    if key in _cache:
        return _cache[key]
    f0 = hz(note)
    n = int((dur + 8 * rel) * SR)
    t = np.arange(n) / SR
    k = np.arange(1, 33)
    fk = k * f0 * np.sqrt(1 + 1.1e-4 * 2 ** ((note - 60) / 14) * k * k)
    keep = fk < 5000
    k, fk = k[keep], fk[keep]
    fc = 900 + 2400 * vel
    amp = (0.65 + 0.35 * np.abs(np.sin(np.pi * k / 7.5))) / k ** 1.1 / np.sqrt(1 + (fk / fc) ** 4)
    tau1 = np.clip(0.7 * (262 / f0) ** 0.5, 0.2, 1.3) / (1 + 0.3 * (k - 1))
    tau2 = np.clip(4.0 * (262 / f0) ** 0.7, 1.0, 8.0) / (1 + 0.8 * (k - 1))
    rng = rng_for('piano', note)
    cents = rng.uniform(0.35, 0.9)
    phases = rng.uniform(-0.3, 0.3, (2, len(k)))
    p = np.clip((note - 62) / 36, -0.35, 0.35)
    # Each partial is a sum of two decaying sinusoids Im(a * z**i). With i = block * j + h,
    # z**i = z**(block * j) * z**h, so a whole string is one complex matrix product.
    block = 2048
    rows = np.arange(-(-n // block)) * block
    a = np.concatenate([0.72 * amp, 0.28 * amp])
    tau = np.concatenate([tau1, tau2])
    out = np.zeros((2, n))
    for s, sgn in enumerate((-1, 1)):
        ratio = 2 ** (sgn * cents / 1200)
        logz = -1 / (tau * SR) + 2j * np.pi * np.concatenate([fk, fk]) * ratio / SR
        u = np.exp(np.maximum(np.outer(rows, logz.real), -500) + 1j * np.outer(rows, logz.imag))
        v = (a * np.exp(1j * np.concatenate([phases[s], phases[s]])))[:, None] * np.exp(np.outer(logz, np.arange(block)))
        x = (u @ v).imag.reshape(-1)[:n]
        out += pan(p + 0.07 * sgn)[:, None] * x
    thump = lowpassed_noise(('thump', note), n, 260) * np.exp(-t / 0.02) * 0.05
    out += thump
    damper = np.exp(-np.clip(t - dur, 0, None) / rel)
    fade = np.clip((n - np.arange(n)) / (0.005 * SR), 0, 1)
    out *= smooth_attack(t, 0.005) * damper * fade * 0.5 * vel ** 1.6
    _cache[key] = out
    return out


def wood(note, vel):
    """Soft-mallet marimba-like bar: fundamental with a quick 4th and a tiny 10th mode."""
    f0 = hz(note)
    n = int(1.8 * SR)
    t = np.arange(n) / SR
    tau = np.clip(0.6 * (523 / f0) ** 0.7, 0.25, 1.0)
    x = np.sin(2 * np.pi * f0 * t) * np.exp(-t / tau)
    x += 0.1 * np.sin(2 * np.pi * 3.98 * f0 * t) * np.exp(-t / (tau * 0.15))
    x += 0.02 * np.sin(2 * np.pi * 9.2 * f0 * t) * np.exp(-t / 0.02)
    x = x * smooth_attack(t, 0.003)
    x += lowpassed_noise(('mallet', note), n, 1200) * np.exp(-t / 0.004) * 0.05
    x *= np.clip((n - np.arange(n)) / (0.01 * SR), 0, 1)
    return pan(0.35)[:, None] * x * vel ** 1.5


def tick(which, vel):
    """A very soft wooden tick, tuned to A4 or E5."""
    f = TICK_HZ[which]
    n = int(0.2 * SR)
    t = np.arange(n) / SR
    x = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.035)
    x += 0.3 * np.sin(2 * np.pi * 2.57 * f * t) * np.exp(-t / 0.012)
    x = x * smooth_attack(t, 0.0015)
    x += lowpassed_noise(('tick', which), n, 1500) * np.exp(-t / 0.003) * 0.12
    return pan(-0.3)[:, None] * x * vel


def bass(note, dur, vel):
    """Round plucked bass: sine body, 2nd and 3rd harmonics that fade first, soft thump."""
    f0 = hz(note)
    n = int((dur + 0.8) * SR)
    t = np.arange(n) / SR
    x = np.sin(2 * np.pi * f0 * t) * (0.55 * np.exp(-t / 3.0) + 0.45 * np.exp(-t / 0.5))
    x += 0.4 * np.sin(2 * np.pi * 2 * f0 * t) * np.exp(-t / 0.6)
    x += 0.1 * np.sin(2 * np.pi * 3 * f0 * t) * np.exp(-t / 0.2)
    x = x * smooth_attack(t, 0.015)
    x += lowpassed_noise(('bthump', note), n, 180) * np.exp(-t / 0.03) * 0.08
    x *= np.exp(-np.clip(t - dur, 0, None) / 0.08)
    return pan(0)[:, None] * x * vel


def pad(notes, dur, level):
    """Faint warm pad: three detuned sines per note spread L/C/R, slow swell."""
    key = ('pad', notes, level)
    if key in _cache:
        return _cache[key]
    n = int((dur + 2.5) * SR)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    for note in notes:
        rng = rng_for('pad', note)
        for det, p in ((-6, -0.6), (0, 0), (6, 0.6)):
            f = hz(note) * 2 ** (det / 1200)
            ph = rng.uniform(0, 2 * np.pi)
            x = np.sin(2 * np.pi * f * t + ph) + 0.25 * np.sin(4 * np.pi * f * t + 2 * ph)
            x += 0.06 * np.sin(6 * np.pi * f * t)
            out += pan(p)[:, None] * x
    env = smooth_attack(t, 1.0) * np.exp(-np.clip(t - dur, 0, None) / 0.5)
    out *= env * (1 + 0.08 * np.sin(2 * np.pi * 0.2 * t)) * level
    _cache[key] = out
    return out


GAIN = {'piano': 1.0, 'wood': 0.5, 'tick': 0.06, 'bass': 0.3, 'pad': 0.012}


def synth(e):
    kind = e['kind']
    if kind == 'piano':
        sig = piano(e['note'], e['dur'], e['vel'], e['rel'])
    elif kind == 'wood':
        sig = wood(e['note'], e['vel'])
    elif kind == 'tick':
        sig = tick(e['which'], e['vel'])
    elif kind == 'bass':
        sig = bass(e['note'], e['dur'], e['vel'])
    else:
        sig = pad(e['notes'], e['dur'], e['level'])
    return sig * GAIN[kind]


# ---------------------------------------------------------------- mixing

def place(buf, start, sig, circular):
    """Add a (2, n) signal into buf (2, N) at a time in seconds."""
    s = int(round(start * SR))
    size = buf.shape[1]
    if circular:
        s %= size
        k = 0
        while k < sig.shape[1]:
            take = min(size - s, sig.shape[1] - k)
            buf[:, s:s + take] += sig[:, k:k + take]
            k += take
            s = 0
    else:
        if s < 0:
            sig, s = sig[:, -s:], 0
        end = min(size, s + sig.shape[1])
        if end > s:
            buf[:, s:end] += sig[:, :end - s]


def render_events(events, size, circular):
    buf = np.zeros((2, size))
    for e in events:
        place(buf, e['t'], synth(e), circular)
    return buf


def reverb_ir():
    """Small dark room: highs die away faster than lows, short predelay."""
    n = round(2.4 * SR)
    t = np.arange(n) / SR
    ir = np.zeros((2, n))
    onset = np.clip((t - 0.018) / 0.012, 0, 1)
    for ch in range(2):
        bright = lowpassed_noise(('ir', ch, 0), n, 2800) * np.exp(-t / 0.22)
        dark = lowpassed_noise(('ir', ch, 1), n, 900) * np.exp(-t / 0.38)
        ir[ch] = (bright + 0.8 * dark) * onset
    return ir / np.sqrt((ir ** 2).sum(axis=1, keepdims=True))


def reverb(dry, circular):
    ir = reverb_ir()
    n = dry.shape[1]
    wet = np.zeros_like(dry)
    for ch in range(2):
        if circular:
            wet[ch] = np.fft.irfft(np.fft.rfft(dry[ch]) * np.fft.rfft(ir[ch], n), n)
        else:
            wet[ch] = ss.fftconvolve(dry[ch], ir[ch])[:n]
    return wet


def master_eq(x, circular):
    """Zero-phase tilt: rumble below 30 Hz and anything bright above 6 kHz are rolled off."""
    pad_n = 0 if circular else SR // 2
    y = np.pad(x, ((0, 0), (pad_n, pad_n)))
    f = np.fft.rfftfreq(y.shape[1], 1 / SR)
    h = 1 / np.sqrt(1 + (f / 6000) ** 4)
    h *= (f / 30) ** 2 / np.sqrt(1 + (f / 30) ** 4)
    y = np.fft.irfft(np.fft.rfft(y, axis=1) * h, y.shape[1], axis=1)
    return y[:, pad_n:pad_n + x.shape[1]]


def loudness(x):
    """Integrated loudness (ITU-R BS.1770 K-weighting and gating) of a (2, n) signal, in LUFS."""
    k = np.tan(np.pi * 1681.974450955533 / SR)
    vh, q = 10 ** (3.999843853973347 / 20), 0.7071752369554196
    vb = vh ** 0.4996667741545416
    a0 = 1 + k / q + k * k
    y = ss.lfilter([(vh + vb * k / q + k * k) / a0, 2 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0],
                   [1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0], x, axis=1)
    k = np.tan(np.pi * 38.13547087602444 / SR)
    q = 0.5003270373238773
    a0 = 1 + k / q + k * k
    y = ss.lfilter([1, -2, 1], [1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0], y, axis=1)
    block, hop = int(0.4 * SR), int(0.1 * SR)
    power = np.array([(y[:, s:s + block] ** 2).mean(axis=1).sum() for s in range(0, y.shape[1] - block, hop)])
    power = power[power > 10 ** ((-70 + 0.691) / 10)]
    power = power[power > power.mean() * 0.1]
    return -0.691 + 10 * np.log10(power.mean())


def true_peak(x, circular):
    """Per-sample peak of the 4x oversampled signal over both channels."""
    n = x.shape[1]
    out = np.zeros(n)
    pad_n, chunk = 64, 1 << 20
    for s in range(0, n, chunk):
        idx = np.arange(s - pad_n, min(n, s + chunk) + pad_n)
        if circular:
            seg = x[:, idx % n]
        else:
            seg = np.where((idx >= 0) & (idx < n), x[:, np.clip(idx, 0, n - 1)], 0)
        up = ss.resample_poly(seg, 4, 1, axis=1)[:, 4 * pad_n:-4 * pad_n]
        out[s:s + up.shape[1] // 4] = np.abs(up).reshape(2, -1, 4).max(axis=(0, 2))
    return out


def limit(x, circular):
    """Transparent look-ahead limiter: a smooth gain dip only where a peak would pass CEILING."""
    need = np.minimum(1, CEILING / np.maximum(true_peak(x, circular), 1e-9))
    if need.min() >= 1:
        return x
    r = round(0.012 * SR)
    mode = 'wrap' if circular else 'nearest'
    g = minimum_filter1d(need, 2 * r + 1, mode=mode)
    g = uniform_filter1d(g, 2 * r + 1, mode=mode)
    return x * g


def render():
    events = []
    for b in range(LOOP):
        events += bar_events(b, b * BAR)
    cut_overlaps(events, LOOP * BAR)
    loop = render_events(events, N_LOOP, True)
    loop = master_eq(loop + 0.3 * reverb(loop, True), True)

    # The intro is the loop's last two bars (tune only in the second), so it hands over cleanly.
    intro_events = bar_events(LOOP - 2, 0, tune=False) + bar_events(LOOP - 1, BAR)
    cut_overlaps(intro_events)
    intro = render_events(intro_events, N_INTRO, False)
    intro = master_eq(intro + 0.3 * reverb(intro, False), False)

    gain = 10 ** ((TARGET_LUFS - loudness(loop)) / 20)
    loop = limit(loop * gain, True)
    intro = limit(intro * gain, False)
    xf = round(0.15 * SR)
    w = smooth_attack(np.arange(xf) / SR, xf / SR)
    intro[:, -xf:] = intro[:, -xf:] * (1 - w) + loop[:, -xf:] * w

    out = np.concatenate([intro, loop, loop[:, :MARGIN * N_BAR]], axis=1)
    return out.T.astype(np.float32), loudness(loop)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--wav', help='also write a WAV file')
    args = ap.parse_args()
    audio, lufs = render()
    sf.write(OUT, audio, SR, format='MP3', bitrate_mode='CONSTANT', compression_level=0.65)
    if args.wav:
        sf.write(args.wav, audio, SR)
    peak = 20 * np.log10(np.max(np.abs(audio)))
    print(f'{OUT.name}: {len(audio) / SR:.2f} s, loop {LOOP_START:.6f} .. {LOOP_END:.6f} s, '
          f'{lufs:.1f} LUFS, sample peak {peak:.1f} dBFS')


if __name__ == '__main__':
    main()
