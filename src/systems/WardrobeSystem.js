import { PRICES } from '../config/tuning.js';
import { SHOPS } from '../config/names.js';
import { SERVICES } from '../world/CityLayout.js';
import { PLAYER_LOOK } from '../entities/CharacterModel.js';
import { heroAssetReady, prepareHero } from '../entities/HeroModel.js';
import { t, addStrings } from '../core/i18n.js';
import { formatMoney } from '../core/math.js';
import { ICONS } from '../ui/icons.js';

addStrings('en', {
  clothesShop: SHOPS.threads,
  clothesOpen: 'Clothes shop',
  wear: 'Wear',
  wearing: 'Wearing',
  boughtClothes: 'Bought: {c}',
  slot_top: 'Tops',
  slot_jacket: 'Jackets',
  slot_bottom: 'Trousers',
  slot_shoes: 'Shoes',
  slot_hat: 'Hats',
  slot_glasses: 'Glasses',
  slot_acc: 'Extras',
  c_bare: 'Shirtless',
  c_teeWhite: 'White T-shirt',
  c_teeBlack: 'Black T-shirt',
  c_tankBlack: 'Black tank top',
  c_tankGrey: 'Grey tank top',
  c_poloNavy: 'Navy polo',
  c_hawaiian: 'Flowered shirt',
  c_flannel: 'Red flannel',
  c_hoodie: 'Grey hoodie',
  c_openShirt: 'Open shirt over a tank',
  c_shirtWhite: 'White shirt',
  c_suit: 'Black suit',
  c_noJacket: 'No jacket',
  c_leather: 'Black leather',
  c_suede: 'Brown suede',
  c_denim: 'Denim jacket',
  c_bomber: 'Olive bomber',
  c_jeans: 'Blue jeans',
  c_jeansBlack: 'Black jeans',
  c_chinos: 'Khaki chinos',
  c_joggers: 'Black joggers',
  c_joggersGrey: 'Grey joggers',
  c_cargoShorts: 'Cargo shorts',
  c_slacks: 'Black trousers',
  c_boots: 'Leather boots',
  c_sneakersWhite: 'White sneakers',
  c_sneakersBlack: 'Black sneakers',
  c_oxfords: 'Dress shoes',
  c_sandals: 'Sandals',
  c_noHat: 'No hat',
  c_capBlack: 'Black cap',
  c_capRed: 'Red cap',
  c_beanie: 'Beanie',
  c_fedora: 'Fedora',
  c_noGlasses: 'No glasses',
  c_sunglasses: 'Sunglasses',
  c_roundGlasses: 'Round glasses',
  c_noAcc: 'Nothing',
  c_watch: 'Watch',
  c_chain: 'Gold chain',
  c_chainWatch: 'Chain and watch',
});
addStrings('fa', {
  clothesShop: SHOPS.threads,
  clothesOpen: 'فروشگاه لباس',
  wear: 'بپوش',
  wearing: 'به تن داری',
  boughtClothes: 'خریدی: {c}',
  slot_top: 'بالاتنه',
  slot_jacket: 'کاپشن',
  slot_bottom: 'شلوار',
  slot_shoes: 'کفش',
  slot_hat: 'کلاه',
  slot_glasses: 'عینک',
  slot_acc: 'اکسسوری',
  c_bare: 'بدون پیراهن',
  c_teeWhite: 'تی‌شرت سفید',
  c_teeBlack: 'تی‌شرت مشکی',
  c_tankBlack: 'رکابی مشکی',
  c_tankGrey: 'رکابی طوسی',
  c_poloNavy: 'پولوشرت سرمه‌ای',
  c_hawaiian: 'پیراهن گل‌دار',
  c_flannel: 'پیراهن چهارخانه قرمز',
  c_hoodie: 'هودی طوسی',
  c_openShirt: 'پیراهن دکمه‌باز با رکابی',
  c_shirtWhite: 'پیراهن سفید',
  c_suit: 'کت‌وشلوار مشکی',
  c_noJacket: 'بدون کاپشن',
  c_leather: 'کاپشن چرم مشکی',
  c_suede: 'کاپشن جیر قهوه‌ای',
  c_denim: 'کاپشن جین',
  c_bomber: 'کاپشن بمبر زیتونی',
  c_jeans: 'شلوار جین آبی',
  c_jeansBlack: 'شلوار جین مشکی',
  c_chinos: 'شلوار کتان خاکی',
  c_joggers: 'شلوار اسلش مشکی',
  c_joggersGrey: 'شلوار اسلش طوسی',
  c_cargoShorts: 'شلوارک کارگو',
  c_slacks: 'شلوار پارچه‌ای مشکی',
  c_boots: 'بوت چرمی',
  c_sneakersWhite: 'کتانی سفید',
  c_sneakersBlack: 'کتانی مشکی',
  c_oxfords: 'کفش رسمی',
  c_sandals: 'صندل',
  c_noHat: 'بدون کلاه',
  c_capBlack: 'کلاه کپ مشکی',
  c_capRed: 'کلاه کپ قرمز',
  c_beanie: 'کلاه بافتنی',
  c_fedora: 'کلاه شاپو',
  c_noGlasses: 'بدون عینک',
  c_sunglasses: 'عینک آفتابی',
  c_roundGlasses: 'عینک گرد',
  c_noAcc: 'هیچ',
  c_watch: 'ساعت مچی',
  c_chain: 'زنجیر طلا',
  c_chainWatch: 'زنجیر و ساعت',
});

/**
 * Clothes: a boutique where the hero buys outfit pieces, and a wardrobe of what he owns. One
 * item is worn per slot; wearing something rebuilds the hero's model from PLAYER_LOOK with the
 * worn items' settings on top. Free items are the hero's own clothes (always owned).
 */
export const SLOTS = ['top', 'jacket', 'bottom', 'shoes', 'hat', 'glasses', 'acc'];

const item = (id, slot, color, set) => ({ id, slot, price: PRICES.clothes[id] ?? 0, color, set });

export const CLOTHES = [
  // Tops (worn under a jacket).
  item('bare', 'top', '#c98f6a', { top: 'bare', sleeves: 'short' }),
  item('teeWhite', 'top', '#f1efe8', { top: 'tee', topColor: '#f1efe8', sleeves: 'short' }),
  item('teeBlack', 'top', '#1d1e22', { top: 'tee', topColor: '#1d1e22', sleeves: 'short' }),
  item('tankBlack', 'top', '#17181b', { top: 'tank', topColor: '#17181b', sleeves: 'short' }),
  item('tankGrey', 'top', '#8d9096', { top: 'tank', topColor: '#8d9096', sleeves: 'short' }),
  item('poloNavy', 'top', '#22324f', { top: 'polo', topColor: '#22324f', sleeves: 'short' }),
  item('hawaiian', 'top', '#e0614a', { top: 'hawaiian', topColor: '#e0614a', sleeves: 'short' }),
  item('flannel', 'top', '#9b2b2b', { top: 'flannel', topColor: '#9b2b2b', sleeves: 'long' }),
  item('hoodie', 'top', '#5d6168', { top: 'hoodie', topColor: '#5d6168', sleeves: 'long' }),
  item('openShirt', 'top', '#7fa3b8', { top: 'openshirt', topColor: '#7fa3b8', sleeves: 'long' }),
  item('shirtWhite', 'top', '#e9edf2', { top: 'shirt', topColor: '#e9edf2', sleeves: 'long' }),
  item('suit', 'top', '#1b1c20', { top: 'suit', topColor: '#1b1c20', sleeves: 'long' }),
  // Jackets.
  item('noJacket', 'jacket', null, { jacket: null }),
  item('leather', 'jacket', '#1d1d1f', { jacket: '#1d1d1f' }),
  item('suede', 'jacket', '#5a3a22', { jacket: '#5a3a22' }),
  item('denim', 'jacket', '#2b4c7e', { jacket: '#2b4c7e' }),
  item('bomber', 'jacket', '#4b5320', { jacket: '#4b5320' }),
  // Bottoms.
  item('jeans', 'bottom', '#1e2b45', { bottom: 'jeans', bottomColor: '#1e2b45' }),
  item('jeansBlack', 'bottom', '#1d1f24', { bottom: 'jeans', bottomColor: '#1d1f24' }),
  item('chinos', 'bottom', '#b59f7b', { bottom: 'chinos', bottomColor: '#b59f7b' }),
  item('joggers', 'bottom', '#33363d', { bottom: 'joggers', bottomColor: '#33363d' }),
  item('joggersGrey', 'bottom', '#7d8189', { bottom: 'joggers', bottomColor: '#7d8189' }),
  item('cargoShorts', 'bottom', '#6b6a4b', { bottom: 'shorts', bottomColor: '#6b6a4b' }),
  item('slacks', 'bottom', '#18191c', { bottom: 'pants', bottomColor: '#18191c' }),
  // Shoes.
  item('boots', 'shoes', '#3a2618', { shoes: 'boots', shoeColor: '#3a2618' }),
  item('sneakersWhite', 'shoes', '#f2f2f2', { shoes: 'sneakers', shoeColor: '#f2f2f2' }),
  item('sneakersBlack', 'shoes', '#1b1b1e', { shoes: 'sneakers', shoeColor: '#1b1b1e' }),
  item('oxfords', 'shoes', '#121214', { shoes: 'dress', shoeColor: '#121214' }),
  item('sandals', 'shoes', '#6b4a2e', { shoes: 'sandals', shoeColor: '#6b4a2e' }),
  // Hats.
  item('noHat', 'hat', null, { hat: null }),
  item('capBlack', 'hat', '#141416', { hat: 'cap', hatColor: '#141416' }),
  item('capRed', 'hat', '#b3122e', { hat: 'cap', hatColor: '#b3122e' }),
  item('beanie', 'hat', '#2b2d42', { hat: 'beanie', hatColor: '#2b2d42' }),
  item('fedora', 'hat', '#3a3226', { hat: 'fedora', hatColor: '#3a3226' }),
  // Glasses.
  item('noGlasses', 'glasses', null, { glasses: null }),
  item('sunglasses', 'glasses', '#111111', { glasses: 'sun' }),
  item('roundGlasses', 'glasses', '#8a6a3a', { glasses: 'round' }),
  // Accessories.
  item('noAcc', 'acc', null, { acc: [] }),
  item('watch', 'acc', '#c2c7cc', { acc: ['watch'] }),
  item('chain', 'acc', '#d4af37', { acc: ['chain'] }),
  item('chainWatch', 'acc', '#e0c35a', { acc: ['chain', 'watch'] }),
];

const BY_ID = new Map(CLOTHES.map((c) => [c.id, c]));
// He is a man in a black tank top, dark trousers and dark shoes.
const DEFAULTS = { top: 'tankBlack', jacket: 'noJacket', bottom: 'jeansBlack', shoes: 'sneakersBlack', hat: 'noHat', glasses: 'noGlasses', acc: 'noAcc' };
// What he started in before v2.4: a save that still has exactly this gets the new outfit, once.
const FIRST = { ...DEFAULTS, top: 'bare', bottom: 'jeans', shoes: 'boots' };
const DEFAULT_KEY = SLOTS.map((s) => DEFAULTS[s]).join('|');

/** The hero's look with the given worn items (slot -> item id) applied. */
export function lookFor(worn) {
  const look = { ...PLAYER_LOOK, acc: [...(PLAYER_LOOK.acc || [])] };
  for (const slot of SLOTS) {
    const it = BY_ID.get(worn[slot]) || BY_ID.get(DEFAULTS[slot]);
    Object.assign(look, it.set);
    if (it.set.acc) look.acc = [...it.set.acc];
  }
  // A jacket over bare skin would need a shirt under it: wear a plain tee.
  if (look.jacket && look.top === 'bare') Object.assign(look, { top: 'tee', topColor: '#1d1e22' });
  if (look.jacket) look.sleeves = 'long';
  return look;
}

export class WardrobeSystem {
  constructor(game) {
    this.game = game;
    this.tab = 'top';
    this.reset();
  }

  reset() {
    this.owned = new Set(CLOTHES.filter((c) => !c.price).map((c) => c.id));
    this.worn = { ...DEFAULTS };
    this.apply();
  }

  wornKey() {
    return SLOTS.map((s) => this.worn[s]).join('|');
  }

  /** Rebuild the hero with what he wears now. */
  apply() {
    const ch = this.game.player?.ch;
    if (!ch?.setLook) return;
    const key = this.wornKey();
    if ((ch.lookKey || DEFAULT_KEY) === key) return;
    ch.lookKey = key;
    ch.setLook(lookFor(this.worn));
    // The other levels of detail, before they are needed (getting into a car).
    clearTimeout(this.prep);
    if (ch.look.hero && heroAssetReady()) this.prep = setTimeout(() => prepareHero(ch.look), 400);
  }

  // ------------------------------------------------------------------ boutique
  service() {
    const p = this.game.player;
    if (!p || p.state !== 'foot' || !p.alive) return null;
    for (const s of SERVICES) if (s.kind === 'clothes' && Math.hypot(p.x - s.x, p.z - s.z) <= s.r) return s;
    return null;
  }

  context() {
    if (!this.service()) return null;
    return { label: t('clothesOpen'), prompt: t('clothesShop'), run: () => this.open() };
  }

  /** closet: the wardrobe at home, with what the hero owns. */
  open(closet = false) {
    const g = this.game;
    this.closet = closet;
    const s = closet ? null : this.service();
    // Turn to face the street, so the fitting view sees the hero from the front.
    if (s?.face) g.player.ch.heading = Math.atan2(s.face[0], s.face[1]);
    this.fitT = 0;
    g.hud.setPrompt('');
    g.openPanel('clothes');
  }

  /** While the boutique is open: the camera looks at the hero like a fitting mirror. */
  updateFitting(dt) {
    const g = this.game;
    const ch = g.player.ch;
    this.fitT = (this.fitT || 0) + dt;
    ch.anim.update(dt, { ...ch.animState, mode: 'locomotion', speed: 0, aim: 0, atk: null, recoil: 0, reload: -1 });
    ch.sync(dt);
    const cam = g.engine.camera;
    const a = ch.heading + Math.sin(this.fitT * 0.35) * 0.55;
    const wide = cam.aspect > 1.1;
    const d = wide ? 3.1 : 4.3;
    cam.position.set(ch.x + Math.sin(a) * d, ch.y + 1.35, ch.z + Math.cos(a) * d);
    // Keep the hero clear of the panel (which sits on the right in both languages): on the left
    // of wide screens, at the top of tall ones. (rx, rz) is the camera's right.
    const rx = Math.cos(a);
    const rz = -Math.sin(a);
    const side = wide ? 0.85 : 0;
    cam.lookAt(ch.x + rx * side, ch.y + (wide ? 0.98 : 0.45), ch.z + rz * side);
  }

  shopHTML() {
    const g = this.game;
    const tabs = SLOTS.map((s) => `<button class="seg ${s === this.tab ? 'on' : ''}" data-act="clothestab" data-id="${s}">${t('slot_' + s)}</button>`).join('');
    const rows = CLOTHES.filter((c) => c.slot === this.tab && (!this.closet || this.owned.has(c.id)))
      .map((c) => {
        const own = this.owned.has(c.id);
        const worn = this.worn[c.slot] === c.id;
        let btn;
        if (worn) btn = `<span class="wowned">${ICONS.check}${t('wearing')}</span>`;
        else if (own) btn = `<button class="mbtn small" data-act="clotheswear" data-id="${c.id}">${t('wear')}</button>`;
        else btn = `<button class="mbtn small primary" data-act="clothesbuy" data-id="${c.id}" ${g.money < c.price ? 'disabled' : ''}>${t('buy')} ${formatMoney(c.price)}</button>`;
        const sw = c.color ? `<i class="csw" style="--c:${c.color}"></i>` : `<i class="csw none"></i>`;
        return `<div class="wrow crow ${worn ? 'own' : ''}">${sw}<div class="wtext"><b>${t('c_' + c.id)}</b>${own && !worn ? `<small>${t('owned')}</small>` : ''}</div>${btn}</div>`;
      })
      .join('');
    return `
      <div class="screen screen-clothes">
        <div class="panel shop-panel clothes-panel">
          <div class="shop-head">
            <div class="panel-title">${t(this.closet ? 'hmCloset' : 'clothesShop')}</div>
            <div class="shop-money">${formatMoney(g.money)}</div>
            <button class="mbtn small shop-x" data-act="clothesclose" aria-label="${t('close')}">${ICONS.close}</button>
          </div>
          <div class="segs ctabs">${tabs}</div>
          <div class="wlist clist">${rows}</div>
        </div>
      </div>`;
  }

  onMenuAct(act, el) {
    const g = this.game;
    const id = el?.dataset?.id;
    if (act === 'clothestab' && id) {
      this.tab = id;
      g.menus.rerender();
    } else if (act === 'clothesbuy' && id) {
      const c = BY_ID.get(id);
      if (!c || this.owned.has(id) || !g.spend(c.price)) return;
      this.owned.add(id);
      this.worn[c.slot] = id;
      this.apply();
      g.audio?.play('buy');
      g.hud.toast(t('boughtClothes', { c: t('c_' + id) }), 'good', 1600);
      g.save.saveNow('reward');
      g.menus.rerender();
    } else if (act === 'clotheswear' && id) {
      const c = BY_ID.get(id);
      if (!c || !this.owned.has(id)) return;
      this.worn[c.slot] = id;
      this.apply();
      g.audio?.play('ui');
      g.save.saveNow('reward');
      g.menus.rerender();
    } else if (act === 'clothesclose') {
      g.resume();
    }
  }

  // ------------------------------------------------------------------ system hooks
  serialize() {
    return { wardrobe: { owned: [...this.owned], worn: { ...this.worn }, v: 2 } };
  }

  load(data) {
    const w = data?.wardrobe;
    this.reset();
    if (w) {
      for (const id of w.owned || []) if (BY_ID.has(id)) this.owned.add(id);
      const untouched = !w.v && w.worn && SLOTS.every((slot) => w.worn[slot] === FIRST[slot]);
      for (const slot of SLOTS) {
        const id = w.worn?.[slot];
        if (!untouched && id && this.owned.has(id) && BY_ID.get(id).slot === slot) this.worn[slot] = id;
      }
    }
    this.apply();
  }
}
