#!/usr/bin/env python3
"""Renders the BGM of そらいろサーバー, 「くものうえの午後」: a slow, easygoing loop.

    python datacenter/tools/make_bgm.py [--wav out.wav]   ->  datacenter/bgm.mp3

Everything is synthesised here (no samples, no existing songs): a round FM electric piano,
a detuned-saw pad behind a low-pass filter, a soft sine bass, an ocarina-like lead and a
synthetic convolution reverb. There are no drums.
Needs Python 3.10+, numpy, scipy, pyloudnorm and lameenc.

Form: F major, 70 BPM, 4/4, a 32-bar loop of about 110 s.
A 8 bars (lead), B 8 bars (the electric piano answers), A' 8 bars (lead, ends on F),
C 8 bars (interlude without the lead until its last two bars).
The loop is rendered circularly: notes, filters and reverb that ring past its end wrap to its start.
The file holds the loop's last beat, the loop, then its first beat again, so a player can loop
between LOOP_START and LOOP_END without a seam even if the decoder adds a few ms of delay.
Those two times must match BGM in datacenter/sound.js.
"""
import argparse
import zlib
from pathlib import Path

import lameenc
import numpy as np
import pyloudnorm as pyln
import scipy.signal as ss

SR = 44100
BPM = 70
BEAT = 60 / BPM
BAR = 4 * BEAT
LOOP = 32
N_LOOP = round(LOOP * BAR * SR)
PAD = round(BEAT * SR)
LOOP_START = PAD / SR
LOOP_END = (PAD + N_LOOP) / SR
TAIL = 10 * SR
TARGET_LUFS = -16.0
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

# chord -> (bass note, upper voicing kept between Ab3 and A4 so the voices move smoothly)
CHORDS = {
    'Fmaj7': (41, [57, 60, 64, 67]),
    'Am7': (45, [55, 60, 64, 67]),
    'Bbmaj7': (46, [58, 62, 65, 69]),
    'C6': (48, [55, 60, 64, 69]),
    'Dm7': (38, [57, 60, 62, 65]),
    'Gm7': (43, [58, 62, 65, 69]),
    'C7sus4': (36, [58, 60, 65, 67]),
    'C7': (36, [58, 60, 64, 67]),
    'Dbmaj7': (37, [56, 60, 63, 65]),
    'Bbm6': (46, [58, 61, 65, 67]),
}
SECTION_A = ['Fmaj7', 'Am7', 'Bbmaj7', 'C6', 'Fmaj7', 'Dm7', 'Gm7', 'C7sus4']
SECTION_B = ['Bbmaj7', 'Am7', 'Gm7', 'Fmaj7', 'Bbmaj7', 'Am7', 'Gm7', ('C7sus4', 'C7')]
SECTION_A2 = SECTION_A[:7] + ['Fmaj7']
SECTION_C = ['Bbmaj7', 'Am7', 'Dbmaj7', 'C7sus4', 'Bbmaj7', 'Am7', 'Bbm6', ('C7sus4', 'C7')]
BARS = SECTION_A + SECTION_B + SECTION_A2 + SECTION_C
assert len(BARS) == LOOP

# (bar, beat, note, beats). Long rests are part of the tune.
PHRASE_A = [
    (0, 1, 'A4', 1), (0, 2, 'C5', 1), (0, 3, 'D5', 1),
    (1, 0, 'C5', 3),
    (2, 1, 'D5', 1), (2, 2, 'C5', 1), (2, 3, 'A4', 1),
    (3, 0, 'G4', 3),
    (4, 1, 'A4', 1), (4, 2, 'C5', 1), (4, 3, 'D5', 1),
    (5, 0, 'E5', 1.5), (5, 1.5, 'D5', 0.5), (5, 2, 'C5', 1), (5, 3, 'A4', 1),
    (6, 0, 'Bb4', 1.5), (6, 1.5, 'A4', 0.5), (6, 2, 'G4', 2),
]
LEAD = PHRASE_A + [(bar + 16, beat, n, d) for bar, beat, n, d in PHRASE_A[:11]] + [
    (21, 0, 'E5', 1.5), (21, 1.5, 'D5', 0.5), (21, 2, 'C5', 2),
    (22, 0, 'Bb4', 1), (22, 1, 'A4', 1), (22, 2, 'G4', 1.5), (22, 3.5, 'E4', 0.5),
    (23, 0, 'F4', 3),
    (30, 1, 'Db5', 1), (30, 2, 'C5', 1), (30, 3, 'Bb4', 1),
    (31, 0, 'G4', 2), (31, 2, 'E4', 1),
]
PIANO_TUNE = [
    (8, 0.5, 'F4', 0.5), (8, 1, 'Bb4', 0.5), (8, 1.5, 'D5', 1.5), (8, 3, 'C5', 1),
    (9, 1, 'E5', 1), (9, 2, 'C5', 2),
    (10, 0.5, 'Bb4', 0.5), (10, 1, 'D5', 1), (10, 2, 'A4', 2),
    (11, 1, 'G4', 1), (11, 2, 'A4', 2),
    (12, 0.5, 'F4', 0.5), (12, 1, 'Bb4', 0.5), (12, 1.5, 'D5', 1.5), (12, 3, 'C5', 1),
    (13, 0, 'A4', 1), (13, 1, 'E5', 1), (13, 2, 'D5', 0.5), (13, 2.5, 'C5', 1.5),
    (14, 0, 'Bb4', 1), (14, 1, 'A4', 1), (14, 2, 'G4', 2),
    (15, 0, 'G4', 2),
    (27, 1.5, 'C5', 0.5), (27, 2, 'Bb4', 0.5), (27, 2.5, 'G4', 1.5),
    (29, 1.5, 'G4', 0.5), (29, 2, 'A4', 0.5), (29, 2.5, 'C5', 1.5),
]
PHRASE_ENDS = {3, 7, 15, 19, 23, 27, 31}
PAD_LEVEL = [0.55] * 8 + [0.8] * 8 + [0.65] * 8 + [0.9] * 8


def when(bar, beat):
    return (bar * 4 + beat) * BEAT


# ---------------------------------------------------------------- instruments

def envelope(n, attack, gate, release):
    t = np.arange(n) / SR
    rise = np.clip(t / attack, 0, 1)
    env = 0.5 - 0.5 * np.cos(np.pi * rise)
    return env * np.where(t < gate, 1.0, np.exp(-(t - gate) / release))


def piano(note, vel, beats, key):
    """A rounded FM electric piano: a 1:1 pair whose brightness fades quickly, plus a faint tine."""
    f = hz(note)
    gate = beats * BEAT
    n = int((gate + 1.4) * SR)
    t = np.arange(n) / SR
    decay = 2.1 * (262 / f) ** 0.4
    env = (1 - np.exp(-t / 0.0025)) * np.exp(-t / decay)
    env *= np.where(t < gate, 1.0, np.exp(-(t - gate) / 0.22))
    index = (0.5 + 1.1 * vel) * np.exp(-t / 0.45) + 0.22
    phase = rng_for('piano', key).uniform(0, 2 * np.pi)
    out = []
    for cents in (-2.5, 2.5):
        w = 2 * np.pi * f * 2 ** (cents / 1200) * t + phase
        tone = np.sin(w + index * np.sin(w))
        tone += 0.06 * vel * np.sin(7 * w) * np.exp(-t / 0.04)
        out.append(tone * env * vel ** 1.4)
    pan = np.clip((note - 62) / 30, -0.4, 0.4)
    return out[0] * (1 - pan), out[1] * (1 + pan)


def bass(note, vel, beats):
    f = hz(note)
    gate = beats * BEAT
    n = int((gate + 0.8) * SR)
    t = np.arange(n) / SR
    w = 2 * np.pi * f * t
    tone = np.sin(w) + 0.22 * np.sin(2 * w) * np.exp(-t / 0.7) + 0.06 * np.sin(3 * w) * np.exp(-t / 0.3)
    env = envelope(n, 0.035, gate, 0.16) * np.exp(-t / 2.6)
    return tone * env * vel


def lead(note, vel, beats, key):
    """An ocarina-like voice: a sine with a few soft harmonics, a gentle chiff and late vibrato."""
    f = hz(note)
    gate = beats * BEAT * 0.94
    n = int((gate + 0.8) * SR)
    t = np.arange(n) / SR
    rng = rng_for('lead', key)
    depth = 0.0032 * np.clip((t - 0.28) / 0.5, 0, 1)
    vib = 1 + depth * np.sin(2 * np.pi * 4.8 * t + rng.uniform(0, 2 * np.pi))
    w = 2 * np.pi * np.cumsum(f * vib) / SR
    tone = np.sin(w) + 0.24 * np.sin(2 * w) + 0.1 * np.sin(3 * w) + 0.04 * np.sin(4 * w) + 0.015 * np.sin(5 * w)
    sos = ss.butter(2, [min(1.5 * f, 5000), min(4.5 * f, 9000)], 'bandpass', fs=SR, output='sos')
    chiff = ss.sosfilt(sos, rng.standard_normal(n)) * np.exp(-t / 0.05) * 0.22
    env = envelope(n, 0.075, gate, 0.24) * (0.86 + 0.14 * np.exp(-t / 1.2))
    return (tone + chiff) * env * vel


def saw_table(harmonics, size=4096):
    x = np.arange(size) / size
    out = np.zeros(size)
    for k in range(1, harmonics + 1):
        out += np.sin(2 * np.pi * k * x) / k * np.sinc(k / (harmonics + 1))
    return np.append(out, out[0]) * (2 / np.pi)


def pad(notes, start, length, level, key):
    """A slow detuned-saw chord: three voices per note, spread left, centre and right."""
    n = int((length + 1.3) * SR)
    t = np.arange(n) / SR
    env = envelope(n, 1.4, length, 0.45) * level
    left = np.zeros(n)
    right = np.zeros(n)
    rng = rng_for('pad', key)
    for note in notes:
        f = hz(note)
        table = saw_table(max(4, min(18, int(5000 / f))))
        for cents, pan in ((-7, -0.7), (0, 0.0), (7, 0.7)):
            freq = f * 2 ** (cents / 1200)
            phase = (freq * (t + start) + rng.uniform()) % 1.0
            voice = np.interp(phase * (len(table) - 1), np.arange(len(table)), table)
            left += voice * (1 - pan) * 0.5
            right += voice * (1 + pan) * 0.5
    return left * env, right * env


# ---------------------------------------------------------------- arrangement

def place(buffer, start, signal):
    i = int(round(start * SR))
    buffer[..., i:i + signal.shape[-1]] += signal


def render_stems():
    stems = {k: np.zeros((2, N_LOOP + TAIL)) for k in ('piano', 'lead', 'bass', 'pad')}
    rng = rng_for('humanise')

    def jitter():
        return rng.uniform(-0.008, 0.008)

    def soft(v):
        return float(np.clip(v + rng.uniform(-0.04, 0.04), 0.05, 1))

    def key_down(note, vel, beats, start, key):
        place(stems['piano'], max(0, start + jitter()), np.array(piano(note, soft(vel), beats, key)))

    for bar, chord in enumerate(BARS):
        parts = chord if isinstance(chord, tuple) else (chord,)
        span = 4 / len(parts)
        tune = 8 <= bar < 16
        quiet = 0.85 if 24 <= bar < 30 else 1.0
        for p, name in enumerate(parts):
            root, voicing = CHORDS[name]
            low = root + 12 if root + 12 < min(voicing) - 2 else root
            t0 = when(bar, p * span)
            key = (bar, p)
            place(stems['bass'], t0, np.stack([bass(root, 0.6 * quiet, span * 0.92)] * 2))
            place(stems['pad'], t0, np.array(pad(voicing, t0, span * BEAT, PAD_LEVEL[bar], key)))
            if len(parts) > 1 or bar in PHRASE_ENDS or tune:
                # Held chord: one soft roll, leaving room for the tune.
                key_down(low, 0.46 * quiet, span * 0.95, t0, key + ('l',))
                for i, note in enumerate(voicing):
                    key_down(note, (0.3 if tune else 0.36) * quiet, span * 0.9, t0 + 0.035 * i, key + (i,))
                if tune and len(parts) == 1:
                    for i, note in enumerate(voicing[1:3]):
                        key_down(note, 0.22, 1.3, when(bar, 2.5) + 0.03 * i, key + ('u', i))
                continue
            # Flowing bar: low note, a roll on the off-beat, then a lighter answer.
            key_down(low, 0.48 * quiet, 1.9, t0, key + ('l',))
            for i, note in enumerate(voicing[1:]):
                key_down(note, 0.36 * quiet, 1.4, when(bar, 0.5) + 0.024 * i, key + ('a', i))
            key_down(low, 0.28 * quiet, 1.7, when(bar, 2), key + ('m',))
            for i, note in enumerate(voicing[2:]):
                key_down(note, 0.3 * quiet, 1.4, when(bar, 2.5) + 0.024 * i, key + ('b', i))

    for i, (bar, beat, name, beats) in enumerate(LEAD):
        vel = 0.62 if bar >= 30 else 0.78 + (0.08 if m(name) >= 74 else 0)
        place(stems['lead'], when(bar, beat), np.stack([lead(m(name), soft(vel), beats, i)] * 2))
    for i, (bar, beat, name, beats) in enumerate(PIANO_TUNE):
        key_down(m(name), 0.5 if bar >= 24 else 0.6, beats * 0.95, when(bar, beat), ('tune', i))

    # Wrap everything that rings past the end of the loop back to its start.
    return {k: v[:, :N_LOOP] + np.pad(v[:, N_LOOP:], ((0, 0), (0, N_LOOP - TAIL))) for k, v in stems.items()}


# ---------------------------------------------------------------- mixing

def circular(sos, x):
    """Filters one period of a periodic signal in its steady state."""
    return ss.sosfilt(sos, np.concatenate([x, x], axis=-1), axis=-1)[..., N_LOOP:]


def impulse(seconds=3.4, rt60=2.6):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    rng = rng_for('room')
    sos = ss.butter(2, 2800, 'low', fs=SR, output='sos')
    out = []
    for _ in range(2):
        noise = rng.standard_normal(n)
        low = ss.sosfilt(sos, noise)
        tail = low * 10 ** (-3 * t / rt60) + (noise - low) * 10 ** (-3 * t / (rt60 * 0.3))
        tail *= np.clip((t - 0.022) / 0.03, 0, 1)
        out.append(tail)
    ir = np.array(out)
    return ir / np.sqrt((ir ** 2).sum(axis=1, keepdims=True))


def reverb(send):
    """Circular convolution, so the reverb of the loop's end also rings into its start."""
    spectrum = np.fft.rfft(send.mean(axis=0), N_LOOP)
    return np.array([np.fft.irfft(spectrum * np.fft.rfft(ch, N_LOOP), N_LOOP) for ch in impulse()])


def mix(stems):
    meter = pyln.Meter(SR)
    loudness = lambda x: meter.integrated_loudness(x.T)
    sos = lambda order, f, kind: ss.butter(order, f, kind, fs=SR, output='sos')
    filters = {
        'piano': [sos(2, 60, 'high'), sos(2, 6500, 'low')],
        'lead': [sos(2, 180, 'high'), sos(2, 7000, 'low')],
        'bass': [sos(2, 30, 'high'), sos(2, 480, 'low')],
        'pad': [sos(2, 170, 'high'), sos(2, 1900, 'low')],
    }
    # Loudness of each part relative to the others: the lead sits just above the piano.
    targets = {'piano': -22.0, 'lead': -20.5, 'bass': -28.0, 'pad': -27.0}
    sends = {'piano': 0.32, 'lead': 0.4, 'bass': 0.04, 'pad': 0.5}
    dry = np.zeros((2, N_LOOP))
    send = np.zeros((2, N_LOOP))
    for name, x in stems.items():
        for f in filters[name]:
            x = circular(f, x)
        x *= 10 ** ((targets[name] - loudness(x)) / 20)
        dry += x
        send += x * sends[name]
    wet = reverb(send)
    wet *= 10 ** ((loudness(dry) - 10.5 - loudness(wet)) / 20)
    master = circular(sos(1, 14000, 'low'), dry + wet)
    return master * 10 ** ((TARGET_LUFS - loudness(master)) / 20)


def encode(audio, path):
    pcm = (np.clip(audio, -1, 1) * 32767).round().astype('<i2').T.copy()
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(128)
    encoder.set_in_sample_rate(SR)
    encoder.set_channels(2)
    encoder.set_quality(2)
    path.write_bytes(encoder.encode(pcm.tobytes()) + encoder.flush())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--wav', type=Path, help='also write the rendered file as 16-bit WAV')
    args = parser.parse_args()
    loop = mix(render_stems())
    audio = np.concatenate([loop[:, -PAD:], loop, loop[:, :PAD]], axis=1)
    peak = np.abs(audio).max()
    assert peak < 0.95, f'peak {peak:.3f}'
    encode(audio, OUT)
    if args.wav:
        import soundfile as sf
        sf.write(args.wav, audio.T, SR, subtype='PCM_16')
    print(f'{OUT.name}: {audio.shape[1] / SR:.2f} s, loop {LOOP_START:.6f}-{LOOP_END:.6f} s, '
          f'peak {20 * np.log10(peak):.1f} dBFS, {OUT.stat().st_size / 1e6:.2f} MB')


if __name__ == '__main__':
    main()
