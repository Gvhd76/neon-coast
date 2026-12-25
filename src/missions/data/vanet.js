// ============================================================================================
//  ماموریت ۳: بار وانت آبی
//  دوازده جعبه سفال و چینی از بازار و دو انبار، تا مغازه‌ای در ستارخان. هر ضربه چند جعبه را می‌شکند.
// ============================================================================================

export default {
  id: 'vanet',
  rev: 2,
  color: '#4b8bff',
  job: true, // شغل آزاد با چند مرحله (levels.js)
  name: { fa: 'بار وانت آبی', en: 'The Blue Pickup' },
  line: { fa: 'بار شکستنی را از بازار به ستارخان ببر', en: 'A fragile load from the bazaar to Sattarkhan' },
  about: {
    fa: 'با وانت آبی سفال و چینی را از بازار و انبارها جمع کن و به خیابان ستارخان ببر. هر ضربه بخشی از بار را می‌شکند.',
    en: 'Collect crates of pottery with the blue pickup and take them to Sattarkhan street. Every hit breaks part of the load.',
  },
  start: [-262, 261],
  giver: 'morteza',
  brief: [
    ['morteza', 'این وانت آبی سی ساله زیر پامه، یه کاسه هم باهاش نشکسته.'],
    ['morteza', 'دوازده تا جعبه سفال و چینی باید برسه ستارخان.'],
    ['morteza', 'شاپور گفته باری از بازار بیرون نره. این یکی باید برسه.'],
  ],
  ride: { model: 'vanet', at: [-268, 266], color: '#2b6cc4', prop: 'crates' },

  crates: 12,
  gauge: { id: 'cargo', softHit: 2, per: 3.4 }, // هر ضربه یک جعبه، و به ازای هر ۳٫۴ متر بر ثانیه‌ی بیشتر یکی دیگر
  lose: { broken: 7, late: true }, // با شکستن ۷ جعبه یا تمام شدن وقت می‌بازی
  pace: { speed: 6.6, base: 32 },

  pay: { base: 600, bonus: 800 },
  stars: [0.65, 0.9], // سهم جعبه‌های سالم
  starText: { fa: 'بار سالم', en: 'Load intact' },

  stages: [
    { do: 'board', goal: { fa: 'سوار وانت آبی شو', en: 'Get in the blue pickup' } },
    {
      do: 'load', save: true, at: [-334, 230], count: 6, who: 'jalal',
      goal: { fa: 'برای بار زدن کنار {place} بایست', en: 'Stop by {place} to load up' }, place: 'bazaar', busy: { fa: 'صبر کن، دارند بار می‌زنند', en: 'Hold still, they are loading' },
      say: [['morteza', 'شش تا جعبه‌ی اول. بچه‌ها، یواش!']],
    },
    {
      do: 'load', save: true, at: [-484, 310], count: 3, who: 'haddad',
      goal: { fa: 'سه جعبه از {place} بردار', en: 'Collect three crates at {place}' }, place: 'rahahan', busy: { fa: 'صبر کن، دارند بار می‌زنند', en: 'Hold still, they are loading' },
      ride: [[4, 'morteza', 'از چاله و جدول دور شو. چینی با کسی شوخی نداره.']],
      say: [['haddad', 'اینا چینی اصله. حواست باشه.']],
    },
    {
      do: 'load', save: true, at: [-395, 475], count: 3, who: 'ghorban',
      goal: { fa: 'سه جعبه‌ی آخر در {place} است', en: 'The last three crates are at {place}' }, place: 'naziabad', busy: { fa: 'صبر کن، طناب‌ها را سفت می‌کنند', en: 'Hold still, they are tying it down' },
      ride: [[5, 'morteza', 'آخری دم کارگاه سفالگریه. بوی خاک رس همه‌جا رو برداشته.']],
      say: [['ghorban', 'طناب رو هم سفت کردم. خدا به همراهت.']],
    },
    {
      do: 'unload', save: true, at: [-603, -58], who: 'yousef',
      goal: { fa: 'بار را سالم به {place} برسان', en: 'Take the load to {place}' }, street: 'sattarkhan', busy: { fa: 'صبر کن، بار را خالی می‌کنند', en: 'Hold still, they are unloading' },
      ride: [
        [5, 'morteza', 'مشتری ستارخان از رفیق‌های قدیمیه. منتظرته.'],
        [18, 'morteza', 'اگه این بار برسه، بقیه‌ی بازار هم دل پیدا می‌کنن.'],
        [38, 'morteza', 'آخرهاشه. آروم.'],
      ],
    },
  ],
  end: [
    ['morteza', 'رسید؟ خدا خیرت بده! اولین باری بود که از بازار رد شد.'],
    ['morteza', 'شاپور می‌فهمه. ولی این دفعه ما نترسیدیم.'],
  ],
};
