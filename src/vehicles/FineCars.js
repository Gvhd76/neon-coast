import * as THREE from 'three';
import { FINE } from '../config/tuning.js';
import { unpackSkin } from './FineData.js';
import { BIKE_FILES, loadFineBike, loadFineCar, packed } from './CarAssets.js';
import { paintSkin, roomIn } from './VehicleModels.js';
import { BIKE_DEFS, paintBike } from './BikeModels.js';

// The finely modelled bodies of the cars the camera is close to. They are built by a worker when a
// car first comes near; until one is there (or where workers are not allowed) the car keeps its
// plain body. The ones not looked at for longest are thrown away again.

const SKINS = new Map(); // model -> { skin, colors: Map(colour -> { set, users }), used }
const asked = new Set();
let worker = null;
let dead = false;
let clock = 0;

function start() {
  if (worker || dead) return worker;
  try {
    // (Everything in one file: the worker's code travels in the page.)
    const src = document.getElementById('nc-fine')?.textContent;
    worker = new Worker(src ? URL.createObjectURL(new Blob([src], { type: 'text/javascript' })) : 'fine.js');
    worker.onmessage = (e) => take(e.data);
    worker.onerror = () => {
      dead = true;
      worker?.terminate();
      worker = null;
    };
  } catch {
    dead = true;
  }
  return worker;
}

function take(msg) {
  if (msg.error) return; // (stays asked for: once is enough)
  keep(msg.model, unpackSkin(msg));
}

function keep(model, skin) {
  asked.delete(model);
  SKINS.set(model, { skin, colors: new Map(), used: ++clock });
  drop();
}

/** Throws away what nobody has looked at for longest. */
function drop() {
  if (SKINS.size <= FINE.keep) return;
  const idle = [...SKINS].filter(([, s]) => ![...s.colors.values()].some((c) => c.users > 0)).sort((a, b) => a[1].used - b[1].used);
  for (const [model, s] of idle.slice(0, SKINS.size - FINE.keep)) {
    for (const c of s.colors.values()) free(c.set);
    for (const g of Object.values(s.skin)) g?.dispose?.();
    SKINS.delete(model);
  }
}

const free = (set) => [set.body, set.bodyOpen, set.door, set.bike && set.fork].forEach((g) => g && g.dispose());

/** Have the body of this model built, if it is not there yet. */
export function wantFine(model) {
  if (SKINS.has(model) || asked.has(model)) return;
  if (packed(model)) {
    asked.add(model);
    (BIKE_FILES[model] ? loadFineBike(model) : loadFineCar(model, roomIn(model))).then((skin) => keep(model, skin), () => setTimeout(() => asked.delete(model), 20000));
    return;
  }
  if (BIKE_DEFS[model] || !start()) return; // (a motorcycle without its file keeps its plain body)
  asked.add(model);
  worker.postMessage({ model });
}

/** The fine body of a model in a colour, or null while there is none. Give it back with `leaveFine`. */
export function takeFine(model, color) {
  const s = SKINS.get(model);
  if (!s) return wantFine(model), null;
  s.used = ++clock;
  let c = s.colors.get(color);
  if (!c) {
    for (const [k, o] of s.colors) {
      if (s.colors.size < FINE.colors) break;
      if (o.users > 0) continue;
      free(o.set);
      s.colors.delete(k);
    }
    s.colors.set(color, (c = { set: (s.skin.bike ? paintBike : paintSkin)(s.skin, new THREE.Color(color)), users: 0 }));
  }
  c.users++;
  return c.set;
}

export function leaveFine(model, color) {
  const c = SKINS.get(model)?.colors.get(color);
  if (c) c.users--;
}

/** For the tests: put a body there that was built elsewhere. */
export const putFine = (msg) => take(msg);
export const fineState = () => ({ ready: [...SKINS.keys()], asked: [...asked], dead });
