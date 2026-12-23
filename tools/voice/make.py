"""Records the Persian voices of the game: every line of the street talk and of the story.

  python3 make.py takes MODELS OUT [--asr DIR] [--part i/n]   record what is missing in OUT
        ... --again 0.25                                     and try again where a take was hard to understand
  python3 make.py pack OUT ../../public/assets                join them into voices.mp3 + voices.json

MODELS holds the unpacked voices (one folder each: ganji_adabi, ganji, haaniye), all in the
public domain (CC0). Each take is spoken a few times and, with --asr (a folder with the Whisper
turbo and Omnilingual 300M models of sherpa-onnx), listened to by speech recognisers; the one they
understand best is kept. Needs: piper-tts, onnxruntime,
numpy, sherpa-onnx, ffmpeg and node.
"""
import glob, hashlib, json, os, re, subprocess, sys, wave
import numpy as np
from say import lexicon, phonemes

HERE = os.path.dirname(os.path.abspath(__file__))

# speaker: voice, size of the throat (pitch and timbre together), tempo (more = slower)
STREET = {'f': ('haaniye', 1.0, 1.0), 'm1': ('ganji_adabi', 1.05, 0.95), 'm2': ('ganji', 0.95, 1.0)}
CAST = {
    'rahim': ('ganji', 0.90, 1.05), 'morteza': ('ganji_adabi', 0.93, 1.05), 'akbar': ('ganji', 0.97, 1.0),
    'ghorban': ('ganji_adabi', 0.97, 1.08), 'sabouri': ('ganji', 0.93, 1.12), 'haddad': ('ganji_adabi', 1.0, 0.98),
    'sohrab': ('ganji_adabi', 1.08, 0.97), 'nima': ('ganji_adabi', 1.14, 0.93), 'kaveh': ('ganji', 1.13, 0.95),
    'rad': ('ganji', 1.02, 0.98), 'shapour': ('ganji_adabi', 0.86, 1.05), 'siamak': ('ganji_adabi', 1.04, 1.0),
    'cyrus': ('ganji_adabi', 0.9, 1.0), 'kami': ('ganji', 0.87, 1.0), 'behzad': ('ganji', 1.05, 0.96),
    'thief': ('ganji', 1.08, 0.95), 'hotelier': ('ganji_adabi', 1.02, 1.0), 'davoud': ('ganji_adabi', 1.1, 0.95),
    'minoo': ('haaniye', 1.0, 1.0), 'nasrin': ('haaniye', 1.05, 0.98), 'golnar': ('haaniye', 1.1, 0.98),
    'kiani': ('haaniye', 0.92, 1.0), 'karimi': ('haaniye', 0.95, 1.03), 'sharifi': ('haaniye', 1.03, 0.98), 'mahin': ('haaniye', 0.88, 1.08),
}
MEN = re.compile(r'^(cop|gang|robber|surrender)')  # (these are always men)
RIDERS = {'convoy': ['sohrab'], 'crate': ['morteza']}
LOUD = {'scared', 'gun', 'copSee', 'theft', 'gangAlert', 'gangWeak', 'robber', 'vendor', 'fruit', 'fightWatch', 'fightStop', 'hornHot', 'nearMiss', 'driverHot', 'taxiCall'}


def wanted():
    """Every take: { key: (speaker, text, topic) }."""
    lines = json.loads(subprocess.check_output(['node', os.path.join(HERE, 'lines.mjs')]))
    out = {}
    for l in lines:
        topic = l['topic']
        if l['who']:
            who = [l['who']]
        elif topic.startswith('remark:'):
            who = RIDERS.get(topic[7:], ['karimi', 'nima', 'sabouri'])
        else:
            who = ['m1', 'm2'] if MEN.match(topic) else ['f', 'm1', 'm2']
        for w in who:
            out.setdefault(f'{w}|{l["text"]}', (w, l['text'], topic))
    return out


class Voice:
    def __init__(self, folder):
        import onnxruntime as ort
        model = glob.glob(folder + '/*.onnx')[0]
        o = ort.SessionOptions()
        o.intra_op_num_threads = 1
        self.net = ort.InferenceSession(model, o, providers=['CPUExecutionProvider'])
        self.rate = json.load(open(model + '.json'))['audio']['sample_rate']
        self.ids = {}
        for l in open(folder + '/tokens.txt', encoding='utf8').read().split('\n'):
            if l:
                k, i = l.rsplit(' ', 1)
                self.ids[k or ' '] = int(i)

    def say(self, sentences, tempo, noise=0.5, width=0.6):
        out = []
        for p in sentences:
            ids = [self.ids['^'], self.ids['_']]
            for c in p:
                if c in self.ids:
                    ids += [self.ids[c], self.ids['_']]
            ids.append(self.ids['$'])
            a = self.net.run(None, {'input': np.array([ids], dtype=np.int64), 'input_lengths': np.array([len(ids)], dtype=np.int64),
                                    'scales': np.array([noise, tempo, width], dtype=np.float32)})[0].reshape(-1)
            out += [trim(a, self.rate), np.zeros(int(self.rate * 0.16), np.float32)]
        return np.concatenate(out[:-1])


def trim(a, rate, floor=0.012):
    n = int(rate * 0.01)
    e = np.array([np.sqrt(np.mean(a[i:i + n] ** 2)) for i in range(0, max(1, len(a) - n), n)])
    on = np.nonzero(e > max(floor * 0.5, e.max() * 0.02))[0]
    if not len(on):
        return a
    return a[max(0, on[0] * n - int(rate * 0.03)): min(len(a), (on[-1] + 1) * n + int(rate * 0.06))]


def write(path, a, rate):
    w = wave.open(path, 'wb')
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(rate)
    w.writeframes((np.clip(a, -1, 1) * 32767).astype('<i2').tobytes())
    w.close()


def read(path):
    w = wave.open(path)
    return np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float32) / 32768, w.getframerate()


def finish(a, rate, size, tmp):
    """Another throat (size), less rumble, more presence, even loudness; 22050 Hz."""
    write(tmp + '.a.wav', a / max(1e-6, np.abs(a).max()) * 0.9, rate)
    f = (f'asetrate={int(rate * size)},aresample=22050,highpass=f=100,equalizer=f=250:t=q:w=1:g=-2,'
         'equalizer=f=2900:t=q:w=0.9:g=4,acompressor=threshold=0.09:ratio=3:attack=4:release=90:makeup=2,alimiter=limit=0.95')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp + '.a.wav', '-af', f, '-ac', '1', tmp + '.b.wav'], check=True)
    a, _ = read(tmp + '.b.wav')
    a = a - a.mean()
    loud = np.sqrt(np.mean(a[np.abs(a) > 0.01] ** 2)) if (np.abs(a) > 0.01).any() else 1
    a = np.tanh(a * (0.17 / loud) * 1.05)
    k = int(22050 * 0.008)
    a[:k] *= np.linspace(0, 1, k)
    a[-k:] *= np.linspace(1, 0, k)
    return a.astype(np.float32)


def plain(t):
    for a, b in (('110', 'صدوده'), ('12', 'دوازده'), ('30', 'سی'), ('3', 'سه'), ('4', 'چهار'), ('6', 'شش'), ('2', 'دو'), ('۱۱۰', 'صدوده'),
                 ('ي', 'ی'), ('ك', 'ک'), ('آ', 'ا'), ('أ', 'ا'), ('غ', 'ق'), ('ص', 'س'), ('ث', 'س'), ('ذ', 'ز'), ('ض', 'ز'), ('ظ', 'ز'),
                 ('ط', 'ت'), ('ح', 'ه'), ('ؤ', 'و'), ('ئ', 'ی')):
        t = t.replace(a, b)
    return re.sub(r'[^ا-ی]', '', t).replace('ع', '').replace('ء', '').replace('ٔ', '')


LATIN = (('sh', 'ش'), ('ch', 'چ'), ('kh', 'خ'), ('zh', 'ژ'), ('gh', 'ق'), ('š', 'ش'), ('ś', 'ش'), ('č', 'چ'), ('ʃ', 'ش'), ('ɓ', 'ب'), *zip('bpdjrzsfqklgmntvxhywuo', 'بپدجرزسفقکلگمنتوخهیووو'))


def bones(t):
    """What is left without the vowels, also of a line heard in Latin letters."""
    t = t.lower()
    for a, b in LATIN:
        t = t.replace(a, b)
    return re.sub('[اویه]', '', plain(t))


def misheard(a, b, strip=plain):
    """0 = understood, 1 = not at all."""
    a, b = strip(a), strip(b)
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        p = d[:]
        d[0] = i
        for j, y in enumerate(b, 1):
            d[j] = min(p[j] + 1, d[j - 1] + 1, p[j - 1] + (x != y))
    return min(1.0, d[-1] / max(1, len(a)))


def takes(models, out, asr, part, again=2.0):
    os.makedirs(out, exist_ok=True)
    lex = lexicon(os.path.join(HERE, 'pronounce.txt'))
    hear = None
    if asr:
        import sherpa_onnx as so
        d = glob.glob(asr + '/*300M*')[0]
        quick = so.OfflineRecognizer.from_omnilingual_asr_ctc(model=d + '/model.int8.onnx', tokens=d + '/tokens.txt', num_threads=1)
        d = glob.glob(asr + '/*whisper-turbo/*-encoder.int8.onnx')[0].replace('encoder.int8.onnx', '')
        slow = so.OfflineRecognizer.from_whisper(encoder=d + 'encoder.int8.onnx', decoder=d + 'decoder.int8.onnx', tokens=d + 'tokens.txt', language='fa', task='transcribe', num_threads=1)

        def hear(a, rec):
            s = rec.create_stream()
            s.accept_waveform(22050, np.concatenate([np.zeros(6000, np.float32), a, np.zeros(11000, np.float32)]))
            rec.decode_stream(s)
            return s.result.text
    todo = sorted(wanted().items(), key=lambda kv: (kv[1][0], kv[0]))[part[0]::part[1]]
    voices = {}
    for key, (who, text, topic) in todo:
        name = os.path.join(out, hashlib.sha1(key.encode()).hexdigest()[:12])
        old = json.load(open(name + '.json'))['misheard'] if os.path.exists(name + '.json') else None
        if old is not None and old <= again:
            continue
        voice, size, tempo = {**STREET, **CAST}[who]
        v = voices.get(voice) or voices.setdefault(voice, Voice(os.path.join(models, voice)))
        if topic in LOUD:
            size, tempo = size * 1.04, tempo * 0.95
        if text in lex:
            ph = phonemes(lex[text])
        else:
            from piper_tts.phonemize_espeak import EspeakPhonemizer
            print('no pronunciation for:', text, flush=True)
            ph = [''.join(x) for x in EspeakPhonemizer().phonemize('fa', text)]
        tries = []
        for n in range(6 if hear else 1):
            # (a throat of another size also changes the tempo; the first tries are livelier, the last ones plainer)
            a = finish(v.say(ph, tempo * size * (1 + 0.04 * n + (0.08 if old else 0)), 0.55 - 0.05 * n, 0.65 - 0.07 * n), v.rate, size, name)
            heard = hear(a, quick) if hear else ''
            c = (misheard(text, heard, bones) * 0.7 + min(misheard(text, heard), misheard(text, heard, bones) + 0.1) * 0.3) if hear else 0
            tries.append((c, n, a, heard))
            if c < 0.06:
                break
        tries.sort(key=lambda k: k[:2])
        if tries[0][0] > 0.42:
            # The quick one is unsure of short lines: ask the other one.
            tries = sorted(((misheard(text, h), n, a, h) for _, n, a, _ in tries[:2] for h in [hear(a, slow)]), key=lambda k: k[:2])
        best = (tries[0][0], tries[0][2], tries[0][3])
        for x in ('.a.wav', '.b.wav'):
            os.remove(name + x)
        if old is not None and old <= best[0]:
            continue
        write(name + '.wav', best[1], 22050)
        json.dump({'key': key, 'misheard': round(best[0], 3), 'heard': best[2]}, open(name + '.json', 'w'), ensure_ascii=False)


def pack(out, to):
    """One file with the takes one after another, and where each one lies in it."""
    index, blob = {}, b''
    keep = wanted()
    for j in sorted(glob.glob(out + '/*.json')):
        key = json.load(open(j))['key']
        if key not in keep:
            continue
        mp3 = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', j[:-5] + '.wav', '-c:a', 'libmp3lame', '-b:a', '32k', '-write_xing', '0', '-id3v2_version', '0', '-map_metadata', '-1', '-f', 'mp3', '-'])
        a, rate = read(j[:-5] + '.wav')
        who, text = key.split('|', 1)
        index.setdefault(text, {})[who] = [len(blob), len(mp3), round(len(a) / rate, 2)]
        blob += mp3
    missing = [k for k in keep if k.split('|', 1)[1] not in index or k.split('|', 1)[0] not in index[k.split('|', 1)[1]]]
    open(to + '/voices.mp3', 'wb').write(blob)
    json.dump(index, open(to + '/voices.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    print(len(index), 'lines,', len(blob), 'bytes,', 'missing', len(missing))


if __name__ == '__main__':
    arg = lambda k: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else None
    if sys.argv[1] == 'pack':
        pack(sys.argv[2], sys.argv[3])
    else:
        p = [int(x) for x in (arg('--part') or '0/1').split('/')]
        takes(sys.argv[2], sys.argv[3], arg('--asr'), p, float(arg('--again') or 2))
