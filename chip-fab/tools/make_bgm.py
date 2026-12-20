#!/usr/bin/env python3
"""Renders the BGM of ナノ町工場, 「クリーンルームの朝」: a short, bright chiptune-pop loop.

    python chip-fab/tools/make_bgm.py [--wav out.wav]   ->  chip-fab/bgm.mp3

Everything is synthesised here (no samples, no existing songs): additive pulse and triangle
waves, a soft pad, an FM bell, synthesised drums and a small reverb.
Needs Python 3.10+, numpy, scipy and soundfile (libsndfile 1.1+ for MP3).

Form: C major, 116 BPM, 4/4. A 2-bar intro plays once, then a 32-bar loop
(A 8 bars over IV-V-iii-vi, B 8 bars, then the same 16 bars again with a bell and a counter line).
The loop is rendered circularly (notes and reverb that ring past its end wrap to its start),
and the file holds intro + loop + the first 2 bars of the loop again, so the player can jump
from LOOP_END back to LOOP_START without a seam. Those two times must match BGM in chip-fab/audio.js.
"""
import argparse
import zlib
from pathlib import Path

import numpy as np
import scipy.signal as ss
import soundfile as sf

SR = 44100
BPM = 116
BEAT = 60 / BPM
BAR = 4 * BEAT
EIGHTH = BEAT / 2
INTRO = 2
LOOP = 32
MARGIN = 2
LOOP_START = INTRO * BAR
LOOP_END = LOOP_START + LOOP * BAR
N_LOOP = round(LOOP * BAR * SR)
N_INTRO = round(INTRO * BAR * SR)
OUT = Path(__file__).resolve().parent.parent / 'bgm.mp3'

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


# ---------------------------------------------------------------- score

CHORDS_A = ['F', 'G', 'Em', 'Am']
CHORDS_B = ['Dm', 'G', 'C', 'Am', 'Dm', 'Em', 'F', 'G']
CHORD_TONES = {
    'F': ['F3', 'A3', 'C4', 'E4'], 'G': ['G3', 'B3', 'D4', 'F4'], 'Em': ['E3', 'G3', 'B3', 'D4'],
    'Am': ['A3', 'C4', 'E4', 'G4'], 'Dm': ['D3', 'F3', 'A3', 'C4'], 'C': ['C3', 'E3', 'G3', 'B3'],
}
ROOT = {'F': 'F2', 'G': 'G2', 'Em': 'E2', 'Am': 'A2', 'Dm': 'D2', 'C': 'C2'}

# Melody: one bar per string, "note:eighths" separated by spaces, "r" is a rest.
MELODY = [
    # A (IV V iii vi, twice)
    'E5:1 E5:1 G5:1 A5:2 G5:1 E5:2',
    'D5:1 D5:1 E5:1 G5:2 D5:1 C5:1 B4:1',
    'G4:1 B4:1 D5:1 E5:3 D5:1 B4:1',
    'C5:3 A4:3 r:2',
    'E5:1 E5:1 G5:1 A5:2 C6:1 A5:2',
    'G5:1 G5:1 A5:1 B5:3 A5:1 G5:1',
    'E5:1 G5:1 B5:2 A5:1 G5:1 E5:2',
    'A5:4 r:2 C5:1 D5:1',
    # B
    'F5:2 E5:1 D5:1 A4:2 C5:1 D5:1',
    'D5:2 G5:2 F5:1 D5:1 B4:2',
    'C5:1 E5:1 G5:2 B5:2 A5:1 G5:1',
    'E5:4 r:2 C5:1 D5:1',
    'F5:2 E5:1 D5:1 A5:2 G5:1 F5:1',
    'E5:2 D5:1 E5:1 G5:2 E5:1 G5:1',
    'A5:3 G5:1 A5:2 C6:2',
    'B5:3 A5:1 G5:2 F5:1 D5:1',
]
# Second pass: a counter line under the A sections (one bar per string).
COUNTER = [
    'C5:4 A4:4', 'B4:4 G4:4', 'G4:4 B4:4', 'A4:4 E4:4',
    'C5:4 F5:4', 'D5:4 G5:4', 'B4:4 E5:4', 'E5:4 C5:4',
]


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


def chords_of_loop():
    one = CHORDS_A * 2 + CHORDS_B
    return one * 2


# ---------------------------------------------------------------- instruments

def env_adsr(n, a, d, s, r_len, sus_len):
    """Envelope of n samples: attack a, decay d to level s, held until sus_len, release r_len (seconds)."""
    t = np.arange(n) / SR
    e = np.where(t < a, t / max(a, 1e-6), s + (1 - s) * np.exp(-(t - a) / max(d, 1e-6)))
    rel = t > sus_len
    if rel.any():
        level = e[np.argmax(rel)] if rel.any() else s
        e = np.where(rel, level * np.exp(-(t - sus_len) / max(r_len, 1e-6)), e)
    return e


def additive(freq, n, partial_amp, vibrato=None, max_partials=60):
    t = np.arange(n) / SR
    phase_mod = 0
    if vibrato is not None:
        depth, rate, delay = vibrato
        ramp = np.clip((t - delay) / 0.25, 0, 1)
        phase_mod = depth * ramp * np.sin(2 * np.pi * rate * t) / rate
    out = np.zeros(n)
    k = 1
    while k <= max_partials and k * freq < SR / 2 - 1000:
        a = partial_amp(k)
        if a:
            out += a * np.sin(2 * np.pi * k * (freq * t + freq * phase_mod))
        k += 1
    return out


def pulse_amp(duty):
    return lambda k: 2 / (k * np.pi) * np.sin(k * np.pi * duty)


def tri_amp(k):
    return 0 if k % 2 == 0 else (8 / np.pi ** 2) * ((-1) ** ((k - 1) // 2)) / k ** 2


def saw_amp(k):
    return 1 / k


def lead(note, dur, vel=1.0):
    n = round((dur + 0.35) * SR)
    x = additive(hz(note), n, pulse_amp(0.25), vibrato=(0.006, 5.5, 0.18), max_partials=28)
    return 0.55 * vel * x * env_adsr(n, 0.008, 0.2, 0.75, 0.08, dur * 0.92)


def bell(note, dur, vel=1.0):
    n = round((dur + 1.2) * SR)
    t = np.arange(n) / SR
    f = hz(note)
    index = 2.2 * np.exp(-t / 0.25)
    x = np.sin(2 * np.pi * f * t + index * np.sin(2 * np.pi * 3.5 * f * t))
    return 0.2 * vel * x * np.exp(-t / 0.7) * np.clip(t / 0.003, 0, 1)


def counter(note, dur):
    n = round((dur + 0.3) * SR)
    x = additive(hz(note), n, tri_amp, max_partials=20)
    return 0.2 * x * env_adsr(n, 0.03, 0.4, 0.7, 0.15, dur * 0.95)


def bass(note, dur):
    n = round((dur + 0.08) * SR)
    x = additive(hz(note), n, tri_amp, max_partials=24)
    return 0.3 * x * env_adsr(n, 0.004, 0.12, 0.8, 0.03, dur * 0.85)


def arp(note, dur):
    n = round((dur + 0.15) * SR)
    x = additive(hz(note), n, pulse_amp(0.125), max_partials=30)
    return 0.07 * x * env_adsr(n, 0.002, 0.08, 0.25, 0.05, dur * 0.7)


def pad(notes, dur):
    n = round((dur + 0.6) * SR)
    out = np.zeros(n)
    for i, note in enumerate(notes):
        for det in (-0.07, 0.07):
            out += additive(hz(note) * 2 ** (det / 12), n, saw_amp, max_partials=12)
    b, a = ss.butter(2, 1800 / (SR / 2))
    out = ss.lfilter(b, a, out)
    return 0.018 * out * env_adsr(n, 0.25, 0.6, 0.8, 0.35, dur)


def kick(rng):
    n = round(0.35 * SR)
    t = np.arange(n) / SR
    f = 48 + 110 * np.exp(-t / 0.035)
    ph = 2 * np.pi * np.cumsum(f) / SR
    click = rng.standard_normal(n) * np.exp(-t / 0.002) * 0.15
    return 0.55 * (np.sin(ph) * np.exp(-t / 0.16) + click)


def snare(rng):
    n = round(0.25 * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    b, a = ss.butter(2, [1200 / (SR / 2), 7000 / (SR / 2)], btype='band')
    noise = ss.lfilter(b, a, noise)
    tone = np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.05)
    return 0.24 * (noise * np.exp(-t / 0.07) * 1.4 + tone * 0.6)


def hat(rng, open_=False):
    n = round((0.25 if open_ else 0.06) * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    b, a = ss.butter(2, 7000 / (SR / 2), btype='high')
    noise = ss.lfilter(b, a, noise)
    return (0.07 if open_ else 0.055) * noise * np.exp(-t / (0.08 if open_ else 0.018))


# ---------------------------------------------------------------- arrangement

def place(buf, start, sig, circular):
    """Add sig into buf (2 x N) at sample start with a stereo gain pair."""
    sig, gains = sig
    n = buf.shape[1]
    s = round(start * SR)
    for ch in range(2):
        x = sig * gains[ch]
        if circular:
            idx = (s + np.arange(len(x))) % n
            np.add.at(buf[ch], idx, x)
        else:
            end = min(n, s + len(x))
            if end > s:
                buf[ch, s:end] += x[:end - s]


def pan(p):
    """-1 left .. 1 right, constant power."""
    a = (p + 1) * np.pi / 4
    return (np.cos(a) * 1.414, np.sin(a) * 1.414)


def drums_bar(buf, t0, bar, circular, fill=False, sparse=False):
    rng = rng_for('drums', bar)
    for beat in range(4):
        if not sparse or beat in (0, 2):
            if beat in (0, 2) or (beat == 3 and fill):
                place(buf, t0 + beat * BEAT, (kick(rng), pan(0)), circular)
        if beat in (1, 3) and not sparse:
            place(buf, t0 + beat * BEAT, (snare(rng), pan(0.05)), circular)
        for half in range(2):
            open_ = half == 1 and beat == 3 and bar % 4 == 3
            place(buf, t0 + beat * BEAT + half * EIGHTH, (hat(rng, open_), pan(0.35)), circular)
    if fill:
        for i in range(4):
            place(buf, t0 + 3 * BEAT + i * BEAT / 4, (snare(rng) * (0.5 + 0.15 * i), pan(-0.1 + 0.07 * i)), circular)
    else:
        place(buf, t0 + 2 * BEAT + EIGHTH, (kick(rng) * 0.55, pan(0)), circular)


def harmony_bar(buf, t0, chord, circular, pass2=False):
    tones = [m(x) for x in CHORD_TONES[chord]]
    place(buf, t0, (pad(tones, BAR), (1.0, 0.85)), circular)
    place(buf, t0 + 0.012, (pad(tones, BAR), (0.85, 1.0)), circular)
    root = m(ROOT[chord])
    pattern = [root, root, root + 12, root, root, root + 7, root + 12, root + 7]
    for i, note in enumerate(pattern):
        place(buf, t0 + i * EIGHTH, (bass(note, EIGHTH * 0.9), pan(0)), circular)
    up = tones + [tones[0] + 12, tones[1] + 12]
    order = [0, 1, 2, 3, 4, 3, 2, 1] * 2
    for i, k in enumerate(order):
        note = up[k] + 12
        place(buf, t0 + i * BEAT / 4, (arp(note, BEAT / 4), pan(-0.45 if pass2 else -0.3)), circular)


def melody_bar(buf, t0, text, circular, inst='lead'):
    for pos, length, note in parse_bar(text):
        start = t0 + pos * EIGHTH
        dur = length * EIGHTH
        if inst == 'lead':
            place(buf, start, (lead(note, dur), pan(0)), circular)
        elif inst == 'bell':
            place(buf, start, (bell(note + 12, dur, 0.9), pan(0.4)), circular)
        else:
            place(buf, start, (counter(note, dur), pan(-0.25)), circular)


def reverb_ir():
    n = round(1.6 * SR)
    t = np.arange(n) / SR
    rng = rng_for('ir')
    ir = np.zeros((2, n))
    for ch in range(2):
        noise = rng.standard_normal(n)
        b, a = ss.butter(1, 5000 / (SR / 2))
        ir[ch] = ss.lfilter(b, a, noise) * np.exp(-t / 0.45) * np.clip((t - 0.012) / 0.01, 0, 1)
    return ir / np.sqrt((ir ** 2).sum(axis=1, keepdims=True)) * 0.9


def reverb(dry, circular):
    ir = reverb_ir()
    wet = np.zeros_like(dry)
    n = dry.shape[1]
    for ch in range(2):
        if circular:
            size = n
            X = np.fft.rfft(dry[ch], size)
            H = np.fft.rfft(ir[ch], size)
            wet[ch] = np.fft.irfft(X * H, size)
        else:
            wet[ch] = ss.fftconvolve(dry[ch], ir[ch])[:n]
    return wet


def render():
    loop = np.zeros((2, N_LOOP))
    chords = chords_of_loop()
    for bar in range(LOOP):
        t0 = bar * BAR
        pass2 = bar >= 16
        harmony_bar(loop, t0, chords[bar], True, pass2)
        drums_bar(loop, t0, bar, True, fill=bar in (15, 31), sparse=False)
        melody_bar(loop, t0, MELODY[bar % 16], True)
        if pass2:
            k = bar - 16
            if k < 8:
                melody_bar(loop, t0, COUNTER[k], True, 'counter')
            else:
                melody_bar(loop, t0, MELODY[bar % 16], True, 'bell')
    loop = loop + 0.22 * reverb(loop, True)

    intro = np.zeros((2, N_INTRO))
    for bar, chord in enumerate(['F', 'G']):
        t0 = bar * BAR
        harmony_bar(intro, t0, chord, False)
        drums_bar(intro, t0, bar, False, fill=bar == 1, sparse=bar == 0)
    intro = intro + 0.22 * reverb(intro, False)
    # The intro's own tails are cut so the first loop pass is identical to the later ones.
    fade = round(0.02 * SR)
    intro[:, -fade:] *= np.linspace(1, 0, fade)

    margin = loop[:, :round(MARGIN * BAR * SR)]
    out = np.concatenate([intro, loop, margin], axis=1)
    # gentle bus compression and limiting
    peak = np.max(np.abs(out))
    out = np.tanh(1.3 * out / peak) / np.tanh(1.3)
    out *= 10 ** (-1.0 / 20) / np.max(np.abs(out))
    return out.T.astype(np.float32)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--wav', help='also write a WAV file')
    args = ap.parse_args()
    audio = render()
    sf.write(OUT, audio, SR, format='MP3', bitrate_mode='CONSTANT', compression_level=0.65)
    if args.wav:
        sf.write(args.wav, audio, SR)
    print(f'{OUT.name}: {len(audio) / SR:.2f} s, loop {LOOP_START:.6f} .. {LOOP_END:.6f} s')


if __name__ == '__main__':
    main()
