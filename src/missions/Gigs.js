import { GIG_KINDS, makeOrder, payOf, ratingOf } from './orders.js';
import { isNight } from './StoryMission.js';
import { GIGS } from '../config/tuning.js';
import { RNG } from '../core/math.js';
import { addStrings, formatMoney, num, t } from '../core/i18n.js';

addStrings('en', {
  gigPaid: 'Order done',
  gigLate: 'No tip this time',
  gigOver: 'End of the shift',
  gigSum: '{n} orders · {a}',
  gigNone: 'No order finished',
  gigCancelled: 'The order is gone',
});
addStrings('fa', {
  gigPaid: 'سفارش انجام شد',
  gigLate: 'این بار از انعام خبری نبود',
  gigOver: 'پایان کار',
  gigSum: '{n} سفارش · {a}',
  gigNone: 'هیچ سفارشی تمام نشد',
  gigCancelled: 'سفارش از دست رفت',
});

export const starText = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

const blank = () => ({ done: 0, earned: 0, stars: 0, rated: 0, streak: 0 });

/** The books of the work from the phone: offers, orders done, money and stars. Saved. */
export class Gigs {
  constructor(game) {
    this.game = game;
    this.rng = new RNG((Math.random() * 1e9) | 0);
    this.reset();
  }

  reset() {
    this.stats = Object.fromEntries(GIG_KINDS.map((k) => [k, blank()]));
    this.offers = {};
  }

  /** The work going on, if any. */
  get active() {
    const m = this.game.missions.active;
    return m?.gig ? m : null;
  }

  order(kind, not = []) {
    const g = this.game;
    return makeOrder(kind, { rng: this.rng, roads: g.world.roads, x: g.player.x, z: g.player.z, night: isNight(g.world.hours), not });
  }

  /** What the phone offers just now. */
  renew(kind) {
    const list = (this.offers[kind] = []);
    while (list.length < GIGS.offers) list.push(this.order(kind, list.map((o) => o.who)));
  }

  /** The average of all stars, or null before the first. */
  rating(kind) {
    const s = this.stats[kind];
    return s.rated ? s.stars / s.rated : null;
  }

  /** Why no work can begin now (a key of i18n), or null. */
  obstacle() {
    const g = this.game;
    if (g.missions.busy) return 'gigBusy';
    if (g.police.stars > 0) return 'gigWanted';
    return g.player.state === 'foot' || g.player.state === 'drive' ? null : 'gigLater';
  }

  start(kind, order) {
    if (this.active || this.obstacle()) return false;
    this.game.missions.startGig(kind, order);
    this.offers[kind] = null;
    return true;
  }

  // ------------------------------------------------------------------ told by GigMission
  rate(kind, stars) {
    const s = this.stats[kind];
    s.stars += stars;
    s.rated++;
    s.streak = stars >= GIGS.good ? s.streak + 1 : 0;
  }

  done(m, order, quality) {
    const g = this.game;
    const s = this.stats[order.kind];
    const pay = payOf(order, quality, s.streak, !!m.ride.ownedCar);
    const stars = ratingOf(quality);
    this.rate(order.kind, stars);
    s.done++;
    s.earned += pay;
    g.addMoney(pay, 'mission');
    g.hud.bigMessage(t('gigPaid'), `${starText(stars)} · +${formatMoney(pay)}`, 'passed', 2.2);
    g.audio?.play('cash');
    g.fx?.burst('cash', m.ride.x, m.ride.y + 1.5, m.ride.z, 14);
    g.bus.emit('gig-done', { kind: order.kind, pay, stars });
    g.save.saveNow('gig');
    return { pay, next: this.order(order.kind, [order.who]) };
  }

  /** The order went wrong; the next one all the same. */
  lost(m, reason) {
    const g = this.game;
    this.rate(m.gig, 1);
    g.hud.bigMessage(t('gigCancelled'), t(reason), 'failed', 2.4);
    g.audio?.play('mission-fail');
    return this.order(m.gig, [m.order.who]);
  }

  /** Home time: by choice, or because the vehicle or the driver could not go on. */
  ended(m, reason) {
    const g = this.game;
    const fallen = reason === 'failWasted' || reason === 'failBusted';
    const sum = m.done ? t('gigSum', { n: num(m.done), a: formatMoney(m.earned) }) : t('gigNone');
    if (!fallen) g.hud.bigMessage(t('gigOver'), reason === 'missionAbort' ? sum : `${t(reason)} · ${sum}`, m.done ? 'passed' : 'mission', 3);
    g.missions.end();
    g.save.saveNow('gig');
  }

  // ------------------------------------------------------------------ system hooks
  serialize() {
    return { gigs: structuredClone(this.stats) };
  }

  load(data) {
    for (const k of GIG_KINDS) {
      const s = data?.gigs?.[k];
      if (!s) continue;
      for (const f in this.stats[k]) if (Number.isFinite(s[f]) && s[f] >= 0) this.stats[k][f] = s[f];
    }
  }
}
