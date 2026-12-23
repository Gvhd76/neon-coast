"""The sounds of a Persian line, written with plain letters in pronounce.txt, as phonemes for the voices.

  A = â (آ)   a e o i u   S = ش   C = چ   J = ژ   q = ق/غ   x = خ   y = ی   ` = ع/ء   the rest as usual
  A dash goes before an ending or after a prefix that is not stressed: the vowel before the dash
  carries the stress (mASin-am, mi-gan, ne-mitunam). A final "-e" or "-ye" that joins the next word is an ezafe.
"""
MAP = {'A': 'ɑ', 'S': 'ʃ', 'C': 'tʃ', 'j': 'dʒ', 'J': 'ʒ', 'q': 'q1', '`': 'ʔ', 'y': 'j', 'g': 'ɡ'}
VOWELS = 'aeiouA'
WEAK = {'ro', 'o', 'be', 'ke', 'az', 'bA', 'tu', 'to', 'ye', 'tA', 'dar'}


def word(w):
    tail = ''
    while w and w[-1] in '.,?!;:':
        tail = w[-1] + tail
        w = w[:-1]
    ezafe = not tail and w.endswith(('-e', '-ye'))
    v = [i for i, c in enumerate(w) if c in VOWELS]
    k = -1
    if v and w not in WEAK:
        cut = w.index('-') if '-' in w and any(c in VOWELS for c in w.split('-')[0]) else len(w)
        k = max([i for i in v if i < cut])
    out = ''
    for i, c in enumerate(w):
        if c == '-':
            continue
        end = i == len(w) - 1
        if i == k:
            out += 'ˈ'
        if c == 'e' and end:
            out += 'e' if ezafe else 'eː'
        elif c == 'u' and i == k:
            out += 'uː'
        elif c == 'i' and i == k and end:
            out += 'iː'
        else:
            out += MAP.get(c, c)
    return out + {'?!': '?', ';': ',', ':': ','}.get(tail, tail[:1])


def phonemes(line):
    """A list of sentences."""
    out, cur = [], []
    for w in line.split():
        cur.append(word(w))
        if w[-1] in '.?!':
            out.append(' '.join(cur))
            cur = []
    if cur:
        out.append(' '.join(cur) + '.')
    return out


def lexicon(path):
    rows = (l.rstrip('\n').split('\t') for l in open(path, encoding='utf8') if '\t' in l)
    return {a: b for a, b in rows}
