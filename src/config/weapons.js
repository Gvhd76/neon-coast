// ---------------------------------------------------------------------------------------------
// همه‌ی عددهای تفنگ‌ها و مبارزه این‌جاست.   All the numbers of the guns and of fighting live here.
//
//   dmg       دمیج به سینه                       damage of one bullet (or pellet) to the chest
//   perSecond تیر در ثانیه                       shots a second while the button is held
//   clip      خشاب                               rounds in the magazine
//   eff       برد موثر (متر)                      effective range (m)
//   range     دورترین فاصله‌ای که تیر می‌رسد (متر)  how far a bullet flies at all (m)
//   spread    پخش تیر در نشانه‌گیری (رادیان)       half angle of the aimed cone (rad)
//   hip       چند برابر پخش وقتی نشانه نگرفته     how much wider the cone is when not aiming
//   reload    زمان خشاب‌گذاری (ثانیه)              seconds for a full reload
//   kick      لگد روی دوربین                      how far the camera jumps with a shot
//   length    طول تفنگ (متر)                     overall length of the model (m)
// ---------------------------------------------------------------------------------------------

export const GUNS = {
  // کلت
  pistol: {
    dmg: 28, perSecond: 3.5, clip: 12, eff: 25, range: 60, spread: 0.012, hip: 2, reload: 1.3, kick: 0.035, length: 0.2,
    price: 400, ammoPrice: 60, ammoPack: 36, maxAmmo: 240, start: 48,
  },
  // رولور
  revolver: {
    dmg: 55, perSecond: 1.5, clip: 6, eff: 30, range: 70, spread: 0.01, hip: 2.4, reload: 2.2, kick: 0.075, length: 0.225,
    price: 900, ammoPrice: 80, ammoPack: 24, maxAmmo: 120, start: 30,
  },
  // مسلسل دستی
  smg: {
    dmg: 20, perSecond: 13, clip: 30, eff: 18, range: 50, spread: 0.03, hip: 1.8, reload: 1.6, kick: 0.018, length: 0.55,
    price: 1500, ammoPrice: 120, ammoPack: 90, maxAmmo: 480, start: 120,
  },
  // رایفل
  rifle: {
    dmg: 30, perSecond: 8, clip: 30, eff: 50, range: 110, spread: 0.014, hip: 2.4, reload: 1.9, kick: 0.024, length: 0.9,
    price: 3200, ammoPrice: 150, ammoPack: 90, maxAmmo: 360, start: 90,
  },
  // کلاش
  ak: {
    dmg: 36, perSecond: 7, clip: 30, eff: 45, range: 120, spread: 0.017, hip: 2.5, reload: 2.3, kick: 0.034, length: 0.883,
    price: 3800, ammoPrice: 160, ammoPack: 90, maxAmmo: 360, start: 90,
  },
  // شات‌گان
  shotgun: {
    dmg: 14, pellets: 8, perSecond: 1, clip: 6, eff: 10, range: 34, spread: 0.075, hip: 1.25, reload: 3.2, kick: 0.11, length: 1.0,
    // دانه‌دانه پر می‌شود: شروع، هر فشنگ، پمپ آخر (ثانیه)   loaded one by one: start, each shell, last pump (s)
    shells: { start: 0.32, each: 0.4, end: 0.48 },
    price: 2200, ammoPrice: 100, ammoPack: 18, maxAmmo: 96, start: 24,
  },
  // تک‌تیرانداز
  sniper: {
    dmg: 110, perSecond: 0.7, clip: 5, eff: 120, range: 240, spread: 0.0015, hip: 30, reload: 2.6, kick: 0.09, length: 1.15,
    price: 5000, ammoPrice: 200, ammoPack: 10, maxAmmo: 50, start: 15,
  },
  // آرپی‌جی (گلوله‌اش یک راکت است: ROCKET را ببین)
  rpg: {
    dmg: 260, perSecond: 0.8, clip: 1, eff: 90, range: 180, spread: 0.004, hip: 6, reload: 3.4, kick: 0.12, length: 1.254, rocket: true,
    price: 9500, ammoPrice: 450, ammoPack: 1, maxAmmo: 8, start: 2,
  },
};

// راکت                                         the rocket
export const ROCKET = {
  start: 26, // سرعت بیرون آمدن از لوله (متر بر ثانیه)    speed out of the tube (m/s)
  push: 190, // شتاب موتور                               pull of its motor (m/s²)
  speed: 95, // بیشترین سرعت                             top speed (m/s)
  radius: 6.5, // شعاع انفجار برای آدم‌ها (متر)            how far people feel it (m)
  puffs: 1.3, // هر چند متر یک پف دود                     metres between two puffs of smoke
};

// لگد در دست و بدن                              recoil in the hands and the body
//   back   عقب رفتن تفنگ (متر)                   how far the gun jumps back (m)
//   up     بالا پریدن لوله (رادیان)                how far the muzzle climbs (rad)
//   side   انحراف به چپ و راست (رادیان)            how far it strays to a side (rad)
//   roll   چرخش دور لوله (رادیان)                 twist round the barrel (rad)
//   body   ضربه به شانه و بالاتنه (رادیان)          how far the shoulder and the chest give (rad)
//   settle سرعت برگشت (بیشتر = زودتر)             how fast it comes back (higher is sooner)
export const FEEL = {
  pistol: { back: 0.02, up: 0.13, side: 0.018, roll: 0.03, body: 0.018, settle: 18 },
  revolver: { back: 0.034, up: 0.32, side: 0.03, roll: 0.05, body: 0.045, settle: 11 },
  smg: { back: 0.008, up: 0.016, side: 0.01, roll: 0.008, body: 0.012, settle: 26 },
  rifle: { back: 0.014, up: 0.026, side: 0.01, roll: 0.012, body: 0.022, settle: 21 },
  ak: { back: 0.02, up: 0.036, side: 0.014, roll: 0.018, body: 0.03, settle: 18 },
  rpg: { back: 0.03, up: 0.05, side: 0.02, roll: 0.02, body: 0.07, settle: 8 },
  shotgun: { back: 0.05, up: 0.12, side: 0.022, roll: 0.03, body: 0.09, settle: 10 },
  sniper: { back: 0.045, up: 0.085, side: 0.014, roll: 0.02, body: 0.08, settle: 9 },
};

// گرفتن تفنگ                                    holding a gun
export const HOLD = {
  ready: 3.5, // کلت چند ثانیه بعد از نشانه‌گیری بالا می‌ماند   seconds a pistol stays up in both hands after aiming
  runAt: 2.3, // از این سرعت تفنگ مثل دویدن گرفته می‌شود     speed (m/s) from which it is carried as in a run
  stow: 0.2, // گذاشتن تفنگ قبلی سر جایش (ثانیه)            seconds to put the last gun away
  draw: 0.34, // برداشتن تفنگ نو (ثانیه)                   seconds to draw the next one
  wall: 0.28, // فاصله‌ای که تفنگ در آن جمع می‌شود (متر)      distance over which a gun folds up at a wall (m)
};

// ---------------------------------------------------------------------------------------------
// دمیج                                         damage

// ضریب هر عضو                                  what a bullet does to each part of the body
export const ZONES = { chest: 1, belly: 0.85, leg: 0.6, arm: 0.55 };

export const HEAD = {
  // تیر بازیکن به سر هر کس، با هر تفنگ و از هر فاصله‌ای، کشنده است (افت فاصله شاملش نمی‌شود)
  // (the player's bullet to a head kills, whatever the gun and the distance)
  toPlayer: 3.2, // تیر دیگران به سر بازیکن: چند برابر سینه       others' bullets to the player's head, against the chest
  mostToPlayer: 55, // ولی یک شلیک بیشتر از این از جانش کم نمی‌کند   but one shot never takes more than this
  others: 2.5, // تیر آدم‌های بازی به سر همدیگر                  the people of the game to each other
};

// افت دمیج: تا برد موثر کامل، بعد کم‌کم، و در چند برابر آن به چه سهمی می‌رسد (بعدش ثابت می‌ماند)
// full up to the effective range, then less and less: `share` of it at `at` times that range, and beyond
export const FALLOFF = { at: 2, share: 0.5 };

export const falloff = (w, metres) => {
  if (!w.eff || metres <= w.eff) return 1;
  return Math.max(FALLOFF.share, 1 - ((1 - FALLOFF.share) * (metres - w.eff)) / (w.eff * (FALLOFF.at - 1)));
};

// پخش تیر: چند برابر عدد خود تفنگ                 how much wider the cone gets
export const SPREAD = {
  // [سرعت (متر بر ثانیه)، چند برابر]             [speed (m/s), times]
  speed: [[0.4, 1], [1.6, 1.6], [5.5, 2.4]],
  crouch: 0.65, // نشسته                          crouching
};

export const speedSpread = (v) => {
  const S = SPREAD.speed;
  if (v <= S[0][0]) return S[0][1];
  for (let i = 1; i < S.length; i++) if (v < S[i][0]) return S[i - 1][1] + ((S[i][1] - S[i - 1][1]) * (v - S[i - 1][0])) / (S[i][0] - S[i - 1][0]);
  return S[S.length - 1][1];
};

// زخم                                          wounds
export const WOUND = {
  leg: 6, // تیر به پا: چند ثانیه می‌لنگد            seconds of limping after a bullet in the leg
  pace: 0.45, // سرعتش هنگام لنگیدن                share of their speed meanwhile
  arm: 7, // تیر به بازو: چند ثانیه بد نشانه می‌گیرد   seconds of bad aim after a bullet in the arm
  aim: 0.35, // احتمال زدنش چند برابر می‌شود          their chance to hit is multiplied by this
  spread: 2.2, // و تیرش چند برابر پخش می‌شود         and their cone by this
};

// تیراندازی آدم‌های بازی                         how the people of the game shoot
//   dmg   سهمی از دمیج تفنگ                      share of the gun's damage
//   hit   احتمال زدن از نزدیک (پلیس: با هر ستاره)   chance to hit from close by (police: for each star)
//   far   فاصله‌ای که این احتمال به صفر می‌رسد (متر)  where that chance runs out (m)
export const NPC_FIRE = {
  gang: { dmg: 0.5, hit: 0.42, far: 45 },
  cop: { dmg: 0.42, hit: [0, 0, 0.3, 0.36, 0.42, 0.48, 0.5], far: 50 },
  crook: { dmg: 0.4, hit: 0.34, far: 45 },
  least: 0.05, // کمترین احتمال                    the least chance
  moving: 0.58, // وقتی هدف می‌دود یا ماشینش راه می‌رود  against somebody on the move
  head: 0.07, // سهم تیرهایی که به سر نشانه می‌روند     share of the hits that go for the head
  miss: [0.55, 1.3], // تیر خطا از چند متری رد می‌شود     how far beside the target a miss goes (m)
};

// جان                                          health
export const HEALTH = { enemy: 100 }; // خلافکار، پلیس و آدم‌های معمولی   crooks, officers and ordinary people

// شات‌گان از نزدیک‌تر از این (متر) آدم را پرت می‌کند   a shotgun throws people over from nearer than this (m)
export const BLAST = 8;

// ---------------------------------------------------------------------------------------------
// نشستن و کاور                                 crouching and cover

export const CROUCH = {
  speed: 0.45, // سرعت، نسبت به ایستاده           speed, against standing
  height: 1.2, // قد بدن برای برخورد (ایستاده ۱.۸)   height of the body's collider (standing: 1.8)
  camera: 0.48, // دوربین چقدر پایین می‌آید (متر)    how far the camera comes down (m)
};

export const COVER = {
  reach: 1.3, // دکمه از این فاصله تا دیوار پیدا می‌شود     the button shows from this far off the surface (m)
  low: 0.6, // کوتاه‌تر از این پناه نیست                  nothing lower than this hides anybody (m)
  tall: 1.6, // از این بلندتر: ایستاده پشت آن             from this height on one stands behind it (m)
  gap: 0.42, // فاصله‌ی وسط بدن تا سطح                   from the middle of the body to the surface (m)
  end: 0.3, // تا این‌قدر مانده به لبه می‌رود              how near the end of it one goes (m)
  snap: 4.6, // سرعت چسبیدن (متر بر ثانیه)               speed of getting to it (m/s)
  speed: [2.1, 1.8], // حرکت در طول آن: ایستاده، نشسته     moving along it: standing, crouching (m/s)
  peek: [0.15, 0.27], // وسط بدن چقدر از لبه‌ی راست / چپ بیرون می‌آید    how far past the right / left end the body leans out (m)
  toEnd: 1.7, // پشت دیوار بلند، تا این فاصله خودش برای نشانه‌گیری به لبه می‌رود   behind a wall, aiming goes to an end this near (m)
  leave: [0.6, 0.16], // کشیدن دسته به عقب: چقدر، چند ثانیه    pulling the stick back: how far, for how long (s)
  hop: 7, // کاور بعدی حداکثر چند متر آن‌طرف‌تر              the next cover may be this far (m)
  hopSpeed: 5.6, // سرعت دویدن تا کاور بعدی                 speed of the run to it (m/s)
  blind: 0.11, // پخش شلیک کور (رادیان)                      the cone of blind fire (rad); aimed guns: 0.002 to 0.03
  shoulder: 7, // سرعت عوض شدن شانه‌ی دوربین                  how fast the camera changes shoulders (1/s)
};

// کاور گرفتن پلیس و خلافکارها                  officers and crooks behind cover
export const NPC_COVER = {
  reach: 14, // تا این فاصله دنبال کاور می‌گردند (متر)   how far they look for one (m)
  apart: 1.0, // دو نفر از این به هم نزدیک‌تر نمی‌نشینند (متر)   no two of them nearer than this (m)
  up: [1.3, 2.2], // چند ثانیه سرک می‌کشند                seconds up
  down: [0.9, 2.2], // چند ثانیه پنهان می‌مانند            seconds down
  speed: 4.8, // سرعت دویدن به کاور                     speed of getting there (m/s)
  // بعد از این تعداد تیر خشاب عوض می‌کنند                rounds before they have to load
  rounds: { pistol: 7, revolver: 6, smg: 10, rifle: 10, ak: 10, rpg: 1, shotgun: 4, sniper: 3 },
};

// مشت و چوب                                    fists and the bat
export const HAND = {
  fist: { dmg: 11, range: 1.35, rate: 0.4, knock: 0.18 },
  bat: { dmg: 30, range: 1.85, rate: 0.72, knock: 0.65, price: 150 },
};

// میدان تیر (منوی تست)                          the shooting range of the test menu
export const RANGE = {
  distances: [5, 15, 30, 60], // فاصله‌ی آدمک‌ها (متر)      where the dummies stand (m)
  health: 100, // جان آدمک                                a dummy's health
  back: 1.6, // چند ثانیه بعد از افتادن دوباره بلند می‌شود     seconds until a dummy is up again
  number: 1.1, // عدد دمیج چند ثانیه می‌ماند                 seconds a damage number stays
};

// ---------------------------------------------------------------------------------------------
// کمک‌نشانه‌گیری                                 aim assist: soft, always towards the chest

export const ASSIST = {
  cone: 0.045, // تا این زاویه از نشانگر کمک می‌کند (رادیان)     how far from the sights it helps (rad)
  body: 0.55, // ... یا تا این فاصله از سینه (متر)              ... or this near the chest, whichever is more (m)
  bystander: 0.5, // برای کسی که با تو کاری ندارد: سهمی از این    share of both for people who mean no harm
  sky: 0.14, // برای هلی‌کوپتر (رادیان)                        for the helicopter (rad)
  pull: 2.4, // کشش به سمت سینه (در ثانیه)                      how strongly it draws towards the chest (1/s)
  follow: 0.55, // سهمی از حرکت هدف که خودش دنبال می‌کند           share of the target's movement it goes along with
  slow: 0.62, // حساسیت کشیدن انگشت وقتی نشانگر روی هدف است      how much slower one looks round over a target
  open: 0.32, // هنگام بالا آوردن تفنگ: تا این زاویه (رادیان)       on raising the gun: helps from this far off (rad)
  openFor: 0.4, // ... برای چند ثانیه                            ... for so many seconds
  openPull: 8, // ... و با این شدت                               ... and this strongly (1/s)
  hip: [0.5, 0.5], // شلیک بدون نشانه: زاویه، و چقدر بیشتر از نزدیک   shooting unaimed: angle, and how much more close by (rad)
};

// نشانگر و کشیدن دکمه‌ی شلیک                      the sights, and dragging the fire button
export const SIGHTS = {
  gap: [3, 90], // کمترین و بیشترین فاصله‌ی خط‌ها از وسط (پیکسل)     least and most opening (px)
  jump: 5, // با هر تیر چند پیکسل باز می‌شود                     how much a shot opens them for a moment (px)
  drag: 12, // انگشت چند پیکسل روی دکمه بلغزد تا نشانه بگیرد        how far the thumb slides on the button before it aims (px)
  linger: 0.6, // بعد از برداشتن انگشت چند ثانیه نشانه می‌ماند       seconds the gun stays aimed after the thumb lifts
  mark: 0.32, // علامت برخورد چند ثانیه می‌ماند                    seconds a hit mark is shown
  low: 0.3, // از این سهم خشاب کمتر: دکمه‌ی خشاب چشمک می‌زند         below this share of the magazine the reload button flashes
};

// صدای تفنگ‌ها                                    what each gun sounds like
//   carry  تا چند متر شنیده می‌شود                  how far it is heard (m)
//   crack  ترق اول [هرتز، ثانیه، بلندی]            the crack [Hz, s, level]
//   air    تیزی [هرتز، ثانیه، بلندی]                the hiss of it
//   body   ضربه‌ی بم [از هرتز، تا هرتز، ثانیه، بلندی]  the thump [from Hz, to Hz, s, level]
//   tail   پژواک [هرتز، ثانیه، بلندی]              the echo
//   parts  گلنگدن و پمپ [کی، هرتز، بلندی]           slide, bolt or pump [when, Hz, level]
export const SOUND = {
  pistol: { carry: 130, crack: [1900, 0.1, 0.9], air: [4200, 0.06, 0.4], body: [170, 70, 0.1, 0.5], tail: [900, 0.3, 0.16], parts: [[0.06, 3400, 0.16]] },
  revolver: { carry: 170, crack: [1050, 0.18, 1], air: [3000, 0.09, 0.4], body: [120, 42, 0.24, 0.85], tail: [560, 0.62, 0.28], parts: [] },
  smg: { carry: 110, crack: [2700, 0.055, 0.7], air: [5200, 0.03, 0.3], body: [235, 110, 0.05, 0.34], tail: [1200, 0.14, 0.08], parts: [[0.035, 4200, 0.2]] },
  rifle: { carry: 200, crack: [1450, 0.11, 0.95], air: [4800, 0.05, 0.5], body: [125, 52, 0.13, 0.62], tail: [720, 0.42, 0.2], parts: [[0.05, 2600, 0.12]] },
  ak: { carry: 210, crack: [1180, 0.13, 1], air: [4100, 0.06, 0.45], body: [112, 46, 0.15, 0.75], tail: [640, 0.46, 0.22], parts: [[0.05, 2100, 0.2]] },
  rpg: { carry: 260, crack: [420, 0.4, 1.1], air: [1800, 0.55, 0.6], body: [84, 34, 0.36, 0.9], tail: [900, 1.1, 0.4], parts: [] },
  shotgun: { carry: 180, crack: [620, 0.3, 1.15], air: [2200, 0.12, 0.42], body: [92, 36, 0.32, 0.9], tail: [440, 0.7, 0.3], parts: [[0.42, 1800, 0.25], [0.55, 1350, 0.28]] },
  sniper: { carry: 320, crack: [1250, 0.16, 1], air: [3600, 0.14, 0.6], body: [78, 30, 0.42, 0.95], tail: [380, 1.25, 0.36], parts: [[0.55, 2300, 0.2], [0.76, 1650, 0.22]] },
  far: 42, // از این فاصله به بعد فقط غرش و پژواکش می‌رسد (متر)     from here on only the rumble and the echo arrive (m)
  dull: 24, // با فاصله چه زود خفه می‌شود (متر)                   how soon distance dulls it (m)
  speed: 343, // سرعت صدا (متر بر ثانیه)                        speed of sound (m/s)
};

// ---------------------------------------------------------------------------------------------
// آتش سر لوله، دود، رد تیر و جای گلوله             muzzle flash, smoke, tracers and bullet marks

//   long / wide  طول و پهنای شعله (متر)             length and width of the flame (m)
//   light        روشنایی لحظه‌ای                     strength of the light of the shot
//   smoke        چند پف دود                         puffs of smoke
export const FLASH = {
  pistol: { long: 0.24, wide: 0.17, light: 2.6, smoke: 1 },
  revolver: { long: 0.36, wide: 0.27, light: 4, smoke: 2 },
  smg: { long: 0.22, wide: 0.16, light: 2.4, smoke: 1 },
  rifle: { long: 0.4, wide: 0.25, light: 3.6, smoke: 1 },
  ak: { long: 0.45, wide: 0.3, light: 4, smoke: 1 },
  rpg: { long: 0.7, wide: 0.5, light: 7, smoke: 6 },
  shotgun: { long: 0.55, wide: 0.4, light: 5.5, smoke: 3 },
  sniper: { long: 0.6, wide: 0.38, light: 5.5, smoke: 3 },
  time: 0.05, // شعله و نورش چند ثانیه می‌ماند             seconds the flame and its light last
  reach: 8, // نور شلیک تا چند متر می‌رسد                  how far the light of a shot reaches (m)
  color: [1, 0.72, 0.36],
  day: 0.4, // سهمی از این نور که روز دیده می‌شود           share of that light by day
};

// رد تیر                                         the streak a bullet draws through the air
export const TRACER = {
  speed: 420, // متر بر ثانیه                             m/s
  length: 9, // طول رد (متر)                              length of the streak (m)
  least: 0.045, // کمترین زمانی که دیده می‌شود (ثانیه)          shown at least this long (s)
  width: 0.02, // (متر)                                    (m)
  max: 48, // حداکثر هم‌زمان                               most at once
};

// جای گلوله                                      bullet marks: a fixed number, the oldest is used again
export const MARKS = {
  count: { low: 40, medium: 96, high: 160, ultra: 240 },
  life: 30, // بعد از چند ثانیه شروع به محو شدن می‌کند          seconds before a mark starts to fade
  fade: 6, // ... و در چند ثانیه محو می‌شود                    ... and how long that takes (s)
  near: 60, // دورتر از این جایی نمی‌ماند (متر)                 none further away than this (m)
};

// اثر برخورد روی هر جنس                            what a bullet does to each material
//   mark   کدام جای گلوله، و اندازه‌اش (متر)            which mark it leaves, and its size (m)
//   bits   ذره‌ها: [نوع، تعداد]                       particles: [kind, how many]
//   color  رنگ گرد و تکه‌ها                         colour of the dust and the bits
//   sound  صدا                                     sound
export const IMPACT = {
  concrete: { mark: 'concrete', size: 0.17, bits: [['chips', 5], ['puff', 2]], color: [0.56, 0.54, 0.5] },
  asphalt: { mark: 'concrete', size: 0.14, bits: [['chips', 4], ['puff', 1]], color: [0.36, 0.36, 0.38] },
  metal: { mark: 'metal', size: 0.085, bits: [['sparks', 5], ['chips', 1]], color: [0.3, 0.3, 0.32], sound: 'ricochet' },
  glass: { mark: 'glass', size: 0.42, bits: [['glass', 7], ['puff', 1]], color: [0.85, 0.92, 0.96], sound: 'glass' },
  wood: { mark: 'wood', size: 0.11, bits: [['splinters', 6], ['puff', 1]], color: [0.62, 0.44, 0.27] },
  soil: { mark: 'soil', size: 0.2, bits: [['dirt', 7], ['puff', 2]], color: [0.36, 0.27, 0.18] },
  sand: { mark: 'soil', size: 0.2, bits: [['dirt', 6], ['puff', 3]], color: [0.8, 0.68, 0.5] },
  water: { mark: null, bits: [['splash', 5]], color: [0.9, 0.95, 1] },
};
