import { ICONS } from './icons.js';
import { viewport } from './Viewport.js';

// Pointer capture can throw for synthetic or already-released pointers; it is only a nicety.
function capture(el, id) {
  try {
    el.setPointerCapture(id);
  } catch (_) {
    /* ignore */
  }
}

/**
 * On-screen controls: a floating virtual joystick (left), a drag-to-look area (right) and
 * semi-transparent buttons. In a car the left side shows two steering arrows instead of the
 * joystick (setting "steerMode"). Every button maps to an Input action. Multi-touch safe.
 *
 * Driving buttons come in two groups, the steering arrows and the pedals (gas, brake and
 * handbrake, always on the side opposite the arrows). A thumb can slide from one button of a
 * group to the next without lifting: from left to right lock, or from the gas onto the
 * handbrake to throw the car into a drift and back onto the gas to hold it.
 */
export class TouchControls {
  constructor(root, input, settings) {
    this.input = input;
    this.settings = settings;
    this.el = document.createElement('div');
    this.el.className = 'touch';
    this.el.innerHTML = `
      <div class="look-zone"></div>
      <div class="joy-zone"></div>
      <div class="joy"><div class="joy-knob"></div></div>
      <div class="tbtns foot-only">
        <button class="tb tb-fire" data-a="attack" aria-label="Attack">${ICONS.fist}</button>
        <button class="tb tb-aim" data-a="aim" aria-label="Aim">${ICONS.aim}</button>
        <button class="tb tb-jump" data-a="jump" aria-label="Jump">${ICONS.jump}</button>
        <button class="tb tb-sprint" data-a="sprint" aria-label="Sprint">${ICONS.sprint}</button>
        <button class="tb tb-crouch" data-a="crouch" aria-label="Crouch">${ICONS.crouch}</button>
        <button class="tb tb-cover ctx" data-a="cover" aria-label="Take cover">${ICONS.cover}</button>
        <button class="tb tb-enter ctx" data-a="enter" aria-label="Enter vehicle">${ICONS.car}</button>
        <button class="tb tb-action ctx" data-a="action" aria-label="Interact">${ICONS.hand}</button>
      </div>
      <div class="tbtns drive-only">
        <button class="tb tb-steer tb-left" data-a="left" data-g="steer" aria-label="Steer left">${ICONS.left}</button>
        <button class="tb tb-steer tb-right" data-a="right" data-g="steer" aria-label="Steer right">${ICONS.right}</button>
        <button class="tb tb-gas" data-a="gas" data-g="pedal" aria-label="Accelerate">${ICONS.gas}</button>
        <button class="tb tb-brake" data-a="brake" data-g="pedal" aria-label="Brake / reverse">${ICONS.brake}</button>
        <button class="tb tb-hand" data-a="handbrake" data-g="pedal" aria-label="Handbrake">${ICONS.handbrake}</button>
        <button class="tb tb-horn" data-a="horn" aria-label="Horn">${ICONS.horn}</button>
        <button class="tb tb-exit" data-a="enter" aria-label="Exit vehicle">${ICONS.exit}</button>
        <button class="tb tb-action2 ctx" data-a="action" aria-label="Interact">${ICONS.hand}</button>
      </div>`;
    root.appendChild(this.el);
    this.joy = this.el.querySelector('.joy');
    this.knob = this.el.querySelector('.joy-knob');
    this.joyId = null;
    this.lookId = null;
    this.joyCenter = { x: 0, y: 0 };
    this.bindJoystick(this.el.querySelector('.joy-zone'));
    this.bindLook(this.el.querySelector('.look-zone'));
    this.el.querySelectorAll('button[data-a]').forEach((b) => this.bindButton(b));
    this.applySettings();
  }

  applySettings() {
    const s = this.settings;
    this.el.style.setProperty('--tscale', s.get('controlsScale'));
    this.el.style.setProperty('--topacity', s.get('controlsOpacity'));
    const joy = s.get('steerMode') === 'joystick';
    this.el.dataset.steer = joy ? 'joystick' : 'arrows';
    // Pedals layout: gas / brake as up / down arrows on the left, steering on the right.
    const layout = joy || s.get('driveLayout') === 'classic' ? 'classic' : 'pedals';
    this.el.dataset.layout = layout;
    document.documentElement.dataset.drive = layout;
    const gas = this.el.querySelector('.tb-gas');
    const brake = this.el.querySelector('.tb-brake');
    if (gas && gas.dataset.ico !== layout) {
      gas.dataset.ico = brake.dataset.ico = layout;
      gas.innerHTML = layout === 'pedals' ? ICONS.up : ICONS.gas;
      brake.innerHTML = layout === 'pedals' ? ICONS.down : ICONS.brake;
    }
  }

  get radius() {
    return 58 * this.settings.get('controlsScale');
  }

  bindJoystick(zone) {
    const start = (e) => {
      if (this.joyId !== null) return;
      this.joyId = e.pointerId;
      capture(zone, e.pointerId);
      const r = this.radius;
      const p = viewport.toGame(e.clientX, e.clientY);
      this.joyCenter.x = Math.max(r + 10, p.x);
      this.joyCenter.y = Math.min(viewport.h - r - 10, p.y);
      this.joy.style.transform = `translate(${this.joyCenter.x}px, ${this.joyCenter.y}px)`;
      this.joy.classList.add('on');
      move(e);
      e.preventDefault();
    };
    const move = (e) => {
      if (e.pointerId !== this.joyId) return;
      const r = this.radius;
      const p = viewport.toGame(e.clientX, e.clientY);
      let dx = p.x - this.joyCenter.x;
      let dy = p.y - this.joyCenter.y;
      const d = Math.hypot(dx, dy);
      if (d > r) {
        dx *= r / d;
        dy *= r / d;
      }
      this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const nx = dx / r;
      const ny = -dy / r;
      const m = Math.hypot(nx, ny);
      const dead = 0.12;
      const k = m < dead ? 0 : (m - dead) / (1 - dead) / (m || 1);
      this.input.joy.x = nx * k;
      this.input.joy.y = ny * k;
      this.input.joy.active = true;
    };
    const end = (e) => {
      if (e.pointerId !== this.joyId) return;
      this.joyId = null;
      this.input.joy.x = 0;
      this.input.joy.y = 0;
      this.input.joy.active = false;
      this.knob.style.transform = 'translate(0px, 0px)';
      this.joy.classList.remove('on');
    };
    zone.addEventListener('pointerdown', start);
    zone.addEventListener('pointermove', move);
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
  }

  bindLook(zone) {
    let lx = 0;
    let ly = 0;
    zone.addEventListener('pointerdown', (e) => {
      if (this.lookId !== null) return;
      this.lookId = e.pointerId;
      capture(zone, e.pointerId);
      lx = e.clientX;
      ly = e.clientY;
      e.preventDefault();
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookId) return;
      const d = viewport.delta(e.clientX - lx, e.clientY - ly);
      this.input.addLook(d.x, d.y);
      lx = e.clientX;
      ly = e.clientY;
    });
    const end = (e) => {
      if (e.pointerId === this.lookId) this.lookId = null;
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
  }

  bindButton(b) {
    b._ids = new Set();
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      capture(b, e.pointerId);
      this.pressBtn(b, e.pointerId);
      if (this.settings.get('vibration')) navigator.vibrate?.(8);
    });
    // Sliding onto another button of the same group hands the press over to it.
    b.addEventListener('pointermove', (e) => {
      const g = b.dataset.g;
      if (!g) return;
      const owner = this.slideOwner(e.pointerId) || b;
      if (!owner._ids.has(e.pointerId)) return;
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('button[data-a]');
      if (!hit || hit === owner || hit.dataset.g !== g || hit.offsetParent === null) return;
      this.releaseBtn(owner, e.pointerId);
      this.pressBtn(hit, e.pointerId);
      if (this.settings.get('vibration')) navigator.vibrate?.(5);
    });
    const up = (e) => {
      const owner = this.slideOwner(e.pointerId) || b;
      this.releaseBtn(owner, e.pointerId);
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('lostpointercapture', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** The button a sliding pointer is pressing now (it may have left the one it went down on). */
  slideOwner(id) {
    return (this.slides || (this.slides = new Map())).get(id) || null;
  }

  pressBtn(b, id) {
    b._ids.add(id);
    (this.slides || (this.slides = new Map())).set(id, b);
    this.input.press(b.dataset.a);
    b.classList.add('down');
  }

  releaseBtn(b, id) {
    if (!b._ids.has(id)) return;
    b._ids.delete(id);
    if (this.slides?.get(id) === b) this.slides.delete(id);
    if (b._ids.size === 0) {
      this.input.release(b.dataset.a);
      b.classList.remove('down');
    }
  }

  /** Contextual buttons (enter car / interact) only show when useful. */
  setContext({ canEnter = false, canAct = false, actLabel = '', canCover = false, covered = false, crouched = false } = {}) {
    this.el.classList.toggle('can-cover', canCover || covered);
    this.el.classList.toggle('covered', covered);
    this.el.classList.toggle('crouched', crouched);
    this.el.classList.toggle('can-enter', canEnter);
    this.el.classList.toggle('can-act', canAct);
    if (actLabel !== this._actLabel) {
      this._actLabel = actLabel;
      this.el.querySelectorAll('[data-a="action"]').forEach((b) => b.setAttribute('data-label', actLabel));
    }
  }

  /** bike: the handbrake button shows a wheelie on motorcycles. */
  setMode(mode, bike = false) {
    this.el.dataset.mode = mode;
    const icon = bike ? 'wheelie' : 'handbrake';
    if (mode === 'drive' && this._handIcon !== icon) {
      this._handIcon = icon;
      this.el.querySelector('.tb-hand').innerHTML = ICONS[icon];
    }
  }

  /** The attack button shows a fist for melee weapons and a crosshair for guns. */
  setWeapon(kind) {
    this.el.dataset.weapon = kind;
    const icon = kind === 'gun' ? 'crosshair' : 'fist';
    if (this._fireIcon === icon) return;
    this._fireIcon = icon;
    this.el.querySelector('.tb-fire').innerHTML = ICONS[icon];
  }

  /** The aim button lights up while aim mode is on. */
  setAiming(on) {
    this.el.querySelector('.tb-aim').classList.toggle('on', !!on);
    this.el.classList.toggle('aiming', !!on);
  }

  setVisible(v) {
    this.el.classList.toggle('hidden', !v);
    if (!v) this.input.reset();
  }
}
