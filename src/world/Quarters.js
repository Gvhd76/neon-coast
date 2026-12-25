// What each neighbourhood of Tehran looks like: how its houses are laid out (used by TownPlan.js)
// and what they are made of (used by Houses.js). Pure data. A neighbourhood belongs to one family;
// to give one a face of its own, put it in OWN.

/**
 * Layout: w = width of a house, d = depths to try, lane = houses between two alleys, floors.
 *   inner = [w, d, gap] of those in the middle of a big block (null: gardens instead).
 * Look: walls and ground = tiles of the facade atlas to pick from (more often listed = more often used), tints,
 *   shops = chance of shops on [main street, small street], roof: flat | hip, balcony = chance,
 *   gate = what stands across the alleys, lot = colour of the ground, trees along the small streets.
 */
export const FAMILIES = {
  /** شمال شهر: سنگ سفید و نمای رومی، دیوار باغ، چنار */
  north: {
    w: [15, 22], d: [17, 14, 11, 8.5], lane: [1, 3], floors: [4, 7], inner: [15, 13, 8],
    walls: ['STONE', 'STONE', 'ROMAN', 'ROMAN', 'WOOD'], ground: ['LOBBY', 'PILOT'], shops: [0.6, 0.18],
    tints: ['#ffffff', '#fbf4e6', '#f3ead6', '#efe9e0', '#f7efe2'], roof: 'flat', garden: true, balcony: 0.25, gate: 'garden',
    lot: '#a9b08c', trees: ['chenar', 'chenar', 'cypress'],
  },
  /** روستاهای دامنهٔ کوه: خانه‌های کوتاه گچی و شیروانی رنگی */
  village: {
    w: [9, 13], d: [10, 8.5, 7], lane: [2, 5], floors: [1, 3], inner: [10, 8, 5],
    walls: ['PLASTER', 'PLASTER', 'OLDBRICK', 'STONE'], ground: ['LOBBY', 'PILOT'], shops: [0.75, 0.4],
    tints: ['#f7ecd6', '#f1dfc0', '#ffffff', '#e8d6b8', '#f3e3d0'], roof: 'hip', balcony: 0.35, gate: 'garden',
    lot: '#a8a382', trees: ['chenar', 'tree', 'tree'],
  },
  /** غرب و شمال غرب: آپارتمان‌های نوساز با پارکینگ در همکف */
  modern: {
    w: [13, 18], d: [15, 12.5, 10, 8], lane: [3, 6], floors: [4, 6], inner: [14, 12, 6.5],
    walls: ['STONE', 'WOOD', 'RES', 'STONE', 'APART'], ground: ['PILOT', 'PILOT', 'LOBBY'], shops: [0.85, 0.4],
    tints: ['#ffffff', '#f4efe6', '#e9ecee', '#f2e4cc', '#e2ddd2'], roof: 'flat', balcony: 0.3, gate: 'steel',
    lot: '#c9c4b8', trees: ['tree', 'tree', 'cypress'],
  },
  /** برج‌های اداری و تجاری */
  business: {
    w: [15, 22], d: [18, 15, 12, 9], lane: [3, 5], floors: [6, 16], inner: [16, 16, 6.5], towers: 'office',
    walls: ['RIB', 'STONE', 'CEMENT', 'WOOD', 'OFFICE'], ground: ['LOBBY', 'PILOT'], shops: [0.9, 0.5],
    tints: ['#ffffff', '#e8eaec', '#f0e8da', '#dfe4e6'], roof: 'flat', balcony: 0.1, gate: 'steel',
    lot: '#cfccc4', trees: ['chenar', 'tree', 'tree'],
  },
  /** برج‌های مسکونی میان فضای سبز */
  towers: {
    w: [17, 23], d: [18, 15, 12], lane: [1, 1], gap: 11, floors: [10, 18], inner: [17, 15, 13], towers: 'homes',
    walls: ['RES'], ground: ['LOBBY'], shops: [0.3, 0.12],
    tints: ['#ffffff', '#f3ebdc', '#dfe6ea', '#ecd9c0'], roof: 'flat', balcony: 0, gate: null,
    lot: '#7f9f62', trees: ['tree', 'cypress', 'tree'],
  },
  /** مرکز شهر: آجر قدیمی و سیمان، مغازه پشت مغازه */
  centre: {
    w: [10, 16], d: [14, 12, 9.5, 7.5], lane: [5, 9], floors: [3, 6], inner: [13, 11, 6],
    walls: ['CEMENT', 'OLDBRICK', 'CEMENT', 'OLDBRICK', 'RIB', 'APART'], ground: ['LOBBY', 'PILOT', 'SHOP2'], shops: [0.98, 0.8],
    tints: ['#efe6d4', '#e2dccf', '#f3e3c6', '#d8d6d0', '#ead2ae'], roof: 'flat', balcony: 0.25, gate: 'arch',
    lot: '#c4bbab', trees: ['chenar', 'tree', 'chenar'],
  },
  /** جنوب شهر: آجر ساده، یک تا سه طبقه، کولر و بند رخت */
  south: {
    w: [7.5, 11], d: [11, 9, 7.5], lane: [4, 8], floors: [1, 3], inner: [10, 9, 4.5],
    walls: ['SOUTH', 'SOUTH', 'OLDBRICK', 'BRICK', 'SOUTH'], ground: ['PILOT', 'SHOP2', 'LOBBY'], shops: [0.9, 0.5],
    tints: ['#f2dfbf', '#e8cfa6', '#f6e8d0', '#dcc09a', '#ead8c2'], roof: 'flat', balcony: 0.15, gate: 'arch',
    lot: '#bfb193', trees: ['tree', 'tree', null],
  },
  /** شرق شهر: آپارتمان‌های آجری و سنگی کوچک */
  east: {
    w: [10, 14], d: [13, 11, 9, 7.5], lane: [4, 7], floors: [3, 5], inner: [12, 10, 5.5],
    walls: ['BRICK', 'APART', 'STONE', 'OLDBRICK', 'APART'], ground: ['PILOT', 'LOBBY', 'PILOT'], shops: [0.9, 0.5],
    tints: ['#f3ead8', '#e6c79a', '#efdcbc', '#dcb88a', '#ffffff'], roof: 'flat', balcony: 0.55, gate: 'steel',
    lot: '#c8bda8', trees: ['tree', 'tree', 'cypress'],
  },
  /** بازار: دکان‌های طاق‌دار */
  bazaar: {
    w: [8, 12], d: [11, 9, 7.5], lane: [5, 8], floors: [1, 3], inner: null,
    walls: ['OLDBRICK', 'OLDBRICK', 'CEMENT'], ground: ['BAZAAR', 'BAZAAR', 'SHOP2'], shops: [1, 1],
    tints: ['#f3dcb4', '#e8cda2', '#f0e2c8'], roof: 'flat', balcony: 0, gate: 'arch',
    lot: '#cfc4b2', trees: [null, 'tree'],
  },
  /** کارگاه و کارخانه */
  industry: {
    w: [20, 32], d: [24, 18, 13], lane: [1, 2], floors: [2, 2], inner: [24, 14, 6.5], shed: true,
    walls: ['WAREHOUSE'], ground: ['ROLLUP'], shops: [0, 0], tints: ['#d9d4cc', '#cfd8dc', '#e3d5c2', '#c9d6c4'],
    roof: 'flat', balcony: 0, gate: null, lot: '#a9a59b', trees: [null],
  },
};

const MEMBERS = {
  north: ['velenjak', 'tajrish', 'elahieh', 'niavaran', 'farmanieh', 'aghdasieh', 'gheytarieh', 'gholhak', 'pasdaran'],
  village: ['darband', 'farahzad', 'evin', 'kan', 'hesarak', 'vardavard', 'lavizan', 'sorkheh'],
  modern: ['saadatabad', 'poonak', 'jannat', 'shahran', 'marzdaran', 'sadeghieh', 'gisha', 'golha', 'tehransar', 'shamsabad', 'hakimieh', 'milad'],
  business: ['vanak', 'jordan', 'mirdamad', 'arjantin', 'abbasabad', 'haftetir'],
  towers: ['shahrakgharb', 'olympic', 'daryacheh', 'ekbatan', 'chitgar'],
  centre: ['yusefabad', 'amirabad', 'enghelab', 'valiasr', 'behjat', 'darvazeh', 'navvab', 'moniriyeh', 'baharestan', 'sattarkhan', 'tarasht', 'square', 'seyedkhandan'],
  south: ['yaftabad', 'azari', 'jey', 'sirous', 'rahahan', 'shush', 'doolab', 'khorasan', 'afsarieh', 'mosallas', 'khavaran', 'javadieh', 'naziabad', 'khani', 'yaghchi', 'aliabad', 'dolatabad', 'shahrrey', 'nematabad'],
  east: ['majidieh', 'nezamabad', 'resalat', 'narmak', 'hafthoz', 'tehranno', 'tehranpars', 'piroozi', 'niroohavayi'],
  bazaar: ['bazaar', 'molavi', 'lalehzar'],
  industry: ['shahrak', 'shadabad'],
};
const FAMILY_OF = Object.fromEntries(Object.entries(MEMBERS).flatMap(([f, list]) => list.map((q) => [q, f])));

/** Shops found in some neighbourhoods more than elsewhere: signs that come first in line there. */
const TRADES = {
  enghelab: ['fa_ketab', 'books', 'fa_ketab', 'cafe'],
  bazaar: ['fa_farsh', 'fa_tala', 'fa_pushak', 'fa_ajil', 'fa_farsh', 'fa_tala'],
  molavi: ['fa_ajil', 'mive1', 'fa_abzar', 'fa_pushak'],
  lalehzar: ['fa_cherag', 'fa_cherag', 'fa_cinema', 'cinema', 'fa_hotel'],
  baharestan: ['fa_saz', 'fa_saz', 'fa_ketab'],
  yaftabad: ['fa_mobl', 'fa_mobl', 'fa_mobl', 'fa_farsh'],
  shush: ['fa_bolur', 'fa_bolur', 'fa_abzar'],
  moniriyeh: ['fa_varzesh', 'fa_varzesh', 'gym'],
  darband: ['fa_chai', 'bar', 'fa_kabab', 'fa_lavashak', 'fa_lavashak', 'fa_resto'],
  farahzad: ['fa_chai', 'fa_kabab', 'fa_lavashak', 'fa_resto'],
  tajrish: ['fa_lavashak', 'mive2', 'fa_ajil', 'fa_kabab', 'fa_tala', 'fa_bastani'],
  navvab: ['fa_tamir', 'fa_yadak'],
  javadieh: ['fa_yadak', 'fa_tamir', 'tamir2'],
  amirabad: ['fa_mobile', 'books', 'pizza'],
  valiasr: ['fa_mobile', 'fa_piraye', 'fa_cinema', 'fa_bastani'],
  jordan: ['cafe', 'fa_piraye', 'fa_tala', 'fa_eynak'],
  mirdamad: ['fa_mobile', 'fa_mobile', 'cafe'],
  elahieh: ['cafe', 'fa_shirini', 'fa_piraye'],
  shahrrey: ['fa_kabab', 'fa_kabab', 'fa_ajil', 'fa_shirini'],
};

/** What differs from the family in one neighbourhood. */
const OWN = {
  // دو ردیف ساختمان بلند و یک‌دست کنار بزرگراه
  navvab: { floors: [7, 9], walls: ['RES', 'CEMENT'], ground: ['SHOP2'], tints: ['#f0d9b8', '#ead2ae'], lane: [6, 9] },
  yusefabad: { floors: [4, 6], walls: ['STONE', 'CEMENT', 'OLDBRICK'] },
  lalehzar: { floors: [2, 4], ground: ['SHOP2', 'BAZAAR'], walls: ['OLDBRICK', 'CEMENT', 'OLDBRICK'] },
  tajrish: { shops: [1, 0.8], floors: [3, 6] },
  velenjak: { floors: [5, 9] },
  aghdasieh: { floors: [5, 10] },
  pasdaran: { floors: [5, 9], shops: [0.8, 0.3] },
  gholhak: { floors: [3, 5], walls: ['OLDBRICK', 'STONE', 'ROMAN'] },
  vardavard: { floors: [1, 2] },
  shahrakgharb: { floors: [6, 16] },
  saadatabad: { floors: [5, 9], walls: ['WOOD', 'STONE', 'WOOD', 'RES'] },
  hakimieh: { floors: [3, 5] },
  tehransar: { floors: [3, 5], tints: ['#f4efe6', '#ead9bd', '#f2e4cc'] },
  golha: { floors: [2, 3], roof: 'hip', walls: ['STONE', 'BRICK'], gate: 'garden' },
  afsarieh: { floors: [2, 4] },
  mosallas: { floors: [2, 4] },
  rahahan: { floors: [2, 4], shops: [1, 0.7] },
};

const cache = new Map();
/** Everything about the houses of a neighbourhood: a family with what is special to the place. */
export function styleOf(quarter, zone = 'city') {
  const key = `${quarter}|${zone}`;
  if (!cache.has(key)) {
    const family = zone === 'industry' ? 'industry' : FAMILY_OF[quarter] || 'east';
    const S = { family, ...FAMILIES[family], ...OWN[quarter] };
    cache.set(key, { ...S, trades: TRADES[quarter] || null });
  }
  return cache.get(key);
}
