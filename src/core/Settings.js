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
    clouds: true,
    post: true,
    msaa: 4,
    bloomLevels: 5,
    rainDrops: 2800,
    wet: true,
  },
};

function detectQuality() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent || '') || (nav.maxTouchPoints || 0) > 1;
  const cores = nav.hardwareConcurrency || 4;
  const mem = nav.deviceMemory || 4;
  if (!mobile) return 'high';
  if (cores <= 4 || mem <= 3) return 'low';
  return 'medium';
}

function detectLanguage() {
  const lang = (typeof navigator !== 'undefined' && (navigator.language || '')) || '';
  return lang.toLowerCase().startsWith('fa') ? 'fa' : 'en';
}

export const DEFAULTS = {
  quality: 'medium',
  musicVolume: 0.55,
  sfxVolume: 0.85,
  sensitivity: 1,
  showFps: false,
  dynamicRes: true,
  landscapeFlip: false,
  steerMode: 'arrows', // 'arrows' (left/right buttons) or 'joystick' while driving
  weather: 'auto', // 'auto': showers now and then; 'clear'; 'rain'
  driveLayout: 'pedals', // 'pedals': gas / brake on the left, steering on the right; 'classic': the reverse
  driveAssist: true, // stability control and speed-sensitive steering for the player's car
  language: 'en',
  controlsScale: 1,
  controlsOpacity: 0.55,
  cameraFar: false,
  cameraCockpit: false, // driver's-seat view while driving
  vibration: true,
};

export class Settings {
  constructor(bus) {
    this.bus = bus;
    const saved = readJSON(KEY, null);
    this.values = { ...DEFAULTS, quality: detectQuality(), language: detectLanguage(), ...(saved || {}) };
    if (!QUALITY[this.values.quality]) this.values.quality = 'medium';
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
    return QUALITY[this.values.quality];
  }
}
