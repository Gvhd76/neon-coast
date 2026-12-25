// ============================================================================================
//  ماموریت ۹: دفاع از مغازه
//  نرده و تخته را به‌موقع برسان و سه موج زورگیر را از جلوی خواربار آقا مرتضی عقب بزن.
// ============================================================================================

export default {
  id: 'defend',
  rev: 2,
  color: '#2fc79a',
  after: 'tail',
  selfDefence: true, // پلیس برای این درگیری دنبال تو نمی‌آید
  traffic: 0.35,
  armour: 0.6, // چه سهمی از ضربه‌ها به تو می‌رسد
  name: { fa: 'دفاع از مغازه', en: 'Stand Your Ground' },
  line: { fa: 'سه موج زورگیر را از مغازه دور کن', en: 'Keep three waves of thugs away from the shop' },
  about: {
    fa: 'اول نرده و تخته بیاور. بعد هر کس را که به مغازه می‌کوبد بزن تا سراغ خودت بیاید. بین موج‌ها مغازه کمی تعمیر می‌شود و جان می‌گیری.',
    en: 'Fetch boards first. Then hit whoever is smashing the shop, and they will turn on you. Between waves the shop is mended a little and you get your breath back.',
  },
  start: [-206, 187.4],
  giver: 'morteza',
  brief: [
    ['morteza', 'به شاگردم گفتم بره خونه. من می‌مونم.'],
    ['morteza', 'وانت رو بردار، از اوس اکبر نرده و تخته بگیر. تا نرسیدن برگرد!'],
  ],
  ride: { model: 'vanet', at: [-205, 183], color: '#2b6cc4' },
  lend: { weapon: 'bat' }, // چوبی که مرتضی می‌دهد، اگر نداشته باشی

  shop: { x: -198.6, z: 189, nx: 0, nz: -1, w: 12, stay: 45 }, // stay: دورتر از این (متر) مغازه تنها می‌ماند
  foot: [-194, 186.6, 3.14],
  // راه رسیدن زورگیرها: کنار پیاده‌رو، از لاین وسط، و از روبه‌رو
  tracks: [
    { round: 4, spec: [{ via: [[-332, 110], [-300, 180], [-216, 181]] }, { raw: [[-209, 182.6], [-203, 183]] }] },
    { round: 6, spec: [{ via: [[-332, 110], [-300, 180], [-212, 181]] }, { raw: [[-198, 181], [-187, 182.6]] }] },
    { round: 4, spec: [{ via: [[-153, 85], [-185, 174]] }, { raw: [[-197, 173.6]] }] },
  ],

  // مغازه: از ۱۰۰
  gauge: {
    id: 'shop',
    bat: 1.9, // هر ضربه‌ی چوب
    fist: 1.1, // هر ضربه‌ی مشت و لگد
  },
  pace: { speed: 9.5, base: 22 }, // زمان برگشت: متر بر ثانیه، و چند ثانیه اضافه
  lose: { empty: false, late: true },

  pay: { base: 1200, bonus: 1400 },
  stars: [0.5, 0.8],
  starText: { fa: 'سالم ماندن مغازه', en: 'Shop standing' },

  stages: [
    { do: 'board', goal: { fa: 'سوار وانت آقا مرتضی شو', en: 'Get in the pickup' } },
    {
      do: 'meet', save: true, at: [-900, 334], who: 'akbar', place: 'yaftabad',
      goal: { fa: 'از اوس اکبر در {place} نرده و تخته بگیر', en: 'Fetch boards from {place}' },
      say: [['akbar', 'برای مرتضی؟ هر چی نرده و تخته دارم ببر. یه بار گولم زدن، دیگه بسه.']],
      ride: [[3, 'morteza', 'پسر، به رحیم و مینو هم خبر دادم. تنها نیستیم.']],
    },
    {
      do: 'drive', save: true, at: [-205, 183], hold: 0.5, shop: 'super2',
      goal: { fa: 'پیش از رسیدن زورگیرها به {place} برگرد', en: 'Back to {place} before they arrive' },
      say: [['morteza', 'رسیدی! بکوبش به شیشه‌ها. این چوب هم دستت باشه.']],
    },
    {
      do: 'defend', save: true, done: true,
      goal: { fa: 'جلوی مغازه بمان؛ دارند می‌رسند', en: 'Stay at the shop, they are coming' },
      come: [['kami', 'پیرمرد! شاپور سلام رسوند.']],
      // after: چند ثانیه بعد از شروع موج، way: کدام جای پارک
      cars: [{ way: 0, after: 2, model: 'kohan', color: '#3b3f45', men: [{ hp: 80 }, { hp: 80 }, { weapon: 'bat', hp: 80 }] }],
    },
    {
      do: 'defend', save: true, done: true, mend: 12, heal: 45,
      goal: { fa: 'دسته‌ی دوم در راه است، آماده باش', en: 'The second lot is on its way' },
      come: [['minoo', 'دارن می‌آن! این دفعه یکی‌شون اسلحه داره.']],
      cars: [
        { way: 1, after: 4, model: 'arya', color: '#26282d', men: [{ weapon: 'bat', hp: 90 }, { hp: 90 }] },
        { way: 2, after: 12, model: 'nasim', color: '#5a1f25', men: [{ weapon: 'pistol', hp: 80 }, { weapon: 'bat', hp: 90 }] },
      ],
    },
    {
      do: 'defend', save: true, mend: 14, heal: 60,
      goal: { fa: 'دسته‌ی آخر با کامی می‌رسد', en: 'The last lot is coming, with their leader' },
      come: [['kami', 'خودم اومدم. کنار وایستا، بچه!']],
      cars: [
        { way: 1, after: 4, model: 'tidal', color: '#15161a', men: [{ who: 'kami', weapon: 'bat', hp: 210, boss: true }, { weapon: 'bat', hp: 90 }, { hp: 90 }] },
        { way: 2, after: 17, model: 'kohan', color: '#3b3f45', men: [{ weapon: 'pistol', hp: 90 }, { weapon: 'bat', hp: 90 }] },
      ],
    },
  ],
  end: [
    ['morteza', 'نگاه کن! تابلو هنوز سر جاشه.'],
    ['minoo', 'کل راسته اومده بیرون. دیگه هیچ‌کی به شاپور باج نمی‌ده.'],
    ['rad', 'فقط خودش مونده. گفتی میدون آزادی، آره؟'],
  ],
};
