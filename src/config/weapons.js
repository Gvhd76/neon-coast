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
//   kick      لگد                                recoil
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
    dmg: 14, pellets: 8, perSecond: 1, clip: 6, eff: 10, range: 30, spread: 0.075, hip: 1.25, reload: 2.4, kick: 0.11, length: 1.0,
    price: 2200, ammoPrice: 100, ammoPack: 18, maxAmmo: 96, start: 24,
  },
  // تک‌تیرانداز
  sniper: {
    dmg: 110, perSecond: 0.7, clip: 5, eff: 120, range: 240, spread: 0.0015, hip: 30, reload: 2.6, kick: 0.09, length: 1.15,
    price: 5000, ammoPrice: 200, ammoPack: 10, maxAmmo: 50, start: 15,
  },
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
