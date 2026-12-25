import { GIGS } from '../config/tuning.js';
import { PEOPLE, PLACES } from '../config/names.js';
import { THANKS, fare, load, unload } from './data/levels.js';
import courier from './data/courier.js';
import { routeLength } from './stops.js';

// The orders of the phone: endless work as a taxi driver, with the pickup or as a courier. Here is
// only what an order is and what it is worth (nothing of the game itself, so that it can be tested);
// GigMission.js plays them, ui/Phone.js shows them.

export const GIG_KINDS = ['vanet', 'taxi', 'courier'];

/** What the work can be done with; the first is what is lent to whoever has none. */
export const GIG_RIDES = { taxi: ['cab', 'taxi'], vanet: ['vanet'], courier: ['peyk', 'parvaneh', 'sahra', 'tondbad'] };

/** Kerbs all over the city where somebody can wait: [x, z, place (config/names.js)]. */
export const POINTS = [
  [-8, -20, 'plaza'], [-16, -154, 'downtown'], [154, -116, 'police'], [97, 128, 'hospital'], [-107, -60, 'gas'],
  [-107, 52, 'hotels'], [-72, -154, 'hotels'], [-107, -144, 'hotels'], [-90, -110, 'hotels'], [-72, 26, 'hotels'],
  [60, -284, 'north'], [98, -312, 'north'], [-16, -266, 'north'], [148, -342, 'north'], [-85, -342, 'north'],
  [120, -196, 'industry'], [180, -202, 'industry'],
  [202, -116, 'yards'], [202, -4, 'yards'], [180, -24, 'yards'], [196, 30, 'yards'], [202, 116, 'yards'],
  [68, 166, 'dockside'], [180, 166, 'dockside'], [-107, 172, 'dockside'],
  [43, 278, 'south'], [154, 220, 'south'], [-30, 304, 'south'], [98, 248, 'south'], [88, 284, 'south'], [-46, 220, 'south'],
  [397, -112, 'square'], [236, -154, 'square'], [361, 80, 'square'], [506, -116, 'square'],
  [418, 136, 'tehran'], [494, 248, 'tehran'], [436, 98, 'tehran'], [460, -278, 'tehran'], [344, 304, 'tehran'],
];

/**
 * The passengers. `calm` ones say nothing special; the others have something on their mind:
 * `rush` they are in a hurry, `care` they feel every bump, `night` only after dark. What they say is
 * from the jobs of the story, so that everything has been recorded.
 */
export const RIDERS = [
  { who: 'karimi', bye: 'همین‌جا خوبه. دستت درد نکنه.' },
  { who: 'nima', bye: 'دمت گرم، به موقع رسیدم!' },
  { who: 'sabouri', bye: 'پیر شی. خدا نگهدارت.' },
  { who: 'davoud', bye: 'رسیدیم؟ دمت گرم!', mood: 'rush' },
  { who: 'sharifi', bye: 'خدا عوضت بده.', mood: 'rush' },
  { who: 'hotelier', bye: 'به موقع رسیدیم. ممنونم.', mood: 'rush' },
  { who: 'mahin', hello: 'مادر، من سرگیجه دارم. یواش برو.', bye: 'الهی خیر ببینی. اصلا تکون نخوردم.', mood: 'care' },
  { who: 'sabouri', hello: 'کمرم رو تازه عمل کردم، بابا جان. آروم.', bye: 'نه ترمزی، نه تکونی. آفرین بابا.', mood: 'care' },
  { who: 'karimi', hello: 'یه کیک رو پامه. تولد دخترمه!', bye: 'کیک سالمه! دستت درد نکنه.', mood: 'care' },
  { who: 'nima', hello: 'دیشب تا صبح بازی کردم؛ حالم خوش نیست.', bye: 'زنده موندم! دمت گرم.', mood: 'care' },
  { who: 'haddad', hello: 'دیروقته. زن و بچه منتظرن.', bye: 'پیر شی. شب بخیر.', mood: 'rush', night: true },
  { who: 'sharifi', hello: 'تنها این موقع شب می‌ترسم. ممنون که وایستادی.', bye: 'رسیدم خونه. خدا رو شکر.', night: true },
];
/** What a mood changes: the time they give, how much they feel, what they pay. */
export const MOODS = { rush: { haste: 0.88, tender: 1, pay: 1.15 }, care: { haste: 1.25, tender: 1.6, pay: 1.15 } };

const EATERS = ['karimi', 'nima', 'haddad', 'kaveh', 'sabouri', 'davoud', 'sharifi', 'hotelier', 'mahin'];
export const DISHES = ['آش', 'قرمه‌سبزی', 'کباب', 'جوجه', 'عدسی', 'چلوکباب', 'سوپ', 'فسنجان', 'کوفته', 'حلیم', 'ساندویچ', 'پیتزا', 'دیزی'];
/** Where the food comes from: the kebab house more often than not. */
export const KITCHENS = [[-6, 40, 'mart'], [-6, 40, 'mart'], [196, 30, 'yards'], [361, 80, 'square'], [98, -312, 'north'], [98, 248, 'south'], [436, 98, 'tehran']];
const LOADERS = ['jalal', 'haddad', 'ghorban'];
const BUYERS = ['yousef', 'sharifi', 'hotelier', 'haddad', 'kaveh'];

const at = ([x, z, place]) => ({ x, z, place });
const same = (a, b) => a.x === b.x && a.z === b.z;

/** What an order pays when it is done perfectly. */
export const fullPay = (kind, metres, extra = 1) => Math.round(((GIGS[kind].base + GIGS[kind].perMeter * metres) * extra) / 5) * 5;

/** ...and what of it is paid out: quality 0..1, how many good ones there were in a row, own car. */
export function payOf(order, quality, streak = 0, own = false) {
  const more = 1 + GIGS.streak * Math.min(GIGS.streakMax, streak) + (own ? GIGS.own : 0);
  return Math.round(order.pay * (1 - GIGS.tip + GIGS.tip * quality) * more);
}

/** One to five stars. */
export const ratingOf = (quality) => Math.max(1, Math.min(5, Math.round(quality * 5 + 0.1)));

/**
 * A new order near [x, z]. `not`: whoever is already waiting on another offer, or came last.
 * → { kind, who, from, to, way (metres), pay, ...what is special about it }
 */
export function makeOrder(kind, { rng, roads, x, z, night = false, not = [] }) {
  const G = GIGS[kind];
  const pool = (kind === 'courier' ? KITCHENS : POINTS).map(at);
  // Somewhere near, but not always the nearest.
  const near = pool.map((p) => [Math.hypot(p.x - x, p.z - z) + rng.range(0, kind === 'courier' ? 260 : 140), p]).filter(([d]) => d > 45).sort((a, b) => a[0] - b[0]);
  const from = near[0][1];
  // Not too far, not too near: the first that suits, else the one that comes closest to it.
  let to = null;
  let way = 0;
  let miss = Infinity;
  for (let n = 0; n < 14 && miss > 0; n++) {
    const p = at(rng.pick(POINTS));
    if (same(p, from) || p.place === from.place) continue;
    const d = routeLength(roads, from.x, from.z, p.x, p.z);
    const off = Math.max(0, G.way[0] - d, d - G.way[1]);
    if (off < miss) [to, way, miss] = [p, Math.round(d), off];
  }
  const other = (list, get = (k) => k) => rng.pick(list.some((k) => !not.includes(get(k))) ? list.filter((k) => !not.includes(get(k))) : list);
  const order = { kind, from, to, way };
  if (kind === 'taxi') {
    const r = other(RIDERS.filter((k) => !k.night || night), (k) => k.who);
    Object.assign(order, { who: r.who, hello: r.hello, bye: r.bye, mood: r.mood });
  } else if (kind === 'vanet') {
    order.who = other(BUYERS);
    order.crates = rng.int(...G.crates);
    order.loader = rng.pick(LOADERS.filter((k) => k !== order.who));
  } else {
    order.who = other(EATERS);
    order.dish = rng.pick(DISHES);
    order.bye = THANKS[order.who];
  }
  // (More crates are more work.)
  order.pay = fullPay(kind, way, order.mood ? MOODS[order.mood].pay : order.crates ? 0.7 + order.crates * 0.05 : 1);
  return order;
}

/** The stages (steps.js) an order is played as; `calm`: no clock on the way to the start of it. */
export function stagesOf(order) {
  const { kind, who, from, to, way } = order;
  const [a, b] = [[from.x, from.z, from.place], [to.x, to.z, to.place]];
  if (kind === 'taxi') {
    const { haste = 1, tender = 1 } = MOODS[order.mood] || {};
    const [on, off] = fare(who, a, b, order.hello, order.bye, { haste, tender });
    // (What they say at the end depends on how it went: GigMission.)
    return [{ ...on, calm: true, say: order.hello ? on.say : undefined }, { ...off, say: undefined }];
  }
  if (kind === 'vanet') return [{ ...load(order.loader, a, order.crates), calm: true }, unload(who, b)];
  return [
    { do: 'drive', at: [from.x, from.z], hold: 1.2, calm: true, goal: { fa: `${order.dish} را از {place} بگیر`, en: 'Collect the food at {place}' }, ...(from.place === 'mart' ? { shop: 'mart' } : { place: from.place }) },
    { do: 'visit', goal: courier.stages[1].goal, stops: [{ at: [to.x, to.z], place: to.place, dish: order.dish, short: order.dish, keep: Math.round((way / 11 + 12) * GIGS.courier.warm), who, say: order.bye }] },
  ];
}

export const customer = (who) => PEOPLE[who];
export const placeOf = (p, shops) => PLACES[p.place] || shops[p.place];
