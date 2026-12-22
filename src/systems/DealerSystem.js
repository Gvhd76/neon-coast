import { SERVICES, POI } from '../world/CityLayout.js';
import { VEHICLES } from '../vehicles/VehicleCatalog.js';
import { t, addStrings, carName } from '../core/i18n.js';
import { formatMoney, clamp } from '../core/math.js';
import { ICONS } from '../ui/icons.js';
import { PRICES } from '../config/tuning.js';

addStrings('en', {
  dealerName: 'Coast Motors',
  dealerOpen: 'Car showroom',
  dealerHint: 'Drag to turn the car',
  dealerDrive: 'Drive it',
  dealerBought: 'Bought: {c}',
  statTop: 'Top speed',
  statAccel: 'Acceleration',
  statHandling: 'Handling',
  statBrakes: 'Brakes',
  gearsN: '{n}-speed automatic',
  kind_sedan: 'Saloon',
  kind_hatch: 'Hatchback',
  kind_pickup: 'Pickup',
  kind_coupe: 'Coupe',
  kind_sports: 'Sports car',
  kind_muscle: 'Muscle car',
  kind_suv: 'SUV',
  kind_compact: 'City car',
  kind_taxi: 'Taxi',
  kind_van: 'Van',
});
addStrings('fa', {
  dealerName: 'نمایشگاه ساحل',
  dealerOpen: 'نمایشگاه ماشین',
  dealerHint: 'برای چرخاندن ماشین بکش',
  dealerDrive: 'سوار شو',
  dealerBought: 'خریدی: {c}',
  statTop: 'حداکثر سرعت',
  statAccel: 'شتاب',
  statHandling: 'فرمان‌پذیری',
  statBrakes: 'ترمز',
  gearsN: 'گیربکس اتومات {n} دنده',
  kind_sedan: 'سدان',
  kind_hatch: 'هاچ‌بک',
  kind_pickup: 'وانت',
  kind_coupe: 'کوپه',
  kind_sports: 'اسپرت',
  kind_muscle: 'ماسل‌کار',
  kind_suv: 'شاسی‌بلند',
  kind_compact: 'شهری',
  kind_taxi: 'تاکسی',
  kind_van: 'ون',
});

/** Cars on sale, cheapest first. Prices are a multiple of each car's street value. */
export const FOR_SALE = ['nasim', 'vanet', 'arya', 'pico', 'rakhsh', 'taxi', 'cab', 'tidal', 'hauler', 'sable', 'brawler', 'vortex'];
export const carPrice = (id) => VEHICLES[id].value * PRICES.carMultiplier;

/** Stat bars (0..1) from a car's handling numbers, scaled across the cars on sale. */
export function carStats(id) {
  const s = VEHICLES[id];
  const f = (x, a, b) => clamp((x - a) / (b - a), 0.06, 1);
  return {
    top: f(s.maxSpeed, 30, 71),
    accel: f(s.accel, 4, 11),
    handling: f(s.turnRate * s.maxLat, 10, 41),
    brakes: f(s.brake, 6.5, 15.8),
  };
}

/**
 * Car showroom: browse the cars with ◀ ▶, turn the one on the pad by dragging, pick a paint
 * colour and buy it with game money. Cars bought are kept (with their colour) and can be
 * taken out again from the showroom at any time.
 */
export class DealerSystem {
  constructor(game) {
    this.game = game;
    this.idx = 0;
    this.colorIdx = 0;
    this.car = null;
    this.yaw = 0;
    this.spinHold = 0;
    this.drag = null;
    this.reset();
    this._down = (e) => this.onDown(e);
    this._move = (e) => this.onMove(e);
    this._up = () => this.onUp();
  }

  reset() {
    this.owned = {}; // model -> colour
  }

  get model() {
    return FOR_SALE[this.idx];
  }

  colorsOf(id) {
    return VEHICLES[id].colors;
  }

  currentColor() {
    const own = this.owned[this.model];
    const cols = this.colorsOf(this.model);
    return cols[this.colorIdx] || own || cols[0];
  }

  // ------------------------------------------------------------------ service
  service() {
    const p = this.game.player;
    if (!p || p.state !== 'foot' || !p.alive) return null;
    for (const s of SERVICES) if (s.kind === 'dealer' && Math.hypot(p.x - s.x, p.z - s.z) <= s.r) return s;
    return null;
  }

  context() {
    if (!this.service()) return null;
    return { label: t('dealerOpen'), prompt: t('dealerName'), run: () => this.open() };
  }

  open() {
    const g = this.game;
    this.yaw = -0.7;
    this.spinHold = 0;
    this.pickColorFor(this.model);
    g.hud.setPrompt('');
    g.openPanel('dealer');
    this.showCar();
    window.addEventListener('pointerdown', this._down);
    window.addEventListener('pointermove', this._move);
    window.addEventListener('pointerup', this._up);
    window.addEventListener('pointercancel', this._up);
  }

  /** Colour shown when a car is selected: its owned colour, else the first one. */
  pickColorFor(id) {
    const cols = this.colorsOf(id);
    const own = this.owned[id];
    this.colorIdx = Math.max(0, own ? cols.indexOf(own) : 0);
  }

  /** Put the selected car, in the selected colour, on the turntable. */
  showCar() {
    const g = this.game;
    this.removeCar();
    const v = g.vehicles.spawn(this.model, POI.dealer.x, POI.dealer.z, this.yaw, { color: this.currentColor(), fuel: 1 });
    v.showroom = true;
    v.brake = 0;
    v.handbrake = false;
    v.setDetail?.(true);
    v._near = true;
    this.car = v;
    this.updateShowroom(0);
  }

  removeCar() {
    if (this.car) this.game.vehicles.remove(this.car);
    this.car = null;
  }

  /** Called when any menu replaces the showroom: drop the display car and the drag listeners. */
  close() {
    window.removeEventListener('pointerdown', this._down);
    window.removeEventListener('pointermove', this._move);
    window.removeEventListener('pointerup', this._up);
    window.removeEventListener('pointercancel', this._up);
    this.drag = null;
    this.removeCar();
  }

  // ------------------------------------------------------------------ turntable
  onDown(e) {
    if (e.target.closest?.('.dealer-panel')) return;
    this.drag = { x: e.clientX, id: e.pointerId };
  }

  onMove(e) {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    const dx = e.clientX - this.drag.x;
    this.drag.x = e.clientX;
    this.yaw += dx * 0.011;
    this.spinHold = 2.5;
  }

  onUp() {
    this.drag = null;
  }

  /** While the showroom is open: turn the car slowly (unless dragged) and frame it. */
  updateShowroom(dt) {
    const g = this.game;
    const v = this.car;
    if (!v) return;
    if (this.drag) this.spinHold = 2.5;
    else if (this.spinHold > 0) this.spinHold -= dt;
    else this.yaw += dt * 0.32;
    v.h = this.yaw;
    v.x = POI.dealer.x;
    v.z = POI.dealer.z;
    v.vx = v.vz = v.w = 0;
    v.syncBox();
    v.postUpdate(Math.max(dt, 1 / 60), g.world.night, g.world.time);
    const cam = g.engine.camera;
    const wide = cam.aspect > 1.1;
    const L = v.info.L;
    // A longer lens than the game camera, for a product shot. The game camera puts its own
    // field of view back when play resumes.
    if (Math.abs(cam.fov - 42) > 0.01) {
      cam.fov = 42;
      cam.updateProjectionMatrix();
    }
    const tanH = Math.tan((cam.fov * Math.PI) / 360);
    // Distance so the car spans about 30 % of the screen width (most of it on tall screens).
    const d = wide ? (L * 1.1) / (0.6 * tanH * cam.aspect) : L / (1.6 * tanH * cam.aspect);
    // Looking east across the pad from the parking side; the car sits left of the panel on
    // wide screens and above it on tall ones.
    const a = -Math.PI / 2 - 0.32;
    const ax = Math.sin(a);
    const az = Math.cos(a);
    const lift = wide ? 1.7 : 4.2;
    cam.position.set(v.x + ax * d, v.y + lift, v.z + az * d);
    // (rx, rz) is the camera's right: aiming right of the car puts it left of centre.
    const rx = Math.cos(a);
    const rz = -Math.sin(a);
    const side = wide ? d * tanH * cam.aspect * 0.48 : 0;
    const drop = wide ? 0.1 : d * tanH * 0.42;
    cam.lookAt(v.x + rx * side, v.y + 0.6 - drop, v.z + rz * side);
  }

  // ------------------------------------------------------------------ panel
  shopHTML() {
    const g = this.game;
    const id = this.model;
    const s = VEHICLES[id];
    const st = carStats(id);
    const own = id in this.owned;
    const price = carPrice(id);
    const bar = (label, v, val = '') => `<div class="dl-stat"><span>${label}</span><i class="dl-bar"><b style="width:${Math.round(v * 100)}%"></b></i><em>${val}</em></div>`;
    const cols = this.colorsOf(id)
      .map((c, i) => `<button class="dl-sw ${i === this.colorIdx ? 'on' : ''}" style="--c:${c}" data-act="dealercolor" data-id="${i}" aria-label="${c}"></button>`)
      .join('');
    let action;
    if (own) action = `<span class="wowned">${ICONS.check}${t('owned')}</span><button class="mbtn small primary" data-act="dealerdrive">${ICONS.car}${t('dealerDrive')}</button>`;
    else action = `<b class="dl-price">${formatMoney(price)}</b><button class="mbtn small primary" data-act="dealerbuy" ${g.money < price ? 'disabled' : ''}>${t('buy')}</button>`;
    return `
      <div class="screen screen-dealer">
        <div class="panel shop-panel dealer-panel">
          <div class="shop-head">
            <div class="panel-title">${t('dealerName')}</div>
            <div class="shop-money">${formatMoney(g.money)}</div>
            <button class="mbtn small shop-x" data-act="dealerclose" aria-label="${t('close')}">${ICONS.close}</button>
          </div>
          <div class="dl-nav">
            <button class="mbtn small dl-arrow" data-act="dealerprev" aria-label="prev">${ICONS.left}</button>
            <div class="dl-name"><b>${carName(s)}</b><small>${t('kind_' + s.kind)} · ${t('gearsN', { n: s.engine.gears })}</small></div>
            <button class="mbtn small dl-arrow" data-act="dealernext" aria-label="next">${ICONS.right}</button>
          </div>
          <div class="dl-stats">
            ${bar(t('statTop'), st.top, `${Math.round(s.maxSpeed * 3.6 * 0.94)} km/h`)}
            ${bar(t('statAccel'), st.accel)}
            ${bar(t('statHandling'), st.handling)}
            ${bar(t('statBrakes'), st.brakes)}
          </div>
          <div class="dl-colors">${cols}</div>
          <div class="dl-buy">${action}</div>
          <div class="dl-hint">${t('dealerHint')} · ${this.idx + 1}/${FOR_SALE.length}</div>
        </div>
      </div>`;
  }

  onMenuAct(act, el) {
    const g = this.game;
    if (act === 'dealerprev' || act === 'dealernext') {
      this.idx = (this.idx + (act === 'dealernext' ? 1 : -1) + FOR_SALE.length) % FOR_SALE.length;
      this.pickColorFor(this.model);
      this.showCar();
      g.audio?.play('ui');
      g.menus.rerender();
    } else if (act === 'dealercolor') {
      const i = Number(el?.dataset?.id);
      if (!Number.isFinite(i) || i === this.colorIdx) return;
      this.colorIdx = i;
      // A car already owned is repainted for free.
      if (this.model in this.owned) {
        this.owned[this.model] = this.currentColor();
        g.save.saveNow('reward');
      }
      this.showCar();
      g.audio?.play('ui');
      g.menus.rerender();
    } else if (act === 'dealerbuy') {
      const id = this.model;
      if (id in this.owned || !g.spend(carPrice(id))) return;
      this.owned[id] = this.currentColor();
      g.audio?.play('buy');
      g.hud.toast(t('dealerBought', { c: carName(VEHICLES[id]) }), 'good', 1800);
      g.save.saveNow('reward');
      g.menus.rerender();
    } else if (act === 'dealerdrive') {
      this.driveOut();
    } else if (act === 'dealerclose') {
      g.resume();
    }
  }

  /** Leave the showroom in the car on the pad, facing the boulevard. */
  driveOut() {
    const g = this.game;
    const v = this.car;
    if (!v || !(this.model in this.owned)) return;
    this.car = null; // keep it in the world
    v.showroom = false;
    v.persistent = true;
    v.h = 0;
    v.syncBox();
    g.resume();
    g.player.warpInto(v);
  }

  // ------------------------------------------------------------------ system hooks
  blips(list) {
    for (const s of SERVICES) if (s.kind === 'dealer') list.push({ x: POI.dealer.x, z: POI.dealer.z, type: 'square', color: '#22e0ff', label: 'M', size: 6, edge: false });
  }

  serialize() {
    return { dealer: { owned: { ...this.owned } } };
  }

  load(data) {
    this.reset();
    const o = data?.dealer?.owned;
    if (o) for (const [id, c] of Object.entries(o)) if (VEHICLES[id] && typeof c === 'string') this.owned[id] = c;
  }
}
