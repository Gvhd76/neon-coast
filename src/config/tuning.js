// ============================================================================================
//  NEON COAST - every number that sets how the game feels, in one place.
//  همه‌ی عددهای قابل تنظیم بازی (سرعت، شتاب، ترمز، چسبندگی، دوربین، قیمت‌ها، جایزه‌ها، پلیس، کیفیت)
//  فقط در همین فایل هستند. بعد از تغییر: npm run build
//
//  Units: metres, seconds, kilograms, m/s (x 3.6 = km/h). 9.8 m/s² = 1 g.
// ============================================================================================

// ------------------------------------------------------------------ ماشین‌ها / cars
//  mass         kg (heavier cars push lighter ones around)
//  accel        strongest acceleration, off the line (m/s²)       شتاب
//  punch        speed (m/s) up to which full acceleration lasts; past it the engine's power is
//               the limit and the pull fades                      کشش موتور در سرعت بالا
//  maxSpeed     theoretical top speed (m/s); drag takes a little off    حداکثر سرعت
//  brake        full braking on dry asphalt (m/s²)                 ترمز
//  turnRate     yaw rate at full lock (rad/s)                      تیزی فرمان
//  steerFalloff how much the steering calms down with speed        آرام شدن فرمان در سرعت
//  grip         how quickly the tyres stop a sideways slide (1/s)  چسبندگی
//  maxLat       strongest cornering (m/s²)                         چسبندگی در پیچ
//  driftGrip    grip left while the rear is loose (1/s)            چسبندگی در دریفت
//  roll, pitch  body lean in corners / dive under braking (rad per m/s²)
//  value        street value ($); the showroom price is value x PRICES.carMultiplier
export const CARS = {
  nasim: { mass: 900, accel: 5.6, punch: 9, maxSpeed: 41, maxReverse: 8, brake: 9.8, turnRate: 2.5, steerFalloff: 0.045, grip: 8.2, maxLat: 11, driftGrip: 1.6, roll: 0.0085, pitch: 0.0065, value: 300 },
  vanet: { mass: 1480, accel: 5.6, punch: 8, maxSpeed: 39, maxReverse: 8, brake: 8.8, turnRate: 1.8, steerFalloff: 0.046, grip: 6.8, maxLat: 9.4, driftGrip: 1.25, roll: 0.0105, pitch: 0.008, value: 350 },
  parcel: { mass: 2450, accel: 5.2, punch: 8, maxSpeed: 38, maxReverse: 8, brake: 8.2, turnRate: 1.7, steerFalloff: 0.047, grip: 7, maxLat: 8.8, driftGrip: 1.3, roll: 0.0115, pitch: 0.009, value: 400 },
  arya: { mass: 1110, accel: 6.3, punch: 10, maxSpeed: 52, maxReverse: 9, brake: 11, turnRate: 2.1, steerFalloff: 0.04, grip: 8.6, maxLat: 12, driftGrip: 1.5, roll: 0.0075, pitch: 0.006, value: 500 },
  pico: { mass: 960, accel: 6.4, punch: 9, maxSpeed: 44, maxReverse: 9, brake: 11.6, turnRate: 2.8, steerFalloff: 0.045, grip: 9, maxLat: 13, driftGrip: 1.7, roll: 0.006, pitch: 0.0055, value: 500 },
  cab: { mass: 1450, accel: 6.6, punch: 10, maxSpeed: 49, maxReverse: 9, brake: 11.2, turnRate: 2.05, steerFalloff: 0.038, grip: 8.4, maxLat: 12, driftGrip: 1.4, roll: 0.0065, pitch: 0.006, value: 600 },
  rakhsh: { mass: 1210, accel: 6.7, punch: 10.5, maxSpeed: 54, maxReverse: 9, brake: 11.6, turnRate: 2.1, steerFalloff: 0.039, grip: 8.8, maxLat: 12.5, driftGrip: 1.5, roll: 0.007, pitch: 0.006, value: 650 },
  taxi: { mass: 1230, accel: 6.5, punch: 10.5, maxSpeed: 52, maxReverse: 9, brake: 11.6, turnRate: 2.1, steerFalloff: 0.039, grip: 8.8, maxLat: 12.3, driftGrip: 1.5, roll: 0.007, pitch: 0.006, value: 700 },
  hauler: { mass: 2300, accel: 6.2, punch: 9, maxSpeed: 43, maxReverse: 9, brake: 9, turnRate: 1.7, steerFalloff: 0.042, grip: 6.8, maxLat: 9.6, driftGrip: 1.2, roll: 0.0095, pitch: 0.0085, value: 800 },
  tidal: { mass: 2150, accel: 6.6, punch: 10, maxSpeed: 47, maxReverse: 9, brake: 10, turnRate: 1.8, steerFalloff: 0.04, grip: 7.8, maxLat: 10.6, driftGrip: 1.4, roll: 0.0085, pitch: 0.007, value: 900 },
  interceptor: { mass: 1650, accel: 9.2, punch: 13, maxSpeed: 60, maxReverse: 10, brake: 13, turnRate: 2.2, steerFalloff: 0.032, grip: 9, maxLat: 14, driftGrip: 1.3, roll: 0.005, pitch: 0.0045, value: 1000 },
  sable: { mass: 1310, accel: 8.4, punch: 12, maxSpeed: 62, maxReverse: 10, brake: 13.4, turnRate: 2.25, steerFalloff: 0.034, grip: 9.6, maxLat: 14.6, driftGrip: 1.4, roll: 0.005, pitch: 0.0045, value: 1100 },
  brawler: { mass: 1620, accel: 10.2, punch: 12, maxSpeed: 59, maxReverse: 10, brake: 11.2, turnRate: 2.0, steerFalloff: 0.036, grip: 7.2, maxLat: 13, driftGrip: 1.1, powerOversteer: true, roll: 0.0065, pitch: 0.006, value: 1200 },
  vortex: { mass: 1250, accel: 10.8, punch: 15, maxSpeed: 71, maxReverse: 11, brake: 15.6, turnRate: 2.4, steerFalloff: 0.03, grip: 10.5, maxLat: 16.8, driftGrip: 1.5, roll: 0.0032, pitch: 0.0035, value: 1600 },
};

// ------------------------------------------------------------------ سطح جاده / road surfaces
//  grip: tyre grip (1 = dry asphalt)   speed: share of the top speed   drag: extra slowing (m/s²)
export const SURFACES = {
  asphalt: { grip: 1, speed: 1, drag: 0 },
  concrete: { grip: 0.95, speed: 1, drag: 0 },
  wood: { grip: 0.9, speed: 1, drag: 0.1 },
  grass: { grip: 0.7, speed: 0.75, drag: 0.6 },
  sand: { grip: 0.55, speed: 0.6, drag: 1.2 },
  water: { grip: 0.4, speed: 0.3, drag: 3 },
};

// ------------------------------------------------------------------ رانندگی / driving
export const DRIVING = {
  wetGripLoss: 0.26, // grip lost on soaked roads (0.26 = 26 %)      کم شدن چسبندگی در باران
  throttleRate: 7, // how fast the engine answers the pedal (1/s)
  brakeRate: 11, // how fast the brakes bite (1/s)
  engineBrake: 0.9, // slowing when the gas is released (m/s²)
  rolling: 0.35, // rolling resistance (m/s²)
  airDrag: 0.00035, // air drag factor
  tractionShare: 0.72, // share of the tyre grip the driven wheels can use to accelerate
  gripCircle: 0.55, // cornering grip given up under full braking     ترمز وسط پیچ
  shiftTime: 0.17, // gap in the drive while changing up (s)
  // Handbrake and drifting                                          ترمز دستی و دریفت
  handbrakeDecel: 5, // slowing from the locked rear wheels (m/s²)
  handbrakeLat: 0.6, // cornering force left with the handbrake up
  driftLat: 0.86, // cornering force left during a held drift
  driftMinSpeed: 5, // a slide starts above this speed (m/s)
  driftAngle: 0.4, // drift angle with the steering released (rad; 0.4 = 23°)
  driftAngleSteer: 0.42, // extra angle with full steering into the turn (rad)
  driftFollow: 3.4, // how fast the car takes up the chosen angle (1/s)
  driftKeepSpeed: 0.72, // share of the speed lost sideways that the gas gives back
  driftHold: 0.12, // drift strength lost per second while held on the gas
  driftRelease: 2.6, // ... and after lifting off
  // Driving assist (Settings > driving assist), player only          کمک راننده
  assistLat: 1.08, // cornering limit multiplier
  assistSteerFalloff: 0.014, // extra calming of the steering at speed
  assistCatch: 2.4, // how firmly it catches an unwanted slide
  // Body motion                                                      حرکت بدنه
  bodyStiffness: 62, // suspension spring (higher = stiffer)
  bodyDamping: 0.42, // 1 = no bounce at all
  maxPitch: 0.085,
  maxRoll: 0.11,
};

// ------------------------------------------------------------------ دوربین / camera
export const CAMERA = {
  fovFoot: 62,
  fovDrive: 62,
  fovSpeed: 20, // extra degrees at fovSpeedAt                        باز شدن دید در سرعت
  fovSpeedAt: 52, // m/s
  yawFollow: 4.4, // how fast the chase view swings behind the car (1/s)
  speedBack: 0.03, // metres further back per m/s
  accelBack: 0.05, // metres of lag per m/s² of acceleration
  wallMargin: 0.35, // kept clear of walls (m)                        فاصله از دیوار
  wallEaseOut: 2.6, // how fast it moves back out after a wall (1/s)
};

// ------------------------------------------------------------------ شخصیت / character on foot
export const FOOT = {
  walk: 1.7,
  jog: 4.4,
  sprint: 7.2,
  aim: 2.1,
  jump: 6.4, // take-off speed (m/s)
  jumpPrep: 0.1, // crouch before take-off (s)
};

// ------------------------------------------------------------------ پول / money
export const PRICES = {
  startMoney: 500,
  carMultiplier: 4, // showroom price = value x this                 قیمت ماشین
  fuelFull: 80, // an empty tank to full
  repairBase: 40,
  repairPerDamage: 0.35, // per health point (cars have 1000)
  repairPerStar: 60,
  snack: 15,
  snackHeal: 35,
  hospital: 60,
  respawn: 150, // after being knocked out
  bailBase: 100, // after an arrest...
  bailPerStar: 150, // ...plus this for each star
};

export const REWARDS = {
  race: [1200, 600, 300], // 1st, 2nd, 3rd                            مسابقه
  timed: { gold: 1000, silver: 650, bronze: 350 }, //                 مسیر زمان‌دار
  heat: 1500, //                                                      فرار از پلیس
  delivery: { base: 450, condition: 450, perSecond: 6 }, //           تحویل بار
  escape: [0, 50, 120, 250, 500, 900], // shaking off 1..5 stars
  driftPointsPerDollar: 40,
};

// ------------------------------------------------------------------ مأموریت‌ها / missions
export const MISSIONS = {
  race: { limit: 240, aiPace: 0.54 }, // aiPace: rivals' share of their top speed
  delivery: { legBase: 20, legSpeed: 8.6, startBonus: 12, softHit: 2.5, damage: 4.5 },
  timed: { start: 15, legSpeed: 15, legBase: 1.8, gold: 68, silver: 82 },
  heat: { stars: 3, limit: 180 },
};
