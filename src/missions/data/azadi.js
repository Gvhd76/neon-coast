// ============================================================================================
//  ماموریت ۱۰: شب آزادی
//  پایان ماجرای شاپور: تعقیب تا میدان آزادی، درگیری زیر برج و فرار با مدرک‌ها.
// ============================================================================================

export default {
  id: 'azadi',
  rev: 1,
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
  start: [217.5, -190],
  giver: 'rad',
  brief: [
    ['rad', 'شاپور امشب می‌ره. نصف کلانتری هم تو مشتشه، نمی‌تونم خبرشون کنم.'],
    ['nasrin', 'اسم همه‌شون تو کیف خودشه. اگه با اون بره، ما هیچی نداریم.'],
    ['rahim', 'ماشین رو برات جون دادم. برو، بازار پشتته.'],
    ['rad', 'یه کلت تو داشبورده. فقط برای خودت، حواست باشه.'],
  ],
  ride: { model: 'sable', at: [212, -190], color: '#b3202c' },
  lend: { weapon: 'pistol', rounds: 96 }, // اگر اسلحه نداشته باشی، یا تیرش کم باشد

  tracks: [
    { spec: [[208, -178], [208, -336], [92, -336], [92, -208], [280, -208], [280, -336], [424, -336], [424, -160], [352, -160], { ring: [0.25, 0.71] }, { raw: [[347, 32], [351, 22], [352, 10]] }] },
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
  centre: [352, 2],
  stay: 75,
  foot: [352, 24, 3.14],
  yard: [[340, 9, 1.9, 'sable', '#1b1c20'], [364, 7, -1.7, 'kohan', '#2a2c31'], [357, -3, 0.5, 'arya', '#26282d']],

  pay: { base: 2500, bonus: 3000 },
  stars: [0.5, 0.8],
  starText: { fa: 'کارنامه‌ی شب', en: 'How the night went' },

  stages: [
    { do: 'board', goal: { fa: 'سوار سمور شو', en: 'Get in the car' } },
    {
      do: 'pursuit', save: true, from: 30, at: [330, 44],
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
        { at: [345, 5], weapon: 'bat', hp: 90 },
        { at: [359, 4], hp: 90 },
        { at: [340, 0], weapon: 'pistol', hp: 80 },
        { at: [365, 1], weapon: 'pistol', hp: 80 },
        { at: [352, -5], weapon: 'bat', hp: 90 },
      ],
    },
    {
      do: 'arena', save: true, heal: 100, par: 110,
      goal: { fa: 'شاپور را از پا بینداز', en: 'Bring Shapour down' },
      men: [
        { at: [352, -30], who: 'shapour', weapon: 'rifle', hp: 340, spare: 50, boss: true },
        { at: [346, -27], weapon: 'pistol', hp: 90 },
        { at: [358, -27], weapon: 'bat', hp: 90 },
      ],
      help: {
        say: [['shapour', 'کجایین پس؟! همه‌تون بیاین این‌جا!']],
        men: [{ at: [338, -34], weapon: 'bat', hp: 80 }, { at: [366, -34], weapon: 'pistol', hp: 80 }],
      },
      gives: [['shapour', 'بسه… بسه. کیف مال تو. فقط بذار زنده بمونم.']],
      say: [['rad', 'کیف دستته؟ شاپور با من. بقیه‌ی باندش دارن می‌رسن؛ برو!']],
    },
    { do: 'board', goal: { fa: 'بدو طرف ماشین!', en: 'Run for the car!' } },
    {
      do: 'flee', save: true, at: [-92, 214], street: 'ocean', ruined: 'failWrecked',
      goal: { fa: 'کیف را به {place} برسان', en: 'Take the evidence to {place}' },
      hunters: {
        after: 2,
        cars: [{ model: 'sable', color: '#1b1c20', top: 22 }, { model: 'tidal', color: '#26282d', top: 20 }, { model: 'brawler', color: '#3a1d1d', top: 22 }],
        lose: 130, time: 60, hits: 4,
        say: [['nasrin', 'من کنار ساحل منتظرم، با بازپرس. فقط برسون خودت رو!']],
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
