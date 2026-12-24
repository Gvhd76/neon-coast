import * as THREE from 'three';
import { LINES } from '../config/dialogue.js';
import { AI, VOICE } from '../config/tuning.js';
import { Voices } from '../audio/Voices.js';
import { viewport } from '../ui/Viewport.js';
import { Lines } from './Mind.js';

const V = new THREE.Vector3();

/**
 * Short lines in bubbles over people's heads. The bubbles are a handful of HTML elements inside the
 * HUD that follow their speaker, so the Persian text is joined, crisp and costs no draw calls.
 */
export class Talk {
  constructor(game) {
    this.game = game;
    this.lines = new Lines(LINES);
    this.el = document.createElement('div');
    this.el.className = 'talk';
    game.hud.el.prepend(this.el);
    this.slots = Array.from({ length: AI.talk.max }, () => {
      const el = document.createElement('div');
      el.className = 'bubble';
      this.el.append(el);
      return { el, who: null, t: 0, losT: 0, shown: false };
    });
    this.quiet = 0;
    this.said = 0; // (for the tests)
    game.talk = this;
  }

  /**
   * Lets someone say a line on a topic. `who` has x, y, z (a character or a vehicle). Unimportant
   * ones are dropped while others are talking. Returns the text, or '' when nothing was said.
   */
  say(topic, who, urgent = false) {
    const g = this.game;
    const T = AI.talk;
    const now = g.world.time;
    if (!who || (!urgent && this.quiet > 0)) return '';
    const p = g.player;
    if (Math.hypot(who.x - p.x, who.z - p.z) > T.range) return '';
    if (now - (who.talkedAt ?? -99) < (urgent ? T.again * 0.4 : T.again)) return '';
    if (!g.isVisible(who.x, who.y + 1.6, who.z, 0.6)) return '';
    let s = this.slots.find((k) => !k.who);
    if (!s && urgent) s = this.slots.reduce((a, b) => (a.t < b.t ? a : b));
    if (!s) return '';
    const text = this.lines.next(topic);
    if (!text) return '';
    who.talkedAt = now;
    s.who = who;
    s.t = Math.max(T.time[0] + text.length * T.time[1], this.voice(text, who, urgent ? 1.15 : 1) + VOICE.tail);
    s.losT = 0;
    s.el.textContent = text;
    s.w = s.el.offsetWidth || 100;
    s.up = 0;
    this.quiet = T.gap;
    this.said++;
    return text;
  }

  /** The line aloud, in their own voice. Returns its length in seconds. */
  voice(text, who, vol) {
    const v = Voices.of(who);
    return this.game.audio?.voices.say(text, v.who, { x: who.x, z: who.z, rate: v.rate, vol }) || 0;
  }

  /** Something said nearby that is none of your business: heard, not shown. */
  overhear(who) {
    if (this.quiet > 0 || this.game.missions?.talking) return;
    const text = this.lines.next(Math.random() < 0.6 ? 'chat' : 'chatReply');
    this.quiet = Math.max(this.quiet, this.voice(text, who, 0.55));
  }

  /** Whoever spoke has left the street. */
  hush(who) {
    for (const s of this.slots) if (s.who === who) this.end(s);
  }

  end(s) {
    s.who = null;
    s.on = false;
    if (s.shown) s.el.classList.remove('on');
    s.shown = false;
  }

  /** After the camera has moved: the bubbles follow their speakers. */
  place(dt) {
    const g = this.game;
    this.quiet -= dt;
    for (const s of this.slots) {
      const w = s.who;
      if (!w) continue;
      s.t -= dt;
      const p = g.player;
      const d = Math.hypot(w.x - p.x, w.z - p.z);
      if (s.t <= 0 || d > AI.talk.range + 6 || w.group?.visible === false) {
        this.end(s);
        continue;
      }
      const cam = g.camera;
      const top = w.y + (w.halfLength ? (w.height || 1.4) + 0.25 : 1.98 * (w.look?.height || 1) - (w.animState?.duck || 0) * 0.45 - (w.animState?.crouch || 0) * 0.5);
      V.set(w.x, top, w.z).project(cam);
      s.losT -= dt;
      if (s.losT <= 0) {
        s.losT = 0.3;
        s.clear = g.physics.lineOfSight(cam.position.x, cam.position.y, cam.position.z, w.x, top - 0.3, w.z);
      }
      const on = V.z < 1 && Math.abs(V.x) < 0.98 && Math.abs(V.y) < 1.05 && s.clear;
      if (on !== s.shown) s.el.classList.toggle('on', (s.shown = on));
      s.on = on;
      if (!on) continue;
      s.k = Math.max(0.78, Math.min(1, 9 / Math.max(1, Math.hypot(w.x - cam.position.x, w.z - cam.position.z))));
      s.x = (V.x * 0.5 + 0.5) * viewport.w;
      s.y = (0.5 - V.y * 0.5) * viewport.h;
    }
    // Two people side by side: the bubbles go one above the other.
    const L = this.slots.filter((s) => s.who && s.on).sort((a, b) => b.y - a.y);
    L.forEach((s, i) => {
      let y = s.y;
      for (let n = 0; n < i; n++) {
        const o = L[n];
        if (Math.abs(o.x - s.x) < (o.w * o.k + s.w * s.k) / 2 + 3 && Math.abs(o.py - y) < 27) y = o.py - 27;
      }
      s.py = y;
      s.up += (y - s.y - s.up) * Math.min(1, dt * 12);
      s.el.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y + s.up).toFixed(1)}px) translate(-50%, -100%) scale(${s.k.toFixed(2)})`;
    });
  }

  reset() {
    for (const s of this.slots) this.end(s);
    this.quiet = 0;
  }

  onRespawn() {
    this.reset();
  }
}
