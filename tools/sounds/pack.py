"""Packs the recorded sound effects of the game into public/assets/sounds.mp3 + sounds.json.

  python3 pack.py DOWNLOADS ../../public/assets     (needs numpy, scipy and ffmpeg)

The sources come from "SFXMint CC0 Sound Effects" (public domain, CC0 1.0, made with Stable Audio 3):
https://huggingface.co/datasets/flreey/sfxmint-cc0-sound-effects, folder sample/. Missing ones are
downloaded into DOWNLOADS. Only clean takes were chosen: no hiss or room noise under them, because on
the speaker of a phone that sounds like a fault.

All takes lie one behind the other in one file. In front of them stands a single click: decoders put a
little silence of their own at the start, and the game finds the takes by where that click has landed.
"""
import json, os, subprocess, sys, tempfile, urllib.request
import numpy as np
import scipy.io.wavfile as wavfile
import scipy.signal as sig

BASE = 'https://huggingface.co/datasets/flreey/sfxmint-cc0-sound-effects/resolve/main/sample/'
RATE = 44100
CLICK = 0.1  # where the click stands
GAP = 0.06  # silence between two takes

STEPS, BRIDGE, GRASS = 'footsteps-concrete-03', 'growth-95101518a127f507d35bc880-retry', 'growth-fb1c61e72c005bf023285bb9-part-1-v1'
CAR, FALL, SOFT = 'car-door-opening-and-closing-01', 'body-fall-01', 'growth-8a240c2d666bd9242d41a6c3-retry'
CRATE, HAMMER, SHATTER, CRACK = 'impact-crate-break-08', 'hammer-01', 'glass-shatter-01', 'glass-crack-41'
BOOM, SHOT, HONK, ROBIN, SWALLOW = 'cinematic-boom-01', 'shotgun-01', 'old-car-horn-01', 'animal-bird-03', 'growth-d772c1943dfa5bcb99988283-retry'
CROW, OWL, DRAGON, FIRE = 'crow-call-sequence-01', 'animal-owl-01', 'dragon-roar-01', 'gentle-fire-crackling-01'


def bang(k, glass):
    """Two cars meeting: a heavy blow, bent metal, things that break and fall."""
    parts = [(SOFT, 0.03, 0.6, 0, 1.0, 0.8), (HAMMER, 0, 0.5, 0, 0.55 * k, 0.6), (SHOT, 0.03, 0.4, 0, 0.35, 0.5 * k), (CRATE, 0.06, 0.95, 0.02, 0.3 * k, 0.75)]
    return parts + ([(SHATTER, 0, 0.6, 0.06, 0.45, 1.05 * k)] if glass else [])


# name: (loudness, [take, ...]); a take is a list of layers: source, from, to, starting at, level, speed
SOUNDS = {
    'step-hard': (0.1, [[(STEPS, a, a + 0.24, 0, 1, 1)] for a in (0.3, 1.408, 2.071, 2.815)]),
    'step-wood': (0.075, [[(BRIDGE, a, a + 0.2, 0, 1, 1)] for a in (0.676, 1.36, 2.353)]),
    'step-grass': (0.05, [[(GRASS, a, b, 0, 1, 1)] for a, b in ((0.026, 0.2), (0.84, 1.0), (1.555, 1.655), (1.776, 1.93), (2.38, 2.56), (3.088, 3.23))]),
    'land': (0.09, [[(SOFT, 0.03, 0.4, 0, 1, 1.15), (STEPS, 0.3, 0.52, 0, 0.35, 0.85)]]),
    'door': (0.085, [[(CAR, 2.86, 3.3, 0, 1, 1)], [(CAR, 2.86, 3.3, 0, 1, 0.92)]]),
    'door-open': (0.06, [[(CAR, 0.05, 0.3, 0, 1, 1), (CAR, 0.585, 0.75, 0.24, 0.9, 1)]]),
    'thud': (0.085, [[(FALL, 0.53, 1.15, 0, 1, 1)], [(FALL, 0.66, 1.15, 0, 1, 0.9)]]),
    'glass': (0.17, [[(CRACK, 0.905, 1.1, 0, 0.7, 1), (SHATTER, 0, 0.8, 0.01, 1, 1)], [(CRACK, 0.905, 1.1, 0, 0.6, 1.12), (SHATTER, 0, 0.8, 0.02, 1, 0.9)]]),
    'crash-soft': (0.13, [[(SOFT, 0.03, 0.5, 0, 1, 1), (HAMMER, 0, 0.35, 0, 0.4, 0.7), (CRATE, 0.53, 0.8, 0.02, 0.2, 0.9)], [(SOFT, 0.03, 0.5, 0, 1, 0.88), (HAMMER, 0, 0.35, 0.01, 0.4, 0.62)]]),
    'crash-hard': (0.22, [bang(1, True), bang(0.88, True), bang(1.1, False)]),
    'explosion': (0.26, [[(BOOM, 0.01, 2.6, 0, 1, 1), (SHOT, 0.03, 1.2, 0, 0.9, 0.55), (CRATE, 0.5, 0.95, 0.35, 0.16, 0.6)], [(BOOM, 0.01, 2.6, 0, 1, 0.86), (SHOT, 0.03, 1.2, 0, 0.9, 0.62), (CRATE, 0.06, 0.5, 0.2, 0.16, 0.55)]]),
    'horn': (0.04, [[(HONK, 0, 0.5, 0, 1, 1)], [(HONK, 0.54, 1.12, 0, 1, 1)]]),
    'bird': (0.05, [[(ROBIN, a, b, 0, 1, 1)] for a, b in ((0.59, 1.26), (1.29, 2.13), (2.39, 2.99))] + [[(SWALLOW, 0.09, 0.86, 0, 1, 1)]]),
    'crow': (0.07, [[(CROW, 0.04, 0.33, 0, 1, 1)], [(CROW, 0.73, 1.1, 0, 1, 1)], [(CROW, 1.6, 2.08, 0, 1, 1)]]),
    'owl': (0.16, [[(OWL, 0.1, 1.0, 0, 1, 1)]]),
    'divroar': (0.36, [[(DRAGON, 0.03, 2.55, 0, 1, 0.92), (BOOM, 0.01, 1.6, 0, 0.35, 0.8)]]),
}
LOOPS = {'fire': (0.05, FIRE, 0.4, 5.2)}
FADE = 0.25  # a loop runs into its own beginning this long


def source(folder, name, cache={}):
    if name not in cache:
        p = os.path.join(folder, name + '.mp3')
        if not os.path.exists(p):
            urllib.request.urlretrieve(BASE + name + '.mp3', p)
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
        cache[name] = np.frombuffer(raw, np.float32).astype(float)
    return cache[name]


def loudness(x):
    """The loudest 40 ms, without what a phone cannot play anyway."""
    y = sig.lfilter(*sig.butter(1, 250, 'high', fs=RATE), x)
    h = int(RATE * 0.04)
    y = np.pad(y, (0, -len(y) % h)).reshape(-1, h)
    return np.sqrt((y**2).mean(1)).max()


def finish(x, want):
    x = sig.sosfilt(sig.butter(2, 45, 'high', fs=RATE, output='sos'), x)
    x = x * want / loudness(x)
    # (Single needles are rounded off, or the whole take would have to be quiet for their sake.)
    return np.where(abs(x) > 0.7, np.sign(x) * (0.7 + 0.25 * np.tanh((abs(x) - 0.7) / 0.25)), x)


def take(folder, layers):
    out = np.zeros(RATE * 5)
    end = 0
    for name, a, b, at, level, speed in layers:
        x = source(folder, name)[int(a * RATE):int(b * RATE)].copy()
        x /= loudness(x)
        if speed != 1:
            x = np.interp(np.arange(0, len(x) - 1, speed), np.arange(len(x)), x)
        i, o = int(0.001 * RATE), min(len(x) // 3, int(0.12 * RATE))
        x[:i] *= np.linspace(0, 1, i)
        x[-o:] *= np.cos(np.linspace(0, np.pi / 2, o))**2
        s = int(at * RATE)
        out[s:s + len(x)] += x * level
        end = max(end, s + len(x))
    return out[:end]


def main(folder, target):
    sheet, index = [np.zeros(int(CLICK * RATE)), np.array([0.9, -0.9]), np.zeros(int(GAP * RATE))], {}
    pos = sum(map(len, sheet))
    click = int(CLICK * RATE)

    def add(x):
        nonlocal pos
        at = pos
        sheet.extend([x, np.zeros(int(GAP * RATE))])
        pos += len(x) + int(GAP * RATE)
        return at

    for name, (want, takes) in SOUNDS.items():
        index[name] = []
        for t in takes:
            x = finish(take(folder, t), want)
            index[name].append([round((add(x) - click) / RATE, 5), round(len(x) / RATE, 5)])
    for name, (want, src, a, b) in LOOPS.items():
        x = source(folder, src)[int(a * RATE):int(b * RATE)]
        f = int(FADE * RATE)
        k = np.linspace(0, np.pi / 2, f)
        x = np.concatenate([x[:f] * np.sin(k) + x[-f:] * np.cos(k), x[f:-f]])
        x = finish(x, want)
        m = int(0.03 * RATE)  # (a margin of the loop itself on both sides: the coder blurs edges)
        at = add(np.concatenate([x[-m:], x, x[:m]])) + m
        index[name] = [[round((at - click) / RATE, 5), round(len(x) / RATE, 5), 1]]
    x = np.concatenate(sheet)
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, 'a.wav')
        wavfile.write(w, RATE, (np.clip(x, -1, 1) * 32767).astype(np.int16))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', w, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '112k', os.path.join(target, 'sounds.mp3')], check=True)
    with open(os.path.join(target, 'sounds.json'), 'w') as f:
        json.dump(index, f, separators=(',', ':'))
    print(f'{sum(map(len, index.values()))} takes, {len(x) / RATE:.1f} s, {os.path.getsize(os.path.join(target, "sounds.mp3")) // 1024} KB')


main(*sys.argv[1:3])
