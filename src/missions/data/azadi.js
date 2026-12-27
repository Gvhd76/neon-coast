// ============================================================================================
//  ماموریت ۱۰: شب آزادی
//  پایان ماجرای شاپور: تعقیب تا میدان آزادی، درگیری زیر برج و فرار با مدرک‌ها.
// ============================================================================================

export default {
  id: 'azadi',
  rev: 2,
  color: '#e0b04a',
  after: 'defend',
  night: true,
  selfDefence: true,
  traffic: 0.4,
  armour: 0.45, // چه سهمی از ضربه‌ها و تیرها به تو می‌رسد
  name: { fa: 'شب آزادی', en: 'Azadi Night' },
  line: { fa: 'شاپور را در میدان آزادی گیر بینداز', en: 'Corner Shapour under the Azadi tower' },
  about: {
    fa: 'شاپور را تا میدان آزادی گم نکن. زیر برج با آدم‌هایش می‌جنگی؛ پشت ماشین‌ها و پایه‌های برج پناه بگیر. آخرش باید با کیف مدرک‌ها از دستشان در بروی.',
    en: 'Do not lose Shapour on the way to the square. Under the tower you fight his people: use the cars and the legs of the tower for cover. Then get away with the evidence.',
  },
  start: [-309, -45],
  giver: 'rad',
  brief: [
    ['rad', 'شاپور امشب می‌ره. نصف کلانتری هم تو مشتشه، نمی‌تونم خبرشون کنم.'],
    ['nasrin', 'اسم همه‌شون تو کیف خودشه. اگه با اون بره، ما هیچی نداریم.'],
    ['rahim', 'ماشین رو برات جون دادم. برو، بازار پشتته.'],
    ['rad', 'یه کلت تو داشبورده. فقط برای خودت، حواست باشه.'],
  ],
  ride: { model: 'sable', at: [-305, -45], color: '#b3202c' },
  lend: { weapon: 'pistol', rounds: 96 }, // اگر اسلحه نداشته باشی، یا تیرش کم باشد

  tracks: [
    { spec: [{ via: [[-300, -58], [-390, 14], [-455, -50], [-400, -135], [-388, -150], [-500, -184], [-700, -150], [-696, -10], [-722, 178]] }, { raw: [[-694, 170], [-690, 160], [-689, 148]] }] },
  ],
  prey: {
    model: 'tidal', color: '#0f1013',
    lead: 24, // فاصله‌اش در شروع (متر)
    fast: 20, // سرعتش وقتی پشتش باشی
    slow: 12.5, // و وقتی عقب مانده‌ای
    lat: 6,
  },

  gauge: {
    id: 'trail',
    // رد شاپور (تعقیب): از ۱۰۰؛ به صفر برسد فرار کرده
    far: 60, away: 4, // دورتر از این (متر)، این‌قدر در ثانیه کم می‌شود
    lost: 115, gone: 9, // و خیلی دورتر
    heal: 3,
    // بدنه‌ی ماشین (فرار): هر ضربه‌ی تندتر از softHit
    softHit: 2.2, hit: 3,
  },
  lose: { empty: false },

  // میدان: زیر برج، سمت جنوب
  centre: [-689, 140],
  stay: 75,
  foot: [-689, 162, 3.14],
  yard: [[-701, 147, 1.9, 'sable', '#1b1c20'], [-677, 145, -1.7, 'kohan', '#2a2c31'], [-684, 135, 0.5, 'arya', '#26282d']],

  pay: { base: 2500, bonus: 3000 },
  stars: [0.5, 0.8],
  starText: { fa: 'کارنامه‌ی شب', en: 'How the night went' },

  stages: [
    { do: 'board', goal: { fa: 'سوار هیوندای شو', en: 'Get in the car' } },
    {
      do: 'pursuit', save: true, from: 30, at: [-711, 182],
      goal: { fa: 'از شاپور جا نمان', en: 'Stay with Shapour' },
      ride: [[3, 'shapour', 'باز هم تو؟ تا آخر دنیا هم بیای به من نمی‌رسی.'], [34, 'rad', 'دور خودش می‌چرخه تا جات بذاره. ولش نکن!'], [70, 'nasrin', 'داره می‌ره طرف میدون!']],
      hunters: {
        after: 26,
        cars: [{ model: 'sable', color: '#1b1c20', top: 22 }],
        lose: 120, time: 40, hits: 3,
        say: [['shapour', 'بچه‌ها، از شرش خلاصم کنین.']],
      },
    },
    {
      do: 'arena', save: true, par: 90,
      goal: { fa: 'از سد آدم‌های شاپور بگذر', en: "Get past Shapour's guards" },
      men: [
        { at: [-696, 143], weapon: 'bat', hp: 90 },
        { at: [-682, 142], hp: 90 },
        { at: [-701, 138], weapon: 'pistol', hp: 80 },
        { at: [-676, 139], weapon: 'pistol', hp: 80 },
        { at: [-689, 133], weapon: 'bat', hp: 90 },
      ],
    },
    {
      do: 'arena', save: true, heal: 100, par: 110,
      goal: { fa: 'شاپور را از پا بینداز', en: 'Bring Shapour down' },
      men: [
        { at: [-689, 108], who: 'shapour', weapon: 'rifle', hp: 340, spare: 50, boss: true },
        { at: [-695, 111], weapon: 'pistol', hp: 90 },
        { at: [-683, 111], weapon: 'bat', hp: 90 },
      ],
      help: {
        say: [['shapour', 'کجایین پس؟! همه‌تون بیاین این‌جا!']],
        men: [{ at: [-703, 104], weapon: 'bat', hp: 80 }, { at: [-675, 104], weapon: 'pistol', hp: 80 }],
      },
      gives: [['shapour', 'بسه… بسه. کیف مال تو. فقط بذار زنده بمونم.']],
      say: [['rad', 'کیف دستته؟ شاپور با من. بقیه‌ی باندش دارن می‌رسن؛ برو!']],
    },
    { do: 'board', goal: { fa: 'بدو طرف ماشین!', en: 'Run for the car!' } },
    {
      do: 'flee', save: true, at: [-1206, -119], place: 'lake', ruined: 'failWrecked',
      goal: { fa: 'کیف را به {place} برسان', en: 'Take the evidence to {place}' },
      hunters: {
        after: 2,
        cars: [{ model: 'sable', color: '#1b1c20', top: 22 }, { model: 'tidal', color: '#26282d', top: 20 }, { model: 'brawler', color: '#3a1d1d', top: 22 }],
        lose: 130, time: 60, hits: 4,
        say: [['nasrin', 'من لب دریاچه منتظرم، با بازپرس. فقط برسون خودت رو!']],
      },
    },
  ],
  end: [
    ['nasrin', 'همه‌ی اسم‌ها این‌جاست. تموم شد… واقعا تموم شد.'],
    ['rad', 'شاپور رو همین الان بردن. کار خودت رو کردی، راننده.'],
    ['morteza', 'فردا صبح همه‌ی کرکره‌ها بالاست. بدون باج!'],
    ['rahim', 'بیا تعمیرگاه، چایی تازه‌دمه.'],
  ],
};
