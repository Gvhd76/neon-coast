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
    dmg: 55, perSecond: 1.5, clip: 6, eff: 30, range: 70, spread: 0.01, hip: 2.4, reload: 2.2, kick: 0.075, length: 0.24,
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
  rounds: { pistol: 7, revolver: 6, smg: 10, rifle: 10, shotgun: 4, sniper: 3 },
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
