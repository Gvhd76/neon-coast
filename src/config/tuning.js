// ============================================================================================
//  LUTI - every number that sets how the game feels, in one place.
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
  kohan: { mass: 960, accel: 5.0, punch: 8.5, maxSpeed: 39, maxReverse: 8, brake: 7.8, turnRate: 2.2, steerFalloff: 0.05, grip: 6.6, maxLat: 9.2, driftGrip: 1.15, roll: 0.0125, pitch: 0.0095, value: 260 },
  nasim: { mass: 900, accel: 5.6, punch: 9, maxSpeed: 41, maxReverse: 8, brake: 9.8, turnRate: 2.5, steerFalloff: 0.045, grip: 8.2, maxLat: 11, driftGrip: 1.6, roll: 0.0085, pitch: 0.0065, value: 300 },
  // موتورسیکلت‌ها / motorcycles (mass with the rider; wheelie: angle of the front wheel in the air;
  // maxLean: deepest lean; offroad: share of the grip lost on sand and grass that comes back)
  peyk: { mass: 195, dragMass: 800, accel: 4.9, punch: 7, maxSpeed: 33, maxReverse: 2, brake: 8.2, turnRate: 2.7, steerFalloff: 0.05, grip: 9, maxLat: 10.6, driftGrip: 2.4, roll: 0, pitch: 0.004, wheelie: 0.5, maxLean: 0.72, offroad: 0.2, value: 120 },
  parvaneh: { mass: 185, dragMass: 750, accel: 4.4, punch: 6.5, maxSpeed: 28, maxReverse: 2, brake: 7.6, turnRate: 3.0, steerFalloff: 0.055, grip: 8.4, maxLat: 9.4, driftGrip: 2.2, roll: 0, pitch: 0.004, wheelie: 0.3, maxLean: 0.6, offroad: 0, value: 140 },
  gasht: { mass: 270, dragMass: 1300, accel: 9.6, punch: 14, maxSpeed: 58, maxReverse: 2, brake: 13, turnRate: 2.4, steerFalloff: 0.035, grip: 10.5, maxLat: 14.5, driftGrip: 2, roll: 0, pitch: 0.004, wheelie: 0.55, maxLean: 0.85, offroad: 0.2, value: 900 },
  sahra: { mass: 200, dragMass: 900, accel: 8.4, punch: 10, maxSpeed: 43, maxReverse: 2, brake: 10.4, turnRate: 2.9, steerFalloff: 0.045, grip: 9, maxLat: 12, driftGrip: 1.8, roll: 0, pitch: 0.007, wheelie: 0.82, maxLean: 0.76, offroad: 0.75, value: 420 },
  tondbad: { mass: 275, dragMass: 1700, accel: 11.4, punch: 19, maxSpeed: 77, maxReverse: 2, brake: 14.8, turnRate: 2.15, steerFalloff: 0.031, grip: 11, maxLat: 16, driftGrip: 2, roll: 0, pitch: 0.004, wheelie: 0.68, maxLean: 0.92, offroad: 0, value: 1400 },
  c131: { mass: 930, accel: 5.7, punch: 9, maxSpeed: 42, maxReverse: 8, brake: 10, turnRate: 2.4, steerFalloff: 0.045, grip: 8.2, maxLat: 11, driftGrip: 1.6, roll: 0.0085, pitch: 0.0065, value: 380 },
  c206: { mass: 1030, accel: 6.8, punch: 10, maxSpeed: 51, maxReverse: 9, brake: 11.8, turnRate: 2.55, steerFalloff: 0.042, grip: 9.1, maxLat: 13.2, driftGrip: 1.6, roll: 0.0065, pitch: 0.0055, value: 720 },
  c207: { mass: 1080, accel: 7.3, punch: 11, maxSpeed: 55, maxReverse: 9, brake: 12.6, turnRate: 2.5, steerFalloff: 0.04, grip: 9.4, maxLat: 13.8, driftGrip: 1.6, roll: 0.006, pitch: 0.005, value: 880 },
  vanet: { mass: 1480, accel: 5.6, punch: 8, maxSpeed: 39, maxReverse: 8, brake: 8.8, turnRate: 1.8, steerFalloff: 0.046, grip: 6.8, maxLat: 9.4, driftGrip: 1.25, roll: 0.0105, pitch: 0.008, value: 350 },
  parcel: { mass: 2450, accel: 5.2, punch: 8, maxSpeed: 38, maxReverse: 8, brake: 8.2, turnRate: 1.7, steerFalloff: 0.047, grip: 7, maxLat: 8.8, driftGrip: 1.3, roll: 0.0115, pitch: 0.009, value: 400 },
  arya: { mass: 1110, accel: 6.3, punch: 10, maxSpeed: 52, maxReverse: 9, brake: 11, turnRate: 2.1, steerFalloff: 0.04, grip: 8.6, maxLat: 12, driftGrip: 1.5, roll: 0.0075, pitch: 0.006, value: 500 },
  pars: { mass: 1150, accel: 6.5, punch: 10.2, maxSpeed: 53, maxReverse: 9, brake: 11.4, turnRate: 2.1, steerFalloff: 0.039, grip: 8.7, maxLat: 12.3, driftGrip: 1.5, roll: 0.0072, pitch: 0.006, value: 570 },
  pico: { mass: 960, accel: 6.4, punch: 9, maxSpeed: 44, maxReverse: 9, brake: 11.6, turnRate: 2.8, steerFalloff: 0.045, grip: 9, maxLat: 13, driftGrip: 1.7, roll: 0.006, pitch: 0.0055, value: 500 },
  cab: { mass: 1450, accel: 6.6, punch: 10, maxSpeed: 49, maxReverse: 9, brake: 11.2, turnRate: 2.05, steerFalloff: 0.038, grip: 8.4, maxLat: 12, driftGrip: 1.4, roll: 0.0065, pitch: 0.006, value: 600 },
  rakhsh: { mass: 1210, accel: 6.7, punch: 10.5, maxSpeed: 54, maxReverse: 9, brake: 11.6, turnRate: 2.1, steerFalloff: 0.039, grip: 8.8, maxLat: 12.5, driftGrip: 1.5, roll: 0.007, pitch: 0.006, value: 650 },
  dena: { mass: 1258, accel: 7.2, punch: 11, maxSpeed: 57, maxReverse: 9, brake: 12, turnRate: 2.1, steerFalloff: 0.038, grip: 9, maxLat: 12.9, driftGrip: 1.5, roll: 0.0066, pitch: 0.0056, value: 950 },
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
  dirt: { grip: 0.78, speed: 0.85, drag: 0.3 },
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

// ------------------------------------------------------------------ موتورسواری / motorcycles
export const RIDING = {
  leanGain: 1.05, // lean against the cornering force (1 = exact balance)   خم شدن در پیچ
  leanRate: 8, // how fast it drops into the lean (1/s)
  standLean: 0.17, // parked, on the side stand (rad)
  wheelieRise: 16, // how hard the front comes up                           تک‌چرخ
  wheelieCalm: 6.5, // ... and how little it wobbles there
  wheelieFall: 5.5, // how fast it drops again (rad/s²)
  throwAt: 7, // impact speed that throws the rider (m/s)                    افتادن راننده
  tipAt: 1.8, // impact speed that knocks a parked bike over (m/s)
  slideFriction: 7.5, // scraping along on its side (m/s²)
  lieAngle: 1.3, // lying on its side (rad)
  lieHeight: 0.07,
};

// ------------------------------------------------------------------ هرج‌ومرج شهری / city chaos
export const CHAOS = {
  // gap: seconds between events (min, max); max: events at the same time      شدت: کم، متوسط، زیاد
  levels: {
    low: { gap: [100, 160], max: 1 },
    medium: { gap: [45, 85], max: 2 },
    high: { gap: [16, 34], max: 2 },
  },
  first: 25, // seconds before the first one
  weights: { chase: 3, robbery: 2, brawl: 2.4, rage: 2 }, // how often each kind comes up
  crookBike: 0.4, // share of chases after a motorcycle
  policeBike: 0.35, // share of police on motorcycles
  crookCars: ['kohan', 'arya', 'nasim', 'rakhsh', 'vanet', 'c206', 'c131'],
  wear: 60, // knocks (m/s, added up) that stop the getaway car
  copWear: 26, // ... and that put a police car out of the chase
  helped: 6, // how much the player must do to be paid
  // پول کمک به پلیس / به خلافکارها
  rewards: {
    chase: { cop: 350, crook: 900 },
    robbery: { cop: 500, crook: 1300 },
    brawl: { cop: 120, crook: 260 },
  },
  angryDriver: 0.3, // chance that a driver the player hits gets out to argue
  far: 230, // events further away than this are called off (m)
  timeout: 170, // ... or after this long (s)
};

// ------------------------------------------------------------------ دوربین / camera
export const CAMERA = {
  foot: 2.7, // فاصله‌ی دوربین از لوطی وقتی پیاده است (متر)   how far it stays behind him on foot (m)
  footFar: 4.5, // همان، با دکمه‌ی دوربین دور                  the same with the far view
  footRun: 0.45, // این‌قدر عقب‌تر در دوِ سریع                  metres further back at a sprint
  footSide: 0.4, // دوربین کمی از شانه‌ی راست نگاه می‌کند، تا جلوی او دیده شود   to the right of him (m)
  footHeight: 1.4, // نقطه‌ای از بدن که دوربین به آن نگاه می‌کند (متر)   the height it looks at (m)
  footPitch: 0.16, // زاویه‌ی نگاه از بالا در شروع (رادیان)       how far it looks down at first (rad)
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
  walk: [1.05, 1.9], // راه رفتن: دسته کمی خم، تا نزدیک دویدن
  jog: [3.5, 4.4], // دویدن آرام: از این‌جا تا دسته‌ی کامل خم
  jogAt: [0.66, 0.58], // خم دسته برای شروع دویدن، و برای برگشتن به راه رفتن
  sprint: 7.2,
  aim: 2.1,
  aimTurn: 13, // چرخیدن پاها به سمت هدف؛ بالاتنه زودتر می‌چرخد (the feet; the upper body leads)
  jump: 6.4, // take-off speed (m/s)
  jumpPrep: [0.13, 0.05], // crouch before take-off (s): from standing, from a run
  jumpEarly: 0.16, // a jump asked for this long before landing still counts (s)
  turn: [11, 8, 6], // چقدر تند رو برمی‌گرداند: راه، دو، دو سریع
  gain: [13, 17], // شتاب گرفتن و ایستادن (متر بر مجذور ثانیه)
};

// ------------------------------------------------------------------ راه رفتن / gait
export const GAIT = {
  width: [0.057, 0.04], // فاصله‌ی هر پا از خط وسط بدن: راه رفتن، دویدن (متر)     each foot from the middle line
  stand: 0.1, // همان، در حالت ایستاده                                            the same, standing still
  knee: [0.06, 0], // چقدر زانو رو به بیرون خم می‌شود: ایستاده، در حرکت             how far the knees point outwards
  side: [0.05, 0.075], // پای روی زمین حداکثر این‌قدر از جایش کنار می‌ماند، بعد دوباره برداشته می‌شود (راه، دو)
  pivot: 0.3, // پنجه‌ی پای روی زمین حداکثر این‌قدر از جهت بدن جا می‌ماند (رادیان)  how far a planted foot stays turned away
  lean: [0.004, 0.012], // کج شدن بدن در پیچ به ازای هر رادیان بر ثانیه (راه، دو)      banking into a turn
  leanMax: 0.055, // و بیشترین مقدارش (رادیان، حدود ۳ درجه)
};

// ------------------------------------------------------------------ بدن در ماشین / the body in a car
/** What braking, acceleration and corners do to whoever sits in a car (radians per m/s²). */
export const SWAY = {
  brake: 0.012, // خم شدن به جلو با ترمز
  gas: 0.0045, // فرورفتن در صندلی با گاز
  roll: 0.0085, // کج شدن به بیرون پیچ
  head: [0.011, 0.012], // سر: پس و پیش، و به داخل پیچ
  spring: [58, 8], // سفتی و میرایی
  max: 13, // بیشترین شتابی که حساب می‌شود (متر بر مجذور ثانیه)
  pedal: [0.16, 0.2, 0.2], // حرکت مچ پا روی گاز، ترمز، کلاچ (رادیان)
};

// ------------------------------------------------------------------ مبارزه / melee
//  dur, hit: length of the move and the moment it lands (s); next: when the following blow of the
//  combo may start; dmg: share of the weapon's damage; knock: chance factor of a knock-down;
//  push: how hard it shoves (m/s); stop: hit-stop (s); shake: camera shake; twist: turns the
//  other's head (+ to their left)
export const MELEE = {
  fist: ['jabL', 'jabR', 'hook'], //                       ترکیب مشت: چپ، راست، هوک
  bat: ['batR', 'batL', 'batDown'], //                     ترکیب چوب: راست، چپ، بالا به پایین
  finish: { hook: ['hook', 'upper'] }, //                  ضربهٔ آخر مشت یک‌درمیان هوک و آپرکات است
  block: { share: 0.3, push: 0.35, arc: 0.2, show: 5 }, // گارد بسته: سهم آسیبی که رد می‌شود، هل خوردن، تا چه زاویه‌ای از روبه‌رو، دکمه‌اش چند ثانیه می‌ماند
  dodge: { dur: 0.44, speed: 4.4, safe: [0.04, 0.34], again: 0.25, near: 3.2 }, // جاخالی: طول، سرعت گام، لحظه‌هایی که ضربه نمی‌خورد، فاصله تا بعدی، حریف نزدیک‌تر از این
  comboWindow: 0.55, // time after a move in which the next one still continues the combo
  moves: {
    jabL: { dur: 0.44, hit: 0.16, next: 0.3, dmg: 0.9, knock: 0, push: 1.1, stop: 0.045, shake: 0.05, twist: -0.25 },
    jabR: { dur: 0.54, hit: 0.2, next: 0.38, dmg: 1.2, knock: 0.8, push: 1.8, stop: 0.06, shake: 0.08, twist: 0.35 },
    hook: { dur: 0.64, hit: 0.245, next: 0.56, dmg: 1.7, knock: 9, push: 2.6, stop: 0.085, shake: 0.13, twist: 1 },
    upper: { dur: 0.7, hit: 0.275, next: 0.6, dmg: 1.7, knock: 9, push: 1.6, stop: 0.09, shake: 0.14, twist: 0.15 },
    batR: { dur: 0.8, hit: 0.31, next: 0.58, dmg: 0.85, knock: 0.7, push: 2.6, stop: 0.075, shake: 0.12, twist: -0.8 },
    batL: { dur: 0.8, hit: 0.3, next: 0.58, dmg: 0.9, knock: 0.8, push: 2.6, stop: 0.075, shake: 0.12, twist: 0.8 },
    batDown: { dur: 0.92, hit: 0.345, next: 0.8, dmg: 1.35, knock: 9, push: 1.6, stop: 0.105, shake: 0.18, twist: 0 },
  },
};

// ------------------------------------------------------------------ پول / money
export const PRICES = {
  startMoney: 500,
  carMultiplier: 4, // showroom price = value x this                 قیمت ماشین
  fuelFull: 80, // an empty tank to full
  repairBase: 40,
  repairPerDamage: 0.35, // per health point (cars have 1000)
  repairPerStar: 60,
  hospital: 60,
  respawn: 150, // after being knocked out
  bailBase: 100, // after an arrest...
  bailPerStar: 150, // ...plus this for each star
  paint: 90, // a new colour in the garage                      رنگ
  // (قیمت اسلحه و فشنگ در weapons.js است)          (guns and ammunition: weapons.js)
  vest: 900, //                                                       جلیقه‌ی ضدگلوله
  clothes: {
    teeWhite: 0, teeBlack: 60, tankBlack: 0, tankGrey: 45, poloNavy: 90, hawaiian: 120, flannel: 130, hoodie: 160, openShirt: 0, joggers: 0, joggersGrey: 60,
    shirtWhite: 180, suit: 650, leather: 450, suede: 380, denim: 300, bomber: 340, jeansBlack: 0,
    chinos: 110, cargoShorts: 70, slacks: 200, sneakersWhite: 140, sneakersBlack: 0, oxfords: 240, sandals: 40,
    capBlack: 50, capRed: 50, beanie: 45, fedora: 160, sunglasses: 90, roundGlasses: 70, watch: 150,
    chain: 400, chainWatch: 520,
  },
};

// Paint colours offered in the garage (any other can be picked there too)      رنگ‌ها
export const PAINTS = ['#f4f1e8', '#c0c6cf', '#1d1f24', '#e63946', '#ff9f1c', '#ffd23f', '#8ac926', '#13c4b5', '#3a86ff', '#6a4cff', '#ff4f9a', '#7a4a2b'];

export const REWARDS = {
  race: [1200, 600, 300], // 1st, 2nd, 3rd                            مسابقه
  timed: { gold: 1000, silver: 650, bronze: 350 }, //                 مسیر زمان‌دار
  heat: 1500, //                                                      فرار از پلیس
  delivery: { base: 450, condition: 450, perSecond: 6 }, //           تحویل بار
  escape: [0, 50, 120, 250, 500, 900, 1500], // shaking off 1..6 stars
  heli: 1200, // bringing down a police helicopter                 هلی‌کوپتر پلیس
  driftPointsPerDollar: 40,
};

// ------------------------------------------------------------------ کوله‌پشتی / the backpack
export const BACKPACK = {
  slots: 16, // تعداد خانه‌ها؛ تفنگ بلند دو خانه می‌گیرد            squares; a long gun takes two
  boxes: 4, // چند بسته تیر در یک خانه جا می‌شود                  packs of ammunition in one square
  starter: { bread: 2, doogh: 1 }, // چیزهایی که از اول توی کوله است   what is in it at the start
};
//  price قیمت، heal سلامتی که برمی‌گرداند، stack چند تا در یک خانه جا می‌شود
export const FOOD = {
  bread: { price: 4, heal: 12, stack: 6 }, //    نان
  doogh: { price: 5, heal: 14, stack: 6 }, //    دوغ
  fruit: { price: 6, heal: 18, stack: 5 }, //    میوه
  nuts: { price: 9, heal: 22, stack: 6 }, //     آجیل
  kolouche: { price: 8, heal: 20, stack: 6 }, // کلوچه
  kebab: { price: 15, heal: 35, stack: 4 }, //   ساندویچ کباب
};

// ------------------------------------------------------------------ کار با موبایل / work from the phone
//  دستمزد هر سفارش = (base + perMeter × طول راه) × (۱ − tip + tip × کیفیت) × (۱ + جایزه‌ی پشت‌سرهم)
export const GIGS = {
  offers: 3, // چند سفارش هم‌زمان روی گوشی                        how many offers the phone shows
  rest: 4, // ثانیه بین دو سفارش                                  seconds between two orders
  patience: 150, // چند ثانیه می‌شود از ماشین دور بود               seconds away from the vehicle
  tip: 0.4, // سهم انعام از دستمزد                                 how much of the pay depends on the driving
  streak: 0.05, // برای هر سفارش خوب پشت سر هم                     more for each good order in a row...
  streakMax: 10, // حداکثر چند تا حساب می‌شود                      ...up to this many
  good: 4, // از چند ستاره سفارش خوب حساب می‌شود                   stars that count as good
  own: 0.15, // جایزه‌ی کار با ماشین خودت                          more for working with a car of your own
  taxi: { base: 110, perMeter: 0.4, way: [160, 900] }, //          way: طول راه (متر)
  vanet: { base: 170, perMeter: 0.5, way: [160, 900], crates: [4, 8] },
  courier: { base: 90, perMeter: 0.4, way: [140, 750], warm: 2.1 }, // warm: چند برابر وقت لازم تا سرد شدن
};

// ------------------------------------------------------------------ ارتقای ماشین / car upgrades
//  cost: price of levels 1, 2, 3 as a share of the car's street value
//  the other numbers are what each level adds (0.09 = 9 %)
export const UPGRADES = {
  engine: { cost: [0.7, 1.2, 2], accel: 0.09, punch: 0.06, maxSpeed: 0.035 }, //   موتور
  brakes: { cost: [0.4, 0.7, 1.1], brake: 0.1 }, //                                ترمز
  tyres: { cost: [0.5, 0.9, 1.4], grip: 0.07, maxLat: 0.06, brake: 0.02, accel: 0.015 }, // لاستیک
};

// The finely modelled bodies of nearby cars (how near: `closeCar` in core/Settings.js).
// بدنهٔ پرجزئیات ماشین‌های نزدیک: چند مدل در حافظه بماند، چند رنگ از هر کدام، و از چند برابر فاصله آماده شود
export const FINE = { keep: 7, colors: 3, ahead: 1.9 };

// The car waiting at the start: the blue classic saloon, with the parts already fitted to it.
// ماشینی که اول بازی کنار میدان است: سواری کلاسیک آبی، با موتور و ترمز و لاستیک تقویت‌شده
export const STARTER = { model: 'kohan', color: '#2a62a0', up: { engine: 3, brakes: 3, tyres: 2 } };

// ------------------------------------------------------------------ پلیس / police
export const POLICE = {
  maxStars: 6,
  units: [0, 2, 3, 4, 5, 6, 6], // pursuit cars at 0..6 stars
  // crime: [minimum stars, heat added, chance of being reported when no officer sees it]
  crimes: {
    carjack: [1, 0.5, 0.35],
    assault: [1, 0.6, 0.55],
    kill: [2, 1.0, 0.85],
    'ram-police': [1, 0.35, 1],
    'steal-police': [1, 0.6, 1],
    'jack-police': [2, 1.0, 1],
    'assault-cop': [2, 1.0, 1],
    'kill-cop': [3, 1.2, 1],
    'destroy-police': [3, 1.3, 1],
    explosion: [2, 0.8, 0.9],
    'destroy-heli': [5, 0.6, 1],
    'aid-crooks': [2, 0.8, 1],
    gunfire: [1, 0.4, 0.6],
  },
  officerRun: 6.1, // m/s
  roadblockStars: 3,
  // Getting away: seconds out of sight before they start searching, then until they give up.
  loseSight: 4, // + 1 per star                                    فرار: گم شدن از دید
  lookRound: 40, // m; they look here before they give up          تا کسی به محل نرسد دست نمی‌کشند
  lookWait: 45, // s, at most                                      حداکثر انتظار
  search: 10,
  searchPerStar: 4,
};

// ------------------------------------------------------------------ هلی‌کوپتر پلیس / the police helicopter
export const HELI = {
  stars: 4, // از چند ستاره می‌آید
  health: 600, // جان بدنه (ام‌فور ۲۲، تک‌تیرانداز ۱۱۰ در هر تیر)
  height: 25, // ارتفاع پرواز (متر)
  orbit: 27, // شعاع چرخیدن دور هدف
  turn: 0.35, // سرعت چرخیدن (رادیان بر ثانیه)
  speed: 28, // بیشترین سرعت تعقیب (متر بر ثانیه): با ماشین تند می‌شود جا گذاشتش
  searchSpeed: 13,
  // دید خدمه؛ پشت ساختمان، زیر سقف و زیر درخت جنگل دیده نمی‌شوی
  view: 62,
  viewNight: 50,
  viewSearch: 30, // روز، وقتی گمت کرده و می‌گردد
  light: 6.5, // شعاع نور جست‌وجو؛ شب فقط همین را می‌بیند
  sweep: 60, // تا این شعاع دور آخرین جایی که دیده می‌گردد
  treeCover: 3.3, // زیر درخت تا این فاصله از تنه پنهانی
  pause: 80, // بعد از سقوط، این‌قدر ثانیه تا هلی‌کوپتر بعدی
  wreck: 45, // لاشه این‌قدر ثانیه می‌ماند
  gunStars: 6, // از چند ستاره تیراندازی هم می‌کند
  gun: { burst: 4, rate: 0.13, pause: 2.8, dmg: 7, spread: 0.055 },
};

// ------------------------------------------------------------------ جلیقه‌ی ضدگلوله / bulletproof vest
export const VEST = {
  max: 100, // هر جلیقه این‌قدر ضربه می‌گیرد
  stops: { gun: 0.85, explosion: 0.5, melee: 0.4 }, // چه سهمی از هر ضربه را جلیقه می‌گیرد
  respawn: 240, // جلیقه‌ی رایگان روی نقشه بعد از این‌قدر ثانیه برمی‌گردد
};

// ------------------------------------------------------------------ مأموریت‌ها / missions
export const MISSIONS = {
  race: { aiPace: 0.54 }, // aiPace: rivals' share of their top speed
  delivery: { legBase: 20, legSpeed: 10.5, startBonus: 12, softHit: 2.5, damage: 4.5 },
  timed: { start: 15, legSpeed: 15, legBase: 1.8, gold: 72, silver: 88 },
};

// ------------------------------------------------------------------ مرحله‌های شغل‌های آزاد / levels of the free jobs
//  هر شغل پنج مرحله دارد. مسیرها و مسافرهای تاکسی، پیک و وانت در src/missions/data/levels.js است.
//  Each free job has five levels; one number for each. (Routes of taxi, courier and pickup: levels.js.)
export const JOBS = {
  levels: 5,
  pay: [1, 1.5, 2.1, 2.9, 4], // دستمزد نسبت به مرحله‌ی اول
  race: { pace: [1, 1.05, 1.1, 1.15, 1.2], limit: [240, 230, 220, 210, 200] }, // سرعت رقیب‌ها، وقت مسابقه
  delivery: { drops: [3, 3, 4, 5, 6], time: [1, 0.93, 0.88, 0.83, 0.78], damage: [1, 1.2, 1.4, 1.6, 1.8] },
  timed: { time: [1, 0.955, 0.91, 0.87, 0.835] },
  heat: { stars: [3, 3, 4, 4, 5], limit: [180, 150, 190, 160, 190] },
};

// ------------------------------------------------------------------ ماموریت‌های داستانی / story missions
//  عددهای مخصوص هر ماموریت داخل فایل خودش است: src/missions/data/*.js
//  The numbers of each mission are in its own file; these are shared by all of them.
export const STORY = {
  stopSpeed: 2.2, // کندتر از این (متر بر ثانیه) یعنی «ایستاده»
  away: 25, // این‌قدر ثانیه دور از وسیله‌ی ماموریت = باخت
  lostWait: 0.9, // مکث قبل از باز شدن صفحه‌ی «از نو» بعد از باخت
  fallWait: 2.2, // همان، بعد از زمین خوردن یا دستگیری
  talk: [1.5, 0.062], // زمان ماندن هر جمله: پایه + به ازای هر حرف
  roughAccel: 10.5, // شتابی (متر بر مجذور ثانیه) که مسافر «رانندگی بد» حساب می‌کند
  handStart: 0.8, // برای تحویل، این‌قدر ثانیه باید ایستاد
  meet: 4, // فاصله‌ی گفت‌وگو با آدم‌های داستان وقتی پیاده‌ای (متر)
  night: [20, 5], // «شب» برای ماموریت‌هایی که فقط شب‌ها هستند: از ساعت، تا ساعت
  nightAt: 21.5, // با «تا شب صبر کن» ساعت بازی این می‌شود
};

// ------------------------------------------------------------------ صدا / sound
export const AUDIO = {
  // بافر صدا (ثانیه). از اولی شروع می‌کند؛ اگر گوشی جا بماند خودش بعدی را برمی‌دارد و یادش می‌ماند
  latency: [0.09, 0.18, 0.32], // sound buffer in seconds: the first, and what it falls back on
  maxShots: 18, // بیشترین صدای کوتاه هم‌زمان (تیر، ضربه، قدم)
  birds: 1.1, // بلندی پرنده‌ها و کلاغ‌ها
  fire: 1.5, // بلندی ترق‌ترق آتش، کنارش
  fireRange: 26, // آتش تا این‌قدر متر شنیده می‌شود
  stuck: 1.2, // اگر صدا این‌قدر ثانیه جلو نرفت دوباره راهش بینداز
};

/** صدای فارسی آدم‌ها (ضبط‌ها با tools/voice ساخته می‌شوند) */
export const VOICE = {
  story: 1, // بلندی صدای شخصیت‌های داستان
  street: 1.1, // بلندی صدای مردم خیابان، نزدیک خودت
  range: 42, // از این دورتر (متر) صدای کسی شنیده نمی‌شود
  duck: [0.28, 0.55], // وقتی یکی از داستان حرف می‌زند، موسیقی و بقیه‌ی صداها تا این حد کم می‌شوند
  tail: 0.45, // نوشته این‌قدر ثانیه بعد از تمام شدن صدا می‌ماند
  overheard: [5, 9], // هر چند ثانیه یک حرف پراکنده از رهگذرها به گوش می‌رسد: کمترین، و تا این‌قدر بیشتر
  keep: 14, // این‌قدر جمله‌ی آخر آماده در حافظه می‌ماند
};

/** راننده‌های ماموریت‌ها (کاروان، دزد، رقیب‌ها) */
export const PILOT = {
  stuck: 1.6, // بعد از این‌قدر ثانیه گیر کردن دنده عقب می‌گیرند
  lost: 5, // و بعد از این‌قدر ثانیه، دور از چشم بازیکن، دوباره توی مسیر گذاشته می‌شوند
  widest: 6.5, // بیشترین فاصله از خط مسیر هنگام رد شدن از کنار چیزی (متر)
};

/** آدم‌های شاپور در ماموریت‌های درگیری */
export const FOES = {
  notice: 3, // نزدیک‌تر از این (متر) مغازه را ول می‌کنند و سراغ خودت می‌آیند
  angry: 6, // و بعد از کتک خوردن، این‌قدر ثانیه
  weak: 34, // زیر این سلامتی بعضی‌ها فرار می‌کنند
  runs: 0.5, // چه سهمی از آن‌ها اهل فرارند
  patience: 6, // تیرانداز بعد از این‌قدر ثانیه که نبیندت، از پناه بیرون می‌آید
  range: 32, // دورتر از این (متر) از محل درگیری نمی‌روند
  rounds: 18, // تیرهای اسلحه‌ای که از دستشان می‌افتد
  flank: [1.2, 2.4], // دور زدن: زاویه‌ی هر نفر تا نفر بعد، و بیشترین زاویه
};

// ------------------------------------------------------------------ عملیات پلیس / with the police
export const LAW = {
  health: 260, // سلامتی مأمورهای همراه
  spare: 40, // کمتر از این نمی‌شود: زخمی می‌شوند و کنار می‌نشینند
  keep: [11, 10], // فاصله‌ی ماشین‌های پلیس از تو، و از هم (متر)
  // فرار پیاده‌ی شاپور: نزدیک‌تر از near متر با تمام نفس (متر بر ثانیه)، دورتر از far کُند
  run: { near: 9, far: 26, fast: 6.1, slow: 2.6 },
  grab: 1.7, // از این فاصله (متر) می‌گیری‌اش
  lead: 1.5, // دست‌بسته، این‌قدر عقب‌تر از تو می‌آید (متر)
  led: 3.1, // و حداکثر با این سرعت
  write: 3.2, // هر شاکی این‌قدر ثانیه امضا می‌کند
};

// ------------------------------------------------------------------ زندگی خیابان / street life
export const STREET_LIFE = {
  radius: 75, // مغازه‌ها و بساط‌های نزدیک‌تر از این (متر) آدم دارند
  share: 0.5, // حداکثر سهم آن‌ها از کل عابرها
  quiet: 25, // بعد از ترسیدن و فرار، این‌قدر ثانیه جایشان خالی می‌ماند
  serve: [9, 22], // هر چند ثانیه نوبت یک نفر در صف نانوایی می‌رسد
  callEvery: [9, 20], // فاصله‌ی دو بار داد زدن دست‌فروش (ثانیه)
  // ساعت کار (از، تا)
  hours: { bakery: [5.5, 21.5], fruit: [8, 23], vendor: [9, 23.5], teahouse: [8, 24], grill: [11, 24] },
};

/** خانه: با استراحت، ساعت بازی این‌قدر جلو می‌رود. */
export const HOME = {
  restHours: 8,
  tea: { heal: 25, every: 3 }, // چای سماور: چقدر جان می‌دهد، و هر چند ساعت بازی یک بار     health of a glass, and hours until the next
  camera: 2.5, // فاصله‌ی دوربین داخل خانه (متر)     how far the camera stays behind the hero in here (m)
  fade: 0.28, // ثانیه‌ی تاریک شدن صفحه هنگام ورود و خروج     seconds the picture takes to go dark and to come back
};

// ------------------------------------------------------------------ هوش آدم‌ها / people's minds
export const AI = {
  // دید: برد (متر)، زاویه‌ی کل (درجه)، و فاصله‌ای که از پشت سر هم متوجه می‌شوند
  view: {
    ped: { range: 32, angle: 150, near: 2.5 },
    cop: { range: 48, angle: 140, near: 6 },
    copSearch: { range: 34, angle: 120, near: 4 },
    copCar: { range: 85, angle: 220, near: 16 },
    copCarSearch: { range: 50, angle: 170, near: 7 },
    crook: { range: 40, angle: 170, near: 5 },
  },
  // شنوایی: هر صدا تا چند متر شنیده می‌شود
  loud: { horn: 14, crash: 30, fight: 16, theft: 18, gun: 48, explosion: 70, alarm: 24 },
  wallMuffle: 0.6, // سهمی از این فاصله که از پشت دیوار هم شنیده می‌شود
  memory: 40, // چند ثانیه یادشان می‌ماند
  delay: [0.15, 0.6], // زمان واکنش (ثانیه)
  watchers: 5, // بیشترین تعداد تماشاچی دور یک اتفاق
  watchTime: [7, 15],
  callTime: 4.5, // زنگ زدن به پلیس؛ تا قبلش می‌شود جلویش را گرفت
  // نوبت حمله: هم‌زمان چند نفر به بازیکن شلیک کنند یا مشت بزنند
  turns: { shoot: 2, melee: 1 },
  // چه کسی دورتر از این (متر) باشد کمتر حساب می‌شود
  far: 70,
  mid: 42,
  talk: { max: 4, range: 24, gap: 1.1, again: 7, time: [1.5, 0.05] }, // حباب‌های گفت‌وگو
  // برنامه‌ی روز: [از ساعت، تا ساعت، سهم هر کار سر هر گره پیاده‌رو]
  day: [
    { from: 0, to: 6, shop: 0, sit: 0.05, chat: 0.15, taxi: 0.1, hurry: 0.3 },
    { from: 6, to: 9, shop: 0.03, sit: 0.03, chat: 0.15, taxi: 0.12, hurry: 0.55 }, //   سر کار رفتن
    { from: 9, to: 13, shop: 0.17, sit: 0.08, chat: 0.3, taxi: 0.05, hurry: 0.15 }, //  خرید
    { from: 13, to: 17, shop: 0.08, sit: 0.2, chat: 0.3, taxi: 0.05, hurry: 0.05 }, //  استراحت
    { from: 17, to: 22, shop: 0.15, sit: 0.15, chat: 0.5, taxi: 0.06, hurry: 0.1 }, //  گشت‌وگذار عصر
    { from: 22, to: 24, shop: 0.02, sit: 0.08, chat: 0.25, taxi: 0.12, hurry: 0.25 },
  ],
  // راننده‌ها: سهم هر اخلاق، سرعت، حوصله (ثانیه تا بوق زدن)
  drivers: {
    calm: { w: 4.5, speed: [0.82, 0.95], patience: 5 },
    hurried: { w: 2.5, speed: [1, 1.15], patience: 2.5 },
    hot: { w: 1.8, speed: [0.95, 1.12], patience: 1.4 },
    timid: { w: 1.2, speed: [0.72, 0.85], patience: 9 },
  },
  // خلافکارها: زیر این سلامتی عقب می‌کشند؛ چند نفر به کمک می‌آیند
  weakHealth: 45,
  helpers: 2,
};

// ------------------------------------------------------------------ جنگل و کوه / forest and mountains
export const FOREST_LOOK = {
  haze: 0.27, // share of haze in front of the peaks on a clear day (0 = crisp, 1 = hidden)   مه جلوی قله‌ها
  nearTrees: 0.36, // detailed trees up to this share of the preset's prop distance
  plantRange: 34, // grass, ferns and stones round the camera (m)
  plants: 900, // most plants of one kind at a time
  lampEvery: 46, // metres between the lamps along the forest road
  hillPull: 0.55, // how much of gravity a slope puts on a car (1 = all of it)   اثر سربالایی روی خودرو
};

/** The look of the picture (نور و رنگ تصویر). */
export const LOOK = {
  sharp: 0.6, // how much the picture is sharpened (0 = not at all)   تیزی تصویر
  hazeFrom: 0.5, // the haze starts at this share of the view distance   شروع مه از این سهم دید
  exposure: 1.12, // overall brightness by day   روشنایی کلی روز
  nightExposure: 0.4, // added at night   روشنایی اضافه‌ی شب
  gamma: 0.88, // below 1 lifts the shadows   هرچه کمتر، سایه‌ها روشن‌تر
  bakedOpen: 1.22, // light of the sky where nothing hides it (between houses it is less: world/BakedLight.js)   نور آسمان در فضای باز
  bakedNight: 0.45, // how much of that difference is gone at night
  bounce: 0.34, // light that sunlit walls throw across the street   نور بازتابیده از دیوارهای آفتابی
  fill: 1.08, // light from the sky into the shade (1 = as before v1.22)
  fillPlain: 1.25, // times as much on the low preset, which has no picture finish to lift the shadows
  fillNight: 1.2,
  asphalt: '#666461', // dry road
  kerb: '#a29d92', // kerb stones   سنگ جدول
  jooy: '#6d6a62', // the water channel along old streets   جوی آب
  tactile: '#c79a2c', // the yellow strip for the blind along the pavement   نوار برجستهٔ نابینایان
  jooyDeep: 0.42, // m   عمق جوی
  paintWorn: 0.62, // how worn the lines on the road are (0 = fresh)   فرسودگی خط‌کشی
  asphaltGrain: 1.35, // how much its stones differ from the tar   نمایان بودن سنگ‌دانه‌های آسفالت
  asphaltBump: 0.85, // how rough it is to the light (normal map)   برجستگی آسفالت
  dust: 0.42, // dust blown over the streets (0 = none)   گرد و خاک روی خیابان
  pools: 1, // puddles that stand on the streets in dry weather (0 = none)   آب‌چاله در هوای خشک
  poolFrom: 0.735, // ...only where the street is lower than this (higher = fewer)   هرچه بیشتر، آب‌چالهٔ کمتر
  mirror: 1.5, // how strongly wet streets mirror cars and houses   شدت بازتاب روی خیابان خیس
  asphaltPatch: 0.74, // how dark its mended patches are
  glass: 0.85, // the sky mirrored in windows (0 = none)   بازتاب آسمان در شیشه‌ها
  reveal: 0.2, // how deep windows lie in the wall (m)   عمق پنجره در دیوار
  wallRelief: 0.9, // how strongly joints and mouldings catch the light   برجستگی آجر و سنگ نما
  sunlight: 1.18, // the sun itself by day   شدت آفتاب
  haze: 0.75, // glow of the sun in the distant haze (0 = none)   تابش خورشید در مه دوردست
  shafts: 0.55, // rays of the low sun between houses and trees (0 = none)   پرتوهای آفتاب
  moonShadow: 0.7, // how dark shadows are at night (1 = as by day)   تیرگی سایه در شب
  sky: 0.8, // brightness of the sky and the haze by day (lower = a deeper blue)   روشنایی آسمان روز
  clouds: 0.62, // cover on a fine day (0 = clear, 1 = overcast)   ابرهای هوای صاف
  lampPool: 0.75, // light of the street lamps on the ground
  startHour: 17.6, // a new game begins shortly before sunset   ساعت شروع بازی تازه
  menuHour: 18.1, // the picture behind the menu
  goldenHour: { from: 17.2, to: 19, pace: 0.4 }, // around sunset the clock runs slower   غروب کُندتر می‌گذرد
  sunLow: 0.15, // the least height of the sun that throws shadows (sine): lower = longer shadows   سایه‌های بلند غروب
  shadowLow: 1.5, // how much softer shadows are when the sun is low   نرمی بیشتر سایه در غروب
  ao: 0.95, // how dark corners and what lies close together get (0 = not at all)   تیرگی گوشه‌ها
  aoRadius: 0.85, // ...from how far apart (m)
  under: 0.62, // the shade under cars   سایهٔ زیر ماشین
  mist: 0.011, // mist round the mountains (0 = none)   غلظت مه کوهستان
  mistSun: 1.9, // ...how brightly the sun's rays show in it   پرتوهای خورشید در مه
  motion: 1, // blur of what the camera moves past (0 = none)   تاری حرکت دوربین
  motionTime: 0.014, // ...as of a film camera open for so long (s)
  motionMost: 0.045, // ...never more than this share of the picture's height
  mirrorBlur: 9, // how soon the mirror image blurs on wet but rough asphalt
  shadowSoft: 0.13, // blur of the edge of a shadow (m)   نرمی لبه‌ی سایه (متر)
  shadowAhead: 0.3, // how far the shadows' area lies ahead of the player, share of its size   سایه‌ها جلوتر از بازیکن
  bloomFrom: [1.75, 0.95], // brightness that starts to glow, by day and by night: lamps and neon only   از چه روشنایی‌ای بدرخشد (روز، شب)
  bloom: [0.18, 0.5], // how much it glows, by day and by night   شدت درخشش
};

/** The light of lamps, signs, shops, cars and fires at night (fx/LightField.js)   نور چراغ‌ها در شب. */
export const LIGHTS = {
  texel: 1, // metres per point of the light map (its size in points: `lightField` in core/Settings.js)
  lean: 1.7, // how much brighter the side that faces a light is than the one behind (m)   تفاوت سمت روشن و تاریک
  from: 0.3, // from this darkness on (0 day .. 1 night)
  power: 1, // all of it   شدت کلی
  soft: 0.42, // how much several lights in one place are held back (0 = they simply add up)
  max: 320, // most lights at once...
  moving: 90, // ...of which for cars, fires and the helicopter
  // color [r, g, b], how far it reaches (m)
  lamp: { color: [3.7, 2.35, 1.1], reach: 17 }, // street lamp   چراغ خیابان
  shop: { color: [1.0, 0.74, 0.46], reach: 8, every: 5 }, // shop window, one every so many metres   ویترین مغازه
  sign: { power: 0.95, reach: 9 }, // neon, in its own colour   تابلوی نئون
  head: { color: [11, 10.2, 8.8], reach: 34 }, // headlights   چراغ جلو
  tail: { color: [0.42, 0.035, 0.02], reach: 4.5, brake: 2.2 }, // rear lights, and times as much when braking   چراغ عقب
  siren: { power: 5, reach: 15 }, // police   چراغ گردان پلیس
  fire: { color: [6, 2.7, 0.9], reach: 17 }, // campfires and burning cars   آتش
  heli: { color: [7, 6.6, 5.6], reach: 11 }, // the helicopter's searchlight   نورافکن هلی‌کوپتر
  beam: 0.16, // haze in the light of lamps and headlights (0 = none)   مه نور چراغ‌ها
};

/** The animals of the forest, and what lies in wait there at night. (Speeds in m/s, damage in % of health.) */
export const BEASTS = {
  max: 9, // at once, all kinds together
  night: 0.62, // from this darkness on it is their time (0 day .. 1 night)
  first: [9, 16], // seconds from entering the forest at night to the first encounter: at least, and up to so much more
  pause: [24, 34], // and between two encounters
  gone: 95, // further away than this they are taken off
  fire: 13, // nothing comes nearer to a burning fire than this
  mist: 0.42, // how much nearer the fog comes in the forest at night
  // health, speeds [walk, run], bite [damage, reach, seconds between], headshot = times the damage
  wolf: { health: 48, speed: [1.5, 8.1], bite: [8, 1.25, 1.5], car: 14 },
  boar: { health: 85, speed: [1.1, 8.6], bite: [15, 1.2, 2.4], car: 40, knock: 0.7 },
  bear: { health: 290, speed: [1.2, 7.0], bite: [24, 1.75, 1.9], car: 60, knock: 0.45 },
  al: { health: 70, speed: [1.3, 7.6], bite: [13, 1.2, 9], car: 0 },
  div: { health: 680, speed: [1.6, 6.3], bite: [31, 2.0, 2.3], car: 130, knock: 0.6 },
  deer: { health: 40, speed: [1.1, 10.5] },
  fox: { health: 18, speed: [1.2, 9.5] },
  headshot: 3, // times the damage for a bullet to the head
  // How likely each is (div only from `divAt` on, hours).
  odds: { wolf: 5, boar: 2.6, bear: 2, al: 2.6, div: 1.7 },
  divAt: [22.5, 4],
  divReward: 2500,
  pack: [3, 4],
};

/** صورت قهرمان: پلک زدن و نفس‌نفس زدن */
export const FACE = {
  blink: [2.2, 6.5], // فاصلهٔ پلک‌ها (ثانیه)
  blinkTime: 0.17, // طول یک پلک
  lid: 0.1, // پلک بالا در حالت عادی چقدر پایین است (۰ تا ۱)
  tire: 5, // بعد از چند ثانیه دوِ سریع کاملاً به نفس‌نفس می‌افتد
  rest: 7, // و بعد از چند ثانیه نفسش جا می‌آید
  mood: [6, 2.2, 16], // سرعت آمدن و رفتن حالت چهره، و آمدنِ تعجب
  look: [0.75, 0.75, 1.35], // سر چه سهمی از نگاه را دنبال می‌کند، بیشترین چرخش سر، و تا چه زاویه‌ای به کسی نگاه می‌کند (رادیان)
  see: 7, // تا این فاصله (متر) نگاهش به آدم‌ها می‌افتد
  low: 28, // جان کمتر از این: درد در چهره می‌ماند
};

/** مردم شهر (بدن‌های واقعی، src/entities/People.js) */
export const PEOPLE = {
  near: 9, // تا این فاصله (متر) با همهٔ جزئیات
  mid: 26, // تا اینجا متوسط؛ دورتر سبک
  lowNear: 5, // همین دو عدد در کیفیت «کم»
  lowMid: 16,
  relief: 0.9, // چین لباس و خطوط پوست چقدر دیده شود
  tuck: 0.014, // پوستِ زیر لباس چقدر به داخل می‌رود تا از آستین بیرون نزند (متر)
  sharp: 4, // وضوح تصویر پوست و لباس از پهلو
  grip: 0, // جای دسته در مشت (متر، پایین‌تر منفی)
};
