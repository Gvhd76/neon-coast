import { SERVICES, POI } from '../world/CityLayout.js';
import { VEHICLES } from '../vehicles/VehicleCatalog.js';
import { t, addStrings, carName } from '../core/i18n.js';
import { formatMoney, clamp } from '../core/math.js';
import { ICONS } from '../ui/icons.js';
import { PAINTS, PRICES } from '../config/tuning.js';
import { SHOPS } from '../config/names.js';
import { UPGRADE_KINDS, MAX_LEVEL, levelsOf, upgradedSpec, upgradePrice } from '../vehicles/Upgrades.js';
import { dropVehicleGeometry } from '../vehicles/VehicleModels.js';

addStrings('en', {
  dealerName: SHOPS.motors,
  dealerOpen: 'Car showroom',
  dealerHint: 'Drag to turn the car',
  dealerDrive: 'Drive it',
  dealerBought: 'Bought: {c}',
  statTop: 'Top speed',
  statAccel: 'Acceleration',
  statHandling: 'Handling',
  statBrakes: 'Brakes',
  tabInfo: 'Details',
  tabPaint: 'Paint',
  tabUpgrade: 'Upgrade',
  upEngine: 'Engine',
  upBrakes: 'Brakes',
  upTyres: 'Tyres',
  upEngineHint: 'Pull and top speed',
  upBrakesHint: 'Shorter stopping',
  upTyresHint: 'Grip in corners',
  upMax: 'Max',
  upNeedOwn: 'Buy the car first, then upgrade it here',
  upDone: '{p}: level {n}',
  paintDo: 'Paint',
  paintAny: 'Any colour',
  paintFree: 'Pick the colour you want before buying',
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
  kind_classic: 'Classic saloon',
  kind_motorcycle: 'Motorcycle',
  kind_scooter: 'Scooter',
  kind_cross: 'Motocross bike',
  kind_sportbike: 'Sport bike',
  wheelieHint: 'Hold gas + the wheelie button to lift the front wheel',
});
addStrings('fa', {
  dealerName: SHOPS.motors,
  dealerOpen: 'نمایشگاه ماشین',
  dealerHint: 'برای چرخاندن ماشین بکش',
  dealerDrive: 'سوار شو',
  dealerBought: 'خریدی: {c}',
  statTop: 'حداکثر سرعت',
  statAccel: 'شتاب',
  statHandling: 'فرمان‌پذیری',
  statBrakes: 'ترمز',
  tabInfo: 'مشخصات',
  tabPaint: 'رنگ',
  tabUpgrade: 'ارتقا',
  upEngine: 'موتور',
  upBrakes: 'ترمز',
  upTyres: 'لاستیک',
  upEngineHint: 'شتاب و سرعت بیشتر',
  upBrakesHint: 'توقف کوتاه‌تر',
  upTyresHint: 'چسبندگی در پیچ',
  upMax: 'کامل',
  upNeedOwn: 'اول ماشین را بخر، بعد همین‌جا ارتقا بده',
  upDone: '{p}: سطح {n}',
  paintDo: 'رنگ کن',
  paintAny: 'رنگ دلخواه',
  paintFree: 'رنگ دلخواهت را قبل از خرید انتخاب کن',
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
  kind_classic: 'سدان کلاسیک',
  kind_motorcycle: 'موتورسیکلت شهری',
  kind_scooter: 'اسکوتر',
  kind_cross: 'موتور کراس',
  kind_sportbike: 'موتور اسپرت',
  wheelieHint: 'گاز را بگیر و دکمه‌ی تک‌چرخ را نگه دار تا چرخ جلو بلند شود',
});

/** Cars on sale, cheapest first. Prices are a multiple of each car's street value. */
export const FOR_SALE = ['peyk', 'parvaneh', 'kohan', 'nasim', 'vanet', 'c131', 'sahra', 'arya', 'pico', 'pars', 'cab', 'rakhsh', 'taxi', 'c206', 'hauler', 'c207', 'tidal', 'dena', 'sable', 'brawler', 'tondbad', 'vortex'];
export const carPrice = (id) => VEHICLES[id].value * PRICES.carMultiplier;

/** Stat bars (0..1) from a car's handling numbers, scaled across the cars on sale. */
export function carStats(id, levels) {
  const s = upgradedSpec(id, levels);
  const f = (x, a, b) => clamp((x - a) / (b - a), 0.06, 1);
  return {
    top: f(s.maxSpeed, 22, 78),
    accel: f(s.accel, 4, 14),
    handling: f(s.turnRate * s.maxLat, 10, 47),
    brakes: f(s.brake, 6.5, 21),
  };
}

const HEX = /^#[0-9a-f]{6}$/i;
const UP_NAME = { engine: 'upEngine', brakes: 'upBrakes', tyres: 'upTyres' };
const UP_ICON = { engine: 'engine', brakes: 'disc', tyres: 'tyre' };

/**
 * Car showroom: browse the cars with ◀ ▶, turn the one on the pad by dragging, pick a paint
 * colour and buy it with game money. Cars bought are kept (with their colour and upgrades) and
 * can be taken out again from the showroom at any time. Owned cars can be repainted in any
 * colour and have their engine, brakes and tyres upgraded in three steps.
 */
export class DealerSystem {
  constructor(game) {
    this.game = game;
    this.idx = 0;
    this.color = null; // colour on show
    this.tab = 'info';
    this.car = null;
    this.yaw = 0;
    this.spinHold = 0;
    this.drag = null;
    this.reset();
    this._down = (e) => this.onDown(e);
    this._move = (e) => this.onMove(e);
    this._up = () => this.onUp();
    this._pick = (e) => e.target?.dataset?.pick === 'paint' && this.tryColor(e.target.value);
  }

  reset() {
    this.owned = {}; // model -> colour
    this.up = {}; // model -> { engine, brakes, tyres } levels
  }

  get model() {
    return FOR_SALE[this.idx];
  }

  colorsOf(id) {
    return VEHICLES[id].colors;
  }

  currentColor() {
    return this.color || this.owned[this.model] || this.colorsOf(this.model)[0];
  }

  /** The car's own factory colours first, then the garage's paints. */
  paletteOf(id) {
    const out = [];
    const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    for (const c of [...this.colorsOf(id), ...PAINTS]) {
      const a = rgb(c);
      // Skip near twins of a colour already there.
      if (out.length < 13 && !out.some((o) => rgb(o).reduce((s, x, i) => s + Math.abs(x - a[i]), 0) < 36)) out.push(c);
    }
    return out;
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
    window.addEventListener('change', this._pick);
  }

  /** Colour shown when a car is selected: its owned colour, else the first one. */
  pickColorFor(id) {
    this.color = this.owned[id] || this.colorsOf(id)[0];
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
    v.setCabin?.(true);
    v._near = true;
    this.car = v;
    this.updateShowroom(0);
  }

  /** Show the car in another colour (nothing is paid yet). */
  tryColor(c) {
    if (!HEX.test(c) || c === this.color) return;
    this.color = c.toLowerCase();
    this.showCar();
    this.game.audio?.play('ui');
    this.game.menus.rerender();
  }

  removeCar() {
    const v = this.car;
    this.car = null;
    if (!v) return;
    this.game.vehicles.remove(v);
    // Colours only tried on do not stay in memory.
    if (!this.colorsOf(v.model).includes(v.color) && !this.game.vehicles.list.some((o) => o.model === v.model && o.color === v.color)) dropVehicleGeometry(v.model, v.color);
  }

  /** Called when any menu replaces the showroom: drop the display car and the drag listeners. */
  close() {
    window.removeEventListener('pointerdown', this._down);
    window.removeEventListener('pointermove', this._move);
    window.removeEventListener('pointerup', this._up);
    window.removeEventListener('pointercancel', this._up);
    window.removeEventListener('change', this._pick);
    this.drag = null;
    this.removeCar();
  }

  // ------------------------------------------------------------------ turntable
  onDown(e) {
    if (e.target.closest?.('.dealer-panel, .dl-nav')) return;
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

  /** The direction to look at a car from: as near to the usual one as walls and posts allow. */
  viewFrom(v, d, L) {
    const at = this._view;
    if (at && at.d === d && at.L === L) return at.a;
    const free = (a) => {
      const s = Math.sin(a);
      const c = Math.cos(a);
      // (Past both ends of the car, not only its middle.)
      return [-0.5, 0, 0.5].every((k) => this.game.physics.lineOfSight(v.x + c * L * k, v.y + 1.2, v.z - s * L * k, v.x + s * d + c * k, v.y + 1.7, v.z + c * d - s * k));
    };
    const usual = -Math.PI / 2 - 0.32;
    let a = usual;
    for (let i = 0; i < 36 && !free(a); i++) a = usual + (i % 2 ? 1 : -1) * ((i >> 1) + 1) * 0.175;
    this._view = { d, L, a };
    return a;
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
    if (!v.bike || v.info.modelled) v.setClose(g.settings.preset.closeCar > 0); // (the finest bodywork, as soon as it is there)
    v.postUpdate(Math.max(dt, 1 / 60), 0, g.world.time);
    const cam = g.engine.camera;
    const wide = cam.aspect > 1.1;
    const L = v.bike ? 2.9 : v.info.L;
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
    const a = this.viewFrom(v, d + 0.6, L);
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
    const own = id in this.owned;
    const levels = levelsOf(own ? this.up[id] : null);
    const spec = upgradedSpec(id, levels);
    const st = carStats(id, levels);
    const base = carStats(id);
    const price = carPrice(id);
    const bar = (key, label, val = '') => `<div class="dl-stat"><span>${label}</span><i class="dl-bar"><b class="up" style="width:${Math.round(st[key] * 100)}%"></b><b style="width:${Math.round(base[key] * 100)}%"></b></i><em>${val}</em></div>`;
    const tab = (k, label) => `<button class="seg ${this.tab === k ? 'on' : ''}" data-act="dealertab" data-id="${k}">${label}</button>`;
    const now = this.currentColor();
    let body;
    if (this.tab === 'paint') {
      const cols = this.paletteOf(id);
      const custom = !cols.includes(now);
      body = `
          <div class="dl-colors">${cols.map((c) => `<button class="dl-sw ${c === now ? 'on' : ''}" style="--c:${c}" data-act="dealercolor" data-id="${c}" aria-label="${c}"></button>`).join('')}
            <label class="dl-sw dl-any ${custom ? 'on' : ''}" style="--c:${now}" title="${t('paintAny')}"><input type="color" data-pick="paint" value="${now}" aria-label="${t('paintAny')}"></label>
          </div>
          <div class="dl-hint">${own ? t('paintAny') : t('paintFree')}</div>`;
    } else if (this.tab === 'up') {
      body = `<div class="dl-ups">${UPGRADE_KINDS.map((k) => {
        const cost = upgradePrice(id, k, levels[k]);
        const pips = Array.from({ length: MAX_LEVEL }, (_, i) => `<i class="${i < levels[k] ? 'on' : ''}"></i>`).join('');
        const btn = cost === null ? `<span class="wowned">${ICONS.check}${t('upMax')}</span>` : `<button class="mbtn small" data-act="dealerup" data-id="${k}" ${!own || g.money < cost ? 'disabled' : ''}>${formatMoney(cost)}</button>`;
        return `<div class="dl-up"><div class="dl-up-ico">${ICONS[UP_ICON[k]]}</div><div class="dl-up-t"><b>${t(UP_NAME[k])}</b><small>${t(UP_NAME[k] + 'Hint')}</small><div class="pips">${pips}</div></div>${btn}</div>`;
      }).join('')}</div>${own ? '' : `<div class="dl-hint">${t('upNeedOwn')}</div>`}`;
    } else {
      body = `<div class="dl-stats">
            ${bar('top', t('statTop'), `${Math.round(spec.maxSpeed * 3.6 * 0.94)} ${t('speedUnit')}`)}
            ${bar('accel', t('statAccel'))}
            ${bar('handling', t('statHandling'))}
            ${bar('brakes', t('statBrakes'))}
          </div>`;
    }
    let action;
    if (own && now !== this.owned[id]) action = `<b class="dl-price">${formatMoney(PRICES.paint)}</b><button class="mbtn small primary" data-act="dealerpaint" ${g.money < PRICES.paint ? 'disabled' : ''}>${ICONS.brush}${t('paintDo')}</button>`;
    else if (own) action = `<span class="wowned">${ICONS.check}${t('owned')}</span><button class="mbtn small primary" data-act="dealerdrive">${ICONS.car}${t('dealerDrive')}</button>`;
    else action = `<b class="dl-price">${formatMoney(price)}</b><button class="mbtn small primary" data-act="dealerbuy" ${g.money < price ? 'disabled' : ''}>${t('buy')}</button>`;
    return `
      <div class="screen screen-dealer">
        <div class="dl-nav">
          <button class="mbtn small dl-arrow" data-act="dealerprev" aria-label="prev">${ICONS.left}</button>
          <div class="dl-name"><b>${carName(s)}</b><small>${t('kind_' + s.kind)} · ${t('gearsN', { n: s.engine.gears })} · ${this.idx + 1}/${FOR_SALE.length}</small></div>
          <button class="mbtn small dl-arrow" data-act="dealernext" aria-label="next">${ICONS.right}</button>
        </div>
        <div class="panel shop-panel dealer-panel">
          <div class="shop-head">
            <div class="panel-title">${t('dealerName')}</div>
            <div class="shop-money">${formatMoney(g.money)}</div>
            <button class="mbtn small shop-x" data-act="dealerclose" aria-label="${t('close')}">${ICONS.close}</button>
          </div>
          <div class="segs ctabs">${tab('info', t('tabInfo'))}${tab('paint', t('tabPaint'))}${tab('up', t('tabUpgrade'))}</div>
          <div class="dl-body">${body}</div>
          <div class="dl-buy">${action}</div>
        </div>
      </div>`;
  }

  onMenuAct(act, el) {
    const g = this.game;
    const id = this.model;
    if (act === 'dealerprev' || act === 'dealernext') {
      this.idx = (this.idx + (act === 'dealernext' ? 1 : -1) + FOR_SALE.length) % FOR_SALE.length;
      this.pickColorFor(this.model);
      this.showCar();
      g.menus.rerender();
    } else if (act === 'dealertab') {
      this.tab = el?.dataset?.id || 'info';
      g.menus.rerender();
    } else if (act === 'dealercolor') {
      this.tryColor(el?.dataset?.id || '');
    } else if (act === 'dealerpaint') {
      if (!(id in this.owned) || !g.spend(PRICES.paint)) return;
      this.owned[id] = this.currentColor();
      const out = this.carOut(id);
      if (out) out.setPaint(this.owned[id]);
      g.audio?.play('buy');
      g.save.saveNow('reward');
      g.menus.rerender();
    } else if (act === 'dealerup') {
      this.upgrade(id, el?.dataset?.id);
    } else if (act === 'dealerbuy') {
      if (id in this.owned || !g.spend(carPrice(id))) return;
      this.owned[id] = this.currentColor();
      this.up[id] = levelsOf(null);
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

  upgrade(id, kind) {
    const g = this.game;
    if (!(id in this.owned) || !UPGRADE_KINDS.includes(kind)) return;
    const levels = levelsOf(this.up[id]);
    const cost = upgradePrice(id, kind, levels[kind]);
    if (cost === null || !g.spend(cost)) return;
    levels[kind]++;
    this.up[id] = levels;
    this.car?.setUpgrades(levels);
    this.carOut(id)?.setUpgrades(levels);
    g.audio?.play('buy');
    g.hud.toast(t('upDone', { p: t(UP_NAME[kind]), n: levels[kind] }), 'good', 1600);
    g.save.saveNow('reward');
    g.menus.rerender();
  }

  /** The owned car of this model that is out in the city, if any. */
  carOut(id) {
    return this.game.vehicles.list.find((v) => v.ownedCar === id && v !== this.car && !v.wrecked) || null;
  }

  /** Mark a car in the world as the player's own, with its upgrades fitted. */
  adopt(v, id) {
    v.ownedCar = id;
    v.setUpgrades(this.up[id]);
  }

  /** Leave the showroom in the car on the pad, facing the boulevard. */
  driveOut() {
    const g = this.game;
    const v = this.car;
    if (!v || !(this.model in this.owned)) return;
    this.car = null; // keep it in the world
    // There is only one of each: fetch it (as it is) if it was left somewhere.
    const out = this.carOut(this.model);
    if (out) {
      v.health = out.health;
      v.panes = out.panes;
      v.showGlass();
      v.fuel = Math.max(0.15, out.fuel);
      if (g.lastCar === out) g.lastCar = null;
      g.vehicles.remove(out);
    }
    this.adopt(v, this.model);
    v.showroom = false;
    v.persistent = true;
    v.h = 0;
    v.syncBox();
    g.resume();
    g.player.warpInto(v);
  }

  // ------------------------------------------------------------------ system hooks
  serialize() {
    return { dealer: { owned: { ...this.owned }, up: { ...this.up } } };
  }

  load(data) {
    this.reset();
    const o = data?.dealer?.owned;
    if (o)
      for (const [id, c] of Object.entries(o)) {
        if (!VEHICLES[id] || typeof c !== 'string') continue;
        this.owned[id] = HEX.test(c) ? c : VEHICLES[id].colors[0];
        this.up[id] = levelsOf(data.dealer.up?.[id]); // (saves from before upgrades have none)
      }
    // The car brought back next to the player, if it is one of theirs.
    const v = this.game.lastCar;
    const c = data?.car;
    if (v && c && v.active && v.model === c.model && v.model in this.owned && (c.own ?? c.color === this.owned[v.model])) this.adopt(v, v.model);
  }
}
