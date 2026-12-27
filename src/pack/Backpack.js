import { gunPicture } from '../ui/GunPictures.js';
import { Bag, ammoStack, gunSize } from './Bag.js';
import { FOOD_ART, foodModel } from './foodArt.js';
import { ICONS } from '../ui/icons.js';
import { WEAPONS } from '../combat/Weapons.js';
import { B } from '../entities/HeroRig.js';
import { BACKPACK, FOOD } from '../config/tuning.js';
import { FOODS, SHOPS } from '../config/names.js';
import { addStrings, formatMoney, num, t } from '../core/i18n.js';

addStrings('en', {
  pack: 'Backpack',
  packSpace: '{n} of {of} full',
  packHint: 'Tap something. What is in the backpack stays with you even when the police take your guns.',
  packCarried: 'On you',
  packIn: 'In the backpack',
  packEmpty: 'Nothing in it yet',
  packNoGuns: 'No guns on you',
  packShow: 'Show on back',
  packHide: 'Hide',
  packEat: 'Eat',
  packHeals: '+{n}% health',
  packTake: 'Take out',
  packTakeAll: 'Load all of it',
  packStore: 'Put in the backpack',
  packStoreAmmo: 'Put in {n} rounds',
  packDrop: 'Throw away',
  gunAmmo: 'Ammo +{n} · {a}',
  packFull: 'The backpack is full',
  packStored: '{w} is in the backpack',
  packAmmoTo: '+{n} into the backpack · {a}',
  packRefill: '{n} rounds out of the backpack',
  packRounds: '{n} rounds',
  packAte: '{f}: +{n}% health',
  packGot: '{f} is in the backpack',
  packLong: 'takes two squares',
  foodShopDesc: 'Eat here, or put it in the backpack for later.',
  foodToPack: 'Backpack',
  foodNow: 'Eat now',
  foodHave: '{n} in the backpack',
  foodOpen: 'Buy food',
  f_bread: 'Sangak bread',
  f_doogh: 'Doogh',
  f_fruit: 'Fruit',
  f_nuts: 'Nuts',
  f_kolouche: 'Koloocheh cookie',
  f_kebab: 'Kebab sandwich',
});
addStrings('fa', {
  pack: 'کوله‌پشتی',
  packSpace: '{n} از {of} خانه پر است',
  packHint: 'روی هر چیز بزن. چیزهای توی کوله مال خودت می‌ماند؛ حتی وقتی پلیس تفنگ‌هایت را می‌گیرد.',
  packCarried: 'همراهت',
  packIn: 'توی کوله',
  packEmpty: 'هنوز چیزی تویش نیست',
  packNoGuns: 'تفنگی همراهت نیست',
  packShow: 'روی پشت',
  packHide: 'پنهان',
  packEat: 'بخور',
  packHeals: '{n}٪ سلامتی',
  packTake: 'بیرون بیار',
  packTakeAll: 'بریز توی تفنگ',
  packStore: 'بگذار توی کوله',
  packStoreAmmo: '{n} تیر بگذار توی کوله',
  packDrop: 'دور بینداز',
  gunAmmo: 'فشنگ +{n} · {a}',
  packFull: 'کوله پر است',
  packStored: '{w} رفت توی کوله',
  packAmmoTo: '+{n} توی کوله · {a}',
  packRefill: '{n} تیر از کوله برداشتی',
  packRounds: '{n} تیر',
  packAte: '{f}: {n}٪ سلامتی گرفتی',
  packGot: '{f} رفت توی کوله',
  packLong: 'دو خانه می‌گیرد',
  foodShopDesc: 'همین‌جا بخور، یا برای بعد بگذار توی کوله.',
  foodToPack: 'بگذار توی کوله',
  foodNow: 'همین‌جا بخور',
  foodHave: '{n} تا داری',
  foodOpen: 'خرید خوراکی',
});

for (const id in FOODS) addStrings('fa', { [`f_${id}`]: FOODS[id] });

export const foodName = (id) => t(`f_${id}`);
const gunName = (id) => t(`w_${id}`);

/** The backpack: what is in it, its screen, eating, and the food counter of the kebab house. */
export class Backpack {
  constructor(game) {
    this.game = game;
    game.pack = this;
    this.bag = Bag.starter();
    this.worn = true; // seen on his back
    this.pick = null; // what is chosen on the screen: 'food:kebab', 'ammo:rifle', 'gun:rifle', 'on:rifle'
    this.eatT = 0;
    this.prop = null;
  }

  get guns() {
    const { combat } = this.game;
    return Object.keys(WEAPONS).filter((id) => WEAPONS[id].kind === 'gun' && combat.owned.has(id));
  }

  // ------------------------------------------------------------------ eating
  /** True if it did any good (nobody eats when there is nothing to heal). */
  taste(id) {
    const g = this.game;
    const p = g.player;
    if (!p.alive || p.state === 'busted') return false;
    if (p.health >= 99.5) {
      g.hud.toast(t('healthFull'), '', 1400);
      return false;
    }
    const was = p.health;
    p.heal(FOOD[id].heal);
    g.audio?.play('eat');
    g.hud.toast(t('packAte', { f: foodName(id), n: num(Math.round(p.health - was)) }), 'heart', 1800);
    // He is seen eating once the menu is closed.
    this.eatT = 2.1;
    this.eats = id;
    return true;
  }

  eat(id) {
    if (!this.bag.count('food', id) || !this.taste(id)) return false;
    this.bag.take('food', id, 1);
    return true;
  }

  update(dt) {
    const { ch, inVehicle, state } = this.game.player;
    // (In a car the seat is in the way; on a motorcycle it stays on.)
    ch.wearPack?.(this.worn && !(inVehicle && !this.game.player.vehicle?.bike));
    const s = ch.animState;
    const busy = state !== 'foot' || this.game.combat.armed() || s.atk || s.guard;
    if (this.eatT > 0) this.eatT -= dt;
    const on = this.eatT > 0 && !busy;
    if (on && !this.prop) {
      this.prop = foodModel(this.eats);
      this.prop.position.set(-0.012, -0.095, 0.045);
      ch.mesh.skeleton.bones[B.handR].add(this.prop);
      s.gesture = 'eat';
    } else if (!on && this.prop) this.putAway();
  }

  putAway() {
    this.prop?.removeFromParent();
    this.prop = null;
    const s = this.game.player.ch.animState;
    if (s.gesture === 'eat') s.gesture = null;
  }

  // ------------------------------------------------------------------ guns and rounds
  /** An empty gun is loaded again out of the backpack: how many rounds that were. */
  refill(id) {
    const { combat: c } = this.game;
    const n = this.bag.take('ammo', id, WEAPONS[id].ammoPack);
    if (!n) return 0;
    c.ammo[id] += n;
    this.game.hud.toast(t('packRefill', { n: num(n) }), '', 1500);
    return n;
  }

  storeGun(id) {
    const { combat: c, hud } = this.game;
    if (!c.owned.has(id)) return false;
    if (!this.bag.addGun(id, c.clip[id], c.ammo[id])) {
      hud.toast(t('packFull'), 'bad', 1600);
      return false;
    }
    c.owned.delete(id);
    c.clip[id] = c.ammo[id] = 0;
    if (c.cur === id) c.select('fist');
    return true;
  }

  takeGun(id) {
    const { combat: c } = this.game;
    const it = this.bag.takeGun(id);
    if (!it) return false;
    if (c.owned.has(id)) c.addAmmo(id, it.clip + it.ammo); // (one like it was found meanwhile)
    else {
      c.clip[id] = it.clip;
      c.ammo[id] = it.ammo;
      c.give(id, 0);
    }
    return true;
  }

  /** Spare rounds off the belt into the backpack, one packet at a time (what is in the gun stays). */
  storeAmmo(id) {
    const { combat: c } = this.game;
    const n = this.bag.add('ammo', id, Math.min(WEAPONS[id].ammoPack, c.ammo[id]));
    c.ammo[id] -= n;
    return n;
  }

  takeAmmo(id) {
    const { combat: c } = this.game;
    const n = Math.min(WEAPONS[id].maxAmmo - c.total(id), this.bag.count('ammo', id));
    if (n <= 0) return 0;
    this.bag.take('ammo', id, n);
    c.addAmmo(id, n);
    return n;
  }

  // ------------------------------------------------------------------ the screen
  open() {
    this.pick = null;
    this.game.openPanel('pack');
  }

  html() {
    const g = this.game;
    const c = g.combat;
    const { bag } = this;
    const cell = (key, art, label, n, wide = false) => `<button class="bcell ${wide ? 'two' : ''} ${this.pick === key ? 'on' : ''}" data-act="packpick" data-id="${key}"><i>${art}</i><b>${label}</b>${n === '' ? '' : `<em>${n}</em>`}</button>`;
    const inside = bag.items.map((it) => {
      if (it.k === 'food') return cell(`food:${it.id}`, FOOD_ART[it.id], foodName(it.id), num(it.n));
      if (it.k === 'ammo') return cell(`ammo:${it.id}`, ICONS.ammo, gunName(it.id), num(it.n));
      return cell(`gun:${it.id}`, gunPicture(g, it.id), gunName(it.id), num(it.clip + it.ammo), gunSize(it.id) > 1);
    });
    for (let i = 0; i < bag.free; i++) inside.push('<div class="bcell void"></div>');
    const on = this.guns.map((id) => cell(`on:${id}`, gunPicture(g, id), gunName(id), num(c.total(id)), true)).join('') || `<p class="bnone">${t('packNoGuns')}</p>`;
    return `
      <div class="screen screen-mission">
        <div class="panel shop-panel pack-panel">
          <div class="shop-head">
            <div class="panel-title">${t('pack')}</div>
            <div class="bspace"><i style="width:${(bag.used / BACKPACK.slots) * 100}%"></i><span>${t('packSpace', { n: num(bag.used), of: num(BACKPACK.slots) })}</span></div>
            <button class="toggle ${this.worn ? 'on' : ''}" data-act="packworn" aria-pressed="${this.worn}"><i></i><span>${t(this.worn ? 'packShow' : 'packHide')}</span></button>
            <button class="mbtn small shop-x" data-act="packclose" aria-label="${t('close')}">${ICONS.close}</button>
          </div>
          <div class="bgrid">${inside.join('')}</div>
          <div class="bside"><h4>${t('packCarried')}</h4><div class="bon">${on}</div></div>
          <div class="bbar">${this.barHTML()}</div>
        </div>
      </div>`;
  }

  /** What can be done with the chosen thing. */
  barHTML() {
    const c = this.game.combat;
    const [k, id] = (this.pick || '').split(':');
    const btn = (act, text, main = false, off = false) => `<button class="mbtn small ${main ? 'primary' : ''}" data-act="${act}" data-id="${id}" ${off ? 'disabled' : ''}>${text}</button>`;
    const say = (title, more) => `<div class="btext"><b>${title}</b><span>${more}</span></div>`;
    if (k === 'food') return say(foodName(id), t('packHeals', { n: num(FOOD[id].heal) })) + btn('packeat', t('packEat'), true) + btn('packdrop', t('packDrop'));
    if (k === 'ammo') {
      const own = c.owned.has(id);
      return say(`${t('ammo')} · ${gunName(id)}`, t('packRounds', { n: num(this.bag.count('ammo', id)) })) + btn('packload', t('packTakeAll'), true, !own || c.total(id) >= WEAPONS[id].maxAmmo) + btn('packdrop', t('packDrop'));
    }
    if (k === 'gun') return say(gunName(id), gunSize(id) > 1 ? t('packLong') : '') + btn('packtake', t('packTake'), true);
    if (k === 'on') {
      const n = Math.min(WEAPONS[id].ammoPack, c.ammo[id]);
      return say(gunName(id), `${num(c.clip[id])} / ${num(c.ammo[id])}`) + btn('packstore', t('packStore'), true, !this.bag.room('gun', id)) + btn('packammo', t('packStoreAmmo', { n: num(n) }), false, n <= 0 || !this.bag.room('ammo', id));
    }
    return `<p class="bhint">${t('packHint')}</p>`;
  }

  /** The counter of the kebab house. */
  shopHTML() {
    const g = this.game;
    const rows = Object.entries(FOOD).map(([id, f]) => {
      const have = this.bag.count('food', id);
      const poor = g.money < f.price;
      return `<div class="wrow ${have ? 'own' : ''}"><div class="wico food">${FOOD_ART[id]}</div><div class="wtext"><b>${foodName(id)}${have ? `<em>${t('foodHave', { n: num(have) })}</em>` : ''}</b><span class="fline">${formatMoney(f.price)} · ${t('packHeals', { n: num(f.heal) })}</span></div><div class="fbtns"><button class="mbtn small primary" data-act="foodbuy" data-id="${id}" ${poor || !this.bag.room('food', id) ? 'disabled' : ''}>${t('foodToPack')}</button><button class="mbtn small" data-act="foodeat" data-id="${id}" ${poor || g.player.health >= 99.5 ? 'disabled' : ''}>${t('foodNow')}</button></div></div>`;
    });
    return `
      <div class="screen screen-mission">
        <div class="panel shop-panel food-panel">
          <div class="shop-head">
            <div class="panel-title">${SHOPS.mart}</div>
            <div class="shop-money">${formatMoney(g.money)}</div>
            <button class="mbtn small shop-x" data-act="packclose" aria-label="${t('close')}">${ICONS.close}</button>
          </div>
          <p class="mission-desc shop-desc">${t('foodShopDesc')} ${t('packSpace', { n: num(this.bag.used), of: num(BACKPACK.slots) })}.</p>
          <div class="wlist">${rows.join('')}</div>
        </div>
      </div>`;
  }

  onMenuAct(act, el) {
    const g = this.game;
    const id = el?.dataset?.id;
    const { bag } = this;
    if (act === 'packclose') return g.menus.goBack();
    if (act === 'packpick') this.pick = this.pick === id ? null : id;
    else if (act === 'packworn') this.worn = !this.worn;
    else if (act === 'packeat') this.eat(id);
    else if (act === 'packdrop') {
      const [k] = this.pick.split(':');
      bag.take(k, id, k === 'food' ? 1 : ammoStack(id));
      g.audio?.play('step-hard');
    } else if (act === 'packload') this.takeAmmo(id) && g.audio?.play('reload');
    else if (act === 'packtake') {
      if (this.takeGun(id)) this.pick = `on:${id}`;
    } else if (act === 'packstore') {
      if (this.storeGun(id)) {
        this.pick = `gun:${id}`;
        g.audio?.play('reload');
      }
    } else if (act === 'packammo') this.storeAmmo(id) && g.audio?.play('pickup');
    else if (act === 'foodbuy') {
      const f = FOOD[id];
      if (!bag.room('food', id) || !g.spend(f.price)) return;
      bag.add('food', id, 1);
      g.audio?.play('buy');
      g.save.saveNow('shop');
    } else if (act === 'foodeat') {
      const f = FOOD[id];
      if (g.player.health >= 99.5 || !g.spend(f.price)) return;
      this.taste(id);
      g.bus.emit('service', { kind: 'heal' });
    }
    // (What was chosen may be used up.)
    const [k, what] = (this.pick || '').split(':');
    if (k && !(k === 'on' ? g.combat.owned.has(what) : bag.count(k, what))) this.pick = null;
    g.menus.rerender();
  }

  // ------------------------------------------------------------------ system hooks
  onRespawn() {
    this.eatT = 0;
    this.putAway();
  }

  reset() {
    this.eatT = 0;
    this.putAway();
    this.bag = Bag.starter();
    this.worn = true;
    this.pick = null;
  }

  serialize() {
    return { pack: { items: this.bag.save(), worn: this.worn } };
  }

  load(data) {
    // (Saves from before v1.35 know no backpack: it is there, with the things it starts with.)
    if (!data?.pack) return;
    this.bag = Bag.from(data.pack.items);
    this.worn = data.pack.worn !== false;
  }
}
