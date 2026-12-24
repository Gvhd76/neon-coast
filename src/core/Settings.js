import { readJSON, writeJSON } from './storage.js';

const KEY = 'neoncoast.settings.v1';

/** Graphics presets. Every value here is consumed somewhere in the engine. */
export const QUALITY = {
  low: {
    maxPixelRatio: 1,
    renderScale: 0.85,
    shadows: false,
    shadowMapSize: 512,
    shadowRange: 30,
    drawDistance: 170,
    propDistance: 70,
    detailDistance: 90,
    traffic: 8,
    peds: 10,
    policeCap: 3,
    particles: 0.5,
    reflections: false,
    headlightSpot: false,
    pedShadows: false,
    carDetailDistance: 18,
    clouds: false,
    post: false,
    msaa: 0,
    bloomLevels: 0,
    rainDrops: 700,
    wet: false,
    heroLod: 1, // the player's model: ~22k triangles instead of ~57k
  },
  medium: {
    maxPixelRatio: 1.5,
    renderScale: 1,
    shadows: true,
    shadowMapSize: 1024,
    shadowRange: 38,
    drawDistance: 250,
    propDistance: 110,
    detailDistance: 140,
    traffic: 14,
    peds: 18,
    policeCap: 5,
    particles: 0.8,
    reflections: true,
    headlightSpot: true,
    pedShadows: false,
    carDetailDistance: 28,
    clouds: true,
    post: true,
    msaa: 2,
    bloomLevels: 4,
    rainDrops: 1600,
    wet: true,
  },
  high: {
    maxPixelRatio: 1.5,
    renderScale: 1,
    shadows: true,
    shadowMapSize: 2048,
    shadowRange: 55,
    drawDistance: 340,
    propDistance: 160,
    detailDistance: 220,
    traffic: 20,
    peds: 26,
    policeCap: 6,
    particles: 1,
    reflections: true,
    headlightSpot: true,
    pedShadows: true,
    carDetailDistance: 45,
    clouds: true,
    post: true,
    msaa: 4,
    bloomLevels: 5,
    rainDrops: 2800,
    wet: true,
  },
};

/** Phones and tablets: touch-first devices with a mobile GPU. */
export function isMobile() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  return /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent || '') || (nav.maxTouchPoints || 0) > 1;
}

// On phones the sun's shadow map stays at 1024 even on the high preset.
if (isMobile()) QUALITY.high.shadowMapSize = 1024;

/**
 * Steps taken, one at a time, when the frame rate stays low at a reduced resolution, and taken
 * back when there is time to spare again (see Engine.adapt): 1 drops multisampling and uses the
 * lighter hero, 2 turns the sun's shadows off, 3 also drops the post effects (bloom), 4 shortens
 * the view and thins the traffic.
 */
const SHED = [
  () => ({}),
  () => ({ msaa: 0, heroLod: 1 }),
  () => ({ msaa: 0, heroLod: 1, shadows: false }),
  () => ({ msaa: 0, heroLod: 1, shadows: false, post: false, bloomLevels: 0, particles: 0.6 }),
  (q) => ({ msaa: 0, heroLod: 1, shadows: false, post: false, bloomLevels: 0, particles: 0.5, drawDistance: Math.min(q.drawDistance, 170), propDistance: Math.min(q.propDistance, 70), detailDistance: Math.min(q.detailDistance, 90), carDetailDistance: 18, traffic: Math.min(q.traffic, 8), peds: Math.min(q.peds, 10) }),
];

function detectQuality() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const mobile = isMobile();
  const cores = nav.hardwareConcurrency || 4;
  const mem = nav.deviceMemory || 4;
  if (!mobile) return 'high';
  if (cores <= 4 || mem <= 3) return 'low';
  return 'medium';
}

export const DEFAULTS = {
  quality: 'medium',
  musicVolume: 0.55,
  sfxVolume: 0.85,
  voiceVolume: 1,
  ambienceVolume: 0.7, // surf, rain, birds, passing cars
  sensitivity: 1,
  showFps: false,
  dynamicRes: true,
  landscapeFlip: false,
  steerMode: 'arrows', // 'arrows' (left/right buttons) or 'joystick' while driving
  weather: 'auto', // 'auto': showers now and then; 'clear'; 'rain'
  chaos: 'medium', // city events (chases, robberies, fights): 'low', 'medium', 'high'
  driveLayout: 'pedals', // 'pedals': gas / brake on the left, steering on the right; 'classic': the reverse
  driveAssist: true, // stability control and speed-sensitive steering for the player's car
  language: 'fa', // English is still there for the menus; names are always Persian
  controlsScale: 1,
  controlsOpacity: 0.55,
  cameraFar: false,
  cameraCockpit: false, // driver's-seat view while driving
  vibration: true,
  aimAssist: true, // soft help towards the chest of whoever is near the sights
  mapHide: '', // kinds switched off in the map's filter, e.g. 'shop,service'
};

export class Settings {
  constructor(bus) {
    this.bus = bus;
    const saved = readJSON(KEY, null);
    this.values = { ...DEFAULTS, quality: detectQuality(), ...(saved || {}) };
    // The game starts in Persian for everyone. (Before v1.15 the language came from the phone.)
    if (saved && !saved.persian) this.values.language = 'fa';
    this.values.persian = true;
    if (!QUALITY[this.values.quality]) this.values.quality = 'medium';
    this.shed = 0; // automatic quality steps in force (see SHED); cleared when quality is chosen
    this._shedCache = new Map();
  }
  get(key) {
    return this.values[key];
  }
  set(key, value) {
    if (this.values[key] === value) return;
    this.values[key] = value;
    writeJSON(KEY, this.values);
    this.bus?.emit('settings', { key, value });
  }
  get preset() {
    const base = QUALITY[this.values.quality];
    if (!this.shed) return base;
    const key = `${this.values.quality}|${this.shed}`;
    let p = this._shedCache.get(key);
    if (!p) this._shedCache.set(key, (p = { ...base, ...SHED[this.shed](base) }));
    return p;
  }

  /** The automatic quality steps left to take. */
  get canShed() {
    return this.values.quality !== 'low' && this.shed < SHED.length - 1;
  }
}
