import * as THREE from 'three';
import { col } from '../world/MeshBuilder.js';
import { fitSeat, seatExtent, seatPose, SIT_HIP_Y } from '../entities/SeatPose.js';
import { SURF, buildFurniture, buildRoom, doorCard, openBody, openWindow, planCabin, TRIMS, useGeo } from './Cabin.js';
import { bead, classicParts, lever, line, pod, roundLamp } from './Classic.js';
import { mouths, shapedHead, shapedTail } from './Faces.js';
import { fineParts } from './FineParts.js';
import { LENS_SURF, carDetails, headLamp, loadBed, postLamps, tailLamp } from './CarDetails.js';

// Procedural car bodies. The lower body is lofted along the car: rounded cross-sections (tucked sills,
// tumblehome shoulders, crowned hood) with plan-view rounded ends, real wheel-arch cut-outs and
// smooth normals. The greenhouse is a second loft whose faces are glass, pillars, seals or roof.
// Lamps, grilles, plates, seams and stripes are projected onto the curved surface as decals.
// Shapes are built once per model with a paint placeholder, then recoloured per paint job.

const GLASS = '#1a2836';
/** See-through cabin glass (its own transparent mesh on near bodies). */
const CLEAR = '#1b2937';
const TRIM = '#18191c';
const CHROME = '#c9ced4';
const UNDER = '#101114';
const PLASTIC = '#2b2d31';
const DARK = '#0b0c0e';
const WHITE = '#f4f4f4';

/** Paint placeholder (factor of the paint colour); resolved when a paint job is applied. */
const PAINT = { p: 1 };
const paintF = (f) => ({ p: f });
/** Whether a model carries a set of extras (a name, or a list of names). */
const hasEx = (D, name) => (Array.isArray(D.extras) ? D.extras.includes(name) : D.extras === name);

const DEFS = {
  // Long, low family saloon of the 1370s (90s): flat bonnet, wide thin headlamps joined by a black
  // grille, a full-width tail panel and black rubbing strips.
  arya: {
    L: 4.41, W: 1.7, wheelR: 0.31, wheelW: 0.2, axles: [1.3, -1.37], track: 0.72,
    top: [[-2.2, 0.83], [-2.1, 0.92], [-1.4, 0.94], [0.95, 0.9], [1.6, 0.85], [2.1, 0.77], [2.2, 0.56]],
    sill: 0.22, archGap: 0.05, tumble: 0.09, tuck: 0.06, crown: 0.02, flare: 0.012, noseTuck: 0.04, tailTuck: 0.03, square: 4.5, cornerF: 0.24, cornerR: 0.2, lipF: 0.02,
    cabin: [[-1.4, 0.93], [-0.74, 1.38], [0.36, 1.4], [1.0, 0.89]], cabinW: 0.78, cabinTaper: 0.12, cpillar: -1.06, quarter: -0.86,
    door: [-0.28, 0.92, 0.34, 0.89], seat: [0.36, -0.12, -0.05], rearDoor: -1.18,
    head: [[0.56, 0.655, 2.17]], tail: [[0.56, 0.74, -2.19]],
    lamp: { rx: 0.2, ry: 0.052, n: 9 }, tlamp: { rx: 0.2, ry: 0.07, n: 9, bar: true }, tailPanel: [0.79, 0.655, 0.825],
    grille: { w: 0.35, y0: 0.61, y1: 0.7, n: 9, frame: TRIM, slats: 'h', count: 2 }, plateF: null, plateR: 0.54,
    bar: { y: 0.45, h: 0.17, out: 0.055, wrap: 0.42, color: 'paint', strip: true, plate: true }, barR: { y: 0.45, h: 0.17, out: 0.055, wrap: 0.42, color: 'paint', strip: true }, fog: [0.52, 0.3],
    rocker: { rows: 0.1, color: TRIM }, strip: { y: 0.6, h: 0.05, color: '#17181b' },
    exhaust: [[-0.5, 0.05]], wheels: 'steel',
    handle: '#1a1b1e', extras: null,
  },
  // Rounder saloon of the 1380s (2000s): high boot, swept headlamps, small chrome grille,
  // body-coloured bumpers and tall corner tail lamps.
  rakhsh: {
    L: 4.5, W: 1.73, wheelR: 0.32, wheelW: 0.21, axles: [1.32, -1.36], track: 0.735,
    top: [[-2.25, 0.88], [-2.13, 1.0], [-1.45, 1.01], [0.95, 0.92], [1.6, 0.875], [2.17, 0.78], [2.25, 0.6]],
    sill: 0.23, archGap: 0.05, tumble: 0.11, tuck: 0.08, crown: 0.035, flare: 0.03, noseTuck: 0.06, tailTuck: 0.06, square: 3.6, cornerF: 0.34, cornerR: 0.3, lipF: 0.02,
    cabin: [[-1.45, 0.99], [-0.76, 1.44], [0.3, 1.46], [1.02, 0.9]], cabinW: 0.79, cabinTaper: 0.16, cpillar: -1.08, quarter: -0.9,
    door: [-0.3, 0.95, 0.36, 0.92], seat: [0.34, -0.05, -0.08], rearDoor: -1.2,
    head: [[0.57, 0.71, 2.2]], tail: [[0.65, 0.79, -2.23]],
    lamp: { rx: 0.23, ry: 0.1, n: 4.5, soft: 0.035, shape: [[0.335, 0.65], [0.38, 0.745], [0.55, 0.785], [0.72, 0.81], [0.812, 0.795], [0.795, 0.71], [0.69, 0.66], [0.5, 0.63]], tone: '#5b646e', bulbs: [[0.465, 0.69, 0.04], [0.6, 0.715, 0.05]], blink: [[0.725, 0.7], [0.768, 0.715], [0.78, 0.775], [0.75, 0.79], [0.715, 0.765]] },
    tlamp: { rx: 0.17, ry: 0.13, n: 4.5, soft: 0.035, shape: [[0.47, 0.885], [0.745, 0.905], [0.782, 0.8], [0.772, 0.66], [0.61, 0.65], [0.5, 0.75]], zones: [[[[0.51, 0.825], [0.757, 0.833], [0.765, 0.785], [0.52, 0.775]], 'clear'], [[[0.61, 0.725], [0.762, 0.735], [0.755, 0.68], [0.625, 0.67]], 'amber']], at: [0.66, 0.865] },
    grille: null, badgeF: 0.69, mouths: [
      { shape: [[-0.28, 0.755], [0.28, 0.755], [0.31, 0.72], [0.22, 0.61], [-0.22, 0.61], [-0.31, 0.72]], round: 0.025, bars: 4, bar: '#8d939a', frame: CHROME, edge: 0.012 },
      { shape: [[-0.5, 0.365], [0.5, 0.365], [0.46, 0.265], [-0.46, 0.265]], round: 0.03, bars: 2 },
    ],
    plateF: 0.47, plateR: 0.74, cutF: 0.585, cutX: 0, cutR: 0.6, fog: [0.635, 0.32], guards: [0.36, 0.76, 0.5, 0.036],
    rocker: { rows: 0.1, color: TRIM }, strip: { y: 0.5, h: 0.045, color: '#1c1d20' },
    exhaust: [[-0.5, 0.05]],
    extras: 'samand',
  },
  // The classic saloon of the 1350s (70s): narrow, upright and three-box, with four round lamps in a
  // full-width chrome grille, thin chrome bumpers with overriders and slim upright tail lamps.
  kohan: {
    L: 4.3, W: 1.61, wheelR: 0.3, wheelW: 0.17, axles: [1.26, -1.24], track: 0.67,
    top: [[-2.15, 0.84], [-2.08, 0.91], [-1.3, 0.925], [0.95, 0.9], [1.95, 0.865], [2.1, 0.83], [2.15, 0.62]],
    sill: 0.25, archGap: 0.045, tumble: 0.06, tuck: 0.07, crown: 0.022, flare: 0.012, noseTuck: 0.03, tailTuck: 0.03, square: 5, cornerF: 0.13, cornerR: 0.13, lipF: 0.02, lipR: 0.02,
    cabin: [[-1.3, 0.92], [-0.92, 1.41], [0.26, 1.43], [0.86, 0.9]], cabinW: 0.735, cabinTaper: 0.09, cpillar: -1.04, quarter: -0.84,
    bow: 0.055, arch: 0.012,
    door: [-0.28, 0.84, 0.34, 0.89], seat: [0.33, -0.05, -0.05], rearDoor: -1.12,
    head: [[0.64, 0.7, 2.13], [0.455, 0.7, 2.13]], tail: [[0.7, 0.72, -2.14]],
    lamp: { rx: 0.082, ry: 0.082, n: 2, round: true }, tlamp: { rx: 0.05, ry: 0.13, n: 4 },
    grille: { w: 0.74, y0: 0.605, y1: 0.795, n: 9, frame: CHROME, slats: 'h', count: 5 }, plateF: null, plateR: 0.6,
    bar: { y: 0.46, h: 0.085, out: 0.075, wrap: 0.3, color: CHROME, over: 0.42, plate: true }, barR: { y: 0.46, h: 0.085, out: 0.075, wrap: 0.3, color: CHROME, over: 0.42 },
    rocker: { rows: 0.1, color: CHROME }, strip: { y: 0.63, h: 0.022, color: CHROME },
    exhaust: [[-0.45, 0.04]], wheels: 'steel',
    extras: 'classic',
  },
  // The blue load carrier: a tall, square cab, four square lamps in a black full-width grille,
  // chrome bumper, and a high steel bed with drop sides and a ladder rack.
  vanet: {
    L: 4.75, W: 1.69, wheelR: 0.36, wheelW: 0.21, axles: [1.42, -1.5], track: 0.7,
    top: [[-2.37, 0.98], [-0.45, 0.98], [1.42, 1.0], [2.28, 0.97], [2.37, 0.72]],
    sill: 0.38, tumble: 0.03, tuck: 0.03, crown: 0.015, flare: 0.02, noseTuck: 0.02, tailTuck: 0.01, square: 6, cornerF: 0.14, cornerR: 0.08, archGap: 0.065, bed: -0.45,
    cabin: [[-0.45, 0.96], [-0.42, 1.68], [0.8, 1.68], [1.32, 0.99]], cabinW: 0.8, cabinTaper: 0.06, cpillar: -0.32, rearNarrow: true,
    door: [-0.35, 0.95, 0.5, 0.96], seat: [0.36, 0.13, 0.14],
    box: { kind: 'steel', x: 0.87, y0: 0.82, y1: 1.27, z0: 0.0 },
    head: [[0.66, 0.79, 2.35], [0.47, 0.79, 2.35]], tail: [[0.72, 0.665, -2.37]],
    lamp: { rx: 0.082, ry: 0.07, n: 9, square: true }, tlamp: { rx: 0.07, ry: 0.115, n: 9 },
    grille: { w: 0.77, y0: 0.68, y1: 0.9, n: 9, frame: null, slats: 'h', count: 4 }, plateF: null, plateR: 0.6,
    bar: { y: 0.56, h: 0.13, out: 0.09, wrap: 0.24, color: CHROME, over: 0.4, plate: true }, barR: { y: 0.45, h: 0.12, out: 0.08, wrap: 0.05, color: '#3a3d42' },
    rocker: { rows: 0.1, color: TRIM },
    exhaust: [[-0.6, 0.02]], wheels: 'steel',
    handle: '#1a1b1e', extras: 'vanet',
  },
  // Compact two-door coupe: low roofline, fast C-pillar, short deck, twin exhausts.
  sable: {
    L: 4.45, W: 1.8, wheelR: 0.335, wheelW: 0.25, axles: [1.36, -1.34], track: 0.775,
    top: [[-2.22, 0.68], [-2.02, 0.85], [-1.6, 0.89], [1.0, 0.84], [1.62, 0.79], [2.12, 0.64], [2.22, 0.45]],
    sill: 0.2, archGap: 0.05, tumble: 0.12, tuck: 0.09, crown: 0.035, flare: 0.04, noseTuck: 0.12, tailTuck: 0.07, cornerF: 0.48, cornerR: 0.36, lipF: 0.04,
    cabin: [[-1.62, 0.87], [-0.78, 1.36], [0.18, 1.38], [1.02, 0.83]], cabinW: 0.79, cabinTaper: 0.2, cpillar: -1.26,
    door: [-0.62, 0.86, 0.33, 0.83], seat: [0.36, -0.16, -0.22],
    head: [[0.6, 0.62, 2.14]], tail: [[0.6, 0.75, -2.2]],
    lamp: { rx: 0.21, ry: 0.055, n: 3, slant: 0.09 }, tlamp: { rx: 0.23, ry: 0.058, n: 4 },
    grille: { w: 0.4, y0: 0.42, y1: 0.53, n: 4, frame: CHROME, slats: 'h', count: 2 }, plateF: 0.34, plateR: 0.5, fog: [0.6, 0.35],
    bumper: { f: 0.1, r: 0.12, color: TRIM }, rocker: { rows: 0.1, color: TRIM },
    exhaust: [[-0.55, 0.05], [0.55, 0.05]],
    extras: 'coupe',
  },
  vortex: {
    L: 4.4, W: 1.94, wheelR: 0.34, wheelW: 0.26, axles: [1.38, -1.32], track: 0.82,
    top: [[-2.22, 0.62], [-2.05, 0.8], [-1.3, 0.86], [0.85, 0.82], [1.4, 0.8], [2.05, 0.66], [2.22, 0.48]],
    sill: 0.19, archGap: 0.045, tumble: 0.13, tuck: 0.1, crown: 0.03, flare: 0.045, noseTuck: 0.12, tailTuck: 0.06, cornerF: 0.5, cornerR: 0.38, lipF: 0.05,
    cabin: [[-1.38, 0.82], [-0.6, 1.22], [0.15, 1.245], [0.9, 0.8]], cabinW: 0.8, cabinTaper: 0.22, cpillar: -0.95,
    door: [-0.6, 0.75, 0.34, 0.82], seat: [0.36, -0.23, -0.12],
    head: [[0.62, 0.57, 2.17]], tail: [[0.6, 0.68, -2.21]],
    lamp: { rx: 0.2, ry: 0.048, n: 3, slant: 0.1 }, tlamp: { rx: 0.24, ry: 0.042, n: 4, bar: true },
    grille: { w: 0.56, y0: 0.31, y1: 0.43, n: 3.5, slats: 'h', count: 2 }, plateF: null, plateR: 0.47,
    bumper: { f: 0.1, r: 0.24, color: TRIM }, rocker: { rows: 0.1, color: TRIM },
    exhaust: [[-0.12, 0.05], [-0.24, 0.05], [0.12, 0.05], [0.24, 0.05]],
    extras: 'spoiler',
  },
  brawler: {
    L: 4.85, W: 1.98, wheelR: 0.36, wheelW: 0.3, axles: [1.5, -1.45], track: 0.84,
    top: [[-2.45, 0.82], [-1.55, 0.88], [1.05, 0.88], [2.38, 0.84], [2.45, 0.5]],
    sill: 0.24, archGap: 0.055, tumble: 0.09, tuck: 0.07, crown: 0.04, flare: 0.055, noseTuck: 0.05, tailTuck: 0.05, square: 4, cornerF: 0.34, cornerR: 0.3, lipF: 0.03, lipR: 0.03,
    cabin: [[-1.55, 0.86], [-0.95, 1.32], [0.3, 1.33], [1.0, 0.86]], cabinW: 0.82, cabinTaper: 0.14, cpillar: -0.85,
    door: [-0.75, 0.85, 0.36, 0.86], seat: [0.38, -0.1, -0.3],
    head: [[0.7, 0.68, 2.43], [0.45, 0.68, 2.43]], tail: [[0.62, 0.72, -2.44]],
    lamp: { rx: 0.075, ry: 0.075, n: 2, round: true }, tlamp: { rx: 0.27, ry: 0.055, n: 6 },
    grille: { w: 0.84, y0: 0.57, y1: 0.8, n: 6, frame: CHROME, slats: 'h', count: 3 }, plateF: 0.45, plateR: 0.48,
    bumper: { f: 0.1, r: 0.1, color: CHROME }, rocker: { rows: 0.1, color: TRIM },
    exhaust: [[0.48, 0.06], [-0.48, 0.06]],
    handle: CHROME, extras: 'muscle',
  },
  tidal: {
    L: 4.7, W: 2.0, wheelR: 0.42, wheelW: 0.3, axles: [1.45, -1.45], track: 0.85,
    top: [[-2.38, 1.08], [1.35, 1.08], [2.3, 0.98], [2.38, 0.62]],
    sill: 0.38, tumble: 0.08, tuck: 0.05, crown: 0.03, flare: 0.04, noseTuck: 0.08, tailTuck: 0.04, square: 4, cornerF: 0.4, cornerR: 0.3, archGap: 0.065,
    cabin: [[-2.32, 1.06], [-2.2, 1.78], [0.55, 1.8], [1.35, 1.06]], cabinW: 0.92, cabinTaper: 0.1, cpillar: -2.02, pillars: [-1.12],
    door: [-0.2, 0.92, 0.5, 1.06], seat: [0.4, 0.37, 0.15], rearDoor: -1.12,
    head: [[0.68, 0.86, 2.34]], tail: [[0.78, 0.95, -2.37]],
    lamp: { rx: 0.17, ry: 0.06, n: 4, slant: 0.04 }, tlamp: { rx: 0.07, ry: 0.15, n: 5 },
    grille: { w: 0.48, y0: 0.68, y1: 0.95, n: 5, frame: CHROME, slats: 'v', count: 7 }, plateF: 0.56, plateR: 0.55,
    bumper: { f: 0.4, r: 0.4, color: PLASTIC }, rocker: { rows: 0.24, color: PLASTIC },
    exhaust: [[-0.6, 0.06]],
    extras: 'suv',
  },
  pico: {
    L: 3.75, W: 1.74, wheelR: 0.31, wheelW: 0.22, axles: [1.2, -1.15], track: 0.73,
    top: [[-1.88, 0.86], [1.05, 0.86], [1.82, 0.72], [1.88, 0.46]],
    sill: 0.24, archGap: 0.05, tumble: 0.12, tuck: 0.08, crown: 0.04, flare: 0.03, noseTuck: 0.1, tailTuck: 0.05, cornerF: 0.42, cornerR: 0.24,
    cabin: [[-1.8, 0.84], [-1.42, 1.45], [0.22, 1.5], [1.08, 0.84]], cabinW: 0.76, cabinTaper: 0.15, cpillar: -1.4,
    door: [-0.35, 0.78, 0.36, 0.84], seat: [0.315, 0.03, -0.1],
    head: [[0.58, 0.66, 1.84]], tail: [[0.66, 0.78, -1.87]],
    lamp: { rx: 0.14, ry: 0.075, n: 2.6, slant: 0.05 }, tlamp: { rx: 0.08, ry: 0.12, n: 3 },
    grille: { w: 0.3, y0: 0.5, y1: 0.6, n: 3, slats: 'h', count: 1 }, plateF: 0.42, plateR: 0.52, fog: [0.52, 0.44],
    bumper: { f: 0.1, r: 0.1, color: TRIM }, rocker: { rows: 0.1, color: TRIM },
    exhaust: [[-0.45, 0.05]],
    extras: null,
  },
  // Small, tall economy hatchback: short bonnet, upright tailgate, big square lamps, thick black
  // bumpers and 13-inch wheels.
  nasim: {
    L: 3.56, W: 1.61, wheelR: 0.28, wheelW: 0.17, axles: [1.13, -1.17], track: 0.68,
    top: [[-1.76, 0.88], [-1.7, 0.92], [0.96, 0.9], [1.62, 0.82], [1.76, 0.6]],
    sill: 0.23, archGap: 0.045, tumble: 0.07, tuck: 0.05, crown: 0.02, flare: 0.012, noseTuck: 0.04, tailTuck: 0.02, square: 4.5, cornerF: 0.24, cornerR: 0.14,
    cabin: [[-1.7, 0.9], [-1.3, 1.42], [0.12, 1.46], [0.94, 0.89]], cabinW: 0.765, cabinTaper: 0.12, cpillar: -1.33, quarter: -1.0,
    door: [-0.3, 0.8, 0.32, 0.87], seat: [0.31, 0.0, -0.08], rearDoor: -1.0,
    head: [[0.555, 0.7, 1.74]], tail: [[0.66, 0.74, -1.75]],
    lamp: { rx: 0.145, ry: 0.078, n: 8 }, tlamp: { rx: 0.075, ry: 0.125, n: 8 },
    grille: { w: 0.33, y0: 0.66, y1: 0.73, n: 8, frame: null, slats: 'h', count: 2 }, plateF: null, plateR: 0.62,
    bar: { y: 0.46, h: 0.19, out: 0.06, wrap: 0.4, color: PLASTIC, plate: true }, barR: { y: 0.42, h: 0.18, out: 0.06, wrap: 0.36, color: PLASTIC },
    rocker: { rows: 0.1, color: TRIM }, strip: { y: 0.55, h: 0.05, color: '#1c1d20' },
    exhaust: [[-0.45, 0.03]], wheels: 'steel',
    handle: '#1a1b1e', extras: 'hatch',
  },
  hauler: {
    L: 5.3, W: 2.02, wheelR: 0.42, wheelW: 0.32, axles: [1.6, -1.65], track: 0.86,
    top: [[-2.66, 1.1], [-0.55, 1.1], [1.55, 1.06], [2.55, 0.98], [2.65, 0.62]],
    sill: 0.42, tumble: 0.06, tuck: 0.05, crown: 0.025, flare: 0.05, noseTuck: 0.06, tailTuck: 0.02, square: 5, cornerF: 0.34, cornerR: 0.18, archGap: 0.07, bed: -0.58,
    cabin: [[-0.55, 1.08], [-0.5, 1.85], [0.9, 1.85], [1.55, 1.06]], cabinW: 0.92, cabinTaper: 0.08, cpillar: -0.4, rearNarrow: true,
    door: [-0.45, 1.06, 0.55, 1.06], seat: [0.4, 0.42, 0.25],
    box: { kind: 'smooth', x: 0.985, y0: 0.93, y1: 1.4, z0: 0.02, gate: 0.78 },
    head: [[0.7, 0.85, 2.62]], tail: [[0.9, 1.14, -2.66]],
    lamp: { rx: 0.16, ry: 0.085, n: 5 }, tlamp: { rx: 0.062, ry: 0.2, n: 6 },
    grille: { w: 0.55, y0: 0.7, y1: 1.0, n: 6, frame: CHROME, slats: 'h', count: 3 }, plateF: 0.6, plateR: 0.66,
    bumper: { f: 0.34, r: 0.3, color: PLASTIC }, rocker: { rows: 0.24, color: PLASTIC },
    exhaust: [[-0.7, 0.06]],
    extras: 'pickup',
  },
  cab: {
    L: 4.65, W: 1.9, wheelR: 0.34, wheelW: 0.25, axles: [1.45, -1.4], track: 0.8,
    top: [[-2.34, 0.8], [-1.65, 0.87], [1.15, 0.87], [2.3, 0.78], [2.34, 0.48]],
    sill: 0.24, archGap: 0.05, tumble: 0.1, tuck: 0.07, crown: 0.035, flare: 0.025, noseTuck: 0.1, tailTuck: 0.07, cornerF: 0.42, cornerR: 0.34,
    cabin: [[-1.65, 0.85], [-1.08, 1.42], [0.45, 1.44], [1.18, 0.85]], cabinW: 0.8, cabinTaper: 0.15, cpillar: -1.22,
    door: [-0.35, 1.0, 0.36, 0.85], seat: [0.38, -0.04, -0.1], rearDoor: -1.26,
    head: [[0.62, 0.66, 2.31]], tail: [[0.66, 0.74, -2.33]],
    lamp: { rx: 0.19, ry: 0.058, n: 4, slant: 0.03 }, tlamp: { rx: 0.22, ry: 0.055, n: 5 },
    grille: { w: 0.36, y0: 0.48, y1: 0.63, n: 4, frame: CHROME, slats: 'h', count: 3 }, plateF: 0.4, plateR: 0.5, fog: [0.6, 0.42],
    bumper: { f: 0.1, r: 0.1, color: TRIM }, rocker: { rows: 0.1, color: TRIM },
    exhaust: [[-0.5, 0.05]],
    extras: 'taxi',
  },
  interceptor: {
    L: 4.75, W: 1.92, wheelR: 0.35, wheelW: 0.27, axles: [1.48, -1.42], track: 0.81,
    top: [[-2.38, 0.82], [-1.68, 0.88], [1.15, 0.88], [2.32, 0.8], [2.38, 0.48]],
    sill: 0.23, archGap: 0.05, tumble: 0.1, tuck: 0.07, crown: 0.035, flare: 0.03, noseTuck: 0.1, tailTuck: 0.07, cornerF: 0.42, cornerR: 0.34,
    cabin: [[-1.68, 0.86], [-1.1, 1.42], [0.45, 1.44], [1.2, 0.86]], cabinW: 0.8, cabinTaper: 0.15, cpillar: -1.24,
    door: [-0.35, 1.02, 0.36, 0.86], seat: [0.38, -0.04, -0.1], rearDoor: -1.28,
    head: [[0.62, 0.66, 2.35]], tail: [[0.66, 0.76, -2.37]],
    lamp: { rx: 0.19, ry: 0.055, n: 4, slant: 0.03 }, tlamp: { rx: 0.22, ry: 0.055, n: 5 },
    grille: { w: 0.4, y0: 0.47, y1: 0.64, n: 4, frame: TRIM, slats: 'h', count: 2 }, plateF: 0.4, plateR: 0.5, fog: [0.6, 0.42],
    bumper: { f: 0.1, r: 0.1, color: TRIM }, rocker: { rows: 0.1, color: TRIM }, white: [-1.08, 1.12],
    exhaust: [[-0.5, 0.05], [0.5, 0.05]],
    handle: '#1a1b1e', extras: 'police',
  },
  parcel: {
    L: 5.1, W: 2.05, wheelR: 0.38, wheelW: 0.28, axles: [1.55, -1.6], track: 0.87,
    top: [[-2.56, 1.27], [1.62, 1.24], [2.12, 1.16], [2.46, 1.02], [2.56, 0.6]],
    sill: 0.37, tumble: 0.03, tuck: 0.04, crown: 0.04, flare: 0.03, noseTuck: 0.08, tailTuck: 0.01, square: 5, cornerF: 0.32, cornerR: 0.06, rs: 0.05, archGap: 0.065,
    cabin: [[-2.545, 1.27], [-2.5, 2.33], [0.72, 2.36], [1.6, 1.24]], cabinW: 0.97, cabinTaper: 0.06, cpillar: 0.12, rearGlass: false, bulk: -0.5,
    door: [0.08, 1.08, 0.46, 1.24], seat: [0.46, 0.4, 0.16],
    head: [[0.72, 0.8, 2.53]], tail: [[0.9, 0.7, -2.56]],
    lamp: { rx: 0.16, ry: 0.075, n: 4 }, tlamp: { rx: 0.06, ry: 0.16, n: 6 },
    grille: { w: 0.5, y0: 0.6, y1: 0.77, n: 5, frame: TRIM, slats: 'h', count: 2 }, plateF: 0.5, plateR: 0.56,
    bumper: { f: 0.24, r: 0.17, color: PLASTIC }, rocker: { rows: 0.1, color: PLASTIC },
    exhaust: [[-0.7, 0.05]],
    handle: '#1a1b1e', extras: 'van',
  },
};

// The yellow city taxi has a body of its own: a tall, long-roofed saloon with a third side window,
// deep square lamps, black bumpers, stacked tail lamps, a green waistband and a lit roof sign.
DEFS.taxi = {
  L: 4.52, W: 1.72, wheelR: 0.31, wheelW: 0.19, axles: [1.36, -1.38], track: 0.73,
  top: [[-2.26, 0.92], [-2.18, 1.0], [-1.6, 1.0], [1.05, 0.95], [1.72, 0.92], [2.16, 0.86], [2.26, 0.64]],
  sill: 0.24, archGap: 0.05, tumble: 0.06, tuck: 0.05, crown: 0.02, flare: 0.015, noseTuck: 0.03, tailTuck: 0.02, square: 5, cornerF: 0.18, cornerR: 0.14, lipF: 0.02, lipR: 0.02,
  cabin: [[-1.72, 0.99], [-1.42, 1.5], [0.4, 1.53], [1.06, 0.94]], cabinW: 0.79, cabinTaper: 0.09, cpillar: -1.5, pillars: [-1.12],
  door: [-0.28, 0.98, 0.35, 0.93], seat: [0.36, 0.02, 0.0], rearDoor: -1.12,
  head: [[0.6, 0.75, 2.23]], tail: [[0.72, 0.84, -2.25], [0.72, 0.68, -2.25]],
  lamp: { rx: 0.17, ry: 0.085, n: 8, twin: true }, tlamp: { rx: 0.085, ry: 0.065, n: 8 },
  grille: { w: 0.37, y0: 0.68, y1: 0.82, n: 8, frame: TRIM, slats: 'v', count: 11 }, plateF: null, plateR: 0.72,
  bar: { y: 0.48, h: 0.18, out: 0.07, wrap: 0.42, color: PLASTIC, plate: true }, barR: { y: 0.47, h: 0.18, out: 0.07, wrap: 0.4, color: PLASTIC },
  rocker: { rows: 0.1, color: TRIM }, strip: { y: 0.66, h: 0.09, color: '#177a4b' },
  exhaust: [[-0.5, 0.05]], wheels: 'steel',
  handle: '#1a1b1e', extras: 'taxi',
};

// ۲۰۶: a small five-door hatchback of the 1380s: a round, sloping nose with long cat's-eye lamps that
// climb onto the wings, a narrow slot of a grille, strong wheel arches and lamps high on the tail.
DEFS.c206 = {
  L: 3.84, W: 1.66, wheelR: 0.298, wheelW: 0.19, axles: [1.13, -1.31], track: 0.705,
  top: [[-1.92, 0.86], [-1.84, 0.945], [0.95, 0.935], [1.5, 0.84], [1.82, 0.7], [1.92, 0.47]],
  sill: 0.2, archGap: 0.045, tumble: 0.055, tuck: 0.09, crown: 0.045, flare: 0.045, noseTuck: 0.07, tailTuck: 0.05, square: 2.7, cornerF: 0.52, cornerR: 0.3, lipF: 0.02, lipR: 0.04,
  cabin: [[-1.8, 0.93], [-1.36, 1.38], [0.06, 1.41], [1.02, 0.93]], cabinW: 0.8, cabinTaper: 0.17, cpillar: -1.2, fall: 0.07, bow: 0.05, arch: 0.02,
  door: [-0.34, 0.77, 0.32, 0.9], seat: [0.33, -0.02, -0.1], rearDoor: -1.02,
  head: [[0.58, 0.69, 1.86]], tail: [[0.665, 0.78, -1.9]],
  lamp: { rx: 0.2, ry: 0.1, n: 3, soft: 0.045, shape: [[0.34, 0.575], [0.47, 0.565], [0.63, 0.6], [0.745, 0.675], [0.775, 0.76], [0.735, 0.8], [0.61, 0.765], [0.46, 0.685]], bulbs: [[0.505, 0.632, 0.046], [0.635, 0.69, 0.05]], blink: [[0.7, 0.71], [0.748, 0.72], [0.757, 0.765], [0.728, 0.782], [0.69, 0.76]] },
  tlamp: { rx: 0.1, ry: 0.13, n: 3, soft: 0.04, shape: [[0.58, 0.885], [0.76, 0.895], [0.785, 0.79], [0.765, 0.67], [0.69, 0.645], [0.61, 0.72]], zones: [[[[0.625, 0.795], [0.755, 0.795], [0.752, 0.74], [0.64, 0.74]], 'clear'], [[[0.655, 0.728], [0.745, 0.728], [0.735, 0.69], [0.685, 0.68]], 'amber']], at: [0.68, 0.845] },
  grille: null, badgeF: 0.655,
  mouths: [
    { shape: [[-0.3, 0.578], [-0.25, 0.545], [0.25, 0.545], [0.3, 0.578], [0.24, 0.6], [-0.24, 0.6]], round: 0.018 },
    { shape: [[-0.44, 0.335], [-0.48, 0.29], [-0.4, 0.245], [0.4, 0.245], [0.48, 0.29], [0.44, 0.335]], bars: 2 },
  ],
  plateF: 0.44, plateR: 0.46, cutF: 0.572, cutX: 0.32, cutR: 0.6, guards: [0.36, 0.74, 0.475, 0.036],
  strip: { y: 0.475, h: 0.05, color: '#1c1d20' }, rocker: { rows: 0.1, color: TRIM },
  exhaust: [[-0.42, 0.04]], extras: 'hot',
};

// ۲۰۷: the same family ten years on: a longer nose with one great mouth, lamps drawn far back over
// the wings, everything in the colour of the body, dark tail lamps and a lip over the rear window.
DEFS.c207 = {
  ...DEFS.c206,
  L: 3.9, wheelR: 0.305, wheelW: 0.205, archGap: 0.04,
  top: [[-1.92, 0.86], [-1.84, 0.945], [0.95, 0.935], [1.55, 0.85], [1.88, 0.715], [1.98, 0.47]],
  axles: [1.13, -1.31], cornerF: 0.58, flare: 0.045,
  head: [[0.58, 0.72, 1.86]],
  lamp: { rx: 0.2, ry: 0.11, n: 3, soft: 0.03, tone: '#4d565f', shape: [[0.385, 0.6], [0.52, 0.585], [0.66, 0.63], [0.755, 0.72], [0.795, 0.835], [0.755, 0.86], [0.6, 0.785], [0.44, 0.69]], bulbs: [[0.52, 0.645, 0.042], [0.645, 0.705, 0.052]], blinkTone: 'clear', blink: [[0.715, 0.755], [0.755, 0.765], [0.775, 0.825], [0.75, 0.838], [0.7, 0.8]] },
  tlamp: { ...DEFS.c206.tlamp, zones: [[[[0.625, 0.8], [0.758, 0.8], [0.755, 0.765], [0.635, 0.765]], 'clear'], [[[0.64, 0.75], [0.752, 0.75], [0.735, 0.69], [0.685, 0.675]], 'smoke']] },
  badgeF: 0.665,
  mouths: [
    { shape: [[-0.4, 0.5], [0.4, 0.5], [0.52, 0.36], [0.47, 0.245], [-0.47, 0.245], [-0.52, 0.36]], round: 0.05, bars: 5, frame: '#17191c', edge: 0.013 },
    { shape: [[-0.2, 0.585], [0.2, 0.585], [0.17, 0.565], [-0.17, 0.565]], round: 0.008 },
  ],
  plateF: 0.44, cutF: 0.545, cutX: 0, guards: null, fog: [0.63, 0.32],
  strip: null, rocker: { rows: 0.1, color: 'paint' }, extras: ['hot', 'lip'],
};

// پراید ۱۳۱: the little saloon everyone has driven: short bonnet, short boot, narrow and upright, with
// larger lamps than the old hatchback, bumpers in its own colour and a chromed slot of a grille.
DEFS.c131 = {
  L: 3.94, W: 1.61, wheelR: 0.284, wheelW: 0.17, axles: [1.19, -1.16], track: 0.68,
  top: [[-1.97, 0.86], [-1.89, 0.955], [-1.16, 0.965], [0.96, 0.915], [1.62, 0.845], [1.91, 0.765], [1.97, 0.6]],
  sill: 0.22, archGap: 0.045, tumble: 0.08, tuck: 0.06, crown: 0.028, flare: 0.018, noseTuck: 0.06, tailTuck: 0.04, square: 3.4, cornerF: 0.34, cornerR: 0.24, lipF: 0.02, lipR: 0.03,
  cabin: [[-1.26, 0.95], [-0.86, 1.4], [0.14, 1.43], [0.94, 0.9]], cabinW: 0.765, cabinTaper: 0.12, cpillar: -1.03, quarter: -0.84, bow: 0.04, arch: 0.012,
  door: [-0.3, 0.8, 0.32, 0.88], seat: [0.31, -0.02, -0.08], rearDoor: -1.06,
  head: [[0.57, 0.69, 1.93]], tail: [[0.63, 0.76, -1.95]],
  lamp: { rx: 0.19, ry: 0.085, n: 5, soft: 0.035, shape: [[0.37, 0.63], [0.375, 0.75], [0.54, 0.772], [0.7, 0.768], [0.755, 0.72], [0.735, 0.635], [0.58, 0.605]], bulbs: [[0.455, 0.692, 0.045], [0.575, 0.692, 0.055]], blink: [[0.675, 0.642], [0.722, 0.652], [0.738, 0.715], [0.705, 0.748], [0.67, 0.752]] },
  tlamp: { rx: 0.125, ry: 0.115, n: 5, soft: 0.03, shape: [[0.5, 0.865], [0.735, 0.875], [0.757, 0.76], [0.74, 0.64], [0.53, 0.64]], zones: [[[[0.525, 0.855], [0.72, 0.86], [0.728, 0.815], [0.52, 0.81]], 'amber'], [[[0.535, 0.72], [0.735, 0.72], [0.73, 0.68], [0.54, 0.68]], 'clear']], at: [0.63, 0.765] },
  grille: null, badgeF: 0.7,
  mouths: [
    { shape: [[-0.32, 0.742], [0.32, 0.742], [0.325, 0.69], [0.29, 0.652], [-0.29, 0.652], [-0.325, 0.69]], round: 0.02, bars: 2, bar: CHROME, frame: CHROME, edge: 0.009 },
    { shape: [[-0.42, 0.355], [0.42, 0.355], [0.38, 0.265], [-0.38, 0.265]], bars: 2 },
  ],
  plateF: 0.46, plateR: 0.71, cutF: 0.58, cutX: 0, cutR: 0.6, fog: [0.58, 0.315], guards: [0.36, 0.72, 0.5, 0.034],
  strip: { y: 0.5, h: 0.045, color: '#1c1d20' }, rocker: { rows: 0.1, color: TRIM },
  exhaust: [[-0.45, 0.03]], wheels: 'steel', extras: null,
};

export const MODEL_DEFS = DEFS;

// ---------------------------------------------------------------------------------------------
// Geometry accumulation (smooth or flat normals, paint placeholder colours).

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m3 = new THREE.Matrix3();

function cross(a, b, c) {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

function unit(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export class Geo {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.col = [];
    this.srf = []; // surface class (-1: told by the colour, see surfClass)
    this.cls = null; // class of what is added next
    this.shade = null; // (p) -> how light it is there (the inside of a cabin)
  }

  vert(p, n, c) {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    if (c.p !== undefined) this.col.push(-c.p, -c.p, -c.p);
    else {
      const k = this.shade ? this.shade(p) : 1;
      this.col.push(c.r * k, c.g * k, c.b * k);
    }
    this.srf.push(this.cls ?? -1);
  }

  /** Another accumulation as it is, moved by d. */
  append(g, d = [0, 0, 0]) {
    for (let i = 0; i < g.pos.length; i += 3) this.pos.push(g.pos[i] + d[0], g.pos[i + 1] + d[1], g.pos[i + 2] + d[2]);
    for (const k of ['nrm', 'col', 'srf']) for (const v of g[k]) this[k].push(v);
  }

  tri(a, b, c, color, na, nb, nc) {
    if (!na) na = nb = nc = unit(cross(a, b, c));
    this.vert(a, na, color);
    this.vert(b, nb, color);
    this.vert(c, nc, color);
  }

  /** Triangle wound to face along dir. */
  triFacing(a, b, c, color, dir, na, nb, nc) {
    const n = cross(a, b, c);
    if (n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2] < 0) this.tri(a, c, b, color, na, nc, nb);
    else this.tri(a, b, c, color, na, nb, nc);
  }

  /** Append a Three.js geometry (keeps its normals) transformed by a matrix. */
  add(g, m, color) {
    const flip = m.determinant() < 0;
    _m3.getNormalMatrix(m);
    const P = g.attributes.position;
    const N = g.attributes.normal;
    const idx = g.index;
    const count = idx ? idx.count : P.count;
    const p = [];
    const n = [];
    for (let i = 0; i < count; i++) {
      const j = idx ? idx.getX(i) : i;
      _v.fromBufferAttribute(P, j).applyMatrix4(m);
      _n.fromBufferAttribute(N, j).applyMatrix3(_m3).normalize();
      p.push([_v.x, _v.y, _v.z]);
      n.push([_n.x, _n.y, _n.z]);
      if (p.length === 3) {
        if (flip) this.tri(p[0], p[2], p[1], color, n[0], n[2], n[1]);
        else this.tri(p[0], p[1], p[2], color, n[0], n[1], n[2]);
        p.length = 0;
        n.length = 0;
      }
    }
  }

  /** Box centred at c with size s, rotated by Euler angles r (x, y, z). */
  box(c, s, color, r = null) {
    const m = new THREE.Matrix4().compose(
      _v.set(c[0], c[1], c[2]).clone(),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(r ? r[0] : 0, r ? r[1] : 0, r ? r[2] : 0)),
      new THREE.Vector3(s[0], s[1], s[2]),
    );
    this.add(UNIT_BOX, m, color);
  }

  /** Cylinder along axis 'x' | 'y' | 'z', centred at c. */
  cyl(c, radius, length, axis, color, segs = 10) {
    const key = segs;
    let g = CYL.get(key);
    if (!g) {
      g = new THREE.CylinderGeometry(1, 1, 1, segs, 1);
      CYL.set(key, g);
    }
    const q = new THREE.Quaternion();
    if (axis === 'x') q.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
    else if (axis === 'z') q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(c[0], c[1], c[2]), q, new THREE.Vector3(radius, length, radius));
    this.add(g, m, color);
  }

  get count() {
    return this.pos.length / 3;
  }
}

useGeo(Geo);
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new Map();

// ---------------------------------------------------------------------------------------------
// Profile helpers.

/** Polyline z -> y (z ascending) with every interior vertex rounded by a quadratic Bezier. */
function rounded(pts, rad) {
  const n = pts.length;
  const lin = (z) => {
    if (z <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < n; i++) {
      if (z <= pts[i][0]) {
        const [z0, y0] = pts[i - 1];
        const [z1, y1] = pts[i];
        return z1 - z0 < 1e-9 ? y1 : y0 + ((y1 - y0) * (z - z0)) / (z1 - z0);
      }
    }
    return pts[n - 1][1];
  };
  const rounds = [];
  for (let i = 1; i < n - 1; i++) {
    const r = Math.min(rad, 0.45 * (pts[i][0] - pts[i - 1][0]), 0.45 * (pts[i + 1][0] - pts[i][0]));
    if (r > 1e-4) rounds.push([pts[i][0] - r, pts[i][0] + r, pts[i][1], r, lin(pts[i][0] - r), lin(pts[i][0] + r)]);
  }
  return (z) => {
    for (const [za, zb, yi, r, ya, yb] of rounds) {
      if (z > za && z < zb) {
        const s = (z - za) / (2 * r);
        return (1 - s) * (1 - s) * ya + 2 * s * (1 - s) * yi + s * s * yb;
      }
    }
    return lin(z);
  };
}

/** Sorted stations from key positions, filled so no gap exceeds step. */
function fillStations(keys, step) {
  const zs = [...new Set(keys.map((z) => Math.round(z * 1e4) / 1e4))].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < zs.length; i++) {
    if (i > 0) {
      const gap = zs[i] - zs[i - 1];
      if (gap < 0.0002) continue;
      const k = Math.ceil(gap / step - 1e-6);
      for (let j = 1; j < k; j++) out.push(zs[i - 1] + (gap * j) / k);
    }
    out.push(zs[i]);
  }
  return out;
}

const LOD = [
  {
    rows: [0, 0.1, 0.24, 0.4, 0.54, 0.63, 0.69, 0.79, 0.9, 1],
    corners: [0.5, 1.05],
    tops: [1, 0.74, 0.48, 0.22, 0],
    ends: [0, 0.0025, 0.012, 0.035, 0.09, 0.18, 0.3, 0.46, 0.66, 1],
    arch: [30, 60, 90, 120, 150],
    step: 0.2,
    cabRows: true,
    cabCorners: [0.55, 1.05],
    cabTops: [1, 0.94, 0.72, 0.45, 0.2, 0],
    cabStep: 0.24,
  },
  {
    rows: [0, 0.45, 1],
    corners: [0.75],
    tops: [1, 0.5, 0],
    ends: [0, 0.02, 0.15, 0.5, 1],
    arch: [60, 120],
    step: 0.75,
    cabRows: false,
    cabCorners: [0.75],
    cabTops: [1, 0],
    cabStep: 0.9,
  },
  // Near bodies of the models marked `fine`.
  {
    rows: [0, 0.05, 0.1, 0.17, 0.24, 0.32, 0.4, 0.47, 0.54, 0.59, 0.63, 0.66, 0.69, 0.74, 0.79, 0.85, 0.9, 0.95, 1],
    corners: [0.2, 0.42, 0.66, 0.9, 1.14, 1.36],
    tops: [1, 0.9, 0.79, 0.68, 0.57, 0.46, 0.34, 0.22, 0.11, 0],
    ends: [0, 0.0012, 0.005, 0.012, 0.022, 0.035, 0.06, 0.09, 0.13, 0.18, 0.24, 0.3, 0.38, 0.46, 0.56, 0.66, 0.82, 1],
    arch: [12, 24, 36, 48, 60, 72, 84, 96, 108, 120, 132, 144, 156, 168],
    step: 0.1,
    cabRows: true,
    cabCorners: [0.2, 0.42, 0.66, 0.9, 1.14, 1.36],
    cabTops: [1, 0.94, 0.86, 0.75, 0.63, 0.5, 0.37, 0.25, 0.12, 0],
    cabStep: 0.09,
  },
];

/** Shape functions of a model's lower body. */
function makeShape(D) {
  const halfW = D.W / 2;
  const zr = D.top[0][0];
  const zf = D.top[D.top.length - 1][0];
  const topLine = rounded(D.top, 0.16);
  const R = D.wheelR;
  const Ra = R + (D.archGap ?? 0.07);
  const crF = D.cornerF ?? 0.42;
  const crR = D.cornerR ?? 0.36;
  const sq = D.square ?? 3;
  const tumble = D.tumble ?? 0.1;
  const tuck = D.tuck ?? 0.08;
  const crown = D.crown ?? 0.035;
  const rs0 = D.rs ?? 0.07;
  const flare = D.flare ?? 0.03;
  const crease = D.crease ?? 0.014;
  const noseT = Math.min(0.15, D.noseTuck ?? 0.1);
  const tailT = Math.min(0.15, D.tailTuck ?? 0.06);
  const roll = 0.05;
  const lipF = D.lipF ?? 0.07;
  const lipR = D.lipR ?? 0.06;
  const corner = (d, r) => (d >= r ? 1 : d <= 0 ? 0 : Math.pow(1 - Math.pow(1 - d / r, sq), 1 / sq));
  const plan = (z) => Math.min(corner(zf - z, crF), corner(z - zr, crR));
  const bot = (z) => {
    let b = D.sill;
    const df = zf - z;
    const dr = z - zr;
    if (df < 0.45) b += lipF * (1 - df / 0.45) ** 2;
    if (dr < 0.45) b += lipR * (1 - dr / 0.45) ** 2;
    return b;
  };
  const fOf = (ua) => {
    let f = 1;
    if (ua < 0.35) f -= tuck * (1 - ua / 0.35) ** 2;
    if (ua > 0.5) f -= tumble * ((Math.min(ua, 1) - 0.5) / 0.5) ** 2;
    // The pressed line along the flank: the panel swells up to it and steps in above.
    if (ua > 0.24 && ua < 0.69) f += crease * (ua < 0.63 ? ((ua - 0.24) / 0.39) ** 2 : (0.69 - ua) / 0.06);
    return f;
  };
  const flareAt = (z, y) => {
    let f = 0;
    for (const az of D.axles) {
      const d = Math.hypot(z - az, y - R) - Ra - 0.05;
      f = Math.max(f, Math.exp(-(d * d) / 0.017));
    }
    return 1 + flare * f;
  };
  const endF = (z) => {
    const d = zf - z;
    return d < 0.4 ? (1 - d / 0.4) ** 2 : 0;
  };
  const endR = (z) => {
    const d = z - zr;
    return d < 0.4 ? (1 - d / 0.4) ** 2 : 0;
  };
  // Ends: the chin tucks under, the top rolls over (side-view rounding).
  const zShift = (z, ua) => {
    const lo = ua < 0.35 ? (1 - ua / 0.35) ** 2 : 0;
    const hi = ua > 0.7 ? Math.min(1, (ua - 0.7) / 0.3) ** 2 : 0;
    return -endF(z) * (noseT * lo + roll * hi) + endR(z) * (tailT * lo + roll * hi);
  };
  const cutAt = (z, t) => {
    let c = -1;
    for (const az of D.axles) {
      const dz = z - az;
      if (Math.abs(dz) <= Ra + 1e-6) c = Math.max(c, R + Math.sqrt(Math.max(0, Ra * Ra - dz * dz)));
    }
    return c < 0 ? -1 : Math.min(c, t - 0.08);
  };
  const rsAt = (z) => {
    const hw = halfW * plan(z);
    return Math.min(rs0, (topLine(z) - bot(z)) * 0.3, hw * 0.4 + 1e-6);
  };
  /** Outer x of the shoulder (where the side turns into the top). */
  const shoulderX = (z) => {
    const t = topLine(z);
    const rs = rsAt(z);
    return halfW * plan(z) * fOf(1) * flareAt(z, t - rs);
  };
  /** Height of the top surface at (z, x). */
  const topAt = (z, x) => {
    const cx = shoulderX(z) - rsAt(z);
    const tt = cx > 0 ? Math.min(1, Math.abs(x) / cx) : 1;
    return topLine(z) + crown * plan(z) * (1 - tt * tt);
  };
  return { D, halfW, zr, zf, topLine, plan, bot, fOf, flareAt, zShift, cutAt, rsAt, shoulderX, topAt, R, Ra, crown, crF, crR };
}

// ---------------------------------------------------------------------------------------------
// Ray caster used to project decals onto the lofted surfaces (axis-aligned rays).

const AX = {
  f: { ia: 0, ib: 1, id: 2, sg: 1, dir: [0, 0, 1] }, // front, looking -z; plane (x, y)
  r: { ia: 0, ib: 1, id: 2, sg: -1, dir: [0, 0, -1] }, // rear; plane (x, y)
  l: { ia: 2, ib: 1, id: 0, sg: 1, dir: [1, 0, 0] }, // left side (+x); plane (z, y)
  x: { ia: 2, ib: 1, id: 0, sg: -1, dir: [-1, 0, 0] }, // right side (-x); plane (z, y)
  t: { ia: 0, ib: 2, id: 1, sg: 1, dir: [0, 1, 0] }, // top; plane (x, z)
  b: { ia: 0, ib: 2, id: 1, sg: -1, dir: [0, -1, 0] }, // bottom; plane (x, z)
};

class Caster {
  constructor() {
    this.tris = [];
  }

  add(a, b, c, na, nb, nc, tag) {
    this.tris.push({ a, b, c, na, nb, nc, tag });
  }

  candidates(ax, a0, a1, b0, b1, only) {
    const { ia, ib } = AX[ax];
    const out = [];
    for (const T of this.tris) {
      if (only && T.tag.part !== only) continue;
      const { a, b, c } = T;
      if (Math.max(a[ia], b[ia], c[ia]) < a0 || Math.min(a[ia], b[ia], c[ia]) > a1) continue;
      if (Math.max(a[ib], b[ib], c[ib]) < b0 || Math.min(a[ib], b[ib], c[ib]) > b1) continue;
      out.push(T);
    }
    return out;
  }

  cast(cands, ax, A, B) {
    const { ia, ib, id, sg } = AX[ax];
    let best = null;
    let bestD = -Infinity;
    let w0b = 0;
    let w1b = 0;
    for (const T of cands) {
      const { a, b, c } = T;
      const x0 = a[ia];
      const y0 = a[ib];
      const x1 = b[ia];
      const y1 = b[ib];
      const x2 = c[ia];
      const y2 = c[ib];
      const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
      if (Math.abs(den) < 1e-12) continue;
      const w0 = ((y1 - y2) * (A - x2) + (x2 - x1) * (B - y2)) / den;
      const w1 = ((y2 - y0) * (A - x2) + (x0 - x2) * (B - y2)) / den;
      const w2 = 1 - w0 - w1;
      if (w0 < -1e-7 || w1 < -1e-7 || w2 < -1e-7) continue;
      const d = (w0 * a[id] + w1 * b[id] + w2 * c[id]) * sg;
      if (d > bestD) {
        bestD = d;
        best = T;
        w0b = w0;
        w1b = w1;
      }
    }
    if (!best) return null;
    const w2 = 1 - w0b - w1b;
    const { a, b, c, na, nb, nc } = best;
    const p = [0, 1, 2].map((k) => w0b * a[k] + w1b * b[k] + w2 * c[k]);
    const n = unit([0, 1, 2].map((k) => w0b * na[k] + w1b * nb[k] + w2 * nc[k]));
    return { p, n, tag: best.tag };
  }
}

/**
 * Project a grid decal onto the body. map(u, v) -> [a, b] in the axis plane.
 * opts: { only: 'lower'|'cabin', glass: true (only on glass) | false (never on glass), flat }
 */
function decal(out, caster, ax, map, nu, nv, color, off, opts = {}) {
  off *= OFF_K;
  if (DENSE && (ax === 'f' || ax === 'r')) {
    nu = Math.ceil(nu * 1.5);
    nv *= 2;
    off = 0.004 + (off - 0.004) * 1.8; // (and more room between one drawn on another)
  } else if (DENSE && nv === 1 && nu > 6) nv = 3;
  const ab = [];
  let a0 = Infinity;
  let a1 = -Infinity;
  let b0 = Infinity;
  let b1 = -Infinity;
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const q = map(i / nu, j / nv);
      ab.push(q);
      a0 = Math.min(a0, q[0]);
      a1 = Math.max(a1, q[0]);
      b0 = Math.min(b0, q[1]);
      b1 = Math.max(b1, q[1]);
    }
  }
  const cands = caster.candidates(ax, a0 - 1e-3, a1 + 1e-3, b0 - 1e-3, b1 + 1e-3, opts.only);
  const pts = ab.map(([A, B]) => {
    const h = caster.cast(cands, ax, A, B);
    if (!h) return null;
    if (opts.glass === true && !h.tag.glass) return null;
    if (opts.glass === false && h.tag.glass) return null;
    return { p: [h.p[0] + h.n[0] * off, h.p[1] + h.n[1] * off, h.p[2] + h.n[2] * off], n: h.n };
  });
  const W = nu + 1;
  const dir = AX[ax].dir;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const p00 = pts[j * W + i];
      const p10 = pts[j * W + i + 1];
      const p11 = pts[(j + 1) * W + i + 1];
      const p01 = pts[(j + 1) * W + i];
      if (!p00 || !p10 || !p11 || !p01) continue;
      const d = [0, 1, 2].map((k) => p00.n[k] + p10.n[k] + p11.n[k] + p01.n[k] + dir[k] * 0.5);
      if (opts.flat) {
        out.triFacing(p00.p, p10.p, p11.p, color, d);
        out.triFacing(p00.p, p11.p, p01.p, color, d);
      } else {
        out.triFacing(p00.p, p10.p, p11.p, color, d, p00.n, p10.n, p11.n);
        out.triFacing(p00.p, p11.p, p01.p, color, d, p00.n, p11.n, p01.n);
      }
    }
  }
  return pts;
}

// Coarse (far) bodies are more faceted, so their decals sit further out.
let OFF_K = 1;
// On a finely rounded nose or tail a decal needs a finer grid too, or the body comes through it.
let DENSE = false;

const rect = (a0, a1, b0, b1) => (u, v) => [a0 + (a1 - a0) * u, b0 + (b1 - b0) * v];
/** Superellipse blob (polar grid): centre, radii, exponent, slant (b += slant * (a - ca)). */
const blob = (ca, cb, ra, rb, n = 2, slant = 0) => (u, v) => {
  const t = u * Math.PI * 2;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const k = Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), -1 / n);
  const a = ca + c * k * ra * v;
  return [a, cb + s * k * rb * v + slant * (a - ca)];
};
/** Bilinear quad map from four corners [a, b]. */
const quadMap = (p00, p10, p11, p01) => (u, v) => [
  (1 - u) * (1 - v) * p00[0] + u * (1 - v) * p10[0] + u * v * p11[0] + (1 - u) * v * p01[0],
  (1 - u) * (1 - v) * p00[1] + u * (1 - v) * p10[1] + u * v * p11[1] + (1 - u) * v * p01[1],
];

// ---------------------------------------------------------------------------------------------
// Lofts.

/** Emit a lofted grid with smooth normals. grid[i][k] = [x,y,z]; zone(i, k) -> colour. */
function emitGrid(out, caster, grid, zone, part, glassOf, skipNormal) {
  const S = grid.length;
  const K = grid[0].length;
  const acc = grid.map((row) => row.map(() => [0, 0, 0]));
  const addN = (i, k, n) => {
    const t = acc[i][k];
    t[0] += n[0];
    t[1] += n[1];
    t[2] += n[2];
  };
  // The right half is cut into triangles as the mirror image of the left one, or the light would
  // fall differently on the two sides of a car.
  const cut = (i, k) => {
    const a = [i, k];
    const b = [i, k + 1];
    const c = [i + 1, k + 1];
    const d = [i + 1, k];
    return (part === 'bar' ? i < (S - 1) / 2 : k < (K - 1) / 2) ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]];
  };
  const at = (q) => grid[q[0]][q[1]];
  for (let i = 0; i < S - 1; i++) {
    if (skipNormal && skipNormal(i)) continue;
    for (let k = 0; k < K - 1; k++) {
      for (const t of cut(i, k)) {
        const n = cross(at(t[0]), at(t[1]), at(t[2]));
        for (const q of t) addN(q[0], q[1], n);
      }
    }
  }
  // Where the ring closes on itself (the middle of the nose and the tail) both halves share the
  // normal: no crease down the centre line.
  if (part !== 'bar') for (const row of [0, S - 1]) {
    for (let k = 0; k < (K - 1) / 2; k++) {
      const p = grid[row][k];
      const q = grid[row][K - 1 - k];
      if (Math.abs(p[0] - q[0]) > 1e-5) continue;
      const n = acc[row][k].map((v, j) => v + acc[row][K - 1 - k][j]);
      acc[row][k] = n;
      acc[row][K - 1 - k] = n.slice();
    }
  }
  const N = acc.map((row) => row.map(unit));
  for (let i = 0; i < S - 1; i++) {
    for (let k = 0; k < K - 1; k++) {
      const color = zone(i, k);
      const tag = { part, glass: glassOf(color) };
      for (const [u, v, w] of cut(i, k)) {
        if (Math.hypot(...cross(at(u), at(v), at(w))) <= 1e-9) continue;
        const nu = N[u[0]][u[1]];
        const nv = N[v[0]][v[1]];
        const nw = N[w[0]][w[1]];
        out.tri(at(u), at(v), at(w), color, nu, nv, nw);
        caster.add(at(u), at(v), at(w), nu, nv, nw, tag);
      }
    }
  }
}

/** Mirror a half ring (left side bottom -> centre top) into a full ring, with segment kinds. */
function fullRing(half) {
  const H = half.length;
  const ring = half.slice();
  for (let k = H - 2; k >= 0; k--) ring.push([-half[k][0], half[k][1], half[k][2]]);
  return ring;
}

function lowerBody(S, lod, keysExtra, out, caster, zoneOf) {
  const D = S.D;
  const L = LOD[D.fine && lod === 0 ? 2 : lod];
  const keys = [S.zr, S.zf, ...keysExtra];
  for (const f of L.ends) {
    keys.push(S.zf - S.crF * f, S.zr + S.crR * f);
  }
  for (const az of D.axles) {
    keys.push(az - S.Ra, az + S.Ra);
    for (const a of L.arch) keys.push(az + S.Ra * Math.cos((a * Math.PI) / 180));
  }
  const zs = fillStations(keys.filter((z) => z >= S.zr - 1e-6 && z <= S.zf + 1e-6), L.step);
  // Stations; arch edges are doubled (body bottom at the sill, then at the arch).
  const st = [];
  const edges = [];
  for (const az of D.axles) edges.push([az - S.Ra, 0], [az + S.Ra, 1]);
  const used = new Set();
  for (const z of zs) {
    const e = edges.find(([ez]) => Math.abs(ez - z) < 0.006);
    if (e) {
      if (used.has(e)) continue;
      used.add(e);
      if (e[1] === 0) st.push({ z: e[0], arch: false }, { z: e[0], arch: true });
      else st.push({ z: e[0], arch: true }, { z: e[0], arch: false });
      continue;
    }
    st.push({ z, arch: D.axles.some((az) => Math.abs(z - az) < S.Ra) });
  }
  const nRows = L.rows.length;
  const nCorner = L.corners.length + 1;
  const grid = st.map((s, i) => {
    // The very ends close on the centre line: the section there is the neighbour's, drawn in, so
    // the nose and tail are smooth across the middle.
    const end = i === 0 ? st[1] : i === st.length - 1 ? st[i - 1] : null;
    const z0 = end ? end.z : s.z;
    const dz = s.z - z0;
    const sx = end ? 0 : 1;
    const t = S.topLine(z0);
    const b = S.bot(z0);
    const pl = S.plan(z0);
    const hw = S.halfW * pl;
    const rs = S.rsAt(z0);
    const ys = t - rs;
    const cut = s.arch ? S.cutAt(z0, t) : -1;
    const half = [];
    for (const ua of L.rows) {
      let y = b + ua * (ys - b);
      if (y < cut) y = cut;
      const u2 = (y - b) / Math.max(1e-6, ys - b);
      half.push([sx * hw * S.fOf(u2) * S.flareAt(z0, y), y, z0 + dz + S.zShift(z0, u2)]);
    }
    const xs = hw * S.fOf(1) * S.flareAt(z0, ys);
    const cx = xs - rs;
    const zt = z0 + dz + S.zShift(z0, 1.2);
    for (const a of L.corners) half.push([sx * (cx + rs * Math.cos(a)), ys + rs * Math.sin(a), zt]);
    for (const tt of L.tops) half.push([sx * cx * tt, t + S.crown * pl * (1 - tt * tt), zt]);
    return fullRing(half);
  });
  const K = grid[0].length;
  const H = (K + 1) / 2;
  const segInfo = (k) => {
    const j = k < H - 1 ? k : K - 2 - k;
    if (j < nRows - 1) return { kind: 'side', ua0: L.rows[j], ua1: L.rows[j + 1], side: k < H - 1 ? 1 : -1 };
    if (j < nRows - 1 + nCorner) return { kind: 'corner', side: k < H - 1 ? 1 : -1 };
    return { kind: 'top', side: k < H - 1 ? 1 : -1, j: j - (nRows - 1 + nCorner) };
  };
  const zone = (i, k) => {
    const q = segInfo(k);
    q.z = (st[i].z + st[i + 1].z) / 2;
    return zoneOf(q);
  };
  emitGrid(out, caster, grid, zone, 'lower', (c) => c === GLASS_C, (i) => Math.abs(st[i].z - st[i + 1].z) < 1e-6);
  // Underside (and the wheel-well walls / ceilings).
  const under = col(UNDER);
  for (let i = 0; i < st.length - 1; i++) {
    const a = grid[i][0];
    const b = grid[i + 1][0];
    const c = grid[i + 1][K - 1];
    const d = grid[i][K - 1];
    out.tri(a, b, c, under);
    out.tri(a, c, d, under);
  }
  return st;
}

function cabinLoft(S, lod, out, caster, inner = null) {
  const D = S.D;
  const L = LOD[D.fine && lod === 0 ? 2 : lod];
  const cab = D.cabin;
  const zRB = cab[0][0];
  const zRR = cab[1][0];
  const zFR = cab[2][0];
  const zFB = cab[3][0];
  const roofY = Math.max(...cab.map((p) => p[1]));
  const base = (z) => S.topLine(z);
  const wbAt = (z) => {
    const fr = Math.min(1, Math.max(0, (z - zFR) / (zFB - zFR)));
    return Math.max(0.05, Math.min(D.cabinW * (1 - 0.07 * fr), S.shoulderX(z) - S.rsAt(z) * 0.42 - 0.015));
  };
  const outline = rounded([[zRB, base(zRB)], [zRR, roofY + 0.03 - (D.fall || 0)], [zFR, roofY + 0.03], [zFB, base(zFB)]], 0.13);
  // Curved glass: towards the middle the screens stand further out, and the roof is a shallow arch.
  const bowed = lod === 0 ? D.bow || 0 : 0;
  const bow = (z, x) => {
    if (!bowed) return z;
    const f = Math.min(1, Math.max(0, (z - zFR + 0.1) / 0.3));
    const r = Math.min(1, Math.max(0, (zRR + 0.1 - z) / 0.3));
    const t = Math.min(1, Math.abs(x) / wbAt(z));
    return z + bowed * (f * f * (3 - 2 * f) - 0.7 * r * r * (3 - 2 * r)) * (1 - t * t);
  };
  const archAt = (z) => (lod === 0 ? D.arch || 0 : 0) * Math.max(0, 1 - ((z - (zRR + zFR) / 2) / ((zFR - zRR) * 0.62)) ** 2);
  const ws0 = zFR + 0.09 * (zFB - zFR);
  const ws1 = zFR + 0.9 * (zFB - zFR);
  const rw0 = zRB + 0.1 * (zRR - zRB);
  const rw1 = zRB + 0.88 * (zRR - zRB);
  // Black border of the glass (near bodies): over the glue at the edges, wider at the bottom.
  const fr = L.cabRows ? 0.055 : 0;
  const wsA = ws0 + fr * (ws1 - ws0);
  const wsB = ws1 - fr * 1.7 * (ws1 - ws0);
  const rwA = rw0 + fr * 1.7 * (rw1 - rw0);
  const rwB = rw1 - fr * (rw1 - rw0);
  const bp = D.door[0] + 0.05;
  const pillars = [bp, ...(D.pillars || [])];
  const keys = [zRB, zRR, zFR, zFB, ws0, ws1, rw0, rw1, D.cpillar];
  if (fr) keys.push(wsA, wsB, rwA, rwB);
  for (const p of pillars) keys.push(p - 0.045, p + 0.045);
  if (fr && D.quarter) keys.push(D.quarter - 0.016, D.quarter + 0.016);
  const zs = fillStations(keys.filter((z) => z >= zRB - 1e-6 && z <= zFB + 1e-6), L.cabStep);
  const grid = zs.map((z, i) => {
    const end = i === 0 || i === zs.length - 1;
    const h = end ? 0 : Math.max(0, outline(z) + archAt(z) - base(z));
    const yb = base(z) - 0.03;
    const yt = yb + h;
    const wb = wbAt(z);
    const wt = wb * (1 - D.cabinTaper);
    const rr = Math.min(0.08, h * 0.35, wt * 0.3);
    const crown = 0.03 * Math.min(1, h / 0.3);
    const top = yt - rr;
    const span = Math.max(0, top - yb);
    const xAt = (y) => (span > 0 ? wb + ((wt - wb) * (y - yb)) / span : wb);
    const half = [];
    const ys = L.cabRows ? [yb, yb + Math.min(0.065, span * 0.35), top] : [yb, top];
    if (L.cabRows) ys.splice(2, 0, yb + Math.min(0.065, span * 0.35) + (span - Math.min(0.065, span * 0.35)) * 0.5);
    for (const y of ys) half.push([xAt(y), y, z]);
    const cx = wt - rr;
    for (const a of L.cabCorners) half.push([cx + rr * Math.cos(a), top + rr * Math.sin(a), z]);
    for (const tt of L.cabTops) half.push([cx * tt, yt + crown * (1 - tt * tt), z]);
    if (bowed) for (const p of half) p[2] = bow(z, p[0]);
    return fullRing(half);
  });
  /** Height of the upper edge of the side windows, and half the width of the glass in the screens. */
  const eave = (z) => {
    const h = Math.max(0, outline(z) + archAt(z) - base(z));
    return base(z) - 0.03 + h - Math.min(0.08, h * 0.35);
  };
  const glassX = (z) => {
    const h = Math.max(0, outline(z) + archAt(z) - base(z));
    const wt = wbAt(z) * (1 - D.cabinTaper);
    return (wt - Math.min(0.08, h * 0.35, wt * 0.3)) * 0.965;
  };
  const nSide = (L.cabRows ? 4 : 2) - 1;
  const nCorner = L.cabCorners.length + 1;
  const K = grid[0].length;
  const H = (K + 1) / 2;
  const glass = CLEAR_C;
  const trim = col(TRIM);
  const zone = (i, k) => {
    const j = k < H - 1 ? k : K - 2 - k;
    const z = (zs[i] + zs[i + 1]) / 2;
    const inWs = z > ws0 && z < ws1;
    const inRw = z > rw0 && z < rw1;
    if (j >= nSide + nCorner) {
      const tj = j - nSide - nCorner;
      if (inWs) return fr && (tj === 0 || z < wsA || z > wsB) ? trim : glass;
      if (inRw && D.rearGlass !== false && !(D.rearNarrow && tj <= (fr ? 1 : 0))) return fr && (tj === 0 || z < rwA || z > rwB) ? trim : glass;
      if (z >= ws1) return trim;
      return PAINT;
    }
    if (j >= nSide) return PAINT;
    if (L.cabRows && j === 0) return trim;
    if (z < D.cpillar) return PAINT;
    for (const p of pillars) if (Math.abs(z - p) < 0.045) return trim;
    if (fr && D.quarter && Math.abs(z - D.quarter) < 0.016) return trim;
    return glass;
  };
  const t0 = out.pos.length;
  emitGrid(out, caster, grid, zone, 'cabin', (c) => c === CLEAR_C);
  if (inner) {
    // Headliner and pillar linings: the shell again, inset and facing in, so the cabin reads as
    // a closed room through the clear glass.
    const t1 = out.pos.length;
    const P = out.pos;
    const N = out.nrm;
    const Cc = out.col;
    const lining = col('#45423e');
    const v = (o) => [P[o] - N[o] * 0.022, P[o + 1] - N[o + 1] * 0.022, P[o + 2] - N[o + 2] * 0.022];
    const nv = (o) => [-N[o], -N[o + 1], -N[o + 2]];
    for (let i = t0; i < t1; i += 9) {
      if (Cc[i] === CLEAR_C.r && Cc[i + 1] === CLEAR_C.g && Cc[i + 2] === CLEAR_C.b) continue;
      inner.tri(v(i), v(i + 6), v(i + 3), lining, nv(i), nv(i + 6), nv(i + 3));
    }
  }
  const wbBase = (z) => Math.min(D.cabinW, S.shoulderX(z) - S.rsAt(z) * 0.42 - 0.015);
  return { zRB, zRR, zFR, zFB, roofY, ws0, ws1, rw0, rw1, wsA, wsB, rwA, rwB, eave, glassX, bow, wbAt: wbBase, wbIn: wbAt };
}

let GLASS_C = null;
let CLEAR_C = null;

// ---------------------------------------------------------------------------------------------
// Model assembly.

function lowerZoneFn(D, S) {
  const bump = D.bumper ? col(D.bumper.color) : null;
  const rock = D.rocker ? tint(D.rocker.color) : null;
  const white = col(WHITE);
  const bedC = col(PLASTIC);
  const zfA = D.axles[0] + S.Ra - 1e-3;
  const zrA = D.axles[1] - S.Ra + 1e-3;
  return (q) => {
    if (q.kind !== 'side') {
      if (q.kind === 'top' && D.bed !== undefined && q.z < D.bed) return bedC;
      return PAINT;
    }
    const front = q.z > zfA;
    const rear = q.z < zrA;
    if (bump && (front || rear) && q.ua1 <= (front ? D.bumper.f : D.bumper.r) + 1e-6) return bump;
    if (rock && q.ua1 <= D.rocker.rows + 1e-6) return rock;
    if (D.white && q.z > D.white[0] && q.z < D.white[1]) return white;
    return PAINT;
  };
}

/** Finely modelled bodies: a rubbing strip that stands out (not one that is only painted on). */
const moulded = (D) => !!D.fine && !!D.strip && D.strip.h < 0.06;
/** The pressed line along the sides under the windows, on the bodies that have one. */
const CREASE = { w: 0.011, h: 0.0045 };
const creased = (D) => !!D.fine && !D.white && !D.box && !hasEx(D, 'classic') && !hasEx(D, 'van');
const creaseAt = (S, z) => S.topLine(z) - S.rsAt(z) - 0.012;
const handleColor = (D) => (D.handle ? tint(D.handle) : hasEx(D, 'classic') ? col(CHROME) : PAINT);

function buildModel(model, lod, D = DEFS[model]) {
  const near = lod === 0;
  OFF_K = near ? 1 : 2.5;
  DENSE = near && !!D.fine && !hasEx(D, 'classic');
  const S = makeShape(D);
  const body = new Geo();
  const lights = new Geo();
  const brake = new Geo();
  const caster = new Caster();
  const [dz0, dz1, dy0, dy1] = D.door;
  const keys = [dz0, dz1, D.door[0] + 0.05];
  if (D.rearDoor) keys.push(D.rearDoor);
  if (D.white) keys.push(...D.white);
  if (D.bed !== undefined) keys.push(D.bed);
  lowerBody(S, lod, keys, body, caster, lowerZoneFn(D, S));
  const C = D.cabin ? cabinLoft(S, lod, body, caster, near ? body : null) : null;
  const roofY = C ? C.roofY : Math.max(...D.top.map((p) => p[1]));
  const yBase = D.sill;
  // Floor pan between the wheel arches: the dark underside seen below the sills, and the floor
  // the driver's feet rest on.
  const pan = floorPan(D, body, near && !!C);
  // Driver's seat fitted to this cabin (feet above the floor, hair under the roof).
  const fit = fitCabin(D, C, caster, pan);
  const seat = [D.seat[0], fit.y, D.seat[2]];
  const front = S.zf;
  const rear = S.zr;
  const dark = col(DARK);
  const chrome = col(CHROME);

  // Lamps: dark housing on the body, lens in the lights mesh, brake overlay.
  // Polar decals need radial rings so their flat facets follow the curved nose / tail.
  const lampRes = near ? [20, 4] : [8, 2];
  if (D.lamp.shape) shapedHead(KIT, D, body, lights, caster, near);
  else for (const [x, y] of D.head) {
    const P = D.lamp;
    if (P.round || P.square) {
      lampUnits(D, P, x, y, body, lights, caster, near);
      continue;
    }
    for (const sd of [1, -1]) {
      const sl = (P.slant || 0) * sd;
      if (near) headLamp(KIT, body, lights, caster, P, sd, x, y);
      else decal(lights, caster, 'f', blob(sd * x, y, P.rx, P.ry, P.n, sl), lampRes[0], lampRes[1], col('#dfe5ec'), 0.009);
      if (near && P.n < 6) {
        // Indicator under the outer end (beside the lamp where the bumper leaves no room).
        if (D.bar && !P.slant) decal(body, caster, sd > 0 ? 'l' : 'x', rect(S.zf - 0.2, S.zf - 0.06, y - 0.03, y + 0.03), 4, 1, col('#ff9a1a'), 0.008);
        else decal(body, caster, 'f', blob(sd * (x + P.rx * 0.55), y - P.ry - 0.04 + sl * P.rx * 0.55, P.rx * 0.3, 0.018, 4), 12, 2, col('#ff9a1a'), 0.007);
      }
    }
  }
  if (D.tailPanel) decal(body, caster, 'r', rect(-D.tailPanel[0], D.tailPanel[0], D.tailPanel[1], D.tailPanel[2]), near ? 24 : 4, near ? 5 : 1, col('#1b1c20'), 0.004);
  if (D.tlamp.shape) shapedTail(KIT, D, body, lights, brake, caster, near);
  else if (D.box?.kind === 'smooth') postLamps(KIT, D, S, body, lights, brake, near);
  else for (const [x, y] of D.tail) {
    const P = D.tlamp;
    for (const sd of [1, -1]) {
      if (near) {
        tailLamp(KIT, body, lights, brake, caster, P, sd, x, y);
        continue;
      }
      decal(lights, caster, 'r', blob(sd * x, y, P.rx, P.ry, P.n), lampRes[0], lampRes[1], col('#5a0d0d'), 0.009);
      decal(brake, caster, 'r', blob(sd * x, y, P.rx, P.ry, P.n), lampRes[0], lampRes[1], col('#ff1a1a'), 0.013);
    }
    if (P.bar) {
      decal(lights, caster, 'r', rect(-x + P.rx, x - P.rx, y - 0.012, y + 0.012), 6, 1, col('#5a0d0d'), 0.007);
      decal(brake, caster, 'r', rect(-x + P.rx, x - P.rx, y - 0.012, y + 0.012), 6, 1, col('#ff1a1a'), 0.011);
    }
  }
  // High-mounted brake light.
  if (C && near) {
    const yh = hasEx(D, 'pickup') || hasEx(D, 'suv') ? roofY - 0.06 : roofY - 0.1;
    decal(brake, caster, 'r', rect(-0.2, 0.2, yh - 0.018, yh + 0.018), 4, 1, col('#ff1a1a'), 0.008, { only: 'cabin' });
  }

  // Grille, intake, plates.
  const G = D.grille;
  if (G) {
    if (G.frame && near && !D.fine) decal(body, caster, 'f', blob(0, (G.y0 + G.y1) / 2, G.w + 0.03, (G.y1 - G.y0) / 2 + 0.03, G.n), 28, 5, col(G.frame), 0.005);
    decal(body, caster, 'f', blob(0, (G.y0 + G.y1) / 2, G.w, (G.y1 - G.y0) / 2, G.n), near ? 28 : 10, near ? 5 : 2, dark, 0.008);
    if (near && G.slats && !D.fine) {
      const sc = G.frame === CHROME ? chrome : col('#2c2f35');
      for (let k = 1; k <= G.count; k++) {
        if (G.slats === 'h') {
          const yy = G.y0 + ((G.y1 - G.y0) * k) / (G.count + 1);
          decal(body, caster, 'f', rect(-G.w * 0.92, G.w * 0.92, yy - 0.008, yy + 0.008), 14, 1, sc, 0.011);
        } else {
          const xx = -G.w + (2 * G.w * k) / (G.count + 1);
          decal(body, caster, 'f', rect(xx - 0.008, xx + 0.008, G.y0 + 0.02, G.y1 - 0.02), 1, 3, sc, 0.011);
        }
      }
    }
  }
  mouths(KIT, D, body, caster, near);
  for (const [end, b] of [['f', D.bar], ['r', D.barR]]) if (b) bumperBar(D, S, body, end, b, near);
  if (near && D.plateF) plate(body, caster, 'f', D.plateF, S);
  if (near && D.plateR) plate(body, caster, 'r', D.plateR);
  if (!near) {
    if (D.plateF) decal(body, caster, 'f', rect(-0.26, 0.26, D.plateF - 0.06, D.plateF + 0.06), 1, 1, col('#e8e8e8'), 0.007);
    if (D.plateR) decal(body, caster, 'r', rect(-0.26, 0.26, D.plateR - 0.06, D.plateR + 0.06), 1, 1, col('#e8e8e8'), 0.007);
  }
  if (near && D.fog) {
    // Fog lamps in dark bumper housings beside the plate.
    for (const sd of [1, -1]) {
      decal(body, caster, 'f', blob(sd * D.fog[0], D.fog[1], 0.12, 0.04, 4), 16, 3, dark, 0.006);
      decal(body, caster, 'f', blob(sd * (D.fog[0] + 0.03), D.fog[1], 0.035, 0.026, 2), 10, 2, col('#d9dcd2'), 0.009);
    }
  }

  // Doors: openings on the body, panel on its own mesh (left side, hinge at the front edge; the
  // passenger's door is its mirror image, see template).
  const doorTop = (z) => Math.min(dy1, S.topLine(z) - 0.025);
  const doorGeo = new Geo();
  const doorColor = D.white ? col(WHITE) : PAINT;
  let hingeX = S.halfW;
  if (near) {
    for (const ax of ['l', 'x']) decal(body, caster, ax, (u, v) => {
      const z = dz0 + (dz1 - dz0) * u;
      return [z, dy0 + (doorTop(z) - dy0) * v];
    }, 8, 4, col('#1c1d21'), 0.003, { only: 'lower' });
    hingeX = buildDoor(D, S, caster, doorGeo, doorTop, doorColor, TRIMS[model]);
  }

  // Seams, handles, mirrors, wipers, exhausts, fuel flap.
  if (near) {
    details(D, S, C, body, caster, doorTop);
    if (C) carDetails({ ...KIT, has: (n) => hasEx(D, n) }, D, S, C, body, caster);
  }
  // The steering wheel is its own small mesh (it turns with the steering).
  const steer = near && C ? new Geo() : null;
  const wheelAt = C ? steering(S, C, caster, steer, seat, fit.k) : null;
  // What moves with the driver's door besides its panel: the mirror, the strip under the window.
  const sill = near && C ? new Geo() : null;
  mirrors(D, S, C, body, near, sill);
  if (D.guards && near) {
    // Black guards let into the painted bumpers (on the sides the rubbing strip goes on).
    const [x0, x1, y, h] = D.guards;
    const guard = (ax, a, b) => {
      if (D.fine) bead(body, caster, ax, line([a, y], [b, y], 14), h / 2, 0.012, tint('#1c1d20'), { segs: 6 });
      else decal(body, caster, ax, rect(a, b, y - h / 2, y + h / 2), 10, 1, tint('#1c1d20'), 0.009, { only: 'lower' });
    };
    for (const sd of [1, -1]) for (const ax of ['f', 'r']) guard(ax, sd * x0, sd * x1);
  }
  if (D.strip && near && !moulded(D)) {
    // Rubbing strip along the sides (the front doors carry their own length of it).
    const st = D.strip;
    for (const ax of ['l', 'x']) decal(body, caster, ax, rect(S.zr + 0.2, S.zf - 0.16, st.y - st.h / 2, st.y + st.h / 2), 60, 1, tint(st.color, 0.8), 0.008, { only: 'lower' });
  }
  extras(D, S, C, body, lights, caster, near, roofY);
  if (near && D.fine && !hasEx(D, 'classic')) fineParts(D, S, C, body, lights, caster, { PAINT, tint, creased: creased(D), creaseAt, CREASE });
  // The inside: the bodywork is cut open under the windows and behind the driver's door, and a
  // room built in. (Last, so that nothing drawn on the body is left hanging in the openings.)
  let cabin = null;
  const pane = new Geo(); // the window of the passenger's door
  if (near && C) {
    const L = planCabin(model, D, S, C, seat, fit.k, wheelAt, pan, roofUnder(C, caster));
    // Trim over what is left of the bodywork inside: the parcel shelf and the scuttle under the glass.
    const z0 = C.zRB + 0.02;
    const z1 = C.zFB - 0.02;
    body.cls = SURF.soft;
    decal(body, caster, 't', (u, v) => {
      const z = z0 + (z1 - z0) * v;
      return [(u * 2 - 1) * (C.wbIn(z) - 0.012), z];
    }, 6, 14, col(TRIMS[model].dash), 0.006, { only: 'lower' });
    body.cls = null;
    openBody(body, L, doorTop);
    let K = body.col;
    const isGlass = (v) => K[v] === CLEAR_C.r && K[v + 1] === CLEAR_C.g && K[v + 2] === CLEAR_C.b;
    openWindow(body, L, doorTop, isGlass, 1, sill, null);
    K = body.col;
    openWindow(body, L, doorTop, isGlass, -1, null, pane);
    buildRoom(body, L, doorTop, (z, y) => sideX(caster, 'l', z, y)?.p[0], sill);
    cabin = new Geo();
    cabin.info = buildFurniture(cabin, L);
    const card = new Geo();
    card.shade = (p) => 0.62 + 0.38 * Math.min(1, Math.max(0, (p[1] - dy0) / (dy1 - dy0)));
    doorCard(card, L, 1, L.dz0, L.dz1, (z) => (sideX(caster, 'l', z, (dy0 + dy1) / 2)?.p[0] ?? S.halfW) - 0.04);
    doorGeo.append(card, [-hingeX, 0, -dz1]);
    doorGeo.append(sill, [-hingeX, 0, -dz1]);
  }

  // Variant with a seated NPC driver merged in (no extra draw call); built per paint.
  return { D, S, body, lights, brake, door: doorGeo, pane, hingeX, roofY, yBase, front, rear, wheelAt, steer, seat, sitLow: fit.k, cabin };
}

/** Dark floor pan under the cabin, between the wheel arches. Returns its extent. */
function floorPan(D, body, open) {
  const y0 = Math.max(0.1, D.sill - 0.16);
  const y1 = D.sill + 0.03;
  const hw = Math.min(D.track - D.wheelW / 2 - 0.06, D.W / 2 - 0.15);
  const z0 = D.axles[1] + D.wheelR + 0.12;
  const z1 = D.axles[0] - D.wheelR * 0.8;
  if (z1 - z0 < 0.4 || y1 - y0 < 0.04) return null;
  // (With a room above it only its underside is left: see Cabin.js.)
  const h = open ? 0.012 : y1 - y0;
  body.box([0, y0 + h / 2, (z0 + z1) / 2], [hw * 2, h, z1 - z0], col('#141518'));
  return { y0, z0, z1 };
}

/**
 * Room for the driver: the underside of the roof over the head (the head sits a little behind
 * the hips when reclined) and the lowest floor under the seat and pedals.
 */
function fitCabin(D, C, caster, pan) {
  const [sx, sy, sz] = D.seat;
  const roofOver = (dz) => {
    let roof = Infinity;
    for (let z = sz + dz - 0.1; z <= sz + dz + 0.101; z += 0.04) {
      for (const x of [sx - 0.06, sx, sx + 0.06]) {
        const h = caster.cast(caster.candidates('t', x - 0.01, x + 0.01, z - 0.01, z + 0.01, C ? 'cabin' : 'lower'), 't', x, z);
        if (h) roof = Math.min(roof, h.p[1]);
      }
    }
    return (Number.isFinite(roof) ? roof : C ? C.roofY : D.sill + 1.6) - 0.02;
  };
  const floorUpTo = (dz) => {
    let floor = -Infinity;
    for (let z = sz - 0.1; z <= sz + dz + 0.001; z += 0.04) {
      let low = pan && z >= pan.z0 && z <= pan.z1 ? pan.y0 : Infinity;
      const h = caster.cast(caster.candidates('b', sx - 0.01, sx + 0.01, z - 0.01, z + 0.01, 'lower'), 'b', sx, z);
      // (Inside an open wheel arch the only hit is the body top: no floor there.)
      if (h && h.p[1] < D.sill + 0.45) low = Math.min(low, h.p[1]);
      if (Number.isFinite(low)) floor = Math.max(floor, low);
    }
    return (Number.isFinite(floor) ? floor : D.sill) + 0.02;
  };
  return fitSeat(floorUpTo, roofOver, sy);
}

/** A box spanning a -> b (a limb or a strut) of cross-section w x h. */
function strut(g, a, b, w, h, color) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize());
  const m = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(w, h, len));
  g.add(UNIT_BOX, m, color);
}

/** A tapering round limb from a to b. */
function limb(g, a, b, r0, r1, color) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  LIMB ||= new THREE.CylinderGeometry(1, 1, 1, 9, 1, true);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  const from = g.pos.length;
  g.add(LIMB, new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(r0, len, r0)), color);
  for (let i = from; i < g.pos.length; i += 3) {
    const t = Math.min(1, Math.max(0, ((g.pos[i] - a[0]) * d.x + (g.pos[i + 1] - a[1]) * d.y + (g.pos[i + 2] - a[2]) * d.z) / len));
    const k = (r0 + (r1 - r0) * t) / r0;
    for (const [j, c, n] of [[0, a[0], d.x], [1, a[1], d.y], [2, a[2], d.z]]) {
      const axis = c + n * t * len;
      g.pos[i + j] = axis + (g.pos[i + j] - axis) * k;
    }
  }
}
let LIMB = null;
let TORUS = null;
let SPHERE = null;
/** Steering wheel: rim radius and tilt (about the car's x axis, top away from the driver). */
export const STEER_R = 0.17;
export const STEER_TILT = 0.42;
/** The hero's height scale (the seat is fitted to the player). */
const HERO_H = 1.03;

/** The underside of the roof lining over (x, z). */
const roofUnder = (C, caster) => (x, z) => {
  const h = caster.cast(caster.candidates('t', x - 0.01, x + 0.01, z - 0.01, z + 0.01, 'cabin'), 't', x, z);
  return h ? h.p[1] - 0.06 : C.roofY - 0.08;
};

/**
 * Steering wheel: returns its centre (drivers' hands go there), an easy reach from the shoulders
 * with the elbows bent, and builds it into `steer`, in its own frame (centre at the origin, rim in
 * the XY plane), so the car can turn it about its column (z) and tilt it by STEER_TILT.
 */
function steering(S, C, caster, steer, [sx, sy, sz], low) {
  const P = seatPose(low);
  const hipY = sy + (0.95 + SIT_HIP_Y) * HERO_H;
  const shY = hipY + 0.48 * HERO_H * Math.cos(P.recline - 0.05);
  const shZ = sz - 0.48 * HERO_H * Math.sin(P.recline - 0.05);
  const wz = Math.min(shZ + 0.44, C.zFB - 0.4);
  // (Clear of the thighs; its rim still shows over the beltline from outside.)
  const wy = Math.min(Math.max(shY - 0.14, S.topLine(wz) - 0.045), roofUnder(C, caster)(sx, wz) - 0.3);
  if (!steer) return [sx, wy, wz];
  if (!TORUS) {
    TORUS = new THREE.TorusGeometry(STEER_R, 0.0165, 8, 30);
    SPHERE = new THREE.SphereGeometry(1, 10, 7);
  }
  const rim = col('#1b1c1f');
  const pad = col('#26282c');
  const I = new THREE.Quaternion();
  steer.cls = SURF.soft;
  steer.add(TORUS, new THREE.Matrix4(), rim);
  // Three flat spokes swelling into the horn pad, a badge in its middle.
  for (const [lx, ly] of [[0.162, 0.012], [-0.162, 0.012], [0, -0.162]]) {
    strut(steer, [lx * 0.3, ly * 0.3, 0.02], [lx, ly, 0.002], ly < -0.1 ? 0.046 : 0.034, 0.012, pad);
    steer.cls = SURF.metal;
    strut(steer, [lx * 0.5, ly * 0.5, 0.008], [lx * 0.86, ly * 0.86, -0.0035], 0.012, 0.008, col('#8f949b'));
    steer.cls = SURF.soft;
  }
  steer.add(SPHERE, new THREE.Matrix4().compose(new THREE.Vector3(0, -0.006, 0.012), I, new THREE.Vector3(0.07, 0.056, 0.03)), pad);
  steer.cls = SURF.metal;
  steer.add(SPHERE, new THREE.Matrix4().compose(new THREE.Vector3(0, -0.004, -0.014), I, new THREE.Vector3(0.017, 0.013, 0.006)), col('#a9aeb5'));
  steer.cls = null;
  return [sx, wy, wz];
}

/** A colour from a definition; 'paint' is the car's own paint, a little darker by f. */
function tint(c, f = 1) {
  return c === 'paint' ? (f === 1 ? PAINT : paintF(f)) : col(c);
}

/**
 * A bumper as a real bar: it follows the plan of the car's end at height b.y, stands b.out proud
 * of the body and wraps b.wrap round the sides. Options: strip (black insert), over (chrome
 * overriders at +-x), plate (the number plate is bolted to the bar).
 */
function bumperBar(D, S, body, end, b, near) {
  const front = end === 'f';
  const zEnd = front ? S.zf : S.zr;
  const s = front ? -1 : 1; // from the end towards the middle of the car
  const r = front ? S.crF : S.crR;
  const sq = 2 / (D.square ?? 3);
  const nA = near ? (D.fine ? 18 : 9) : 3;
  const half = [];
  if (b.wrap > r + 0.02) half.push([S.halfW, b.wrap]);
  for (let i = 0; i <= nA; i++) {
    const a = (Math.PI / 2) * (1 - i / nA);
    const d = r * (1 - Math.pow(Math.max(0, Math.cos(a)), sq));
    if (d > b.wrap + 1e-6) continue;
    half.push([S.halfW * Math.pow(Math.max(0, Math.sin(a)), sq), d]);
  }
  const nx = near ? 4 : 1;
  const last = half[half.length - 2];
  half.pop();
  for (let i = 1; i <= nx; i++) half.push([last[0] * (1 - i / nx), 0]);
  const line = half.map(([x, d]) => {
    const z = zEnd + s * d;
    const t = S.topLine(z);
    const ua = Math.min(1, Math.max(0, (b.y - S.bot(z)) / Math.max(0.05, t - S.rsAt(z) - S.bot(z))));
    return [x * S.fOf(ua) - 0.004, z + (d < 0.35 ? S.zShift(z, ua) : 0)];
  });
  const full = [...line, ...line.slice(0, -1).reverse().map(([x, z]) => [-x, z])];
  // Outward normals of the plan line.
  const out = full.map((p, i) => {
    const a = full[Math.max(0, i - 1)];
    const c = full[Math.min(full.length - 1, i + 1)];
    const tx = c[0] - a[0];
    const tz = c[1] - a[1];
    const l = Math.hypot(tx, tz) || 1;
    return front ? [tz / l, -tx / l] : [-tz / l, tx / l];
  });
  const h = b.h / 2;
  const o = b.out;
  const prof = near && D.fine
    ? [[-0.012, h * 0.9], [o * 0.3, h], [o * 0.62, h * 0.98], [o * 0.82, h * 0.86], [o * 0.94, h * 0.64], [o, h * 0.34], [o * 1.01, 0], [o, -h * 0.34], [o * 0.94, -h * 0.64], [o * 0.82, -h * 0.86], [o * 0.62, -h * 0.98], [o * 0.3, -h], [-0.012, -h * 0.9]]
    : near
    ? [[-0.01, h], [o * 0.75, h], [o * 0.95, h * 0.82], [o, h * 0.4], [o, -h * 0.4], [o * 0.95, -h * 0.82], [o * 0.75, -h], [-0.01, -h]]
    : [[-0.01, h], [o, h * 0.9], [o, -h * 0.9], [-0.01, -h]];
  const c = tint(b.color);
  const ins = col('#131416');
  const grid = full.map(([x, z], i) => {
    // (The ends of the bar close onto the body.)
    const k = i === 0 || i === full.length - 1 ? 0.3 : 1;
    return prof.map(([p, y]) => [x + out[i][0] * p * k, b.y + y, z + out[i][1] * p * k]);
  });
  const g = front ? grid : grid.map((row) => row.slice().reverse());
  const mid = (prof.length - 1) / 2 - 0.5;
  emitGrid(body, NO_CAST, front ? g.map((row) => row.slice().reverse()) : g.map((row) => row.slice().reverse()), (i, k) => (b.strip && near && k === mid ? ins : c), 'bar', () => false);
  const zo = zEnd + (front ? 1 : -1) * (o + S.zShift(zEnd, 0.4) * (front ? 1 : -1));
  const f = front ? 1 : -1;
  if (b.over && near && D.fine) for (const sd of [1, -1]) {
    pod(body, [sd * b.over, b.y + 0.004, zo - f * 0.008], [0.066, b.h * 1.95, 0.075], c, 3.6);
    pod(body, [sd * b.over, b.y + 0.004, zo + f * 0.02], [0.03, b.h * 1.5, 0.034], ins, 3.6);
  } else if (b.over) for (const sd of [1, -1]) body.box([sd * b.over, b.y, zo - f * 0.01], [0.055, b.h * 1.7, 0.05], c);
  if (b.plate && near) {
    plateAt(body, b.y, zo, f);
  } else if (b.plate) body.box([0, b.y, zo + f * 0.01], [0.52, 0.11, 0.02], col('#e8e8e8'));
}
const NO_CAST = { add() {} };
/** The drawing tools handed to CarDetails.js. */
const KIT = { decal, blob, rect, sideX, PAINT, paintF, CHROME, tint };

/** Headlamps as units standing out of the grille: round with a chrome bezel, or square. */
function lampUnits(D, P, x, y, body, lights, caster, near) {
  for (const sd of [1, -1]) {
    const h = caster.cast(caster.candidates('f', sd * x - 0.02, sd * x + 0.02, y - 0.02, y + 0.02, 'lower'), 'f', sd * x, y);
    if (!h) continue;
    const z = h.p[2];
    if (P.round && near && D.fine) {
      roundLamp(body, lights, sd * x, y, z, P.rx);
    } else if (P.round) {
      body.cyl([sd * x, y, z + 0.008], P.rx + 0.02, 0.05, 'z', col(CHROME), near ? 20 : 8);
      if (near) body.cyl([sd * x, y, z + 0.032], P.rx + 0.004, 0.006, 'z', col('#3a3d42'), 20);
      if (near) body.cls = LENS_SURF;
      (near ? body : lights).add(near ? LENS : LENS_FAR, new THREE.Matrix4().compose(new THREE.Vector3(sd * x, y, z + 0.031), new THREE.Quaternion(), new THREE.Vector3(P.rx, P.ry, 0.026)), col('#cfd6de'));
      body.cls = null;
      if (near) lights.add(LENS, new THREE.Matrix4().compose(new THREE.Vector3(sd * x, y, z + 0.04), new THREE.Quaternion(), new THREE.Vector3(P.rx * 0.36, P.ry * 0.36, 0.021)), col('#fff6dc'));
    } else {
      body.box([sd * x, y, z + 0.008], [P.rx * 2 + 0.03, P.ry * 2 + 0.03, 0.04], col('#8f949b'));
      if (!near) {
        lights.box([sd * x, y, z + 0.022], [P.rx * 2, P.ry * 2, 0.02], col('#cfd6de'));
        continue;
      }
      body.cls = LENS_SURF;
      body.box([sd * x, y, z + 0.022], [P.rx * 2, P.ry * 2, 0.02], col('#aeb8c3'));
      for (let k = -2; k <= 2; k++) body.box([sd * x + k * P.rx * 0.38, y, z + 0.0325], [0.004, P.ry * 1.9, 0.002], col('#8b959f'));
      body.cls = null;
      lights.box([sd * x, y, z + 0.029], [P.rx * 0.62, P.ry * 0.7, 0.01], col('#fff6dc'));
    }
  }
}
const LENS = new THREE.SphereGeometry(1, 16, 8);
const LENS_FAR = new THREE.SphereGeometry(1, 8, 4);

/** A flat number plate screwed to the nose or tail at height y, clear of the curved panel. */
function plate(body, caster, ax, y, S = null) {
  const f = ax === 'f' ? 1 : -1;
  let z = -Infinity;
  for (const x of [-0.16, 0, 0.16]) {
    for (const dy of [-0.05, 0, 0.05]) {
      const h = caster.cast(caster.candidates(ax, x - 0.02, x + 0.02, y + dy - 0.02, y + dy + 0.02, 'lower'), ax, x, y + dy);
      if (h) z = Math.max(z, h.p[2] * f);
    }
  }
  // (The same place on the plain and on the finely modelled nose, whose middle stands further out.)
  if (S) for (const dy of [-0.05, 0, 0.05]) {
    const ua = (y + dy - S.bot(S.zf)) / Math.max(0.05, S.topLine(S.zf) - S.rsAt(S.zf) - S.bot(S.zf));
    if (ua > 0 && ua < 1) z = Math.max(z, S.zf + S.zShift(S.zf, ua));
  }
  if (Number.isFinite(z)) plateAt(body, y, z * f, f);
}

/** The plate itself, its back at z, facing f (+1 forwards, -1 backwards). */
function plateAt(body, y, z, f) {
  body.box([0, y, z + f * 0.004], [0.54, 0.125, 0.012], col('#1d1f24'));
  body.box([0, y, z + f * 0.009], [0.51, 0.104, 0.012], col('#f2f2f2'));
  // What is written on it is drawn by Plates.js.
  (body.plates ||= []).push({ y, z: z + f * 0.0185, f, w: 0.51, h: 0.104 });
}

/** Door panel geometry (relative to the hinge) and its hinge x. */
function buildDoor(D, S, caster, g, doorTop, doorColor, trim) {
  const [dz0, dz1, dy0] = D.door;
  const gap = 0.006;
  const off = 0.011;
  // Grid columns / rows (absolute), including stripe / checker boundaries so colours stay crisp.
  const zk = [dz0 + gap, dz1 - gap];
  const yk = [dy0 + gap, D.door[3]];
  const bands = doorBands(D);
  for (const b of bands) {
    yk.push(b.y0, b.y1);
    if (b.cell) for (let z = b.z0; z < dz1; z += b.cell) if (z > dz0 + gap && z < dz1 - gap) zk.push(z);
  }
  const zs = fillStations(zk, D.fine ? 0.09 : 0.16);
  const ysAbs = fillStations(yk, D.fine ? 0.035 : 0.12);
  const cands = caster.candidates('l', dz0 - 0.1, dz1 + 0.1, dy0 - 0.1, D.door[3] + 0.1, 'lower');
  const pts = [];
  for (const y of ysAbs) {
    const row = [];
    for (const z of zs) {
      const yy = Math.min(y, doorTop(z) - gap);
      const h = caster.cast(cands, 'l', z, yy);
      row.push(h ? { p: [h.p[0] + h.n[0] * off, h.p[1], h.p[2]], n: h.n, z, y: yy } : null);
    }
    pts.push(row);
  }
  const mid = caster.cast(cands, 'l', dz1 - gap, (dy0 + doorTop(dz1)) / 2);
  const hingeX = (mid ? mid.p[0] : S.halfW) + off;
  const inner = col(trim ? trim.card : '#2a2b30').clone();
  const edge = D.white ? col('#b9bcc2') : paintF(0.6);
  const colorAt = (z, y) => {
    for (const b of bands) {
      if (y > b.y0 && y < b.y1) {
        if (!b.cell) return b.color;
        const k = Math.floor((z - b.z0) / b.cell + 1e-6);
        return (k + b.row) % 2 ? b.color : b.alt;
      }
    }
    return doorColor;
  };
  const rows = pts.length;
  const cols = zs.length;
  const T = (p) => [p[0] - hingeX, p[1], p[2] - dz1];
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = pts[j][i];
      const b = pts[j][i + 1];
      const c = pts[j + 1][i + 1];
      const d = pts[j + 1][i];
      if (!a || !b || !c || !d) continue;
      const colr = colorAt((a.z + b.z) / 2, (a.y + d.y) / 2);
      g.triFacing(T(a.p), T(b.p), T(c.p), colr, [1, 0, 0], a.n, b.n, c.n);
      g.triFacing(T(a.p), T(c.p), T(d.p), colr, [1, 0, 0], a.n, c.n, d.n);
      // Inner trim panel.
      const ia = T([a.p[0] - 0.05, a.p[1], a.p[2]]);
      const ib = T([b.p[0] - 0.05, b.p[1], b.p[2]]);
      const ic = T([c.p[0] - 0.05, c.p[1], c.p[2]]);
      const id = T([d.p[0] - 0.05, d.p[1], d.p[2]]);
      g.cls = SURF.cloth;
      g.shade = (p) => 0.62 + 0.38 * Math.min(1, Math.max(0, (p[1] - dy0) / (D.door[3] - dy0)));
      g.triFacing(ia, ib, ic, inner, [-1, 0, 0]);
      g.triFacing(ia, ic, id, inner, [-1, 0, 0]);
      g.cls = g.shade = null;
    }
  }
  // Edges (thickness).
  const strip = (list, dir) => {
    for (let k = 0; k < list.length - 1; k++) {
      const a = list[k];
      const b = list[k + 1];
      if (!a || !b) continue;
      const A = T(a.p);
      const B = T(b.p);
      const A2 = T([a.p[0] - 0.05, a.p[1], a.p[2]]);
      const B2 = T([b.p[0] - 0.05, b.p[1], b.p[2]]);
      g.triFacing(A, B, B2, edge, dir);
      g.triFacing(A, B2, A2, edge, dir);
    }
  };
  strip(pts[0], [0, -1, 0]);
  strip(pts[rows - 1], [0, 1, 0]);
  strip(pts.map((r) => r[0]), [0, 0, -1]);
  strip(pts.map((r) => r[cols - 1]), [0, 0, 1]);
  // Handle and lock.
  const hz = dz0 + 0.2;
  const hy = doorTop(hz) - 0.13;
  const hh = caster.cast(cands, 'l', hz, hy);
  if (hh) {
    const p = T([hh.p[0] + off + 0.012, hh.p[1], hh.p[2]]);
    if (D.fine) lever(g, [p[0] - 0.012, p[1], p[2]], 1, handleColor(D));
    else {
      g.box(p, [0.024, 0.035, 0.17], col(CHROME));
      g.box([p[0] - 0.008, p[1], p[2]], [0.012, 0.05, 0.2], col('#1d1f23'));
    }
  }
  const to = { move: [off - hingeX, 0, -dz1] };
  if (moulded(D)) bead(g, caster, 'l', line([dz0 + gap, D.strip.y], [dz1 - gap, D.strip.y], 13), D.strip.h / 2, 0.009, tint(D.strip.color, 0.8), to);
  if (creased(D)) bead(g, caster, 'l', line([dz0 + gap, 0], [dz1 - gap, 0], 13).map(([z]) => [z, creaseAt(S, z)]), CREASE.w, CREASE.h, doorColor, { ...to, segs: 4 });
  return hingeX;
}

/** Colour bands that run across the door (taxi checker, police stripe). */
function doorBands(D) {
  if (moulded(D)) return [];
  if (D.strip) return [{ y0: D.strip.y - D.strip.h / 2, y1: D.strip.y + D.strip.h / 2, color: tint(D.strip.color, 0.8) }];
  if (hasEx(D, 'taxi')) {
    return [
      { y0: 0.57, y1: 0.63, cell: 0.125, z0: -1.75, color: col('#111111'), alt: col('#f2f2f2'), row: 0 },
      { y0: 0.63, y1: 0.69, cell: 0.125, z0: -1.75, color: col('#111111'), alt: col('#f2f2f2'), row: 1 },
    ];
  }
  if (hasEx(D, 'police')) return [{ y0: 0.6, y1: 0.66, color: col('#1d3f9a') }];
  return [];
}

/** Surface x on a side at (z, y). */
function sideX(caster, ax, z, y) {
  const c = caster.candidates(ax, z - 0.05, z + 0.05, y - 0.05, y + 0.05, 'lower');
  return caster.cast(c, ax, z, y);
}

function details(D, S, C, body, caster, doorTop) {
  const seam = col('#121316');
  const [dz0, dz1, dy0] = D.door;
  const line = (ax, z, y0, y1) => decal(body, caster, ax, (u, v) => [z + (u - 0.5) * 0.012, y0 + (Math.min(y1, doorTop(z)) - y0) * v], 1, 4, seam, 0.004, { only: 'lower' });
  const hline = (ax, z0, z1, y) => decal(body, caster, ax, rect(z0, z1, y - 0.006, y + 0.006), 6, 1, seam, 0.004, { only: 'lower' });
  const handle = (ax, z, y) => {
    const h = sideX(caster, ax, z, y);
    if (!h) return;
    const sd = ax === 'l' ? 1 : -1;
    if (D.fine) return void lever(body, h.p, sd, handleColor(D));
    body.box([h.p[0] + sd * 0.012, h.p[1], h.p[2]], [0.024, 0.035, 0.17], col(CHROME));
  };
  const top = D.door[3];
  // Rear doors on four-door bodies.
  if (D.rearDoor) {
    for (const ax of ['l', 'x']) {
      line(ax, D.rearDoor, dy0, top);
      line(ax, dz0 - 0.004, dy0, top);
      hline(ax, D.rearDoor, dz0, dy0);
      handle(ax, D.rearDoor + 0.2, doorTop(D.rearDoor + 0.2) - 0.13);
    }
  }
  // Fuel flap (right rear quarter).
  const fz = D.axles[1] + S.Ra + 0.22;
  if (fz < dz0 - 0.1 && (!D.rearDoor || fz < D.rearDoor - 0.05)) {
    const fy = S.topLine(fz) - 0.16;
    decal(body, caster, 'x', blob(fz, fy, 0.07, 0.07, 3), 12, 1, paintF(0.78), 0.004, { only: 'lower' });
  }
  // Wipers resting at the base of the windshield.
  if (C && !D.fine) {
    const zw = C.ws1 - 0.05 - 0.1 * (C.ws1 - C.ws0);
    for (const [x0, x1] of [[-0.62, -0.06], [0.04, 0.56]]) {
      decal(body, caster, 't', quadMap([x0, zw], [x1, zw + 0.06], [x1, zw + 0.075], [x0, zw + 0.015]), 6, 1, col('#0d0e10'), 0.008, { glass: true });
    }
  }
  // Exhausts.
  for (const [x, dy] of D.exhaust || []) {
    const y = S.bot(S.zr + 0.04) + dy;
    body.cyl([x, y, S.zr + 0.05], 0.042, 0.2, 'z', col('#a9aeb5'), D.fine ? 20 : 10);
    body.cyl([x, y, S.zr - 0.05], 0.03, 0.006, 'z', col('#0a0a0a'), D.fine ? 20 : 10);
  }
}

function mirrors(D, S, C, skin, near, door) {
  let z;
  let y;
  let x;
  if (C) {
    z = Math.min(C.zFB - 0.26, D.door[1] - 0.06);
    y = S.topLine(z) + 0.1;
    x = C.wbAt(z) - 0.01;
  } else {
    z = 1.62;
    y = 1.62;
    x = S.halfW - 0.04;
  }
  const big = hasEx(D, 'van') || hasEx(D, 'pickup');
  const hs = big ? [0.11, 0.22, 0.1] : [0.19, 0.11, 0.11];
  const cap = new THREE.SphereGeometry(0.5, near ? (D.fine ? 22 : 10) : 6, near ? (D.fine ? 14 : 6) : 4);
  // (Where the doors are separate, the passenger's is the mirror image of the driver's.)
  for (const sd of door ? [1] : [1, -1]) {
    const body = door || skin;
    const hx = sd * (x + 0.07 + hs[0] / 2);
    body.box([sd * (x + 0.045), y - 0.025, z + 0.01], [0.09, 0.03, 0.07], col(TRIM));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(hx, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sd * 0.12, 0)), new THREE.Vector3(hs[0], hs[1], hs[2] * 1.6));
    // Half ellipsoid shell facing forward plus a flat glass on the back.
    body.add(halfSphere(cap), m, hasEx(D, 'classic') ? col(CHROME) : PAINT);
    body.box([hx, y, z - 0.002], [hs[0] * 0.99, hs[1] * 0.99, 0.006], col(TRIM), [0, sd * 0.12, 0]);
    if (near) body.box([hx + sd * 0.003, y, z - 0.007], [hs[0] * 0.84, hs[1] * 0.76, 0.006], col('#8496a8'), [0, sd * 0.12, 0]);
  }
}

/** «تاکسی» for the roof sign, rasterised from the game font. */
const TAXI_FA = [
  '......................##.#.....',
  '....................###..#.....',
  '...................##....#..#.#',
  '...................##....#.....',
  '.....................#...#....#',
  '..........#..#..#.....#..#....#',
  '#.........#..#..#.....#..#....#',
  '#.......##########...##..##..##',
  '#...#####..##.##.#####....####.',
  '#......#.......................',
  '##...##........................',
  '..####.........................',
];

const HALF_CACHE = new Map();
/** Front half (z >= 0) of a sphere geometry. */
function halfSphere(g) {
  let h = HALF_CACHE.get(g.parameters.widthSegments);
  if (h) return h;
  const src = g.toNonIndexed();
  const P = src.attributes.position;
  const N = src.attributes.normal;
  const pos = [];
  const nrm = [];
  for (let i = 0; i < P.count; i += 3) {
    let keep = true;
    for (let k = 0; k < 3; k++) if (P.getZ(i + k) < -1e-6) keep = false;
    if (!keep) continue;
    for (let k = 0; k < 3; k++) {
      pos.push(P.getX(i + k), P.getY(i + k), P.getZ(i + k));
      nrm.push(N.getX(i + k), N.getY(i + k), N.getZ(i + k));
    }
  }
  h = new THREE.BufferGeometry();
  h.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  h.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  HALF_CACHE.set(g.parameters.widthSegments, h);
  return h;
}

function extras(D, S, C, body, lights, caster, near, roofY) {
  for (const ex of [].concat(D.extras || [])) extrasOne(ex, D, S, C, body, lights, caster, near, roofY);
}

function extrasOne(ex, D, S, C, body, lights, caster, near, roofY) {
  const trim = col(TRIM);
  const chrome = col(CHROME);
  const dark = col(DARK);
  const white = col('#f2f2f2');
  if (ex === 'samand') {
    // A chrome strip across the boot over the plate.
    if (near) decal(body, caster, 'r', rect(-0.4, 0.4, D.plateR + 0.1, D.plateR + 0.13), 8, 1, chrome, 0.01);
  } else if (ex === 'classic') {
    if (near) {
      // Chrome drip rails and window line, a bonnet crease, wing repeaters and a boot handle.
      const z0 = C.zRB + 0.1;
      const z1 = C.zFB - 0.1;
      for (const ax of ['l', 'x']) {
        decal(body, caster, ax, (u, v) => {
          const z = z0 + (z1 - z0) * u;
          return [z, S.topLine(z) + 0.004 + 0.022 * v];
        }, 24, 1, chrome, 0.006, { only: 'cabin' });
      }
      if (D.fine) classicParts(D, S, C, body, lights, caster);
      else {
        decal(body, caster, 't', rect(-0.012, 0.012, 1.0, S.zf - 0.1), 1, 8, chrome, 0.007, { only: 'lower' });
        body.box([0, 0.8, S.zr - 0.012], [0.2, 0.03, 0.025], chrome);
        for (const sd of [1, -1]) {
          const h = caster.cast(caster.candidates(sd > 0 ? 'l' : 'x', 1.7, 1.8, 0.65, 0.75, 'lower'), sd > 0 ? 'l' : 'x', 1.75, 0.72);
          if (h) body.box([h.p[0], 0.72, 1.75], [0.03, 0.03, 0.07], col('#ff9a1a'));
        }
      }
    }
    // Amber lamps under the headlamps, over the bumper.
    if (!near || !D.fine) for (const sd of [1, -1]) body.box([sd * 0.62, 0.56, S.zf + 0.005], [0.15, 0.045, 0.03], col('#ff9a1a'));
  } else if (ex === 'vanet') {
    // Steel bed with drop sides, a headboard and a guard over the rear window.
    const bz0 = S.zr + D.box.z0;
    const bz1 = D.bed;
    const zm = (bz0 + bz1) / 2;
    const bx = D.box.x - 0.025;
    const by = D.box.y1 - 0.28;
    loadBed({ ...KIT, has: (n) => hasEx(D, n) }, D, S, body, near);
    if (near) for (let k = 0; k < 4; k++) body.box([-0.45 + k * 0.3, by + 0.48, bz1 - 0.06], [0.025, 0.4, 0.025], trim);
    // Ladder rack: hoops at the cab and the tail, joined over the load.
    const ry = roofY + 0.06;
    for (const z of [bz1 - 0.06, bz0 + 0.06]) {
      for (const sd of [1, -1]) body.box([sd * bx, (by + 0.28 + ry) / 2, z], [0.035, ry - by - 0.28, 0.035], trim);
      body.box([0, ry, z], [bx * 2 + 0.035, 0.035, 0.035], trim);
    }
    for (const sd of [1, -1]) body.box([sd * bx, ry, zm], [0.03, 0.03, bz1 - bz0 - 0.12], trim);
  } else if (ex === 'hatch') {
    // Small boxy hatchback: black rubbing strips, a hatch seam with a chrome handle and a
    // rear wiper resting on the upright tailgate glass.
    if (near) {
      const ty = D.tail[0][1];
      decal(body, caster, 'r', rect(-0.5, 0.5, ty + 0.1, ty + 0.112), 8, 1, col('#121316'), 0.006);
      body.box([0, ty + 0.03, S.zr - 0.015], [0.16, 0.03, 0.025], chrome);
      decal(body, caster, 'r', quadMap([-0.02, 0.98], [0.34, 1.2], [0.35, 1.215], [-0.01, 0.995]), 4, 1, col('#0d0e10'), 0.012, { glass: true });
    }
  } else if (ex === 'hot') {
    // Round-tailed hatchback: a wiper on the tailgate glass and a ridge down the bonnet.
    if (near) decal(body, caster, 'r', quadMap([-0.02, 1.0], [0.32, 1.13], [0.325, 1.145], [-0.015, 1.018]), 6, 1, col('#0d0e10'), 0.012, { glass: true });
  } else if (ex === 'lip') {
    // The lip that carries the roof on over the rear window.
    const z = C.zRR - 0.02;
    const w = C.wbAt(z) * (1 - D.cabinTaper);
    const y = roofY + 0.016;
    if (near && D.fine) pod(body, [0, y - 0.005, z - 0.06], [w * 1.84, 0.034, 0.2], PAINT, 4, [0.1, 0, 0]);
    else body.box([0, y - 0.005, z - 0.06], [w * 1.8, 0.03, 0.18], PAINT, [0.1, 0, 0]);
  } else if (ex === 'coupe') {
    // Ducktail lip on the deck, lower air intake and a thin chrome window line.
    const zs = S.zr + 0.16;
    const deck = S.topAt(zs, 0.5);
    body.box([0, deck + 0.025, zs], [1.36, 0.035, 0.16], PAINT, [-0.18, 0, 0]);
    body.box([0, S.bot(S.zf - 0.1) + 0.02, S.zf - 0.16], [D.W * 0.72, 0.022, 0.26], trim);
    if (near) {
      decal(body, caster, 'f', blob(0, 0.25, 0.5, 0.05, 4), 20, 3, dark, 0.006);
      if (C) {
        const z0 = C.zRB + 0.22;
        const z1 = C.zFB - 0.3;
        for (const ax of ['l', 'x']) {
          decal(body, caster, ax, (u, v) => {
            const z = z0 + (z1 - z0) * u;
            return [z, S.topLine(z) + 0.012 + 0.022 * v];
          }, 24, 1, chrome, 0.006, { only: 'cabin' });
        }
      }
    }
  } else if (ex === 'spoiler') {
    const zs = -1.98;
    const deck = S.topAt(zs, 0.55);
    for (const x of [-0.55, 0.55]) body.box([x, deck + 0.09, zs], [0.06, 0.2, 0.12], trim, [-0.25, 0, 0]);
    body.box([0, deck + 0.2, zs - 0.03], [1.62, 0.04, 0.3], PAINT, [0.08, 0, 0]);
    for (const x of [-0.82, 0.82]) body.box([x, deck + 0.17, zs - 0.03], [0.02, 0.11, 0.34], trim);
    // Splitter and hood vents.
    body.box([0, S.bot(S.zf - 0.1) - 0.005, S.zf - 0.18], [D.W * 0.78, 0.025, 0.3], trim);
    if (near) {
      for (const sd of [1, -1]) {
        for (let k = 0; k < 3; k++) {
          const x = sd * (0.26 + k * 0.05);
          decal(body, caster, 't', rect(x - 0.016, x + 0.016, 1.35, 1.7), 1, 4, dark, 0.005, { glass: false, only: 'lower' });
        }
      }
    }
  } else if (ex === 'muscle') {
    const zs = 1.55;
    const hy = S.topAt(zs, 0);
    body.box([0, hy + 0.05, zs], [0.62, 0.12, 0.85], PAINT);
    body.box([0, hy + 0.07, zs + 0.43], [0.5, 0.07, 0.02], dark);
    // Twin stripes over hood, roof and deck (not over the glass).
    for (const sd of [1, -1]) {
      decal(body, caster, 't', rect(sd * 0.1, sd * 0.26, S.zr + 0.02, S.zf - 0.04), 2, near ? 40 : 14, white, 0.006, { glass: false });
    }
  } else if (ex === 'suv') {
    const rz0 = C.zRB + 0.25;
    const rz1 = C.zFR - 0.15;
    const rx = C.wbAt(-0.8) * (1 - D.cabinTaper) - 0.12;
    for (const sd of [1, -1]) {
      body.box([sd * rx, roofY + 0.07, (rz0 + rz1) / 2], [0.05, 0.04, rz1 - rz0], col('#3a3d43'));
      for (const z of [rz0 + 0.05, rz1 - 0.05]) body.box([sd * rx, roofY + 0.035, z], [0.06, 0.05, 0.1], trim);
    }
    // Spare wheel on the tailgate.
    const sz = S.zr - 0.09;
    body.cyl([0, 1.0, sz], 0.34, 0.2, 'z', col('#1b1b1d'), near ? 16 : 8);
    body.cyl([0, 1.0, sz - 0.11], 0.22, 0.02, 'z', PAINT, near ? 16 : 8);
    if (near) decal(body, caster, 'f', blob(0, S.bot(S.zf - 0.1) + 0.08, 0.38, 0.04, 5), 12, 1, col('#9aa0a8'), 0.01);
  } else if (ex === 'pickup') {
    loadBed({ ...KIT, has: (n) => hasEx(D, n) }, D, S, body, near);
    body.box([0, roofY + 0.04, 0.2], [1.4, 0.06, 0.08], trim);
    if (near) for (const x of [-0.45, -0.15, 0.15, 0.45]) lights.box([x, roofY + 0.04, 0.245], [0.16, 0.035, 0.012], col('#fffbe8'));
  } else if (ex === 'taxi') {
    const tz = -0.3;
    body.box([0, roofY + 0.04, tz], [0.56, 0.05, 0.24], trim);
    lights.box([0, roofY + 0.15, tz], [0.74, 0.18, 0.2], col('#fff3b0'));
    if (near) {
      if (D.strip) {
        // The word "taxi" in Persian on both faces of the sign.
        const px = 0.0155;
        for (const f of [1, -1]) {
          TAXI_FA.forEach((row, j) => {
            for (let i = 0; i < row.length; ) {
              if (row[i] !== '#') {
                i++;
                continue;
              }
              let n = 1;
              while (row[i + n] === '#') n++;
              const x = (i + n / 2 - TAXI_FA[0].length / 2) * px;
              lights.box([f * x, roofY + 0.15 + ((TAXI_FA.length - 1) / 2 - j) * 0.0145, tz + f * 0.102], [n * px, 0.0147, 0.006], col('#14130c'));
              i += n;
            }
          });
        }
      } else for (const sz of [1, -1]) for (let k = 0; k < 4; k++) lights.box([-0.18 + k * 0.12, roofY + 0.15, tz + sz * 0.102], [0.07, 0.08, 0.006], col('#2a2410'));
      body.box([-0.55, roofY - 0.02, -1.05], [0.012, 0.32, 0.012], trim);
      // Checker band on the body sides (the front doors carry their own squares).
      const [dz0, dz1] = D.door;
      if (!D.strip) for (const ax of ['l', 'x']) {
        for (let row = 0; row < 2; row++) {
          const y0 = 0.57 + row * 0.06;
          for (let k = 0; k < 30; k++) {
            const z0 = -1.75 + k * 0.125;
            const z1 = z0 + 0.125;
            if (z1 > 1.95) break;
            if (z1 > dz0 - 0.004 && z0 < dz1 + 0.004) continue;
            const c = (k + row) % 2 ? col('#111111') : col('#f2f2f2');
            decal(body, caster, ax, rect(z0, z1, y0, y0 + 0.06), 1, 1, c, 0.005, { only: 'lower' });
          }
        }
      }
    }
  } else if (ex === 'police') {
    const z = S.zf + 0.1;
    for (const x of [-0.42, 0.42, -0.16, 0.16]) body.box([x, 0.6, z], [0.06, 0.5, 0.06], trim);
    body.box([0, 0.82, z], [1.0, 0.06, 0.07], trim);
    body.box([0, 0.48, z], [1.0, 0.07, 0.07], trim);
    for (const x of [-0.42, 0.42]) body.box([x, 0.5, z - 0.12], [0.05, 0.05, 0.2], trim);
    body.box([0, roofY + 0.045, -0.3], [1.3, 0.05, 0.32], trim);
    if (near) {
      body.box([-0.55, roofY - 0.02, -1.15], [0.012, 0.4, 0.012], trim);
      body.cyl([0.86, S.topLine(1.1) + 0.12, 1.1], 0.045, 0.1, 'z', chrome, 8);
      const [dz0, dz1] = D.door;
      for (const ax of ['l', 'x']) {
        for (const [z0, z1] of [[D.white[0], dz0 - 0.004], [dz1 + 0.004, D.white[1]]]) decal(body, caster, ax, rect(z0, z1, 0.6, 0.66), 8, 1, col('#1d3f9a'), 0.005, { only: 'lower' });
      }
    }
  } else if (ex === 'van') {
    for (const ax of ['l', 'x']) {
      decal(body, caster, ax, rect(-2.3, -0.02, 0.9, 1.1), 12, 1, col('#e05a1a'), 0.004, { only: 'lower' });
      if (near) decal(body, caster, ax, rect(-2.3, -0.02, 1.125, 1.15), 12, 1, col('#e05a1a'), 0.004, { only: 'lower' });
    }
    // Rear doors: split, windows, handle.
    decal(body, caster, 'r', rect(-0.006, 0.006, 0.55, 2.28), 1, 6, col('#121316'), 0.005);
    for (const sd of [1, -1]) decal(body, caster, 'r', rect(sd * 0.1, sd * 0.78, 1.55, 2.08), 3, 2, GLASS_C, 0.005);
    if (near) {
      body.box([0.12, 1.3, S.zr - 0.02], [0.14, 0.035, 0.03], col(CHROME));
      // Sliding door on the right side, with its rail.
      const seam = col('#121316');
      for (const z of [-1.0, 0.04]) {
        decal(body, caster, 'x', rect(z - 0.006, z + 0.006, 0.52, 1.2), 1, 5, seam, 0.006, { only: 'lower' });
        decal(body, caster, 'x', rect(z - 0.006, z + 0.006, 1.27, 2.12), 1, 5, seam, 0.006, { only: 'cabin' });
      }
      decal(body, caster, 'x', rect(-1.0, 0.04, 0.514, 0.526), 6, 1, seam, 0.006, { only: 'lower' });
      decal(body, caster, 'x', rect(-1.0, 0.04, 2.114, 2.126), 6, 1, seam, 0.006, { only: 'cabin' });
      decal(body, caster, 'x', rect(-2.2, -1.0, 1.33, 1.36), 6, 1, seam, 0.006, { only: 'cabin' });
      body.box([-S.halfW - 0.002, 1.0, -0.1], [0.024, 0.035, 0.18], col(CHROME));
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Templates and paint jobs.

// Surface class per vertex, read by the car shader: 0 satin trim / plastic, 1 paint (metallic
// flakes under a clear coat), 2 tinted glass, 3 polished metal (chrome, alloy), 4 rubber,
// 5 clear cabin glass (split into its own see-through mesh on near bodies).
let SURF_KEYS = null;
function surfClass(r, g, b) {
  if (r < 0) return 1;
  if (!SURF_KEYS) {
    SURF_KEYS = [
      [GLASS, 2], [CLEAR, 5], [CHROME, 3], ['#c4c9cf', 3], ['#b4b9c0', 3], ['#d3d7dc', 3], ['#8f949b', 3], ['#b9bec5', 3], ['#8d939b', 3],
      ['#1c1c1f', 4], ['#151517', 4], ['#1a1a1c', 4],
    ].map(([h, k]) => [col(h), k]);
  }
  for (const [c, k] of SURF_KEYS) if (Math.abs(c.r - r) < 1e-4 && Math.abs(c.g - g) < 1e-4 && Math.abs(c.b - b) < 1e-4) return k;
  return 0;
}

/** Corners that ended up without a normal (they would come out as glaring white specks) get that of their face. */
function healNormals(P, N) {
  for (let i = 0; i < N.length; i += 9) {
    for (let v = i; v < i + 9; v += 3) {
      if (Math.hypot(N[v], N[v + 1], N[v + 2]) > 0.5) continue;
      _ha.set(P[i + 3] - P[i], P[i + 4] - P[i + 1], P[i + 5] - P[i + 2]);
      _hb.set(P[i + 6] - P[i], P[i + 7] - P[i + 1], P[i + 8] - P[i + 2]);
      _ha.cross(_hb);
      if (_ha.lengthSq() < 1e-14) _ha.set(0, 1, 0);
      _ha.normalize().toArray(N, v);
    }
  }
}
const _ha = new THREE.Vector3();
const _hb = new THREE.Vector3();

function finalize(g) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
  healNormals(g.pos, g.nrm);
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 3));
  const n = g.col.length / 3;
  const surf = new Float32Array(n);
  for (let i = 0; i < n; i++) surf[i] = g.srf?.[i] >= 0 ? g.srf[i] : surfClass(g.col[i * 3], g.col[i * 3 + 1], g.col[i * 3 + 2]);
  geo.setAttribute('aSurf', new THREE.BufferAttribute(surf, 1));
  geo.computeBoundingSphere();
  return geo;
}

/** Weather inputs shared by every car material (set each frame by VehicleSystem.setWeather). */
export const CAR_FX = { uWet: { value: 0 }, uRain: { value: 0 }, uTime: { value: 0 }, uNight: { value: 0 } };

// Water on cars, in the car's own space so drops ride along with it. Each surface is projected on
// the object plane it faces most; ncDrops gives a bead field (slope in uv, coverage), ncRun drops
// running down (or, on a windscreen, pushed up the glass).
const WATER_GLSL = `
uniform float uNight;
uniform float uWet;
uniform float uRain;
uniform float uTime;
varying vec3 vObj;
varying vec3 vObjN;
varying vec3 vAx;
varying vec3 vAy;
varying vec3 vAz;
float ncH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 ncDrops(vec2 uv, float scale, float dens, float seed) {
  vec2 c = uv * scale;
  vec2 id = floor(c);
  vec2 f = fract(c) - 0.5;
  if (ncH(id + seed) > dens) return vec3(0.0);
  vec2 o = (vec2(ncH(id + seed + 1.7), ncH(id + seed + 4.3)) - 0.5) * 0.5;
  float r = 0.13 + 0.2 * ncH(id + seed + 9.1);
  vec2 d = (f - o) / r;
  float l2 = dot(d, d);
  if (l2 > 1.0) return vec3(0.0);
  return vec3(d * (0.6 + l2), smoothstep(1.0, 0.6, l2));
}
vec3 ncRun(vec2 uv, float t) {
  float cx = uv.x * 11.0;
  float col = floor(cx);
  float sp = 0.35 + ncH(vec2(col, 3.0)) * 0.9;
  float cy = uv.y * 2.2 + t * sp + ncH(vec2(col, 7.0)) * 9.0;
  float row = floor(cy);
  if (ncH(vec2(col, row) + 2.3) > 0.45) return vec3(0.0);
  float fx = fract(cx) - 0.5 - (ncH(vec2(col, row) + 5.1) - 0.5) * 0.5;
  float fy = fract(cy);
  float head = 0.18;
  vec2 dh = vec2(fx / 0.2, (fy - head) / 0.09);
  float lh = dot(dh, dh);
  float trail = fy > head ? (1.0 - (fy - head) / (1.0 - head)) : 0.0;
  float w = 0.07 * trail;
  float inT = w > 0.0 ? 1.0 - smoothstep(w * 0.6, w, abs(fx)) : 0.0;
  if (lh < 1.0) return vec3(dh * (0.6 + lh), smoothstep(1.0, 0.5, lh));
  return vec3(fx / max(w, 1e-3) * 0.5, 0.0, inT * 0.5);
}
// Bump (view space) and coverage from the drop layers on this fragment.
vec4 ncWater(float dens, float run) {
  vec3 an = abs(normalize(vObjN));
  vec2 uv;
  vec3 t1;
  vec3 t2;
  if (an.x > 0.6) { uv = vObj.zy; t1 = vAz; t2 = vAy; }
  else if (an.y > an.z) { uv = vObj.xz; t1 = vAx; t2 = vAz; }
  else { uv = vObj.xy; t1 = vAx; t2 = vAy; }
  float fine = smoothstep(6.5, 2.5, length(vViewPosition));
  vec3 a = ncDrops(uv, 15.0, dens, 0.0);
  vec3 b = ncDrops(uv + 0.37, 34.0, dens * 1.2 * fine, 17.0);
  vec3 r = run > 0.0 && an.y < 0.85 ? ncRun(uv, uTime) * run : vec3(0.0);
  vec2 g = a.xy * a.z + b.xy * b.z * 0.7 + r.xy * r.z;
  float cover = max(max(a.z, b.z * 0.8), r.z);
  return vec4(g.x * t1 + g.y * t2, cover);
}
`;

const WATER_VERT = `
vObj = position;
vObjN = normal;
vAx = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
vAy = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));
vAz = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));`;

/**
 * Car shading: one shared material, with roughness / metalness / clear coat chosen per vertex
 * from its surface class (see surfClass). With beads, the body also gets wet in the rain:
 * darker, glossier paint with water beads on the clear coat.
 */
export function addCarSurfaces(m, beads = false) {
  m.onBeforeCompile = (sh) => {
    let vs = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSurf;\nvarying float vSurf;' + (beads ? '\nvarying vec3 vObj;\nvarying vec3 vObjN;\nvarying vec3 vAx;\nvarying vec3 vAy;\nvarying vec3 vAz;' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;' + (beads ? WATER_VERT : ''));
    let fs = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSurf;' + (beads ? WATER_GLSL : ''))
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
float sPaint = 1.0 - step(0.5, abs(vSurf - 1.0));
float sGlass = 1.0 - step(0.5, abs(vSurf - 2.0)) + 1.0 - step(0.5, abs(vSurf - 5.0));
float sMetal = 1.0 - step(0.5, abs(vSurf - 3.0));
float sRubber = 1.0 - step(0.5, abs(vSurf - 4.0));
// The inside of the car: cloth, soft plastic, glowing instruments, polished metal.
float sLens = step(9.5, vSurf);
sGlass += sLens;
float sIn = step(5.5, vSurf) * (1.0 - sLens);
float sCloth = 1.0 - step(0.5, abs(vSurf - 6.0));
float sTrim = 1.0 - step(0.5, abs(vSurf - 9.0));
metalnessFactor = sPaint * 0.38 + sGlass * 0.45 + sMetal * 0.95 + sTrim * 0.85;
roughnessFactor = 0.5 - sPaint * 0.22 - sGlass * 0.47 - sMetal * 0.36 + sRubber * 0.42 + sCloth * 0.45 + sIn * 0.1 - sTrim * 0.3;
${beads ? `// Metallic paint: brighter where one looks straight at it, deeper towards the edges.
// Flakes of metal in the colour, each lying a little askew, seen through the clear lacquer.
float ncNearP = sPaint * smoothstep(9.0, 2.5, length(vViewPosition)) * (1.0 - uWet * 0.5);
vec3 ncCell = floor(vObj * 620.0);
vec3 ncFl = fract(sin(vec3(dot(ncCell, vec3(12.99, 78.23, 37.72)), dot(ncCell, vec3(39.35, 11.14, 83.16)), dot(ncCell, vec3(73.16, 52.24, 9.15)))) * 43758.5) - 0.5;
ncNearP *= 1.0 - smoothstep(0.6, 1.8, fwidth(vObj.x + vObj.y + vObj.z) * 620.0);
float ncFace = abs(dot(normalize(vViewPosition), normalize(vNormal)));
diffuseColor.rgb *= mix(1.0, 0.72 + 0.5 * ncFace, sPaint);
// Road dust on the sills and behind the wheels, gone in the rain.
float ncDust = smoothstep(0.62, 0.2, vObj.y) * (0.55 + 0.45 * sin(vObj.z * 5.3 + sin(vObj.z * 13.7 + vObj.y * 9.0))) * (1.0 - sGlass) * (1.0 - sIn) * (1.0 - 0.8 * uWet);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.15, 0.125), ncDust * 0.4);
roughnessFactor = mix(roughnessFactor, 0.85, ncDust * 0.5);
metalnessFactor *= 1.0 - ncDust * 0.5;
float ncWet = uWet * (1.0 - sRubber * 0.6) * (1.0 - sIn);
float ncClose = smoothstep(3.2, 1.0, length(vViewPosition));
// Weave of the upholstery (gone where its threads are finer than the pixels).
ncClose *= 1.0 - smoothstep(0.7, 1.6, fwidth(vObj.x + vObj.y + vObj.z) * 700.0);
diffuseColor.rgb *= 1.0 + sIn * ncClose * sCloth * 0.2 * sin(vObj.x * 700.0) * sin((vObj.y + vObj.z) * 700.0);
diffuseColor.rgb *= 1.0 - ncWet * 0.2 * (1.0 - sGlass);
roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.3, ncWet);` : ''}`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat *= sPaint${beads ? ' * (1.0 - ncDust * 0.6)' : ''};
#endif`,
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
// Under a roof there is less sky to mirror, and light bounces about between the trim.
reflectedLight.indirectDiffuse *= 1.0 + 0.25 * sIn;
reflectedLight.indirectSpecular *= 1.0 - 0.7 * sIn;`,
      );
    if (beads) {
      sh.uniforms.uNight = CAR_FX.uNight;
      fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * ((1.0 - step(0.5, abs(vSurf - 8.0))) * (0.12 + 0.75 * uNight) + step(9.5, vSurf) * (0.1 + 0.5 * uNight));');
      sh.uniforms.uWet = CAR_FX.uWet;
      sh.uniforms.uRain = CAR_FX.uRain;
      sh.uniforms.uTime = CAR_FX.uTime;
      fs = fs
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
normal = normalize(normal + ncFl * 0.34 * ncNearP);
vec3 ncBump = vec3(0.0);
float ncNear = smoothstep(28.0, 7.0, length(vViewPosition));
if (uWet > 0.02 && ncNear > 0.0) {
  float up = smoothstep(0.2, 0.7, normalize(vObjN).y);
  vec4 w = ncWater(uWet * (0.06 + 0.3 * up) * (1.0 - sRubber), 0.0);
  ncBump = w.xyz * 0.22 * ncNear;
  normal = normalize(normal + ncBump * 0.08);
}`,
        )
        .replace(
          '#include <clearcoat_normal_fragment_begin>',
          `#include <clearcoat_normal_fragment_begin>
#ifdef USE_CLEARCOAT
// (Lacquer is never quite flat: a faint ripple, as of orange peel, in what it mirrors.)
clearcoatNormal = normalize(clearcoatNormal + ncBump + vec3(sin(vObj.z * 210.0 + sin(vObj.y * 170.0) * 1.7), sin(vObj.y * 230.0 + vObj.x * 190.0), 0.0) * 0.0035 * smoothstep(7.0, 2.0, length(vViewPosition)));
#endif`,
        );
    }
    sh.vertexShader = vs;
    sh.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => 'nc-car-' + m.type + (beads ? '-w' : '');
  return m;
}

/**
 * Clear cabin glass: a thin dark tint you see the interior through, with full-strength reflections
 * (the specular part is not faded by the opacity), more opaque at grazing angles, and rain drops
 * that bead, run down the side glass and creep up the windscreen at speed.
 */
export function carGlassMaterial(reflect) {
  if (!reflect) {
    return new THREE.MeshLambertMaterial({ color: '#26323d', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  }
  const m = new THREE.MeshStandardMaterial({
    color: '#0b1117',
    metalness: 0,
    roughness: 0.06,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: 1.5,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = CAR_FX.uWet;
    sh.uniforms.uRain = CAR_FX.uRain;
    sh.uniforms.uTime = CAR_FX.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;\nvarying vec3 vObjN;\nvarying vec3 vAx;\nvarying vec3 vAy;\nvarying vec3 vAz;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + WATER_VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>' + WATER_GLSL)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float ncNear = smoothstep(32.0, 6.0, length(vViewPosition));
if (uWet > 0.02 && ncNear > 0.0) {
  vec4 w = ncWater(uWet * 0.22 + uRain * 0.16, uRain);
  normal = normalize(normal + w.xyz * 0.16 * ncNear);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.66, 0.7), w.w * 0.22 * ncNear);
  diffuseColor.a += w.w * 0.12 * ncNear;
}
float ncF = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 4.0);
diffuseColor.a = mix(diffuseColor.a, 0.9, ncF);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 ncSpec = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
float ncA = clamp(diffuseColor.a, 0.05, 1.0);
gl_FragColor = vec4(outgoingLight - ncSpec + ncSpec / ncA, ncA);`,
      );
  };
  m.customProgramCacheKey = () => 'nc-car-glass';
  return m;
}

/** Geometry of a template with its paint placeholders resolved (shares position / normal). */
function painted(t, paint) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', t.attributes.position);
  g.setAttribute('normal', t.attributes.normal);
  const src = t.attributes.color.array;
  const c = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 3) {
    const r = src[i];
    if (r < 0) {
      c[i] = paint.r * -r;
      c[i + 1] = paint.g * -r;
      c[i + 2] = paint.b * -r;
    } else {
      c[i] = r;
      c[i + 1] = src[i + 1];
      c[i + 2] = src[i + 2];
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aSurf', t.attributes.aSurf);
  if (t.index) g.setIndex(t.index);
  g.boundingSphere = t.boundingSphere.clone();
  return g;
}

const MODEL_CACHE = new Map();

const ready = () => {
  if (!GLASS_C) GLASS_C = col(GLASS);
  if (!CLEAR_C) CLEAR_C = col(CLEAR);
};

/** Flat geometry moved by d; flip: its mirror image across the middle of the car first. */
function moved(geo, d, flip = false) {
  const out = new THREE.BufferGeometry();
  const n = geo.attributes.position.count;
  // (Mirrored triangles are wound the other way round.)
  const from = (i) => (flip ? i - (i % 3) + ((3 - (i % 3)) % 3) : i);
  for (const [name, a] of Object.entries(geo.attributes)) {
    const k = a.itemSize;
    const arr = new Float32Array(n * k);
    for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) arr[i * k + c] = a.array[from(i) * k + c];
    if (flip && (name === 'position' || name === 'normal')) for (let i = 0; i < arr.length; i += 3) arr[i] = -arr[i];
    if (name === 'position') for (let i = 0; i < arr.length; i++) arr[i] += d[i % 3];
    out.setAttribute(name, new THREE.BufferAttribute(arr, k));
  }
  out.computeBoundingSphere();
  return out;
}

/**
 * The parts of a near body that its look depends on, from a built model. The passenger's door is
 * the mirror image of the driver's; shut, it is the last stretch of the body itself (from `shut`
 * on), so that it costs no draw call of its own. glass: with its window, glassOpen: without.
 */
function skinOf(M, dz1) {
  const [open, glassOpen] = splitSurface(finalize(M.body), 5);
  const door = finalize(M.door);
  const pane = finalize(M.pane);
  return {
    body: mergeFlat([open, moved(door, [-M.hingeX, 0, dz1], true)]),
    shut: open.attributes.position.count,
    glass: mergeFlat([glassOpen, pane]),
    glassOpen,
    pane: moved(pane, [M.hingeX, 0, -dz1]),
    door,
    lights: finalize(M.lights),
    brake: finalize(M.brake),
    hingeX: M.hingeX,
  };
}

/** The finely modelled body of a car (see FineCars.js: this takes a while, a worker does it). */
export function buildFine(model) {
  ready();
  return skinOf(buildModel(model, 0, { ...DEFS[model], fine: true }), DEFS[model].door[1]);
}

function template(model) {
  let T = MODEL_CACHE.get(model);
  if (T) return T;
  ready();
  const D = DEFS[model];
  const nearM = buildModel(model, 0);
  const farM = buildModel(model, 1);
  const { hingeX, roofY, yBase, front, rear } = nearM;
  const [dz0, dz1] = D.door;
  let lightbarRed = null;
  let lightbarBlue = null;
  if (hasEx(D, 'police')) {
    const r = new Geo();
    const b = new Geo();
    r.box([0.35, roofY + 0.13, -0.3], [0.55, 0.13, 0.28], col('#ff1a2a'));
    b.box([-0.35, roofY + 0.13, -0.3], [0.55, 0.13, 0.28], col('#1a4dff'));
    lightbarRed = finalize(r);
    lightbarBlue = finalize(b);
  }
  const skin = skinOf(nearM, dz1);
  const far = mergeFlat([finalize(farM.body), finalize(farM.lights)]);
  const info = {
    L: D.L,
    W: D.W,
    halfW: D.W / 2,
    H: roofY,
    wheelR: D.wheelR,
    wheelW: D.wheelW,
    wheelKind: D.wheels || 'alloy',
    wheels: [
      { x: D.track, z: D.axles[0], front: true },
      { x: -D.track, z: D.axles[0], front: true },
      { x: D.track, z: D.axles[1], front: false },
      { x: -D.track, z: D.axles[1], front: false },
    ],
    hinge: [hingeX, dz1],
    door: D.door,
    seat: nearM.seat,
    sitLow: nearM.sitLow,
    doorStand: [D.W / 2 + 0.55, (dz0 + dz1) / 2],
    // Where someone stands to open the door: behind its free edge, clear of its swing.
    doorFoot: [D.W / 2 + 0.5, dz0 - 0.12],
    doorLen: dz1 - dz0,
    head: D.head,
    tail: D.tail,
    plates: nearM.body.plates,
    front,
    rear,
    yBase,
  };
  const steer = nearM.steer && nearM.steer.pos.length ? finalize(nearM.steer) : null;
  const cabin = nearM.cabin ? finalize(nearM.cabin) : null;
  info.cabin = nearM.cabin?.info || null;
  T = { ...skin, far, lightbarRed, lightbarBlue, info, wheelAt: nearM.wheelAt, steer, cabin };
  MODEL_CACHE.set(model, T);
  return T;
}

/** Split a flat geometry into [without, with] the triangles of one surface class. */
function splitSurface(geo, cls) {
  const P = geo.attributes.position.array;
  const N = geo.attributes.normal.array;
  const Cc = geo.attributes.color.array;
  const Sf = geo.attributes.aSurf.array;
  const parts = [new Geo(), new Geo()];
  const surf = [[], []];
  for (let v = 0; v < Sf.length; v += 3) {
    const k = Math.abs(Sf[v] - cls) < 0.5 ? 1 : 0;
    const g = parts[k];
    for (let j = v; j < v + 3; j++) {
      g.pos.push(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]);
      g.nrm.push(N[j * 3], N[j * 3 + 1], N[j * 3 + 2]);
      g.col.push(Cc[j * 3], Cc[j * 3 + 1], Cc[j * 3 + 2]);
      surf[k].push(Sf[j]);
    }
  }
  return parts.map((g, k) => {
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(g.nrm, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 3));
    out.setAttribute('aSurf', new THREE.Float32BufferAttribute(surf[k], 1));
    out.computeBoundingSphere();
    return out;
  });
}

const SKIN = ['#e0b08c', '#c98f6a', '#a86f4c', '#7a4a32', '#efc4a2'];
const HAIR = ['#2b2118', '#1a1512', '#4a3222', '#6b4a2e', '#111111', '#8a8580'];

/** Seated NPC driver: torso, shoulders, arms to the wheel, neck, head and hair. */
function driverGeometry(D, paintC, wheelAt, seatPos, low) {
  const g = new Geo();
  const isPolice = hasEx(D, 'police');
  const [sx, sy, sz] = seatPos;
  const h = Math.abs(Math.sin(paintC.r * 99 + paintC.g * 7 + paintC.b * 3));
  const pick = (a, k) => a[Math.floor(((h * k) % 1) * a.length)];
  const shirt = isPolice ? col('#24418f') : col(pick(['#7d3b44', '#3f6f78', '#b09a5a', '#e8e4da', '#4a4672', '#8c3a3a', '#2f3540', '#6d7a50'], 7));
  const skin = col(pick(SKIN, 13));
  const hair = isPolice ? col('#1b2340') : col(pick(HAIR, 17));
  if (!SPHERE) SPHERE = new THREE.SphereGeometry(1, 10, 7);
  const put = (c, s, color) => g.add(SPHERE, new THREE.Matrix4().compose(new THREE.Vector3(...c), new THREE.Quaternion(), new THREE.Vector3(...s)), color);
  // Reclined like the player in the same seat: points along the back from the hips.
  const r = seatPose(low).recline;
  const hy = sy + 0.55;
  const bz = sz - 0.02;
  const at = (t, fwd = 0) => [sx, hy + t * Math.cos(r) + fwd * Math.sin(r), bz - t * Math.sin(r) + fwd * Math.cos(r)];
  g.box(at(0.25), [0.36, 0.46, 0.22], shirt, [-r, 0, 0]);
  put(at(0.45, -0.01), [0.21, 0.08, 0.12], shirt);
  g.cyl(at(0.52, 0.03), 0.05, 0.1, 'y', skin, 8);
  // The head nods forward to look at the road.
  const head = at(0.62, 0.08);
  put(head, [0.095, 0.12, 0.11], skin);
  put([head[0], head[1] + 0.045, head[2] - 0.025], [0.1, 0.09, 0.112], hair);
  if (isPolice) g.box([head[0], head[1] + 0.11, head[2] + 0.01], [0.22, 0.05, 0.26], hair);
  const [wx, wy, wz] = wheelAt || [sx, sy + 0.95, sz + 0.45];
  if (wheelAt) {
    // Hips, legs and shoes, down to the pedals (see the seated hero's in Cabin.js).
    const pants = isPolice ? col('#1b2340') : col(pick(['#2c3a55', '#3a3a3e', '#5a4c3b', '#23262c', '#4d5a68'], 23));
    const E = seatExtent(low);
    put(at(-0.02, 0.02), [0.19, 0.12, 0.15], pants);
    const kn = [hy + 0.03 + 0.12 * low, sz + 0.42];
    const an = [sy + E.low + 0.13, sz + E.heelZ + 0.03];
    for (const sd of [1, -1]) {
      const hip = [sx + sd * 0.085, hy - 0.01, bz + 0.05];
      const knee = [sx + sd * 0.12, kn[0], kn[1]];
      const ankle = [sx + sd * 0.1, an[0], an[1]];
      limb(g, hip, knee, 0.085, 0.066, pants);
      limb(g, knee, ankle, 0.062, 0.045, pants);
      put(knee, [0.066, 0.066, 0.066], pants);
      strut(g, [ankle[0], ankle[1] - 0.04, ankle[2] - 0.05], [ankle[0], ankle[1] + 0.03, ankle[2] + 0.19], 0.09, 0.07, col('#1f1d1c'));
    }
  }
  for (const sd of [1, -1]) {
    const shp = at(0.43);
    const sh = [sx + sd * 0.19, shp[1], shp[2]];
    const elp = at(0.22, 0.2);
    const el = [sx + sd * 0.22, elp[1], elp[2]];
    const hand = [wx + sd * 0.15, wy + 0.02, wz - 0.03];
    strut(g, sh, el, 0.09, 0.09, shirt);
    strut(g, el, hand, 0.07, 0.07, skin);
    put(hand, [0.045, 0.045, 0.05], skin);
  }
  return finalize(g);
}

/** Box driver for the far LOD. */
function driverGeometryFar(D, paintC, seatPos) {
  const g = new Geo();
  const isPolice = hasEx(D, 'police');
  const [sx, sy, sz] = seatPos;
  const h = Math.abs(Math.sin(paintC.r * 99 + paintC.g * 7 + paintC.b * 3));
  const shirt = isPolice ? col('#24418f') : col(['#7d3b44', '#3f6f78', '#b09a5a', '#e8e4da', '#4a4672', '#8c3a3a', '#2f3540', '#6d7a50'][Math.floor(((h * 7) % 1) * 8)]);
  g.box([sx, sy + 0.8, sz - 0.05], [0.36, 0.5, 0.22], shirt, [-0.25, 0, 0]);
  g.box([sx, sy + 1.13, sz - 0.08], [0.19, 0.22, 0.21], col('#d9a37f'));
  return finalize(g);
}

const GEO_CACHE = new Map();

/** A skin (see skinOf) in a colour. bodyOpen: the body without the passenger's door. */
export function paintSkin(T, paintC) {
  const body = painted(T.body, paintC);
  const bodyOpen = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(body.attributes)) bodyOpen.setAttribute(k, a);
  bodyOpen.setIndex(body.index);
  bodyOpen.setDrawRange(0, T.shut);
  bodyOpen.boundingSphere = body.boundingSphere;
  return { body, bodyOpen, glass: T.glass, glassOpen: T.glassOpen, pane: T.pane, door: painted(T.door, paintC), lights: T.lights, brake: T.brake, hingeX: T.hingeX };
}

/**
 * Returns geometries for a model in a given paint colour.
 * { body, bodyOpen, glass, glassOpen, pane, driver, door, lights, brake, lightbarRed, lightbarBlue, far, farDriver, info }
 */
export function getVehicleGeometry(model, paint) {
  const key = `${model}|${paint}`;
  if (GEO_CACHE.has(key)) return GEO_CACHE.get(key);
  const T = template(model);
  const paintC = col(paint);
  const far = painted(T.far, paintC);
  const driver = driverGeometry(DEFS[model], paintC, T.wheelAt, T.info.seat, T.info.sitLow);
  const out = {
    ...paintSkin(T, paintC),
    driver,
    lightbarRed: T.lightbarRed,
    lightbarBlue: T.lightbarBlue,
    far,
    farDriver: mergeFlat([far, driverGeometryFar(DEFS[model], paintC, T.info.seat)]),
    info: T.info,
    steer: T.steer,
    cabin: T.cabin,
    wheelAt: T.wheelAt,
  };
  GEO_CACHE.set(key, out);
  return out;
}

/** Forget a colour nobody drives any more (colours tried out in the garage). */
export function dropVehicleGeometry(model, paint) {
  const key = `${model}|${paint}`;
  const g = GEO_CACHE.get(key);
  if (!g) return;
  GEO_CACHE.delete(key);
  for (const part of [g.body, g.bodyOpen, g.driver, g.door, g.far, g.farDriver, g.fork, g.farFork]) part?.dispose?.();
}

/** Build every model's template up front (avoids a hitch when a model first appears). */
export function warmVehicleModels() {
  for (const m of Object.keys(DEFS)) template(m);
}

/** Concatenate non-indexed geometries that share position / normal / color. */
function mergeFlat(geos) {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    let n = 0;
    for (const s of geos) n += s.attributes[name].array.length;
    const arr = new Float32Array(n);
    let o = 0;
    for (const s of geos) {
      arr.set(s.attributes[name].array, o);
      o += s.attributes[name].array.length;
    }
    g.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  let ns = 0;
  for (const s of geos) ns += s.attributes.position.count;
  const surf = new Float32Array(ns);
  let so = 0;
  for (const s of geos) {
    if (s.attributes.aSurf) surf.set(s.attributes.aSurf.array, so);
    so += s.attributes.position.count;
  }
  g.setAttribute('aSurf', new THREE.BufferAttribute(surf, 1));
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------------------------------------
// Wheels (shared, instanced; axis along X, radius 1, width 1, symmetric so one mesh serves both sides).

/** Surface of revolution about X from a profile of [r, x] points (smooth normals). */
function lathe(g, profile, segs, color, colorFn = null) {
  const n = profile.length;
  const pn = [];
  for (let i = 0; i < n; i++) {
    const a = profile[Math.max(0, i - 1)];
    const b = profile[Math.min(n - 1, i + 1)];
    const dr = b[0] - a[0];
    const dx = b[1] - a[1];
    const l = Math.hypot(dr, dx) || 1;
    pn.push([dx / l, -dr / l]); // [nr, nx]
  }
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI * 2;
    const a1 = ((s + 1) / segs) * Math.PI * 2;
    const c = colorFn ? colorFn(s) : color;
    for (let i = 0; i < n - 1; i++) {
      const P = (k, a) => [profile[k][1], profile[k][0] * Math.cos(a), profile[k][0] * Math.sin(a)];
      const N = (k, a) => [pn[k][1], pn[k][0] * Math.cos(a), pn[k][0] * Math.sin(a)];
      const am = (a0 + a1) / 2;
      const nm = [(pn[i][1] + pn[i + 1][1]) / 2, ((pn[i][0] + pn[i + 1][0]) / 2) * Math.cos(am), ((pn[i][0] + pn[i + 1][0]) / 2) * Math.sin(am)];
      g.triFacing(P(i, a0), P(i + 1, a0), P(i + 1, a1), c, nm, N(i, a0), N(i + 1, a0), N(i + 1, a1));
      g.triFacing(P(i, a0), P(i + 1, a1), P(i, a1), c, nm, N(i, a0), N(i + 1, a1), N(i, a1));
    }
  }
}

/** Detailed wheel for nearby cars: rounded tyre, dished rim with spokes, cap. */
export function wheelGeometry() {
  const g = new Geo();
  const tyre = col('#1c1c1f');
  const tread = col('#151517');
  lathe(g, [[0.64, -0.46], [0.8, -0.5], [0.93, -0.47], [0.985, -0.38], [1.0, -0.2], [1.0, 0.2], [0.985, 0.38], [0.93, 0.47], [0.8, 0.5], [0.64, 0.46]], 24, tyre, (s) => (s % 2 ? tyre : tread));
  const silver = col('#c4c9cf');
  const spoke = col('#b4b9c0');
  for (const sd of [1, -1]) {
    // Profiles on the -x face run backwards so their normals still face outwards.
    const face = (p) => (sd > 0 ? p : p.slice().reverse());
    lathe(g, face([[0.655, sd * 0.47], [0.6, sd * 0.43], [0.57, sd * 0.36]]), 24, silver);
    lathe(g, face([[0.57, sd * 0.36], [0.55, sd * 0.28]]), 24, col('#3b3e44'));
    // Recessed face behind the spokes.
    for (let s = 0; s < 14; s++) {
      const a0 = (s / 14) * Math.PI * 2;
      const a1 = ((s + 1) / 14) * Math.PI * 2;
      g.triFacing([sd * 0.28, 0, 0], [sd * 0.28, 0.55 * Math.cos(a0), 0.55 * Math.sin(a0)], [sd * 0.28, 0.55 * Math.cos(a1), 0.55 * Math.sin(a1)], col('#25272b'), [sd, 0, 0]);
    }
    // Five spokes.
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const tx = -sa;
      const ty = ca;
      const P = (r, w, x) => [x, r * ca + w * tx, r * sa + w * ty];
      const r0 = 0.14;
      const r1 = 0.57;
      const w0 = 0.075;
      const w1 = 0.05;
      const xo0 = sd * 0.43;
      const xo1 = sd * 0.37;
      const xi = sd * 0.29;
      const A = P(r0, -w0, xo0);
      const B = P(r1, -w1, xo1);
      const Cc = P(r1, w1, xo1);
      const Dd = P(r0, w0, xo0);
      g.triFacing(A, B, Cc, spoke, [sd, 0, 0]);
      g.triFacing(A, Cc, Dd, spoke, [sd, 0, 0]);
      for (const w of [-1, 1]) {
        const o0 = P(r0, w * w0, xo0);
        const o1 = P(r1, w * w1, xo1);
        const i0 = P(r0, w * w0, xi);
        const i1 = P(r1, w * w1, xi);
        const dir = [0, tx * w, ty * w];
        g.triFacing(o0, o1, i1, col('#8f949b'), dir);
        g.triFacing(o0, i1, i0, col('#8f949b'), dir);
      }
    }
    lathe(g, face([[0.17, sd * 0.4], [0.17, sd * 0.45], [0.1, sd * 0.48], [0.001, sd * 0.49]]), 10, col('#d3d7dc'));
  }
  return finalize(g);
}

/** Pressed-steel wheel with a chrome hub cap and a ring of round vents. */
export function steelWheelGeometry() {
  const g = new Geo();
  const tyre = col('#1c1c1f');
  const tread = col('#151517');
  lathe(g, [[0.6, -0.46], [0.8, -0.5], [0.93, -0.47], [0.985, -0.38], [1.0, -0.2], [1.0, 0.2], [0.985, 0.38], [0.93, 0.47], [0.8, 0.5], [0.6, 0.46]], 40, tyre, (s) => (s % 2 ? tyre : tread));
  const steel = col('#9aa0a7');
  const dark = col('#24262a');
  for (const sd of [1, -1]) {
    const face = (p) => (sd > 0 ? p : p.slice().reverse());
    lathe(g, face([[0.62, sd * 0.47], [0.6, sd * 0.49], [0.56, sd * 0.45], [0.53, sd * 0.3]]), 40, col('#b4b9c0'));
    lathe(g, face([[0.53, sd * 0.3], [0.46, sd * 0.31], [0.32, sd * 0.4], [0.27, sd * 0.4]]), 32, steel);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const c = [sd * 0.365, 0.42 * Math.cos(a), 0.42 * Math.sin(a)];
      for (let j = 0; j < 10; j++) {
        const p = (t) => [c[0], c[1] + 0.055 * Math.cos(t), c[2] + 0.055 * Math.sin(t)];
        g.triFacing(c, p((j / 10) * Math.PI * 2), p(((j + 1) / 10) * Math.PI * 2), dark, [sd, 0, 0]);
      }
    }
    lathe(g, face([[0.3, sd * 0.39], [0.295, sd * 0.44], [0.26, sd * 0.49], [0.2, sd * 0.525], [0.1, sd * 0.548], [0.001, sd * 0.555]]), 32, col('#d3d7dc'));
  }
  return finalize(g);
}

export function steelWheelGeometryFar() {
  const g = new Geo();
  const rot = new THREE.Matrix4().makeRotationZ(Math.PI / 2);
  g.add(new THREE.CylinderGeometry(1, 1, 1, 10, 1), rot, col('#1a1a1c'));
  g.add(new THREE.CylinderGeometry(0.58, 0.58, 1.04, 10, 1), rot, col('#8f949b'));
  g.add(new THREE.CylinderGeometry(0.27, 0.27, 1.12, 8, 1), rot, col('#d3d7dc'));
  return finalize(g);
}

/**
 * Motorcycle wheels: a round-profiled tyre on a slim rim. 'wire' has crossed spokes, 'cast' three
 * split alloy spokes, 'disc' a small pressed wheel (scooter). knob: blocks on the tread.
 */
export function bikeWheelGeometry(kind, near) {
  const g = new Geo();
  const tyre = col('#1c1c1f');
  const tread = col('#151517');
  const rr = kind === 'disc' ? 0.6 : 0.76; // rim radius
  const segs = near ? 26 : 12;
  const prof = [[rr, -0.36], [(rr + 1) / 2, -0.5], [0.95, -0.4], [1, -0.12], [1, 0.12], [0.95, 0.4], [(rr + 1) / 2, 0.5], [rr, 0.36]];
  lathe(g, near ? prof : [prof[0], prof[1], [1, -0.15], [1, 0.15], prof[6], prof[7]], segs, tyre, (s) => (s % 2 ? tyre : tread));
  if (kind === 'knob' && near) {
    for (let k = 0; k < 26; k++) for (const x of k % 2 ? [-0.3, 0.3] : [0]) {
      const a = (k / 26) * Math.PI * 2;
      g.add(UNIT_BOX, new THREE.Matrix4().makeRotationX(a).multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, 0.985, 0), new THREE.Quaternion(), new THREE.Vector3(0.34, 0.09, 0.11))), tread);
    }
  }
  const metal = col('#b4b9c0');
  const rim = kind === 'cast' ? col('#24262a') : metal;
  for (const sd of [1, -1]) {
    const face = (p) => (sd > 0 ? p : p.slice().reverse());
    lathe(g, face([[rr, sd * 0.36], [rr - 0.03, sd * 0.38], [rr - 0.06, sd * 0.3], [rr - 0.05, sd * 0.02]]), segs, rim);
  }
  // (The inside of the rim, seen through the spokes.)
  lathe(g, [[rr - 0.05, 0.3], [rr - 0.05, -0.3]], segs, rim);
  const rot = new THREE.Matrix4().makeRotationZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(1, 1, 1, near ? 12 : 6, 1);
  const cylX = (r, w, x, c) => g.add(hub, new THREE.Matrix4().makeTranslation(x, 0, 0).multiply(rot).multiply(new THREE.Matrix4().makeScale(r, w, r)), c);
  if (kind === 'disc') {
    cylX(rr - 0.04, 0.3, 0, col('#8f949b'));
    cylX(0.24, 0.7, 0, col('#3b3e44'));
    if (near) for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      for (const sd of [1, -1]) {
        const c = [sd * 0.155, 0.4 * Math.cos(a), 0.4 * Math.sin(a)];
        for (let j = 0; j < 8; j++) {
          const p = (t) => [c[0], c[1] + 0.1 * Math.cos(t), c[2] + 0.1 * Math.sin(t)];
          g.triFacing(c, p((j / 8) * Math.PI * 2), p(((j + 1) / 8) * Math.PI * 2), col('#24262a'), [sd, 0, 0]);
        }
      }
    }
  } else {
    cylX(kind === 'cast' ? 0.14 : 0.17, 0.95, 0, kind === 'cast' ? col('#24262a') : col('#8f949b'));
    const n = kind === 'cast' ? 3 : near ? 18 : 6;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const L = rr - 0.08;
      if (kind === 'cast') {
        for (const da of [-0.13, 0.13]) g.add(UNIT_BOX, new THREE.Matrix4().makeRotationX(a + da).multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, 0.1 + L / 2, 0), new THREE.Quaternion(), new THREE.Vector3(0.3, L - 0.02, 0.07))), rim);
      } else {
        // Crossed wire spokes, lacing from the hub flanges to the rim.
        const sd = k % 2 ? 1 : -1;
        const lean = (k % 4 < 2 ? 1 : -1) * 0.22;
        const a1 = a + lean;
        const p0 = [sd * 0.34, 0.15 * Math.cos(a), 0.15 * Math.sin(a)];
        const p1 = [0, L * Math.cos(a1), L * Math.sin(a1)];
        strut(g, p0, p1, near ? 0.05 : 0.09, near ? 0.014 : 0.025, metal);
      }
    }
    if (near) cylX(kind === 'cast' ? 0.44 : 0.36, 0.05, 0.42, col('#8f949b')); // brake disc
  }
  return finalize(g);
}

/** Wheel meshes by kind: [near, far]. */
export function wheelKinds() {
  return {
    alloy: [wheelGeometry(), wheelGeometryFar()],
    steel: [steelWheelGeometry(), steelWheelGeometryFar()],
    wire: [bikeWheelGeometry('wire', true), bikeWheelGeometry('wire', false)],
    knob: [bikeWheelGeometry('knob', true), bikeWheelGeometry('knob', false)],
    cast: [bikeWheelGeometry('cast', true), bikeWheelGeometry('cast', false)],
    disc: [bikeWheelGeometry('disc', true), bikeWheelGeometry('disc', false)],
  };
}

/** Simple wheel for distant cars. */
export function wheelGeometryFar() {
  const g = new Geo();
  const rot = new THREE.Matrix4().makeRotationZ(Math.PI / 2);
  g.add(new THREE.CylinderGeometry(1, 1, 1, 10, 1), rot, col('#1a1a1c'));
  g.add(new THREE.CylinderGeometry(0.62, 0.62, 1.04, 8, 1), rot, col('#b9bec5'));
  g.add(new THREE.CylinderGeometry(0.2, 0.2, 1.1, 6, 1), rot, col('#5a5e66'));
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Matrix4().makeRotationX((i / 5) * Math.PI * 2).multiply(new THREE.Matrix4().makeTranslation(0, 0.38, 0));
    g.add(new THREE.BoxGeometry(1.08, 0.5, 0.12), m, col('#8d939b'));
  }
  return finalize(g);
}

// Shared with the motorcycle builder.
export { finalize, painted, mergeFlat, strut, emitGrid, NO_CAST, PAINT, paintF, GEO_CACHE, CHROME, TRIM };
