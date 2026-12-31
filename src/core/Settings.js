import { readJSON, writeJSON } from './storage.js';

const KEY = 'neoncoast.settings.v1';

/** Graphics presets. Every value here is consumed somewhere in the engine. */
export const QUALITY = {
  low: {
    maxPixelRatio: 1.25,
    renderScale: 1,
    shadows: false,
    shadowMapSize: 512,
    shadowRange: 30,
    drawDistance: 170,
    propDistance: 70,
    crowns: 0.55, // how far off trees keep their single twigs (share of the usual distance)
    detailDistance: 90,
    traffic: 8,
    peds: 10,
    policeCap: 3,
    particles: 0.5,
    reflections: false,
    headlightSpot: false,
    pedShadows: false,
    carDetailDistance: 18,
    closeCar: 0, // m: the finest bodywork
    closeCars: 0, // ... and for how many at once
    clouds: false,
    post: false,
    msaa: 0,
    bloomLevels: 0,
    rainDrops: 700,
    wet: false,
    heroLod: 1, // the player's model: ~22k triangles instead of ~57k
    lightField: 80, // light map of the night (points a side, see fx/LightField.js)
    beams: false,
    ao: 0,
    mist: 0,
    motion: 0,
    mirror: 0,
  },
  medium: {
    maxPixelRatio: 1.5,
    renderScale: 1,
    shadows: true,
    shadowMapSize: 1024,
    shadowRange: 38,
    drawDistance: 250,
    propDistance: 110,
    crowns: 0.5, // how far off trees keep their single twigs (share of the usual distance)
    detailDistance: 140,
    traffic: 14,
    peds: 18,
    policeCap: 5,
    particles: 0.8,
    reflections: true,
    headlightSpot: true,
    pedShadows: false,
    carDetailDistance: 28,
    closeCar: 11, // m: the finest bodywork
    closeCars: 2, // ... and for how many at once
    clouds: true,
    post: true,
    msaa: 2,
    bloomLevels: 4,
    rainDrops: 1600,
    wet: true,
    facade: 2, // how sharp the fronts of the houses are painted (x 256 points a storey)
    lightField: 112,
    beams: true,
    ao: 6, // light kept out of corners: spots looked at for each point (0 = off)
    mist: 8, // mist round the mountains: steps along each line of sight (0 = off)
    motion: 5, // motion blur: colours mixed for each point (0 = off)
    mirror: 0.34, // cars in the wet street: size of the picture as a share of the screen's (0 = off)
  },
  high: {
    maxPixelRatio: 2,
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
    closeCar: 16, // m: the finest bodywork
    closeCars: 4, // ... and for how many at once
    clouds: true,
    post: true,
    msaa: 4,
    bloomLevels: 5,
    rainDrops: 2800,
    wet: true,
    facade: 2,
    finest: true, // physically based walls, sun in the window reveals, furnished rooms
    lightField: 144,
    beams: true,
    ao: 10,
    mist: 14,
    motion: 8,
    mirror: 0.5,
    mirrorHouses: true,
  },
};

/**
 * Everything 'high' has, sharper and further: for the strongest phones and for computers. The town is
 * no busier than on 'high'. It has to be chosen: 'auto' does not go up to it by itself.
 */
QUALITY.ultra = {
  ...QUALITY.high,
  maxPixelRatio: 2.5,
  shadowMapSize: 4096,
  shadowRange: 72,
  shadowTaps: 16, // looks at the edge of a shadow (8 on the other levels)
  drawDistance: 420,
  propDistance: 210,
  detailDistance: 300,
  carDetailDistance: 60,
  closeCar: 24,
  closeCars: 6,
  particles: 1.2,
  rainDrops: 3600,
  lightField: 176,
  ao: 16,
  mist: 20,
  motion: 11,
  mirror: 0.75,
};
const AUTO = ['low', 'medium', 'high']; // what 'auto' chooses from

/** Phones and tablets: touch-first devices with a mobile GPU. */
export function isMobile() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  return /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent || '') || (nav.maxTouchPoints || 0) > 1;
}

// On phones the sun's shadow map stays at 1024 even on the high preset, and at 2048 on ultra.
if (isMobile()) {
  QUALITY.high.shadowMapSize = 1024;
  QUALITY.ultra.shadowMapSize = 2048;
}

/**
 * Steps taken, one at a time, when the frame rate stays low at a reduced resolution, and taken
 * back when there is time to spare again (see core/Pace.js): 1 drops what costs most for what it
 * shows (dark corners, mist, the houses in wet streets), 2 multisampling, the mirror and motion blur
 * and uses the lighter hero and cars, 3 turns the sun's shadows off, 4 also drops the post effects (bloom),
 * 5 shortens the view and thins the traffic.
 */
const LESS = { ao: 0, mist: 0, mirrorHouses: false };
const LEAN = { ...LESS, msaa: 0, heroLod: 1, mirror: 0, motion: 0, closeCar: 0 };
const BARE = { ...LEAN, shadows: false, post: false, bloomLevels: 0, beams: false };
const SHED = [
  () => ({}),
  () => LESS,
  () => LEAN,
  () => ({ ...LEAN, shadows: false }),
  () => ({ ...BARE, particles: 0.6 }),
  (q) => ({ ...BARE, particles: 0.5, drawDistance: Math.min(q.drawDistance, 170), propDistance: Math.min(q.propDistance, 70), detailDistance: Math.min(q.detailDistance, 90), carDetailDistance: 18, traffic: Math.min(q.traffic, 8), peds: Math.min(q.peds, 10) }),
];
export const SHED_STEPS = SHED.length - 1;

/**
 * The level a device starts with. gpu: what the graphics driver calls itself (may be ''); mem: GB,
 * cores: processor cores. Phones that are neither clearly weak nor clearly strong get 'medium'.
 */
export function pickLevel({ mobile, cores = 4, mem = 4, gpu = '' }) {
  if (!mobile) return 'high';
  const adreno = +(/Adreno[^0-9]*(\d{3})/i.exec(gpu)?.[1] || 0);
  if ((adreno && adreno < 614) || /Mali-(4\d\d|T\d|G31|G51\b|G52\b)|PowerVR (Rogue|SGX|GE)|Vivante|VideoCore/i.test(gpu)) return 'low';
  if (mem <= 3) return 'low';
  if (adreno >= 730 || /Mali-G(71\d|72\d|9\d\d)|Immortalis|Xclipse 9/i.test(gpu)) return 'high';
  return cores <= 4 ? 'low' : 'medium';
}

/** Asks the browser what the graphics chip is called (a throw-away context, once per device). */
function gpuName() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name.slice(0, 120);
  } catch (_) {
    return '';
  }
}

/** What versions before v1.29 went by. */
function oldGuess() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  if (!isMobile()) return 'high';
  return (nav.hardwareConcurrency || 4) <= 4 || (nav.deviceMemory || 4) <= 3 ? 'low' : 'medium';
}

function detectQuality(gpu) {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  return pickLevel({ mobile: isMobile(), cores: nav.hardwareConcurrency || 4, mem: nav.deviceMemory || 4, gpu });
}

export const DEFAULTS = {
  quality: 'auto', // 'low', 'medium', 'high', 'ultra', or 'auto': the game chooses (see Settings.level)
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
  motionBlur: true, // what the camera moves past is blurred (medium and high)
  aimAssist: true, // soft help towards the chest of whoever is near the sights
  mapHide: '', // kinds switched off in the map's filter, e.g. 'shop,service'
};

const CAP_DAYS = 3; // a level that was too much is not tried again for this long

export class Settings {
  constructor(bus) {
    this.bus = bus;
    const saved = readJSON(KEY, null);
    this.values = { ...DEFAULTS, ...(saved || {}) };
    if (this.values.gpu === undefined) this.values.gpu = typeof document === 'undefined' ? '' : gpuName();
    const guess = detectQuality(this.values.gpu);
    // Before v1.29 the game wrote down its own guess as if it had been chosen: that was 'auto' all
    // along, and starts from the level it had. Any other level was a choice, and stays.
    if (saved && !saved.autoKnown && saved.quality === oldGuess()) {
      this.values.quality = 'auto';
      this.values.autoLevel = saved.quality;
    }
    this.values.autoKnown = true;
    // Before v1.36 a few hitches, or a phone saving its battery, were enough to learn a lower level,
    // for good: that is forgotten once. Since then a level that was too much is tried again some day.
    const old = !!saved?.autoKnown && saved.autoLearned !== 2;
    if (old) delete this.values.autoLevel;
    if (old || Date.now() - (this.values.autoCapAt || 0) > CAP_DAYS * 864e5) delete this.values.autoCap;
    this.values.autoLearned = 2;
    // What 'auto' stands for until the game is started again.
    this.autoLevel = AUTO.includes(this.values.autoLevel) ? this.values.autoLevel : guess;
    // The game starts in Persian for everyone. (Before v1.15 the language came from the phone.)
    if (saved && !saved.persian) this.values.language = 'fa';
    this.values.persian = true;
    if (this.values.quality !== 'auto' && !QUALITY[this.values.quality]) this.values.quality = 'auto';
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
  /** The graphics level in force: 'low', 'medium', 'high' or 'ultra'. */
  get level() {
    const q = this.values.quality;
    return q === 'auto' ? this.autoLevel : q;
  }

  /**
   * How the level in force has done, for 'auto': step 1 (time to spare all along) or -1 (it only ran
   * with its effects taken away). The next start is a level higher or lower; one that was too much
   * is not tried again for some days. Nothing changes while playing: that is what `shed` is for.
   */
  learn(step) {
    if (this.values.quality !== 'auto') return;
    const all = AUTO;
    const at = all.indexOf(this.autoLevel);
    const to = all[Math.max(0, Math.min(all.length - 1, at + step))];
    if (step > 0 && this.values.autoCap && all.indexOf(to) > all.indexOf(this.values.autoCap)) return;
    if (step < 0) {
      this.set('autoCap', to);
      this.set('autoCapAt', Date.now());
    }
    this.set('autoLevel', to);
  }
  get preset() {
    const level = this.level;
    const base = QUALITY[level];
    if (!this.shed) return base;
    const key = `${level}|${this.shed}`;
    let p = this._shedCache.get(key);
    if (!p) this._shedCache.set(key, (p = { ...base, ...SHED[this.shed](base) }));
    return p;
  }
}
