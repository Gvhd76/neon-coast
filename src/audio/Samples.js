/**
 * The recorded sound effects (steps, car doors, crashes, glass, fire, birds; made by tools/sounds).
 * They lie one behind the other in one small file, which is unpacked once and cut up. What is not
 * there, or could not be loaded, is synthesised as before (see Audio.js).
 */
export class Samples {
  constructor(audio) {
    this.audio = audio;
    this.index = null; // { name: [[from, seconds, loop?], ...] }, counted from the click at the start
    this.data = null;
    this.takes = new Map(); // name -> [AudioBuffer]
    this.played = 0; // (for the tests)
  }

  async load(base = 'assets/sounds') {
    try {
      const inline = globalThis.__NC_SOUNDS;
      if (inline) {
        this.index = inline.index;
        this.data = Uint8Array.from(atob(inline.data), (c) => c.charCodeAt(0)).buffer;
        globalThis.__NC_SOUNDS = null;
      } else {
        const get = async (url) => {
          const r = await fetch(url);
          if (!r.ok) throw new Error(`${url} ${r.status}`);
          return r;
        };
        const [index, data] = await Promise.all([get(`${base}.json`).then((r) => r.json()), get(`${base}.mp3`).then((r) => r.arrayBuffer())]);
        this.index = index;
        this.data = data;
      }
      this.unpack();
    } catch (e) {
      console.warn('[sounds] not available, they are synthesised instead:', e);
    }
  }

  /** Cuts the file up, for the present AudioContext. Called when the file is there and when the sound starts. */
  unpack() {
    const ctx = this.audio.ctx;
    if (!ctx || !this.data || this.ctx === ctx) return;
    this.ctx = ctx;
    const done = (all) => {
      if (this.audio.ctx !== ctx) return;
      this.cut(ctx, all);
    };
    // (Unpacking takes the bytes away, so it gets a copy: the sound may have to start anew.)
    ctx.decodeAudioData(this.data.slice(0), done, (e) => console.warn('[sounds]', e));
  }

  cut(ctx, all) {
    const rate = all.sampleRate;
    const d = all.getChannelData(0);
    const zero = clickAt(d, rate);
    this.takes.clear();
    for (const [name, list] of Object.entries(this.index)) {
      const out = list.map(([from, len]) => {
        const a = Math.max(0, zero + Math.round(from * rate));
        const n = Math.max(1, Math.min(Math.round(len * rate), d.length - a));
        const buf = ctx.createBuffer(1, n, rate);
        buf.getChannelData(0).set(d.subarray(a, a + n));
        return buf;
      });
      this.takes.set(name, out);
    }
  }

  /** One of the takes of a sound (not the same twice running), or null. */
  pick(name) {
    const t = this.takes.get(name);
    if (!t) return null;
    this.played++;
    let i = Math.floor(Math.random() * t.length);
    if (i === t.last && t.length > 1) i = (i + 1) % t.length;
    t.last = i;
    return t[i];
  }
}

/** Where the click in front of all takes has landed: the loudest spot of the first fifth of a second. */
export function clickAt(d, rate) {
  let best = 0;
  const n = Math.min(d.length, Math.round(rate * 0.158));
  for (let i = 1; i < n; i++) if (Math.abs(d[i]) > Math.abs(d[best])) best = i;
  return best;
}
