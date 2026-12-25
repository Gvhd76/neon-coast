// Unified input: keyboard (desktop testing) + virtual touch controls. Game code asks for
// actions ("gas", "jump"...) and never cares where they came from.

const KEYMAP = {
  jump: ['Space'],
  handbrake: ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  enter: ['KeyF', 'Enter'],
  gas: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  horn: ['KeyH'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  action: ['KeyE'],
  attack: ['KeyJ', 'KeyX'],
  weapon: ['KeyQ', 'Tab'],
  aim: ['KeyK'],
  radio: ['KeyR'],
  reload: ['KeyR'],
  crouch: ['KeyZ', 'KeyB'],
  cover: ['KeyG'],
  camera: ['KeyC', 'KeyV'],
  pause: ['Escape', 'KeyP'],
  map: ['KeyM'],
  phone: ['KeyT'],
  pack: ['KeyI'],
};

export class Input {
  constructor() {
    this.keys = new Set();
    this.keyEdges = new Set();
    this.buttons = new Set();
    this.buttonEdges = new Set();
    this.axes = { gas: 0, brake: 0 };
    this.joy = { x: 0, y: 0, active: false };
    this.lookDX = 0;
    this.lookDY = 0;
    this.enabled = true;
    this.lastDevice = 'touch';
    window.addEventListener('keydown', (e) => {
      if (e.target && /input|select|textarea/i.test(e.target.tagName)) return;
      if (!this.keys.has(e.code)) this.keyEdges.add(e.code);
      this.keys.add(e.code);
      this.lastDevice = 'keyboard';
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    // Right mouse button: hold to aim.
    window.addEventListener('mousedown', (e) => {
      if (e.button !== 2) return;
      if (!this.buttons.has('aimHold')) this.buttonEdges.add('aimHold');
      this.buttons.add('aimHold');
      this.lastDevice = 'keyboard';
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.buttons.delete('aimHold');
    });
    window.addEventListener('contextmenu', (e) => {
      if (e.target?.closest?.('canvas, .touch')) e.preventDefault();
    });
    window.addEventListener('blur', () => this.reset());
  }

  reset() {
    this.keys.clear();
    this.keyEdges.clear();
    this.buttons.clear();
    this.buttonEdges.clear();
    this.joy.x = this.joy.y = 0;
    this.axes.gas = this.axes.brake = 0;
  }

  // Virtual buttons (touch).
  press(name) {
    if (!this.buttons.has(name)) this.buttonEdges.add(name);
    this.buttons.add(name);
    this.lastDevice = 'touch';
  }
  release(name) {
    this.buttons.delete(name);
  }

  held(name) {
    if (!this.enabled) return false;
    if (this.buttons.has(name)) return true;
    const keys = KEYMAP[name];
    return !!keys && keys.some((k) => this.keys.has(k));
  }

  pressed(name) {
    if (!this.enabled) return false;
    if (this.buttonEdges.has(name)) return true;
    const keys = KEYMAP[name];
    return !!keys && keys.some((k) => this.keyEdges.has(k));
  }

  axis(name) {
    return this.enabled ? this.axes[name] || 0 : 0;
  }

  /** Movement vector: x = right, y = forward. */
  move() {
    if (!this.enabled) return { x: 0, y: 0 };
    let x = this.joy.x;
    let y = this.joy.y;
    const k = this.keys;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    return { x, y };
  }

  addLook(dx, dy) {
    this.lookDX += dx;
    this.lookDY += dy;
  }

  consumeLook() {
    const r = { x: this.lookDX, y: this.lookDY };
    this.lookDX = 0;
    this.lookDY = 0;
    return r;
  }

  endFrame() {
    this.keyEdges.clear();
    this.buttonEdges.clear();
  }
}
