// Identity of every vehicle model: names, engine sound, colours. The handling numbers and the
// street value live in config/tuning.js (CARS) and are merged in at the bottom.
import { CARS } from '../config/tuning.js';

export const VEHICLES = {
  kohan: {
    name: 'Kohan 1350',
    nameFa: 'کهن ۱۳۵۰',
    kind: 'classic',
    engine: { idle: 750, redline: 5200, cyl: 4, tone: 0.92, gears: 4, bright: 0.85, rough: 1.7, vol: 1.05 },
    colors: ['#e9dfc4', '#d9822b', '#7fb0c9', '#f1efe6', '#4f7a4f', '#8f2a22'],
  },
  arya: {
    name: 'Aryana',
    nameFa: 'آریانا',
    kind: 'sedan',
    engine: { idle: 850, redline: 6000, cyl: 4, tone: 1.05, gears: 5, bright: 0.95, rough: 0.8, vol: 0.95 },
    colors: ['#f1f1ee', '#c3c6ca', '#2a2c30', '#8a1d1f', '#ded6c2', '#5d6670'],
  },
  rakhsh: {
    name: 'Rakhsh',
    nameFa: 'رخش',
    kind: 'sedan',
    engine: { idle: 800, redline: 6200, cyl: 4, tone: 1.0, gears: 5, bright: 1.1, rough: 0.7, vol: 0.95 },
    colors: ['#f2f2f2', '#b9bcc1', '#17181b', '#1f3355', '#cbbd9e', '#6e1a1c'],
  },
  vanet: {
    name: 'Barbar Pickup',
    nameFa: 'وانت باربر',
    kind: 'pickup',
    engine: { idle: 700, redline: 4800, cyl: 4, tone: 0.8, gears: 5, bright: 0.7, rough: 1.8, vol: 1.1 },
    colors: ['#2e6db3', '#3a7cc4', '#2a5f9f', '#eeeeea'],
  },
  sable: {
    name: 'Sable Coupe',
    kind: 'coupe',
    engine: { idle: 850, redline: 7200, cyl: 4, tone: 1.1, gears: 6 },
    colors: ['#4a5058', '#c9ccd1', '#1b1d22', '#7a1f24', '#26466e', '#e8e8ea'],
  },
  vortex: {
    name: 'Vortex GT',
    kind: 'sports',
    engine: { idle: 950, redline: 8200, cyl: 6, tone: 1.15, gears: 6 },
    colors: ['#ff2d55', '#ffcc00', '#1ec8ff', '#f4f4f4', '#7a2cff', '#ff7a00'],
  },
  brawler: {
    name: 'Brawler V8',
    kind: 'muscle',
    engine: { idle: 750, redline: 6200, cyl: 8, tone: 0.75, gears: 4 },
    colors: ['#c1121f', '#1d3557', '#fb8500', '#2a9d8f', '#111111', '#e9c46a'],
  },
  tidal: {
    name: 'Tidal SUV',
    kind: 'suv',
    engine: { idle: 700, redline: 5600, cyl: 6, tone: 0.85, gears: 5 },
    colors: ['#264653', '#f1faee', '#6c757d', '#9b2226', '#283618', '#023e8a'],
  },
  pico: {
    name: 'Pico',
    kind: 'compact',
    engine: { idle: 900, redline: 7000, cyl: 4, tone: 1.35, gears: 5 },
    colors: ['#8ac926', '#ffca3a', '#ff595e', '#1982c4', '#f15bb5', '#e0e1dd'],
  },
  nasim: {
    name: 'Pooneh',
    nameFa: 'پونه',
    kind: 'hatch',
    engine: { idle: 900, redline: 6000, cyl: 4, tone: 1.3, gears: 5, bright: 1.15, rough: 1.1, vol: 0.9 },
    colors: ['#efefec', '#b8bcc0', '#a3191c', '#1e3354', '#d8ccb0', '#2d4a3a'],
  },
  hauler: {
    name: 'Hauler',
    kind: 'pickup',
    engine: { idle: 650, redline: 5200, cyl: 8, tone: 0.7, gears: 4 },
    colors: ['#6b705c', '#bc4749', '#f2e8cf', '#386641', '#3d405b', '#ddb892'],
  },
  cab: {
    name: 'Coast Cab',
    kind: 'taxi',
    engine: { idle: 800, redline: 6000, cyl: 4, tone: 1.0, gears: 5 },
    colors: ['#ffd60a'],
  },
  taxi: {
    name: 'Savari Taxi',
    nameFa: 'تاکسی سواری',
    kind: 'taxi',
    engine: { idle: 800, redline: 6200, cyl: 4, tone: 0.9, gears: 5, bright: 0.8, rough: 1.3, vol: 1 },
    colors: ['#ffc814'],
  },
  interceptor: {
    name: 'Interceptor',
    kind: 'police',
    engine: { idle: 800, redline: 6400, cyl: 8, tone: 0.85, gears: 5 },
    colors: ['#15181d'],
    police: true,
  },
  parcel: {
    name: 'Parcel Van',
    kind: 'van',
    engine: { idle: 650, redline: 5000, cyl: 6, tone: 0.8, gears: 4 },
    colors: ['#f4f4f2', '#e05a1a'],
  },
  peyk: {
    name: 'Peyk 125',
    nameFa: 'پیک ۱۲۵',
    kind: 'motorcycle',
    bike: true,
    engine: { idle: 1300, redline: 8500, cyl: 1, tone: 1, gears: 5, bright: 1.05, rough: 1.4, vol: 0.9 },
    colors: ['#a3191c', '#17181b', '#1e3a78', '#2d5a3a'],
  },
  parvaneh: {
    name: 'Parvaneh',
    nameFa: 'پروانه',
    kind: 'scooter',
    bike: true,
    engine: { idle: 1700, redline: 7800, cyl: 1, tone: 1.35, gears: 1, bright: 0.75, rough: 0.6, vol: 0.7 },
    colors: ['#8fc7c4', '#f1efe6', '#d1495b', '#efc94c', '#3d5a80'],
  },
  sahra: {
    name: 'Sahra 250',
    nameFa: 'صحرا ۲۵۰',
    kind: 'cross',
    bike: true,
    engine: { idle: 1600, redline: 9800, cyl: 1, tone: 0.82, gears: 5, bright: 1.5, rough: 1.9, vol: 1.1 },
    colors: ['#f26a1b', '#2a6fdb', '#3aa655', '#d62828'],
  },
  gasht: {
    name: 'Police Motorcycle',
    nameFa: 'موتور پلیس',
    kind: 'police',
    bike: true,
    police: true,
    engine: { idle: 1200, redline: 9500, cyl: 2, tone: 1.1, gears: 6, bright: 1.1, rough: 1, vol: 0.95 },
    colors: ['#f2f4f5'],
  },
  tondbad: {
    name: 'Tondbad 600',
    nameFa: 'تندباد ۶۰۰',
    kind: 'sportbike',
    bike: true,
    engine: { idle: 1500, redline: 13500, cyl: 4, tone: 1, gears: 6, bright: 1.7, rough: 0.8, vol: 0.95 },
    colors: ['#c1121f', '#1565c0', '#16171a', '#e8e8ea', '#f2b705'],
  },
};

export const BIKES = Object.keys(VEHICLES).filter((id) => VEHICLES[id].bike && !VEHICLES[id].police);

for (const id of Object.keys(VEHICLES)) Object.assign(VEHICLES[id], CARS[id]);

/** Weighted pool for ambient traffic. */
export const TRAFFIC_POOL = [
  ['kohan', 3.5],
  ['pico', 3],
  ['cab', 1.5],
  ['tidal', 3],
  ['hauler', 2],
  ['brawler', 1.5],
  ['parcel', 1.5],
  ['vortex', 1],
  ['sable', 2],
  ['arya', 4],
  ['rakhsh', 3],
  ['vanet', 2.5],
  ['nasim', 4],
  ['taxi', 2.5],
  ['peyk', 3.6],
  ['parvaneh', 1.4],
  ['sahra', 0.7],
  ['tondbad', 0.8],
];

export function pickTrafficModel(r = Math.random) {
  const total = TRAFFIC_POOL.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [id, w] of TRAFFIC_POOL) {
    x -= w;
    if (x <= 0) return id;
  }
  return 'pico';
}
