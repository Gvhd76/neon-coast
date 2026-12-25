import { SERVICES, POI } from '../world/CityLayout.js';
import { PLACES, SHOPS } from '../config/names.js';
import { FOOD, PRICES } from '../config/tuning.js';
import { SYMBOLS } from './Symbols.js';
import { addStrings, formatMoney, t } from '../core/i18n.js';

// The places with a symbol on the map: name, one line about them and what they cost.

addStrings('en', {
  p_garage: 'Repairs and repaints your car; the police lose track of it',
  p_gas: 'Fills up your car',
  p_police: 'Keep your distance when you are wanted',
  p_hospital: 'Restores your health completely',
  p_home: 'Save the game, rest and let a few hours pass',
  p_clothes: 'Clothes, hats and glasses',
  p_food: 'Food to eat here, or to put in the backpack',
  p_arms: 'Weapons and ammunition',
  p_dealer: 'Buy, paint and upgrade cars and motorcycles',
  catMission: 'Missions',
  catShop: 'Shops',
  catService: 'Services',
  catOther: 'Others',
  legend: 'Legend',
  navigate: 'Navigate',
  distance: 'Distance',
  state: 'State',
  cost: 'Price',
  costFrom: 'from {a}',
  costUpTo: 'up to {a}',
  free: 'Free',
  metre: 'm',
  st_ready: 'Ready',
  st_active: 'In progress',
  st_done: 'Completed',
  st_locked: 'Locked',
  level: 'Level',
  lgYou: 'You',
  lgWaypoint: 'Destination',
  lgPolice: 'Police',
  lgEvent: 'Trouble in town',
  lgRide: 'Mission vehicle',
  lgCash: 'Hidden cash',
});
addStrings('fa', {
  p_garage: 'ماشینت را تعمیر و رنگ می‌کند و پلیس ردت را گم می‌کند',
  p_gas: 'باک ماشین را پر می‌کند',
  p_police: 'وقتی تحت تعقیبی از اینجا دور بمان',
  p_hospital: 'سلامتی‌ات را کامل برمی‌گرداند',
  p_home: 'بازی را ذخیره کن، استراحت کن و چند ساعت جلو برو',
  p_clothes: 'لباس، کلاه و عینک',
  p_food: 'خوراکی بخر؛ همین‌جا بخور یا بگذار توی کوله‌ات',
  p_arms: 'سلاح و مهمات',
  p_dealer: 'خرید، رنگ و تقویت ماشین و موتور',
  catMission: 'مأموریت',
  catShop: 'مغازه',
  catService: 'خدمات',
  catOther: 'بقیه',
  legend: 'راهنمای نمادها',
  navigate: 'مسیریابی',
  distance: 'فاصله',
  state: 'وضعیت',
  cost: 'هزینه',
  costFrom: 'از {a}',
  costUpTo: 'تا {a}',
  free: 'رایگان',
  metre: 'متر',
  st_ready: 'آماده',
  st_active: 'در حال انجام',
  st_done: 'تمام‌شده',
  st_locked: 'قفل',
  level: 'مرحله',
  lgYou: 'شما',
  lgWaypoint: 'مقصد',
  lgPolice: 'پلیس',
  lgEvent: 'درگیری در شهر',
  lgRide: 'وسیلهٔ مأموریت',
  lgCash: 'پول مخفی',
});

const NAMES = {
  garage: PLACES.garage,
  gas: PLACES.gas,
  police: PLACES.police,
  hospital: PLACES.hospital,
  home: PLACES.home,
  clothes: SHOPS.threads,
  food: SHOPS.mart,
  arms: SHOPS.arms,
  dealer: SHOPS.motors,
};

/** What a visit costs, in words ('' where it makes no sense to say). */
const cost = {
  garage: () => t('costFrom', { a: formatMoney(PRICES.repairBase) }),
  gas: () => t('costUpTo', { a: formatMoney(PRICES.fuelFull) }),
  hospital: () => formatMoney(PRICES.hospital),
  food: () => t('costFrom', { a: formatMoney(Math.min(...Object.values(FOOD).map((f) => f.price))) }),
  home: () => t('free'),
};

const place = (id, x, z) => ({ id, symbol: id, cat: SYMBOLS[id].kind, x, z, name: NAMES[id] });

/** [{ id, symbol, cat, x, z, name }] */
export const MAP_PLACES = [...SERVICES.map((s) => place(s.id, s.x, s.z)), place('police', POI.police.x, POI.police.z)];

export const placeAbout = (id) => t(`p_${id}`);
export const placeCost = (id) => cost[id]?.() || '';
