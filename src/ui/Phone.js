import { GIG_KINDS, GIG_RIDES, customer } from '../missions/orders.js';
import { symbolSVG } from './Symbols.js';
import { ICONS } from './icons.js';
import { GIGS } from '../config/tuning.js';
import { APPS, PLACES, SHOPS } from '../config/names.js';
import { VEHICLES } from '../vehicles/VehicleCatalog.js';
import { addStrings, formatMoney, getLanguage, num, t } from '../core/i18n.js';

addStrings('en', {
  phone: 'Phone',
  app_vanet: 'Pickup',
  app_taxi: 'Taxi',
  app_courier: 'Courier',
  app_pack: 'Backpack',
  app_map: 'Map',
  app_missions: 'Missions',
  gigIntro_taxi: 'Passengers, one after another. Drive smoothly and on time for the tip.',
  gigIntro_vanet: 'Loads to move, one after another. What breaks is not paid for.',
  gigIntro_courier: 'Hot food, one order after another. Deliver it before it cools.',
  gigTake: 'Accept',
  gigRenew: 'Other orders',
  gigStop: 'Stop working',
  gigSwap: 'Another order',
  gigGo: 'Back to work',
  gigNow: 'This order',
  gigToday: 'This shift',
  gigRating: 'Rating',
  gigDoneN: 'Orders done',
  gigEarned: 'Earned',
  gigStreak: 'Good ones in a row: +{n}%',
  gigUpTo: 'up to {a}',
  gigCrates: '{n} crates',
  gigMetres: '{n} m',
  mood_rush: 'In a hurry',
  mood_care: 'Drive gently',
  gigOwn: 'You are in one of your own: +{n}%',
  gigLent: 'A {ride} will be waiting for you near by',
  gigIn: 'With the {ride} you are in',
  gigBusy: 'Finish your mission first',
  gigWanted: 'Not while the police are after you',
  gigLater: 'Not just now',
  gigOther: 'You are at work as: {app}',
  goodDay: 'What shall we do?',
});
addStrings('fa', {
  phone: 'موبایل',
  gigIntro_taxi: 'مسافر پشت مسافر، بدون تمام شدن. نرم و به‌موقع برون تا انعام بگیری.',
  gigIntro_vanet: 'بار پشت بار، بدون تمام شدن. هر جعبه‌ای که بشکند پولش کم می‌شود.',
  gigIntro_courier: 'سفارش پشت سفارش، بدون تمام شدن. غذا را داغ برسان.',
  gigTake: 'قبول',
  gigRenew: 'سفارش‌های دیگر',
  gigStop: 'پایان کار',
  gigSwap: 'یک سفارش دیگر',
  gigGo: 'ادامه‌ی کار',
  gigNow: 'سفارش الان',
  gigToday: 'امروز',
  gigRating: 'امتیاز',
  gigDoneN: 'سفارش انجام‌شده',
  gigEarned: 'درآمد',
  gigStreak: '{n}٪ بیشتر، برای سفارش‌های خوب پشت سر هم',
  gigUpTo: 'تا {a}',
  gigCrates: '{n} جعبه',
  gigMetres: '{n} متر',
  mood_rush: 'عجله دارد',
  mood_care: 'نرم برون',
  gigOwn: 'با ماشین خودت: {n}٪ بیشتر',
  gigLent: '{ride} همین نزدیکی منتظرت می‌ماند',
  gigIn: 'با همین {ride} که سوارشی',
  gigBusy: 'اول مأموریتت را تمام کن',
  gigWanted: 'تا پلیس دنبالت است نمی‌شود',
  gigLater: 'الان نمی‌شود',
  gigOther: 'الان سر کار دیگری هستی: {app}',
  goodDay: 'چه کار کنیم؟',
});
for (const id in APPS) addStrings('fa', { [`app_${id}`]: APPS[id] });

const COLORS = { vanet: ['#3f7cf0', '#1d3f9c'], taxi: ['#ffc21a', '#d98a00'], courier: ['#ff7a45', '#c2331c'], pack: ['#7d8a55', '#474f2e'], map: ['#33c08a', '#14715a'], missions: ['#b06bff', '#5b2fb0'] };
const ART = { pack: ICONS.pack, map: ICONS.map, missions: ICONS.flag };

/** The sea at dusk with the mountains behind it: the picture on the phone. */
const WALLPAPER = `<svg class="ph-wall" viewBox="0 0 640 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="phSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1446"/><stop offset=".55" stop-color="#8c2f6d"/><stop offset="1" stop-color="#ff9a5a"/></linearGradient><linearGradient id="phSea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c2566a"/><stop offset="1" stop-color="#1d1a4d"/></linearGradient></defs><path fill="url(#phSky)" d="M0 0h640v220H0z"/><circle cx="452" cy="176" r="34" fill="#ffe2a0"/><path fill="#3b1f5c" d="M0 208l70-62 44 30 66-78 58 66 40-26 72 62 60-34 78 42 72-30 80 30v30H0z"/><path fill="#24133f" d="M0 214l120-34 110 28 130-22 140 26 140-20v38H0z"/><path fill="url(#phSea)" d="M0 214h640v106H0z"/><g stroke="#ffd9a0" stroke-width="2" opacity=".5"><path d="M418 226h68M404 238h96M430 250h46M414 264h74"/></g></svg>`;

const spot = (p) => PLACES[p.place] || SHOPS[p.place];

/** The mobile phone: the way to endless work, and a short cut to the other panels. */
export class Phone {
  constructor(game) {
    this.game = game;
    this.app = null; // 'taxi', 'vanet', 'courier' or the home screen
  }

  open() {
    // (At work, it opens on the work.)
    this.app = this.game.gigs.active?.gig || null;
    this.game.openPanel('phone');
  }

  html() {
    const g = this.game;
    const h = Math.floor(g.world.hours) % 24;
    const m = Math.floor((g.world.hours % 1) * 60);
    const clock = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    return `
      <div class="screen screen-mission screen-phone">
        <div class="phone" role="dialog" aria-label="${t('phone')}">
          <i class="ph-cam"></i>
          <div dir="${getLanguage() === 'fa' ? 'rtl' : 'ltr'}" class="ph-screen ${this.app ? 'in-app' : ''}">
            ${this.app ? '' : WALLPAPER}
            <div class="ph-bar"><b dir="ltr">${clock}</b><span>${formatMoney(g.money)}</span><svg viewBox="0 0 46 16" aria-hidden="true"><path d="M1 13h3v2H1zM6 10h3v5H6zM11 7h3v8h-3zM16 3h3v12h-3z" fill="currentColor"/><rect x="25" y="3" width="17" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M27 5h11v6H27zM43.5 6v4h1.5V6z" fill="currentColor"/></svg></div>
            ${this.app ? this.workHTML(this.app) : this.homeHTML(clock)}
          </div>
          <button class="ph-close" data-act="phoneclose" aria-label="${t('close')}">${ICONS.close}</button>
        </div>
      </div>`;
  }

  homeHTML(clock) {
    const at = this.game.gigs.active?.gig;
    const apps = Object.keys(APPS).map((id) => `<button class="ph-app" data-act="phoneapp" data-id="${id}" style="--a:${COLORS[id][0]};--b:${COLORS[id][1]}"><i>${ART[id] || symbolSVG(id, 'ready')}</i><span>${t(`app_${id}`)}</span>${at === id ? '<em></em>' : ''}</button>`).join('');
    return `<div class="ph-home"><div class="ph-clock"><b dir="ltr">${clock}</b><span>${t('goodDay')}</span></div><div class="ph-apps">${apps}</div></div>`;
  }

  /** One of the three work apps. */
  workHTML(kind) {
    const { gigs } = this.game;
    const m = gigs.active;
    const s = gigs.stats[kind];
    const rating = gigs.rating(kind);
    const bonus = Math.round(Math.min(GIGS.streakMax, s.streak) * GIGS.streak * 100);
    const side = `
      <div class="ph-side">
        <div class="ph-rate"><b>${rating === null ? '–' : num(rating.toFixed(1))}</b>${ICONS.star}<span>${t('gigRating')}</span></div>
        <div class="ph-num"><b>${num(s.done)}</b><span>${t('gigDoneN')}</span></div>
        <div class="ph-num"><b>${formatMoney(s.earned)}</b><span>${t('gigEarned')}</span></div>
        ${bonus ? `<div class="ph-tag">${t('gigStreak', { n: num(bonus) })}</div>` : ''}
      </div>`;
    return `
      <div class="ph-work" style="--a:${COLORS[kind][0]};--b:${COLORS[kind][1]}">
        <header><button class="ph-back" data-act="phonehome" aria-label="${t('back')}">${getLanguage() === 'fa' ? ICONS.right : ICONS.left}</button><i>${symbolSVG(kind, 'ready')}</i><b>${t(`app_${kind}`)}</b><span>${t(`gigIntro_${kind}`)}</span></header>
        <div class="ph-body">${side}<div class="ph-main">${m?.gig === kind ? this.shiftHTML(m) : this.offersHTML(kind)}</div></div>
      </div>`;
  }

  orderHTML(o, button = '') {
    const tags = [t('gigMetres', { n: num(Math.round(o.way / 10) * 10) })];
    if (o.crates) tags.push(t('gigCrates', { n: num(o.crates) }));
    if (o.dish) tags.push(getLanguage() === 'fa' ? o.dish : t('heat'));
    const mood = o.mood ? `<em class="${o.mood}">${t(`mood_${o.mood}`)}</em>` : '';
    return `<div class="ph-order"><div class="ph-way"><b>${spot(o.from)}</b><i></i><b>${spot(o.to)}</b></div><div class="ph-info"><span>${getLanguage() === 'fa' ? customer(o.who) + ' · ' : ''}${tags.join(' · ')}</span>${mood}</div><div class="ph-pay">${t('gigUpTo', { a: formatMoney(o.pay) })}</div>${button}</div>`;
  }

  offersHTML(kind) {
    const g = this.game;
    const { gigs } = g;
    if (!gigs.offers[kind]) gigs.renew(kind);
    const busy = gigs.active;
    const why = busy ? t('gigOther', { app: t(`app_${busy.gig}`) }) : gigs.obstacle() && t(gigs.obstacle());
    const v = g.player.driving;
    const fits = v && GIG_RIDES[kind].includes(v.model) && !v.wrecked;
    const ride = fits ? (v.ownedCar ? t('gigOwn', { n: num(Math.round(GIGS.own * 100)) }) : t('gigIn', { ride: v.spec.name })) : t('gigLent', { ride: VEHICLES[GIG_RIDES[kind][0]].name });
    return `${gigs.offers[kind].map((o, i) => this.orderHTML(o, `<button class="mbtn small primary" data-act="phonetake" data-id="${i}" ${why ? 'disabled' : ''}>${t('gigTake')}</button>`)).join('')}
      <div class="ph-foot"><p class="${why ? 'bad' : ''}">${why || ride}</p><button class="mbtn small" data-act="phonerenew">${t('gigRenew')}</button></div>`;
  }

  shiftHTML(m) {
    return `<h4>${t('gigNow')}</h4>${this.orderHTML(m.order)}
      <h4>${t('gigToday')}</h4><p class="ph-today"><b>${num(m.done)}</b> ${t('gigDoneN')} · <b>${formatMoney(m.earned)}</b></p>
      <div class="ph-foot"><button class="mbtn small primary" data-act="phoneclose">${t('gigGo')}</button><button class="mbtn small" data-act="phoneswap" ${m.canSwap ? '' : 'disabled'}>${t('gigSwap')}</button><button class="mbtn small danger" data-act="phonestop">${t('gigStop')}</button></div>`;
  }

  onMenuAct(act, el) {
    const g = this.game;
    const { gigs } = g;
    const id = el?.dataset?.id;
    if (act === 'phoneclose') return g.resume();
    if (act === 'phonehome') this.app = null;
    else if (act === 'phoneapp') {
      if (id === 'map' || id === 'pack') {
        g.resume();
        return id === 'map' ? g.openMap() : g.pack.open();
      }
      if (id === 'missions') return g.menus.show('missions', true);
      if (GIG_KINDS.includes(id)) this.app = id;
    } else if (act === 'phonerenew') gigs.renew(this.app);
    else if (act === 'phonetake') {
      const order = gigs.offers[this.app]?.[Number(id)];
      if (!order || gigs.active || gigs.obstacle()) return;
      g.resume();
      gigs.start(this.app, order);
      return;
    } else if (act === 'phoneswap') {
      gigs.active?.swap(gigs.order(this.app, [gigs.active.order.who]));
    } else if (act === 'phonestop') {
      g.resume();
      return gigs.active?.fail('missionAbort');
    }
    g.menus.rerender();
  }
}
