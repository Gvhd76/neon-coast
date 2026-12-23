import { CAST } from '../missions/data/people.js';
import { VOICE } from '../config/tuning.js';

/**
 * The recorded Persian voices: every line of the street talk and of the story (made by tools/voice).
 * All takes lie one after another in a single small file; a take is unpacked when it is first needed,
 * and only the last few stay in memory. The street has three voices (a woman and two men), which each
 * person speaks a little higher or lower; the people of the story have their own.
 */
export class Voices {
  constructor(audio) {
    this.audio = audio;
    this.index = null; // { line: { speaker: [from, bytes, seconds] } }
    this.data = null;
    this.ready = new Map(); // the last unpacked takes
    this.live = new Set(); // what sounds now
    this.story = null; // the story line that sounds now
    this.held = null; // the same, cut off by a pause
    this.said = 0; // (for the tests)
  }

  async load(base = 'assets/voices') {
    try {
      const inline = globalThis.__NC_VOICES;
      if (inline) {
        this.index = inline.index;
        this.data = Uint8Array.from(atob(inline.data), (c) => c.charCodeAt(0)).buffer;
        globalThis.__NC_VOICES = null;
        return;
      }
      const get = async (url) => {
        const r = await fetch(url);
        if (!r.ok) throw new Error(`${url} ${r.status}`);
        return r;
      };
      const [index, data] = await Promise.all([get(`${base}.json`).then((r) => r.json()), get(`${base}.mp3`).then((r) => r.arrayBuffer())]);
      this.index = index;
      this.data = data;
    } catch (e) {
      console.warn('[voices] not available, the game goes on with subtitles only:', e);
    }
  }

  /** The take of a line for a speaker: a person of the story ('rahim') or a street voice ('f', 'm1', 'm2'). */
  take(text, who) {
    const L = this.index?.[text];
    if (!L) return null;
    if (L[who]) return L[who];
    const fem = who === 'f' || CAST[who]?.fem;
    for (const k of fem ? ['f'] : ['m1', 'm2']) if (L[k]) return L[k];
    return L[Object.keys(L)[0]];
  }

  /** How long a line takes to say, in seconds (0 = no recording). */
  length(text, who, rate = 1) {
    const k = this.take(text, who);
    return k ? k[2] / rate : 0;
  }

  /** The voice of somebody on the street: always the same for the same person. */
  static of(who) {
    if (!who.voice || who.voice.look !== who.look) {
      const l = who.look || {}; // (drivers are heard, hardly seen)
      const r = Math.random();
      const fem = !!l.fem;
      const old = l.age >= 2;
      who.voice = {
        look: who.look,
        who: fem ? 'f' : old || r < 0.45 ? 'm2' : 'm1',
        rate: (fem ? 0.95 : 0.94) + Math.random() * 0.12 - (old ? 0.05 : 0),
      };
    }
    return who.voice;
  }

  unpack(k) {
    const key = k[0];
    let p = this.ready.get(key);
    if (p) this.ready.delete(key);
    else {
      const ctx = this.audio.ctx;
      const part = this.data.slice(k[0], k[0] + k[1]);
      // (the callback form also works in older Safari)
      p = new Promise((ok, no) => {
        ctx.decodeAudioData(part, ok, no)?.catch?.(no);
      });
      p.catch(() => this.ready.delete(key));
    }
    this.ready.set(key, p);
    if (this.ready.size > VOICE.keep) this.ready.delete(this.ready.keys().next().value);
    return p;
  }

  /**
   * Says a line. With x, z it comes from that place; without, it is a story line, heard clearly over
   * a quieter radio and street. Returns its length in seconds, or 0 when it cannot be heard.
   */
  say(text, who, { x, z, rate = 1, vol = 1, from = 0, then = null } = {}) {
    const a = this.audio;
    const k = this.take(text, who);
    if (!k || !this.data || a.ctx?.state !== 'running') return 0;
    const story = x === undefined;
    if (story) this.hush();
    const out = story ? a.ctx.createGain() : a.spatial(x, z, vol * VOICE.street, VOICE.range, a.voiceBus);
    if (!out) return 0;
    if (story) {
      out.gain.value = vol * VOICE.story;
      out.connect(a.voiceBus);
    }
    const v = { text, who, rate, out, src: null, off: false, then, at: a.ctx.currentTime - from / rate, len: k[2] / rate };
    this.live.add(v);
    if (story) {
      this.story = v;
      a.duck(true);
    }
    this.said++;
    this.unpack(k)
      .then((buffer) => {
        if (v.off) return;
        const src = (v.src = a.ctx.createBufferSource());
        src.buffer = buffer;
        src.playbackRate.value = rate;
        src.connect(out);
        src.onended = () => this.end(v);
        v.at = a.ctx.currentTime - from / rate;
        src.start(0, from);
      })
      .catch(() => this.end(v));
    return v.len - from / rate;
  }

  end(v) {
    if (v.off) return;
    v.off = true;
    this.live.delete(v);
    if (this.story === v) {
      this.story = null;
      this.audio.duck(false);
    }
    v.then?.();
  }

  stop(v) {
    if (v.off) return;
    v.then = null;
    const t = this.audio.ctx.currentTime;
    v.out.gain.setTargetAtTime(0, t, 0.02);
    try {
      v.src?.stop(t + 0.12);
    } catch (_) {
      // (not started yet)
    }
    this.end(v);
  }

  /** Reads out a conversation, [person, line] by [person, line]; `at(i)` tells which one it is (-1 = done). */
  read(lines, at, i = 0) {
    const l = lines[i];
    const ok = l && this.say(l[1], l[0], { then: () => this.read(lines, at, i + 1) });
    at(ok ? i : -1);
  }

  /** Cuts the story line short. */
  hush() {
    this.held = null;
    if (this.story) this.stop(this.story);
  }

  /** The game stops: everyone falls silent; a story line goes on where it was afterwards. */
  pause(on) {
    if (on) {
      const s = this.story;
      const from = s ? (this.audio.ctx.currentTime - s.at) * s.rate : 0;
      for (const v of [...this.live]) this.stop(v);
      this.held = s ? { text: s.text, who: s.who, from } : null;
    } else if (this.held) {
      const h = this.held;
      this.hush();
      this.say(h.text, h.who, { from: h.from });
    }
  }
}
