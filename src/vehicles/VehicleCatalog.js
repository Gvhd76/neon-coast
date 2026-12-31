// Identity of every vehicle model: engine sound, colours. Their names are in config/names.js. The handling numbers and the
// street value live in config/tuning.js (CARS) and are merged in at the bottom.
import { CARS } from '../config/tuning.js';
import { CARS as NAMES } from '../config/names.js';

export const VEHICLES = {
  kohan: {
    kind: 'classic',
    engine: { idle: 750, redline: 5200, cyl: 4, tone: 0.92, gears: 4, bright: 0.85, rough: 1.7, vol: 1.05 },
    colors: ['#2a62a0', '#e9dfc4', '#7fb0c9', '#d9822b', '#f1efe6', '#4f7a4f', '#8f2a22'],
  },
  arya: {
    kind: 'sedan',
    engine: { idle: 850, redline: 6000, cyl: 4, tone: 1.05, gears: 5, bright: 0.95, rough: 0.8, vol: 0.95 },
    colors: ['#f1f1ee', '#c3c6ca', '#2a2c30', '#8a1d1f', '#ded6c2', '#5d6670'],
  },
  pars: {
    kind: 'sedan',
    engine: { idle: 820, redline: 6100, cyl: 4, tone: 1.03, gears: 5, bright: 1, rough: 0.75, vol: 0.95 },
    colors: ['#f1f1ee', '#f1f1ee', '#c3c6ca', '#202226', '#d9d0ba', '#4d5a6b'],
  },
  rakhsh: {
    kind: 'sedan',
    engine: { idle: 800, redline: 6200, cyl: 4, tone: 1.0, gears: 5, bright: 1.1, rough: 0.7, vol: 0.95 },
    colors: ['#f2f2f2', '#b9bcc1', '#17181b', '#1f3355', '#cbbd9e', '#6e1a1c'],
  },
  dena: {
    kind: 'sedan',
    engine: { idle: 780, redline: 6300, cyl: 4, tone: 1.02, gears: 5, bright: 1.15, rough: 0.55, vol: 0.95 },
    colors: ['#f2f2f0', '#f2f2f0', '#8c8c86', '#1a1b1e', '#5a5f66', '#5c1a1f'],
  },
  vanet: {
    kind: 'pickup',
    engine: { idle: 700, redline: 4800, cyl: 4, tone: 0.8, gears: 5, bright: 0.7, rough: 1.8, vol: 1.1 },
    colors: ['#2e6db3', '#3a7cc4', '#2a5f9f', '#eeeeea'],
  },
  sable: {
    kind: 'coupe',
    engine: { idle: 850, redline: 7200, cyl: 4, tone: 1.1, gears: 6 },
    colors: ['#4a5058', '#c9ccd1', '#1b1d22', '#7a1f24', '#26466e', '#e8e8ea'],
  },
  vortex: {
    kind: 'sports',
    engine: { idle: 950, redline: 8200, cyl: 6, tone: 1.15, gears: 6 },
    colors: ['#c1121f', '#c9ccd1', '#22252b', '#f4f4f4', '#ffcc00', '#1f3a6e'],
  },
  brawler: {
    kind: 'muscle',
    engine: { idle: 750, redline: 6200, cyl: 8, tone: 0.75, gears: 4 },
    colors: ['#8f1a1f', '#1d3557', '#1f3d2b', '#c1121f', '#111111', '#d9a521'],
  },
  tidal: {
    kind: 'suv',
    engine: { idle: 700, redline: 5600, cyl: 6, tone: 0.85, gears: 5 },
    colors: ['#3d6f86', '#f1efe6', '#b89b6a', '#6c757d', '#8f2529', '#33452f'],
  },
  pico: {
    kind: 'compact',
    engine: { idle: 900, redline: 7000, cyl: 4, tone: 1.35, gears: 5 },
    colors: ['#e8b92f', '#d9d6cc', '#b5382c', '#3b6ea5', '#6f8f3a', '#8a6a48'],
  },
  nasim: {
    kind: 'hatch',
    engine: { idle: 900, redline: 6000, cyl: 4, tone: 1.3, gears: 5, bright: 1.15, rough: 1.1, vol: 0.9 },
    colors: ['#efefec', '#b8bcc0', '#a3191c', '#1e3354', '#d8ccb0', '#2d4a3a'],
  },
  c131: {
    kind: 'sedan',
    engine: { idle: 900, redline: 6000, cyl: 4, tone: 1.26, gears: 5, bright: 1.1, rough: 1, vol: 0.9 },
    colors: ['#f1f1ee', '#c3c6ca', '#f1f1ee', '#22252b', '#8f2529', '#4d5a6b'],
  },
  c206: {
    kind: 'hatch',
    engine: { idle: 850, redline: 6400, cyl: 4, tone: 1.14, gears: 5, bright: 1.1, rough: 0.7, vol: 0.92 },
    colors: ['#f2f2f0', '#b51d22', '#c6c9cd', '#1d1f23', '#1f4f8f', '#6d747c'],
  },
  c207: {
    kind: 'hatch',
    engine: { idle: 850, redline: 6700, cyl: 4, tone: 1.08, gears: 5, bright: 1.2, rough: 0.6, vol: 0.94 },
    colors: ['#f4f4f2', '#1b1c20', '#a81a20', '#8b9097', '#d8dade', '#23466f'],
  },
  hauler: {
    kind: 'pickup',
    engine: { idle: 650, redline: 5200, cyl: 8, tone: 0.7, gears: 4 },
    colors: ['#f2f2f0', '#b9bcc1', '#5d6670', '#8f2529', '#22252b', '#d8ccb0'],
  },
  cab: {
    kind: 'taxi',
    engine: { idle: 800, redline: 6000, cyl: 4, tone: 1.0, gears: 5 },
    colors: ['#e8761c'],
  },
  taxi: {
    kind: 'taxi',
    engine: { idle: 800, redline: 6200, cyl: 4, tone: 0.9, gears: 5, bright: 0.8, rough: 1.3, vol: 1 },
    colors: ['#ffc814'],
  },
  interceptor: {
    kind: 'police',
    engine: { idle: 800, redline: 6400, cyl: 8, tone: 0.85, gears: 5 },
    colors: ['#f2f4f5'],
    police: true,
  },
  parcel: {
    kind: 'van',
    engine: { idle: 650, redline: 5000, cyl: 6, tone: 0.8, gears: 4 },
    colors: ['#f4f4f2', '#e05a1a'],
  },
  peyk: {
    kind: 'motorcycle',
    bike: true,
    engine: { idle: 1300, redline: 8500, cyl: 1, tone: 1, gears: 5, bright: 1.05, rough: 1.4, vol: 0.9 },
    colors: ['#a3191c', '#17181b', '#1e3a78', '#2d5a3a'],
  },
  parvaneh: {
    kind: 'scooter',
    bike: true,
    engine: { idle: 1700, redline: 7800, cyl: 1, tone: 1.35, gears: 1, bright: 0.75, rough: 0.6, vol: 0.7 },
    colors: ['#8fc7c4', '#f1efe6', '#d1495b', '#efc94c', '#3d5a80'],
  },
  sahra: {
    kind: 'cross',
    bike: true,
    engine: { idle: 1600, redline: 9800, cyl: 1, tone: 0.82, gears: 5, bright: 1.5, rough: 1.9, vol: 1.1 },
    colors: ['#f26a1b', '#2a6fdb', '#3aa655', '#d62828'],
  },
  gasht: {
    kind: 'police',
    bike: true,
    police: true,
    engine: { idle: 1200, redline: 9500, cyl: 2, tone: 1.1, gears: 6, bright: 1.1, rough: 1, vol: 0.95 },
    colors: ['#f2f4f5'],
  },
  tondbad: {
    kind: 'sportbike',
    bike: true,
    engine: { idle: 1500, redline: 13500, cyl: 4, tone: 1, gears: 6, bright: 1.7, rough: 0.8, vol: 0.95 },
    colors: ['#c1121f', '#1565c0', '#16171a', '#e8e8ea', '#f2b705'],
  },
};

export const BIKES = Object.keys(VEHICLES).filter((id) => VEHICLES[id].bike && !VEHICLES[id].police);

for (const id of Object.keys(VEHICLES)) Object.assign(VEHICLES[id], CARS[id], { name: NAMES[id] });

/** Weighted pool for ambient traffic. */
export const TRAFFIC_POOL = [
  ['c131', 4.5],
  ['nasim', 4],
  ['c206', 4.5],
  ['arya', 3],
  ['pars', 3.5],
  ['rakhsh', 2.5],
  ['dena', 2.5],
  ['c207', 2.5],
  ['kohan', 2.5],
  ['vanet', 2.5],
  ['taxi', 2.5],
  ['pico', 1],
  ['cab', 1.5],
  ['tidal', 2],
  ['hauler', 1.5],
  ['brawler', 0.8],
  ['parcel', 1.5],
  ['vortex', 0.8],
  ['sable', 1.2],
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
