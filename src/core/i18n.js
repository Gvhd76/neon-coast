import { PLACES, SHOPS } from '../config/names.js';

// English and Persian UI strings. Missing Persian keys fall back to English.

const en = {
  tagline: 'Tehran. Honour. The street.',
  km: 'km',
  play: 'Play',
  continue: 'Continue',
  newGame: 'New game',
  settings: 'Settings',
  howTo: 'How to play',
  fullscreen: 'Fullscreen',
  exitFullscreen: 'Exit fullscreen',
  resume: 'Resume',
  map: 'Map',
  missions: 'Missions',
  quit: 'Main menu',
  paused: 'Paused',
  graphics: 'Graphics',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  ultra: 'Ultra',
  music: 'Music',
  sfx: 'Sound effects',
  voices: 'Voices',
  ambience: 'Surroundings',
  sensitivity: 'Camera sensitivity',
  controlsSize: 'Button size',
  controlsOpacity: 'Button opacity',
  showFps: 'Show FPS',
  dynamicRes: 'Hold 50 FPS',
  auto: 'Auto',
  vibration: 'Vibration',
  motionBlur: 'Motion blur',
  aimAssist: 'Aim assist',
  steering: 'Steering',
  steerArrows: 'Arrows',
  steerJoystick: 'Joystick',
  driveLayout: 'Driving layout',
  weather: 'Weather',
  weatherAuto: 'Changing',
  weatherClear: 'Always clear',
  weatherRain: 'Rainy',
  layoutPedals: 'Pedals left',
  layoutClassic: 'Classic',
  driveAssist: 'Driving assist',
  language: 'Language',
  resetProgress: 'Reset progress',
  resetConfirm: 'Erase all progress and start over?',
  yes: 'Yes',
  no: 'No',
  back: 'Back',
  on: 'On',
  off: 'Off',
  aaNote: 'Anti-aliasing changes apply after a reload.',
  loading: 'Building the city',
  landscapeFlip: 'Flip landscape',
  tapToStart: 'Tap to start',
  wasted: 'WASTED',
  busted: 'BUSTED',
  passed: 'MISSION PASSED',
  failed: 'MISSION FAILED',
  hospitalFee: 'Hospital bill',
  bailFee: 'Bail',
  enterCar: 'Enter vehicle',
  outOfFuel: 'Out of fuel',
  saved: 'Saved',
  start: 'Start',
  cancel: 'Cancel',
  retry: 'Retry',
  ok: 'Continue',
  reward: 'Reward',
  best: 'Best',
  fightHint: 'Hold the shield button to guard, jump to dodge',
  setWaypoint: 'Tap the map to set a waypoint',
  clearWaypoint: 'Clear waypoint',
  waypointSet: 'Waypoint set',
  radioOff: 'Radio off',
  wantedLost: 'You lost the cops',
  wantedToast: 'The police are after you!',
  beastWarn: 'The forest is not safe at night. Something is watching you … Stay near a fire, or keep moving.',
  divDown: 'You have beaten the div of the forest! +{m}',
  forestNight: 'Forest at night',
  heliToast: 'A police helicopter is coming!',
  heliHelp: 'Police helicopter! Aim at it and shoot it down, or lose it: behind houses, under a roof or under the trees.',
  heliDown: 'Helicopter down! +{m}',
  heliLost: 'The helicopter has lost sight of you - stay hidden',
  carjack: 'Car stolen',
  fpsLabel: 'FPS',
  callsLabel: 'dc',
  rpm: 'rpm',
  controlsHelp: 'Left thumb: move / steer. Right side: drag to look. Hold GAS to drive, BRAKE to reverse, HANDBRAKE to drift.',
  howList: [
    'Left joystick: walk and run (push all the way). Hold the runner button to sprint.',
    'Drag anywhere on the right to look around.',
    'With a gun: slide your thumb on the fire button to aim while shooting. The small button above it loads the gun; tap the gun in the corner to change it. Aim assist can be switched off in the settings.',
    'The crouch button lowers you. Near a wall, a car or a crate the cover button appears: aim to lean out, fire without aiming to shoot blindly, pull the stick back to leave.',
    'Car button near a vehicle: get in (you can take any car, even ones with drivers).',
    'Driving: GAS, BRAKE and the tall HANDBRAKE on the left, steering arrows on the right. BRAKE when stopped reverses.',
    'Slide your thumb from GAS onto HANDBRAKE in a turn, then back onto GAS to hold the drift. Long drifts pay cash.',
    'Crimes raise your wanted level. Break line of sight and hide to lose the police.',
    'The garage (wrench) repairs and resprays your car and clears your wanted level.',
    'The petrol station (pump) refuels. The kebab house and the hospital restore health. At home (house symbol) you can save and rest.',
    'The car showroom (M on the map) sells cars: drag to turn them, pick a colour, buy and drive.',
    'Coloured markers on the map start missions. Progress saves automatically.',
    'The phone button beside the small map: take taxi, van or courier orders, one after another, for as long as you like. Good, quick work is rated higher and pays more.',
    'The backpack button: food, spare ammunition and guns you carry along. Tap something, then choose what to do with it. An empty gun refills from the pack by itself.',
  ],
  legendMission: 'Mission',
  legendService: 'Service',
  legendYou: 'You',
  speedUnit: 'km/h',
  noMoney: 'Not enough money',
  stats: 'Stats',
  playTime: 'Play time',
  distance: 'Distance driven',
  bestDrift: 'Best drift',
  missionsDone: 'Missions completed',
  packages: 'Cash stashes found',
  drift: 'DRIFT',
  carOnFire: 'Your car is on fire — get out!',
};

const fa = {
  tagline: 'تهران. رفاقت. خیابان.',
  km: 'کیلومتر',
  play: 'شروع',
  continue: 'ادامه',
  newGame: 'بازی جدید',
  settings: 'تنظیمات',
  howTo: 'راهنمای بازی',
  fullscreen: 'تمام‌صفحه',
  exitFullscreen: 'خروج از تمام‌صفحه',
  resume: 'ادامه بازی',
  map: 'نقشه',
  missions: 'مأموریت‌ها',
  quit: 'منوی اصلی',
  paused: 'توقف',
  graphics: 'کیفیت گرافیک',
  low: 'پایین',
  medium: 'متوسط',
  high: 'بالا',
  ultra: 'اولترا',
  music: 'موسیقی',
  sfx: 'جلوه‌های صوتی',
  voices: 'صدای آدم‌ها',
  ambience: 'صدای محیط',
  sensitivity: 'حساسیت دوربین',
  controlsSize: 'اندازه دکمه‌ها',
  controlsOpacity: 'شفافیت دکمه‌ها',
  showFps: 'نمایش تعداد فریم',
  dynamicRes: 'حفظ ۵۰ فریم',
  auto: 'خودکار',
  vibration: 'لرزش',
  motionBlur: 'تاری هنگام سرعت',
  aimAssist: 'کمک‌نشانه‌گیری',
  steering: 'فرمان',
  steerArrows: 'فلش‌ها',
  steerJoystick: 'جوی‌استیک',
  driveLayout: 'چیدمان رانندگی',
  weather: 'آب‌وهوا',
  weatherAuto: 'متغیر',
  weatherClear: 'همیشه صاف',
  weatherRain: 'بارانی',
  layoutPedals: 'پدال‌ها سمت چپ',
  layoutClassic: 'کلاسیک',
  driveAssist: 'کمک رانندگی',
  language: 'زبان',
  resetProgress: 'پاک کردن پیشرفت',
  resetConfirm: 'همه پیشرفت پاک شود و از اول شروع کنید؟',
  yes: 'بله',
  no: 'خیر',
  back: 'بازگشت',
  on: 'روشن',
  off: 'خاموش',
  aaNote: 'تغییر آنتی‌الیاسینگ پس از بارگذاری دوباره اعمال می‌شود.',
  loading: 'در حال ساخت شهر',
  landscapeFlip: 'چرخش ۱۸۰ درجهٔ تصویر',
  tapToStart: 'برای شروع لمس کنید',
  wasted: 'از پا افتادی',
  busted: 'دستگیر شدی',
  passed: 'مأموریت انجام شد',
  failed: 'مأموریت شکست خورد',
  hospitalFee: 'هزینه بیمارستان',
  bailFee: 'وثیقه',
  enterCar: 'سوار شدن',
  outOfFuel: 'بنزین تمام شد',
  saved: 'ذخیره شد',
  start: 'شروع',
  cancel: 'لغو',
  retry: 'تلاش دوباره',
  ok: 'ادامه',
  reward: 'جایزه',
  best: 'بهترین',
  fightHint: 'دکمهٔ سپر را نگه دار: گارد. دکمهٔ پرش: جاخالی',
  setWaypoint: 'برای تعیین مقصد روی نقشه بزنید',
  clearWaypoint: 'حذف مقصد',
  waypointSet: 'مقصد تعیین شد',
  radioOff: 'رادیو خاموش',
  wantedLost: 'پلیس را گم کردی',
  wantedToast: 'پلیس دنبالت است!',
  beastWarn: 'شب‌ها جنگل امن نیست؛ چیزی لای درخت‌ها نگاهت می‌کند … کنار آتش بمان یا بزن به راه.',
  divDown: 'دیو جنگل را شکست دادی! +{m}',
  forestNight: 'جنگل در شب',
  heliToast: 'هلی‌کوپتر پلیس دارد می‌آید!',
  heliHelp: 'هلی‌کوپتر پلیس! با اسلحه نشانه بگیر و بزنش، یا گمش کن: پشت ساختمان، زیر سقف یا زیر درخت‌های جنگل.',
  heliDown: 'هلی‌کوپتر افتاد! +{m}',
  heliLost: 'هلی‌کوپتر گمت کرد؛ پنهان بمان',
  carjack: 'خودرو دزدیده شد',
  fpsLabel: 'فریم',
  callsLabel: 'رسم',
  rpm: 'دور',
  controlsHelp: 'انگشت چپ: حرکت/فرمان. سمت راست: کشیدن برای چرخاندن دوربین.',
  howList: [
    'جوی‌استیک چپ: راه رفتن و دویدن (تا انتها فشار دهید). دکمه دونده را برای دوی سرعت نگه دارید.',
    'برای چرخاندن دوربین، هر جای سمت راست صفحه را بکشید.',
    'با تفنگ: انگشت را روی دکمهٔ شلیک بکشید تا هم‌زمان نشانه بگیرید. دکمهٔ کوچک بالای آن خشاب عوض می‌کند و با زدن تفنگِ گوشهٔ بالا، تفنگ عوض می‌شود. کمک‌نشانه‌گیری از تنظیمات خاموش می‌شود.',
    'دکمهٔ نشستن: قد کوتاه‌تر و هدف کوچک‌تر. کنار دیوار، ماشین یا جعبه دکمهٔ کاور پیدا می‌شود: با نشانه‌گیری بیرون بیا، بدون نشانه شلیک کن تا کور بزند، برای خروج جوی‌استیک را عقب بکش.',
    'دکمه خودرو کنار یک ماشین: سوار شوید (هر ماشینی، حتی با راننده).',
    'رانندگی: گاز، ترمز و ترمز دستیِ بلند سمت چپ، فلش‌های فرمان سمت راست. ترمز در حالت توقف = دنده عقب.',
    'در پیچ انگشت را از گاز روی ترمز دستی بکشید و دوباره روی گاز برگردید تا دریفت ادامه پیدا کند. دریفت‌های طولانی پول دارد.',
    'جرم‌ها سطح تعقیب را بالا می‌برند. از دید پلیس خارج شوید و پنهان شوید.',
    `${PLACES.garage} (آچار) ماشین را تعمیر و رنگ می‌کند و تعقیب را پاک می‌کند.`,
    'پمپ‌بنزین سوخت می‌زند. فروشگاه ۲۴ ساعته و بیمارستان سلامتی را برمی‌گردانند.',
    `${SHOPS.motors} در ${PLACES.parking} ماشین و موتور می‌فروشد: با کشیدن بچرخان، رنگ انتخاب کن، بخر و سوار شو.`,
    'نشانگرهای رنگی روی نقشه مأموریت شروع می‌کنند. پیشرفت خودکار ذخیره می‌شود.',
    'دکمهٔ موبایل کنار نقشهٔ کوچک: سفارش تاکسی، وانت‌بار یا پیک موتوری بگیر؛ پشت سر هم و بدون تمام شدن. کار خوب و به‌موقع امتیاز بالاتر و پول بیشتر دارد.',
    'دکمهٔ کوله‌پشتی: خوراکی، تیر اضافه و تفنگ همراهت. روی هر چیز بزن و انتخاب کن با آن چه کنی. تفنگ خالی خودش از کوله پر می‌شود.',
  ],
  legendMission: 'مأموریت',
  legendService: 'خدمات',
  legendYou: 'شما',
  speedUnit: 'کیلومتر',
  noMoney: 'پول کافی نیست',
  stats: 'آمار',
  playTime: 'زمان بازی',
  distance: 'مسافت رانندگی',
  bestDrift: 'بهترین دریفت',
  missionsDone: 'مأموریت‌های انجام‌شده',
  packages: 'بسته‌های پول پیدا شده',
  drift: 'دریفت',
  carOnFire: 'ماشین آتش گرفته — پیاده شو!',
};

const TABLE = { en, fa };
let LANG = 'fa';

export function setLanguage(lang) {
  LANG = TABLE[lang] ? lang : 'fa';
  if (typeof document !== 'undefined') {
    document.documentElement.lang = LANG;
    document.documentElement.dataset.lang = LANG;
  }
}

export function getLanguage() {
  return LANG;
}

/** A vehicle's display name (config/names.js). */
export const carName = (spec) => spec.name;

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Text with its digits in the script of the current language. */
export function digits(text) {
  return LANG === 'fa' ? String(text).replace(/[0-9]/g, (d) => FA_DIGITS[d]) : String(text);
}

/** A number with thousands separators in the current language. */
export function num(v) {
  return Math.round(v).toLocaleString(LANG === 'fa' ? 'fa-IR' : 'en-US');
}

/** The same for everything written inside an element. */
export function localizeDigits(el) {
  if (LANG !== 'fa') return;
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) if (/[0-9]/.test(w.currentNode.data)) w.currentNode.data = digits(w.currentNode.data);
}

// Amounts are kept in the unit the game has always used; the player sees tomans.
const TOMAN = 10000;
const MONEY = {
  fa: { big: 'میلیارد', mid: 'میلیون', low: 'هزار', unit: ' تومان' },
  en: { big: 'billion', mid: 'million', low: 'thousand', unit: ' toman' },
};

/** «۱۲٫۵ میلیون تومان»: at most three meaningful digits after the first, no trailing zeros. */
export function formatMoney(v, unit = true) {
  const w = MONEY[LANG];
  const x = Math.round(v) * TOMAN;
  const a = Math.abs(x);
  const [div, word] = a >= 1e9 ? [1e9, w.big] : a >= 1e6 ? [1e6, w.mid] : [1e3, w.low];
  if (!a) return digits(`0${unit ? w.unit : ''}`);
  const n = (x / div).toLocaleString(LANG === 'fa' ? 'fa-IR' : 'en-US', { maximumFractionDigits: 2 });
  return `${n} ${word}${unit ? w.unit : ''}`;
}

export function t(key, vars) {
  let s = (TABLE[LANG] && TABLE[LANG][key]) ?? en[key] ?? key;
  if (vars && typeof s === 'string') for (const k in vars) s = s.replace(`{${k}}`, vars[k]);
  return s;
}

/** Register extra strings from feature modules (missions, services...). */
export function addStrings(lang, strings) {
  Object.assign(TABLE[lang], strings);
}
