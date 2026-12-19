#!/usr/bin/env python3
"""Renders the BGM of ほりほりスイーパー, 「くさむらの昼さがり」: an original light jazz trio piece.

    python minesweeper/tools/make_bgm.py [--wav out.wav]   ->  minesweeper/bgm.mp3

Everything is synthesised here (no samples): an FM electric piano, an additive upright bass,
brushes, a vibraphone and a celesta, a small-room reverb and a gentle master chain.
Needs Python 3.10+, numpy, scipy and soundfile (libsndfile 1.1+ for MP3).

Form: 4-bar intro, then a 32-bar AABA loop in F major at 90 BPM (swing). The file holds
intro + loop + the first bars of the loop again. Every note of the second pass is rendered
exactly like the first, so after the intro has died away the signal repeats with the loop
period, and the player can jump from LOOP_END back to LOOP_START without any seam
(audio.js also blends the last 0.1 s before LOOP_END into what precedes LOOP_START, which
hides the MP3 coding noise that differs between the two passes).
Those two times must match BGM in minesweeper/audio.js.
"""
import argparse
import zlib
from pathlib import Path

import numpy as np
import scipy.signal as ss
import soundfile as sf
from scipy.ndimage import minimum_filter1d

SR = 44100
BPM = 90
BEAT = 60 / BPM                 # 2/3 s = 29400 samples
BAR = 4 * BEAT
SWING = 0.63                    # the long swung eighth, as a fraction of the beat
INTRO = 4                       # bars before the loop
LOOP = 32                       # bars in the loop
LEAD = 2                        # loop region starts this many bars into the loop body
MARGIN = 1                      # never-played bar after LOOP_END (decoder padding)
LOOP_START = (INTRO + LEAD) * BAR          # 16.0 s
LOOP_END = LOOP_START + LOOP * BAR         # 101.333... s
TOTAL = LOOP_END + MARGIN * BAR
N = round(TOTAL * SR)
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


def swing(beat):
    whole = np.floor(beat + 1e-9)
    frac = beat - whole
    return whole + (SWING if abs(frac - 0.5) < 1e-6 else frac)


def at(bar, beat):
    """Time in seconds of a beat in loop bar `bar` (negative bars are the intro), first pass."""
    return (INTRO + bar) * BAR + swing(beat) * BEAT


# ---------------------------------------------------------------- harmony

# Rootless left-hand voicings, "A" and "B" forms (intervals above the root, bottom to top).
QUALITY = {
    'maj9': ([4, 7, 11, 14], [11, 14, 16, 19]), '69': ([4, 7, 9, 14], [9, 14, 16, 19]),
    'm9': ([3, 7, 10, 14], [10, 14, 15, 19]), 'm6': ([3, 7, 9, 14], [9, 14, 15, 19]),
    '9': ([4, 7, 10, 14], [10, 14, 16, 19]), '13': ([4, 9, 10, 14], [10, 14, 16, 21]),
    '7b9': ([4, 9, 10, 13], [10, 13, 16, 21]), '13sus': ([5, 9, 10, 14], [10, 14, 17, 21]),
    '7sus': ([5, 7, 10, 14], [10, 14, 17, 19]), 'dim7': ([0, 3, 6, 9], [6, 9, 12, 15]),
}


def chord(symbol):
    for size in (2, 1):
        head = symbol[:size]
        if head[0] in NAMES and (size == 1 or head[1] in '#b'):
            pc = m(head + '0') - 12
            return pc % 12, QUALITY[symbol[size:]]
    raise ValueError(symbol)


# One entry per bar: a chord, or two chords for the two halves of the bar.
INTRO_CHORDS = ['Gm9', 'C13', ('Am9', 'D7b9'), ('Gm9', 'C13')]
A = ['Fmaj9', 'Bb13', 'Am9', 'D9', 'Gm9', ('C13sus', 'C7b9'), ('Am9', 'D7b9'), ('Gm9', 'C13')]
A2 = ['Fmaj9', 'Bb13', 'Am9', 'D9', 'Gm9', ('C13sus', 'C7b9'), 'F69', 'Fmaj9']
BRIDGE = ['Cm9', 'F13', 'Bbmaj9', ('Bbm9', 'Eb13'), 'Am9', 'Ab13', 'Gm9', ('C7sus', 'C7b9')]
A3 = ['Fmaj9', 'Bb13', 'Am9', 'D9', 'Gm9', ('Bbm6', 'Eb9'), ('Am9', 'Abdim7'), ('Gm9', 'C13')]
CHORDS = A + A2 + BRIDGE + A3
SECTION = ['A'] * 8 + ['A2'] * 8 + ['B'] * 8 + ['A3'] * 8


def bar_chords(bar):
    entry = INTRO_CHORDS[bar + INTRO] if bar < 0 else CHORDS[bar]
    return entry if isinstance(entry, tuple) else (entry,)


# ---------------------------------------------------------------- score

class Score:
    def __init__(self):
        self.notes = []           # (part, bar, beat, beats, note, vel, delay in seconds)

    def add(self, part, bar, beat, beats, note, vel, delay=0.0):
        self.notes.append((part, bar, beat, beats, note if isinstance(note, int) else m(note), vel, delay))


COMP = {
    'hold': [(0, 3.7)], 'charleston': [(0, 1.1), (1.5, 2.2)], 'two': [(0, 1.7), (2, 1.8)],
    'late': [(1, 2.7)], 'push': [(0, 2.2), (2.5, 1.2)], 'and1': [(0.5, 3.2)],
    'split': [(0, 1.8, 0), (2, 1.9, 1)], 'split_push': [(0, 1.3, 0), (1.5, 2.3, 1)],
}
COMP_PLAN = {
    -4: 'hold', -3: 'charleston', -2: 'split', -1: 'split_push',
    **dict(enumerate(['hold', 'two', 'late', 'charleston', 'hold', 'split', 'split_push', 'split'])),
    **dict(enumerate(['charleston', 'hold', 'late', 'push', 'hold', 'split', 'hold', 'charleston'], 8)),
    **dict(enumerate(['charleston', 'two', 'late', 'split_push', 'and1', 'charleston', 'two', 'split'], 16)),
    **dict(enumerate(['hold', 'two', 'late', 'charleston', 'push', 'split_push', 'split', 'split_push'], 24)),
}
COMP_VEL = {'intro': 0.36, 'A': 0.40, 'A2': 0.43, 'B': 0.47, 'A3': 0.42}


def voicings(symbol):
    root, forms = chord(symbol)
    out = []
    for form in forms:
        for octave in range(2, 6):
            v = [12 * octave + root + i for i in form]
            if 48 <= v[0] <= 60 and v[-1] <= 70:
                out.append(v)
    return out


def melody_spans():
    """(start, end, note) of the sustained melody notes, so the comping can stay out of their way."""
    spans = []
    for table in (VIBES, EP_RIGHT):
        for bar, notes in table.items():
            for beat, beats, note in notes:
                if beats >= 0.45:
                    t0 = at(bar, beat)
                    spans.append((t0, t0 + beats * BEAT, m(note)))
    return spans


def comp(score):
    spans = melody_spans()
    prev = None
    for bar in range(-INTRO, LOOP):
        section = 'intro' if bar < 0 else SECTION[bar]
        names = bar_chords(bar)
        for hit in COMP[COMP_PLAN[bar]]:
            beat, beats = hit[0], hit[1]
            symbol = names[hit[2] if len(hit) > 2 else 0]
            t0 = at(bar, beat)
            over = [n for s0, s1, n in spans if s0 < t0 + beats * BEAT and t0 < s1]
            # No tone a semitone (or a minor ninth) under a melody note, and stay below the melody.
            rub = {(n - 1) % 12 for n in over}
            ceiling = min(over) - 2 if over else 127

            def cost(v):
                move = abs(sum(v) / 4 - 60) if prev is None else sum(abs(a - b) for a, b in zip(v, prev)) + 0.3 * abs(v[-1] - 65)
                return move + 8 * sum(x % 12 in rub or x > ceiling for x in v)

            best = min(voicings(symbol), key=cost)
            prev = best
            keep = [x for x in best if x % 12 not in rub and x <= ceiling]
            if len(keep) < 2:
                keep = ([x for x in best if x % 12 not in rub] or best)[:2]
            # A soft roll from the bottom note up.
            for k, note in enumerate(keep):
                score.add('ep', bar, beat, beats, note, COMP_VEL[section] * (0.92 + 0.05 * k), 0.011 * k)


# Melodies: (beat, beats, note) per bar.
THEME = {
    0: [(1.5, .45, 'A4'), (2, .45, 'C5'), (2.5, .95, 'E5'), (3.5, .5, 'D5')],
    1: [(0, .9, 'C5'), (1.5, .45, 'G4'), (2, .9, 'Ab4'), (3, 1.6, 'G4')],
    2: [(1.5, .45, 'E5'), (2, .45, 'G5'), (2.5, .45, 'E5'), (3, .9, 'C5')],
    3: [(0, 1.5, 'E5'), (2.5, .45, 'D5'), (3, .45, 'C5'), (3.5, .5, 'A4')],
    4: [(0, .9, 'Bb4'), (1.5, .45, 'D5'), (2, .45, 'F5'), (2.5, .95, 'A5'), (3.5, .5, 'G5')],
    5: [(0, .9, 'F5'), (2, .45, 'E5'), (2.5, .45, 'Db5'), (3, .45, 'Bb4'), (3.5, .5, 'G4')],
    6: [(0, 1.6, 'A4'), (2.5, .45, 'A4'), (3, .45, 'C5'), (3.5, .5, 'Eb5')],
    7: [(0, .9, 'D5'), (1, .45, 'Bb4'), (2, 1.4, 'A4')],
}
VIBES = {
    **THEME,
    14: [(2, .3, 'C5'), (2 + 1 / 3, .3, 'D5'), (2 + 2 / 3, .3, 'F5'), (3, .45, 'G5'), (3.5, .5, 'A5')],
    15: [(0.5, .45, 'E5'), (1, .45, 'Eb5'), (1.5, .45, 'D5'), (2, .9, 'C5')],
    20: [(1.5, .45, 'A4'), (2, .45, 'C5'), (2.5, .45, 'E5'), (3, .9, 'G5')],
    21: [(0, .9, 'F5'), (1, .45, 'Eb5'), (1.5, .45, 'C5'), (2, 1.4, 'Bb4')],
    24: THEME[0],
    25: [(0, .9, 'C5'), (1.5, .45, 'G4'), (2, .8, 'Ab4'), (2.9, .1, 'F#4'), (3, 1.6, 'G4')],
    26: THEME[2],
    27: THEME[3],
    28: [(1, .45, 'D5'), (1.5, .45, 'F5'), (2, 1.2, 'A5'), (3.5, .5, 'G5')],
    29: [(0, .9, 'F5'), (1, .45, 'Db5'), (2, .45, 'Bb4'), (2.5, .45, 'Db5'), (3, .8, 'F5')],
    30: [(0, 1.2, 'E5'), (2, .45, 'F5'), (2.5, .45, 'D5'), (3, .45, 'B4'), (3.5, .35, 'Ab4')],
    31: [(0, .9, 'A4'), (2, .3, 'G4'), (2 + 1 / 3, .3, 'A4'), (2 + 2 / 3, .3, 'C5'), (3, .45, 'E5')],
}
EP_RIGHT = {
    -1: [(2, .3, 'G4'), (2 + 1 / 3, .3, 'A4'), (2 + 2 / 3, .3, 'Bb4'), (3, .45, 'B4'), (3.5, .6, 'C5')],
    9: [(2, .45, 'D5'), (2.5, .45, 'C5'), (3, .45, 'Bb4'), (3.5, .5, 'Ab4')],
    10: [(0, 1.2, 'G4')],
    12: [(1.5, .45, 'F5'), (2, .45, 'D5'), (2.5, .45, 'Bb4'), (3, .9, 'A4')],
    13: [(2.5, .45, 'Bb4'), (3, .45, 'Db5'), (3.5, .5, 'C5')],
    16: [(1.5, .45, 'G4'), (2, .45, 'Bb4'), (2.5, .45, 'D5'), (3, .9, 'Eb5')],
    17: [(0, 1.4, 'D5'), (2.5, .45, 'C5'), (3, .9, 'A4')],
    19: [(0, .9, 'Db5'), (1, .45, 'C5'), (1.5, .45, 'Bb4'), (2, 1.4, 'G4')],
    23: [(0, .9, 'Bb4'), (2, .45, 'Db5'), (2.5, .45, 'C5'), (3, .45, 'Bb4'), (3.5, .5, 'G4')],
}
CELESTA = {
    18: [(2, .45, 'D6'), (2.5, .45, 'F6'), (3, .9, 'A6')],
    22: [(2.5, .45, 'F6'), (3, .45, 'D6'), (3.5, .6, 'A5')],
    31: [(3.5, .4, 'C6')],
    7: [(3.5, .35, 'G5'), (3.75, .4, 'C6')],
}

# Bass: (beat, beats, note) per bar. Two-feel in the A sections, walking in the bridge.
TWO = {
    0: [(0, 1.85, 'F2'), (2, 1.85, 'C2')], 1: [(0, 1.85, 'Bb1'), (2, 1.85, 'F2')],
    2: [(0, 1.85, 'A1'), (2, 1.85, 'E2')], 3: [(0, 1.85, 'D2'), (2, 1.4, 'A1'), (3.5, .25, 'G1', 'ghost')],
    4: [(0, 1.85, 'G2'), (2, 1.85, 'D2')], 5: [(0, 1.85, 'C2'), (2, 1.85, 'Bb1')],
    6: [(0, 1.85, 'A1'), (2, 1.85, 'D2')], 7: [(0, 1.85, 'G2'), (2, 1.4, 'C2'), (3.5, .25, 'F2', 'ghost')],
}
BASS = {
    -2: [(0, 1.85, 'A2'), (2, 1.85, 'D2')], -1: [(0, 1.85, 'G2'), (2, 1.4, 'C2'), (3.5, .25, 'F2', 'ghost')],
    **TWO,
    **{8 + k: v for k, v in TWO.items() if k < 6},
    14: [(0, 1.85, 'F2'), (2, 1.85, 'C2')],
    15: [(0, .9, 'F2'), (1, .9, 'G2'), (2, .9, 'A2'), (3, .9, 'B2')],
    16: [(0, .9, 'C3'), (1, .9, 'Bb2'), (2, .9, 'G2'), (3, .9, 'Gb2')],
    17: [(0, .9, 'F2'), (1, .9, 'A2'), (2, .9, 'C3'), (3, .9, 'B2')],
    18: [(0, .9, 'Bb2'), (1, .9, 'F2'), (2, .9, 'D2'), (3, .9, 'A1')],
    19: [(0, .9, 'Bb1'), (1, .9, 'Db2'), (2, .9, 'Eb2'), (3, .9, 'Bb1')],
    20: [(0, .9, 'A1'), (1, .9, 'C2'), (2, .9, 'E2'), (3, .9, 'G2')],
    21: [(0, .9, 'Ab2'), (1, .9, 'C3'), (2, .9, 'Bb2'), (3, .9, 'A2')],
    22: [(0, .9, 'G2'), (1, .9, 'F2'), (2, .9, 'D2'), (3, .9, 'Db2')],
    23: [(0, .9, 'C2'), (1, .9, 'F2'), (2, .9, 'G2'), (3, .9, 'E2')],
    **{24 + k: v for k, v in TWO.items() if k < 5},
    29: [(0, 1.85, 'Bb1'), (2, 1.85, 'Eb2')],
    30: [(0, 1.85, 'A1'), (2, 1.85, 'Ab1')],
    31: [(0, .9, 'G2'), (1, .9, 'D2'), (2, .9, 'C2'), (3, .9, 'E2')],
}


def build_score():
    score = Score()
    comp(score)
    for part, table, vel in (('vibes', VIBES, 0.56), ('ep', EP_RIGHT, 0.5), ('celesta', CELESTA, 0.34)):
        for bar, notes in table.items():
            for beat, beats, note in notes:
                score.add(part, bar, beat, beats, note, vel * (0.85 if beats < 0.4 else 1))
    for bar, notes in BASS.items():
        for item in notes:
            beat, beats, note = item[:3]
            ghost = len(item) > 3
            walking = beats < 1
            score.add('ghost' if ghost else 'bass', bar, beat, beats, note, 0.3 if ghost else (0.62 if walking else 0.7))
    return score


# ---------------------------------------------------------------- instruments
# Each returns a mono float array starting at the note's onset.

def env_release(t, length, release):
    return np.where(t < length, 1.0, np.exp(-np.maximum(t - length, 0) / release))


def ep_voice(note, vel, length, rng):
    f = hz(note)
    tail = 0.6
    t = np.arange(int((length + tail) * SR)) / SR
    decay = 2.6 * (261.6 / f) ** 0.45
    amp = np.exp(-t / decay) * np.minimum(1, t / 0.004) * env_release(t, length, 0.09)
    index = (0.25 + 1.25 * vel ** 1.4) * np.exp(-t / 0.28) + 0.22 * vel
    detune = 1 + rng.uniform(-0.0006, 0.0006)
    w = 2 * np.pi * f * detune * t
    body = np.sin(w + index * np.sin(w + 0.3))
    tine = np.sin(w + (1.1 * vel) * np.exp(-t / 0.018) * np.sin(14 * w)) * np.exp(-t / 0.05) * 0.18 * vel
    second = 0.12 * np.sin(2 * w) * np.exp(-t / 0.45)
    return (body + tine + second) * amp * (0.35 + vel) * 0.5


def bass_voice(note, vel, length, rng, ghost=False):
    f = hz(note)
    t = np.arange(int((length + 0.25) * SR)) / SR
    out = np.zeros_like(t)
    if not ghost:
        t1 = 1.9 * (55 / f) ** 0.3
        # The string starts a little sharp and settles: 0.6% for 30 ms.
        bend = 0.00018 * (1 - np.exp(-t / 0.03))
        for k in range(1, 16):
            fk = k * f * np.sqrt(1 + 0.00012 * k * k)
            if fk > 5000:
                break
            ak = abs(np.sin(k * np.pi * 0.23)) / k ** 1.2
            dk = t1 / (1 + 0.55 * (k - 1) ** 1.25)
            phase = 2 * np.pi * fk * (t + bend) + rng.uniform(0, 2 * np.pi)
            out += ak * np.exp(-t / dk) * np.sin(phase)
        out *= np.minimum(1, t / 0.006) * env_release(t, length, 0.06)
    # Finger thump: a short, low noise puff.
    n = rng.standard_normal(int(0.05 * SR))
    b, a = ss.butter(2, [70, 700], btype='band', fs=SR)
    thump = ss.lfilter(b, a, n) * np.exp(-np.arange(n.size) / SR / (0.012 if not ghost else 0.02))
    out[:thump.size] += thump * (0.9 if ghost else 0.35)
    if ghost:
        out[:thump.size] += np.sin(2 * np.pi * f * np.arange(thump.size) / SR) * np.exp(-np.arange(thump.size) / SR / 0.03) * 0.6
    return out * vel * 0.75


def vibes_voice(note, vel, length, rng):
    f = hz(note)
    t = np.arange(int((length + 1.4) * SR)) / SR
    ring = 2.4 * (440 / f) ** 0.4
    damp = env_release(t, length + 0.3, 0.35)
    motor = 1 - 0.22 * (0.5 - 0.5 * np.cos(2 * np.pi * 5.0 * t))
    out = np.sin(2 * np.pi * f * t) * np.exp(-t / ring) * motor
    out += 0.2 * vel * np.sin(2 * np.pi * f * 3.98 * t) * np.exp(-t / 0.35)
    out += 0.05 * vel * np.sin(2 * np.pi * f * 9.85 * t) * np.exp(-t / 0.08)
    click = rng.standard_normal(int(0.006 * SR))
    b, a = ss.butter(2, 3000, fs=SR)
    out[:click.size] += ss.lfilter(b, a, click) * 0.08 * vel * np.linspace(1, 0, click.size)
    return out * damp * np.minimum(1, t / 0.0015) * vel * 0.55


def celesta_voice(note, vel, length, rng):
    f = hz(note)
    t = np.arange(int((length + 1.2) * SR)) / SR
    out = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.9)
    out += 0.3 * np.sin(2 * np.pi * f * 2.0 * t + 0.4) * np.exp(-t / 0.25)
    out += 0.08 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t / 0.06)
    return out * np.minimum(1, t / 0.001) * env_release(t, length + 0.4, 0.3) * vel * 0.5


def band_noise(rng, seconds, lo, hi, order=2):
    n = rng.standard_normal(int(seconds * SR))
    b, a = ss.butter(order, [lo, hi], btype='band', fs=SR)
    return ss.lfilter(b, a, n)


def brush_sweep(rng, vel):
    """One circle of the brush on the snare head: two beats of soft, moving hiss."""
    seconds = 2 * BEAT + 0.08
    t = np.arange(int(seconds * SR)) / SR
    x = np.clip(t / (2 * BEAT), 0, 1)
    low = band_noise(rng, seconds, 700, 2600)
    high = band_noise(rng, seconds, 2600, 9000)
    mix = 0.5 - 0.5 * np.cos(2 * np.pi * x)
    sig = low * (1 - 0.6 * mix) + high * (0.4 + 0.6 * mix)
    shape = 0.45 + 0.55 * np.sin(np.pi * x) ** 1.5
    fade = np.minimum(1, np.minimum(t / 0.04, (seconds - t) / 0.04))
    return sig * shape * fade * vel * 0.1


def brush_tap(rng, vel):
    seconds = 0.3
    t = np.arange(int(seconds * SR)) / SR
    slap = band_noise(rng, seconds, 1500, 8000) * np.exp(-t / 0.045)
    wires = band_noise(rng, seconds, 3000, 10000) * np.exp(-t / 0.11) * 0.45
    head = (np.sin(2 * np.pi * 185 * t) + 0.5 * np.sin(2 * np.pi * 310 * t)) * np.exp(-t / 0.04) * 0.5
    return (slap + wires + head) * np.minimum(1, t / 0.0015) * vel * 0.32


def hat_chick(rng, vel):
    seconds = 0.12
    t = np.arange(int(seconds * SR)) / SR
    return band_noise(rng, seconds, 5500, 13000) * np.exp(-t / 0.022) * np.minimum(1, t / 0.002) * vel * 0.3


def ride_brush(rng, vel):
    seconds = 1.6
    t = np.arange(int(seconds * SR)) / SR
    partials = [3170, 4230, 5290, 6410, 7730, 9180]
    tone = sum(np.sin(2 * np.pi * p * t + i) * np.exp(-t / (0.5 + 0.12 * i)) for i, p in enumerate(partials)) / 6
    wash = band_noise(rng, seconds, 4500, 12000) * np.exp(-t / 0.35)
    return (0.35 * tone + wash) * np.minimum(1, t / 0.003) * vel * 0.16


def feather(rng, vel):
    seconds = 0.35
    t = np.arange(int(seconds * SR)) / SR
    f = 48 + 30 * np.exp(-t / 0.03)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.12) * np.minimum(1, t / 0.003) * vel * 0.5


# ---------------------------------------------------------------- drums

def drum_events():
    """(part, bar, beat, vel). Brushes all the way, a soft ride in the bridge, little fills."""
    ev = []
    for bar in range(-INTRO, LOOP):
        section = 'intro' if bar < 0 else SECTION[bar]
        lift = {'intro': 0.75, 'A': 0.9, 'A2': 0.95, 'B': 1.0, 'A3': 0.95}[section]
        for half in (0, 2):
            ev.append(('sweep', bar, half, lift * (1.0 if half == 0 else 0.92)))
        if bar >= -3:
            for beat in (1, 3):
                ev.append(('tap', bar, beat, lift * (0.5 if beat == 1 else 0.56)))
                ev.append(('hat', bar, beat, lift * 0.55))
        if bar >= -2:
            beats = (0, 1, 2, 3) if section == 'B' else (0, 2)
            for beat in beats:
                ev.append(('kick', bar, beat, 0.3 if beat in (0, 2) else 0.2))
        if section == 'B':
            for beat in (0, 1, 1.5, 2, 3, 3.5):
                accent = 1.0 if beat in (1, 3) else 0.75 if beat in (0, 2) else 0.55
                ev.append(('ride', bar, beat, accent * 0.9))
            if bar in (17, 21):
                ev.append(('tap', bar, 1.5, 0.3))
        if bar in (3, 11, 27):
            ev.append(('tap', bar, 3.5, 0.28))
        if bar in (15, 31, -1):
            for beat in (2 + 2 / 3, 3 + 1 / 3, 3 + 2 / 3):
                ev.append(('tap', bar, beat, 0.38))
    return ev


# ---------------------------------------------------------------- render

def place(bus, sig, i, pan=0.0):
    if i < 0:
        sig, i = sig[-i:], 0
    if i >= N:
        return
    sig = sig[:N - i]
    g_l = np.cos((pan + 1) * np.pi / 4)
    g_r = np.sin((pan + 1) * np.pi / 4)
    bus[0, i:i + sig.size] += sig * g_l * np.sqrt(2)
    bus[1, i:i + sig.size] += sig * g_r * np.sqrt(2)


LOOP_SAMPLES = round(LOOP * BAR * SR)


def starts(bar, seconds):
    """Sample positions of an onset: first pass, plus the second pass when it is still in the file.
    The second pass is offset by a whole number of samples, so both are identical."""
    first = int(round(seconds * SR))
    if bar < 0 or first + LOOP_SAMPLES >= N:
        return [first]
    return [first, first + LOOP_SAMPLES]


def render():
    score = build_score()
    buses = {name: np.zeros((2, N)) for name in ('ep', 'bass', 'vibes', 'celesta', 'drums')}
    for part, bar, beat, beats, note, vel, delay in score.notes:
        rng = rng_for(part, bar, round(beat, 4), note)
        jitter = rng.normal(0, 0.004)
        vel = vel * (1 + rng.normal(0, 0.04))
        length = beats * BEAT
        if part == 'ep':
            sig, bus, pan, late = ep_voice(note, vel, length, rng), 'ep', -0.15 + (note - 60) / 60, 0.006
        elif part == 'bass':
            sig, bus, pan, late = bass_voice(note, vel, length, rng), 'bass', 0.0, 0.0
        elif part == 'ghost':
            sig, bus, pan, late = bass_voice(note, vel, length, rng, ghost=True), 'bass', 0.0, 0.0
        elif part == 'vibes':
            sig, bus, pan, late = vibes_voice(note, vel, length, rng), 'vibes', 0.3, 0.004
        else:
            sig, bus, pan, late = celesta_voice(note, vel, length, rng), 'celesta', 0.4, 0.0
        for i in starts(bar, at(bar, beat) + late + jitter + delay):
            place(buses[bus], sig, i, pan)
    for part, bar, beat, vel in drum_events():
        rng = rng_for(part, bar, round(beat, 4))
        vel = vel * (1 + rng.normal(0, 0.06))
        jitter = rng.normal(0, 0.003)
        sig, pan = {
            'sweep': (brush_sweep, 0.12), 'tap': (brush_tap, 0.12), 'hat': (hat_chick, 0.35),
            'ride': (ride_brush, -0.35), 'kick': (feather, 0.0),
        }[part]
        sig = sig(rng, vel)
        for i in starts(bar, at(bar, beat) + jitter):
            place(buses['drums'], sig, i, pan)
    return buses


def biquad_peak(f0, gain_db, q):
    a = 10 ** (gain_db / 40)
    w = 2 * np.pi * f0 / SR
    alpha = np.sin(w) / (2 * q)
    b = [1 + alpha * a, -2 * np.cos(w), 1 - alpha * a]
    den = [1 + alpha / a, -2 * np.cos(w), 1 - alpha / a]
    return np.array(b) / den[0], np.array(den) / den[0]


def shelf(f0, gain_db, high=True):
    a = 10 ** (gain_db / 40)
    w = 2 * np.pi * f0 / SR
    cos, alpha = np.cos(w), np.sin(w) / 2 * np.sqrt(2)
    s = 1 if high else -1
    b0 = a * ((a + 1) + s * (a - 1) * cos + 2 * np.sqrt(a) * alpha)
    b1 = -2 * s * a * ((a - 1) + s * (a + 1) * cos)
    b2 = a * ((a + 1) + s * (a - 1) * cos - 2 * np.sqrt(a) * alpha)
    a0 = (a + 1) - s * (a - 1) * cos + 2 * np.sqrt(a) * alpha
    a1 = 2 * s * ((a - 1) - s * (a + 1) * cos)
    a2 = (a + 1) - s * (a - 1) * cos - 2 * np.sqrt(a) * alpha
    return np.array([b0, b1, b2]) / a0, np.array([a0, a1, a2]) / a0


def room_ir(seconds=2.2, rt60=1.25):
    """A small, warm room: early reflections and a darkening, decorrelated tail."""
    rng = rng_for('room')
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = np.zeros((2, n))
    for ch in range(2):
        late = np.zeros(n)
        for lo, hi, scale in ((80, 600, 1.15), (600, 2500, 1.0), (2500, 9000, 0.6)):
            band = band_noise(rng, seconds, lo, hi)
            late += band * np.exp(-6.91 * t / (rt60 * scale))
        late *= np.minimum(1, t / 0.025)
        start = int(0.014 * SR)
        ir[ch, start:] = late[:n - start]
        for _ in range(9):
            d = int(rng.uniform(0.004, 0.045) * SR)
            ir[ch, d] += rng.uniform(0.2, 0.55) * rng.choice([-1, 1])
        ir[ch] /= np.sqrt(np.sum(ir[ch] ** 2))
    return ir


def tremolo(bus):
    # 4.5 Hz = 3 cycles per beat, so the wobble repeats with the loop.
    t = np.arange(N) / SR
    lfo = np.sin(2 * np.pi * 4.5 * t)
    bus[0] *= 1 - 0.11 * lfo
    bus[1] *= 1 + 0.11 * lfo
    return bus


def compress(x, threshold_db=-24, ratio=1.7, smooth=0.12):
    """Gentle glue on the whole mix (RMS detector, smoothed gain). Returns the mix and the gain reduction in dB."""
    k = np.exp(-1 / (0.05 * SR))
    level = np.sqrt(ss.lfilter([1 - k], [1, -k], np.mean(x ** 2, axis=0)))
    db = 20 * np.log10(np.maximum(level, 1e-9))
    gain_db = -np.maximum(db - threshold_db, 0) * (1 - 1 / ratio)
    k = np.exp(-1 / (smooth * SR))
    gain_db = ss.filtfilt([1 - k], [1, -k], gain_db)
    return x * 10 ** (gain_db / 20), -gain_db


def limit(x, ceiling, look=0.004):
    """Look-ahead peak limiter: the gain is a moving average of a wider moving minimum,
    so it is smooth and never above what each sample needs."""
    w = int(look * SR) | 1
    peak = np.max(np.abs(x), axis=0)
    need = np.minimum(1, ceiling / np.maximum(peak, 1e-9))
    need = minimum_filter1d(need, size=2 * w + 1, mode='nearest')
    gain = np.convolve(need, np.ones(w) / w, mode='same')
    return x * gain


def k_weight(x):
    a = 10 ** (3.99984385397 / 40)
    w = 2 * np.pi * 1681.9744509555319 / SR
    alpha = np.sin(w) / (2 * 0.7071752369554193)
    b0 = a * ((a + 1) + (a - 1) * np.cos(w) + 2 * np.sqrt(a) * alpha)
    b1 = -2 * a * ((a - 1) + (a + 1) * np.cos(w))
    b2 = a * ((a + 1) + (a - 1) * np.cos(w) - 2 * np.sqrt(a) * alpha)
    a0 = (a + 1) - (a - 1) * np.cos(w) + 2 * np.sqrt(a) * alpha
    a1 = 2 * ((a - 1) - (a + 1) * np.cos(w))
    a2 = (a + 1) - (a - 1) * np.cos(w) - 2 * np.sqrt(a) * alpha
    y = ss.lfilter([b0 / a0, b1 / a0, b2 / a0], [1, a1 / a0, a2 / a0], x, axis=-1)
    w = 2 * np.pi * 38.13547087613982 / SR
    alpha = np.sin(w) / (2 * 0.5003270373253953)
    b = np.array([(1 + np.cos(w)) / 2, -(1 + np.cos(w)), (1 + np.cos(w)) / 2]) / (1 + alpha)
    den = np.array([1 + alpha, -2 * np.cos(w), 1 - alpha]) / (1 + alpha)
    return ss.lfilter(b, den, y, axis=-1)


def lufs(x):
    y = k_weight(x)
    block, hop = int(0.4 * SR), int(0.1 * SR)
    power = np.array([np.sum(np.mean(y[:, i:i + block] ** 2, axis=1)) for i in range(0, y.shape[1] - block, hop)])
    loud = -0.691 + 10 * np.log10(np.maximum(power, 1e-12))
    gated = power[loud > -70]
    rel = -0.691 + 10 * np.log10(np.mean(gated)) - 10
    gated = power[(loud > -70) & (loud > rel)]
    return -0.691 + 10 * np.log10(np.mean(gated))


def master(buses):
    ir = room_ir()
    tremolo(buses['ep'])
    b, a = ss.butter(1, 5200, fs=SR)
    buses['ep'] = ss.lfilter(b, a, buses['ep'], axis=1)
    b, a = biquad_peak(95, 2.5, 0.9)
    bass = ss.lfilter(b, a, buses['bass'], axis=1)
    b, a = ss.butter(2, 2400, fs=SR)
    bass = np.tanh(1.3 * ss.lfilter(b, a, bass, axis=1)) / 1.3
    buses['bass'] = bass
    level = {'ep': 0.30, 'bass': 0.72, 'vibes': 1.1, 'celesta': 1.0, 'drums': 1.0}
    send = {'ep': 0.22, 'bass': 0.05, 'vibes': 0.3, 'celesta': 0.38, 'drums': 0.16}
    dry = sum(buses[k] * level[k] for k in buses)
    wet_in = sum(buses[k] * level[k] * send[k] for k in buses)
    wet = np.stack([ss.fftconvolve(wet_in[ch], ir[ch])[:N] for ch in range(2)])
    mix = dry + wet * 1.1
    b, a = ss.butter(2, 32, btype='high', fs=SR)
    mix = ss.lfilter(b, a, mix, axis=1)
    b, a = shelf(9000, -2.0)
    mix = ss.lfilter(b, a, mix, axis=1)
    region = slice(int(LOOP_START * SR), int(LOOP_END * SR))
    mix *= 10 ** ((TARGET_LUFS - lufs(mix[:, region])) / 20)
    mix, reduction = compress(mix)
    mix *= 10 ** ((TARGET_LUFS - lufs(mix[:, region])) / 20)
    mix = limit(mix, 10 ** (-1.5 / 20))
    print(f'glue compressor: {np.mean(reduction[region]):.1f} dB on average, {np.max(reduction[region]):.1f} dB at most')
    return mix


def finish(mix):
    # The tail after LOOP_END is never played; fade it so the raw file also ends cleanly.
    tail = np.arange(N) / SR - LOOP_END
    mix = mix * np.clip(1 - tail / (MARGIN * BAR), 0, 1)
    mix[:, :int(0.01 * SR)] *= np.linspace(0, 1, int(0.01 * SR))
    return mix


TARGET_LUFS = -18.0


def seam(x, start, end, seconds=1.0):
    """Largest difference between what follows LOOP_END and what follows LOOP_START."""
    n = int(seconds * SR)
    a = x[:, int(round(start * SR)) - n:int(round(start * SR)) + n]
    b = x[:, int(round(end * SR)) - n:int(round(end * SR)) + n]
    return float(np.max(np.abs(a - b))), float(np.max(np.abs(a)))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--wav', help='also write the uncompressed mix here')
    parser.add_argument('--out', default=str(OUT))
    args = parser.parse_args()
    mix = master(render())
    diff, peak = seam(mix, LOOP_START, LOOP_END, 0.5)
    mix = finish(mix)
    print(f'length {TOTAL:.3f} s, loop {LOOP_START:.3f}-{LOOP_END:.3f} s ({LOOP * BAR:.3f} s)')
    print(f'loop region {lufs(mix[:, int(LOOP_START * SR):int(LOOP_END * SR)]):.2f} LUFS, peak {20 * np.log10(np.abs(mix).max()):.2f} dBFS')
    print(f'seam: max difference {diff:.2e} around the loop points (signal peak {peak:.3f})')
    if args.wav:
        sf.write(args.wav, mix.T, SR, subtype='PCM_16')
    sf.write(args.out, mix.T, SR, format='MP3', subtype='MPEG_LAYER_III', bitrate_mode='VARIABLE', compression_level=0.25)
    print(f'wrote {args.out} ({Path(args.out).stat().st_size / 1e6:.2f} MB)')


if __name__ == '__main__':
    main()
