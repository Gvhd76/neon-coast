/**
 * Logical game viewport: the game always plays in landscape.
 *
 * When a touch device shows the page in portrait (the phone's rotation lock is on, or the app
 * hosting the page only allows portrait, as in-app browsers often do), the whole game root is
 * turned 90° with a CSS transform, so the player only has to hold the phone sideways. The
 * renderer, the UI layout and every pointer position then use the logical landscape size.
 *
 * `dir` 1 turns the picture clockwise: hold the phone with its top to the left (the usual
 * landscape). The "flip" setting turns it the other way.
 *
 * Everything that reads the screen size or pointer coordinates goes through here:
 * - `w`, `h` give the logical size;
 * - `toGame(clientX, clientY)` and `delta(dx, dy)` map pointer input;
 * - `local(event, el)` gives a position inside an element.
 */
// Phones and tablets: a coarse primary pointer. Touch laptops keep their normal (fine) pointer.
const isTouch = () => (typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)').matches : (navigator.maxTouchPoints || 0) > 0);

class Viewport {
  constructor() {
    this.el = null;
    this.vw = 0; // real viewport size (CSS px)
    this.vh = 0;
    this.w = 1; // logical, always landscape on touch devices
    this.h = 1;
    this.rotated = false;
    this.dir = 1;
    this.flip = false;
    this.listeners = new Set();
  }

  /** Start managing `el` (the game root). */
  attach(el) {
    this.el = el;
    const update = () => this.update();
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    window.addEventListener('orientationchange', () => setTimeout(update, 200));
    this.update(true);
  }

  setFlip(flip) {
    this.flip = !!flip;
    this.update(true);
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  update(force = false) {
    if (!this.el) return;
    const vw = Math.max(1, Math.round(window.innerWidth));
    const vh = Math.max(1, Math.round(window.innerHeight));
    const rotated = vh > vw && isTouch();
    const dir = this.flip ? -1 : 1;
    if (!force && vw === this.vw && vh === this.vh && rotated === this.rotated && dir === this.dir) return;
    this.vw = vw;
    this.vh = vh;
    this.rotated = rotated;
    this.dir = dir;
    this.w = rotated ? vh : vw;
    this.h = rotated ? vw : vh;

    const root = document.documentElement;
    root.classList.toggle('rotated', rotated);
    root.classList.toggle('rot-ccw', rotated && dir < 0);
    root.classList.toggle('short', this.h <= 380);
    root.style.setProperty('--vw', `${this.w / 100}px`);
    root.style.setProperty('--vh', `${this.h / 100}px`);
    const s = this.el.style;
    if (rotated) {
      s.width = `${this.w}px`;
      s.height = `${this.h}px`;
      s.transform = dir > 0 ? `translate(${vw}px, 0px) rotate(90deg)` : `translate(0px, ${vh}px) rotate(-90deg)`;
    } else {
      s.width = '';
      s.height = '';
      s.transform = '';
    }
    for (const fn of this.listeners) fn(this);
  }

  /** Viewport (client) coordinates to logical game coordinates. */
  toGame(cx, cy) {
    if (!this.rotated) return { x: cx, y: cy };
    return this.dir > 0 ? { x: cy, y: this.vw - cx } : { x: this.vh - cy, y: cx };
  }

  /** A pointer movement in viewport pixels, as a movement in game pixels. */
  delta(dx, dy) {
    if (!this.rotated) return { x: dx, y: dy };
    return this.dir > 0 ? { x: dy, y: -dx } : { x: -dy, y: dx };
  }

  /** Box of an (unrotated) element inside the game, in logical pixels. */
  rect(el) {
    const r = el.getBoundingClientRect();
    if (!this.rotated) return { left: r.left, top: r.top, width: r.width, height: r.height };
    const a = this.toGame(r.left, r.top);
    const b = this.toGame(r.right, r.bottom);
    return { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), width: r.height, height: r.width };
  }

  /** Pointer position relative to the top-left corner of `el`, in logical pixels. */
  local(e, el) {
    const p = this.toGame(e.clientX, e.clientY);
    const r = this.rect(el);
    return { x: p.x - r.left, y: p.y - r.top };
  }
}

export const viewport = new Viewport();
