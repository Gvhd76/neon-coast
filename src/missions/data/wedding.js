// ============================================================================================
//  ماموریت ۴: ماشین عروس
//  کاروان عروسی را تا تالار همراهی کن. ماشین‌های مزاحم لای کاروان می‌آیند تا آن را از هم جدا کنند؛
//  کنارشان بمان، بوق بزن یا آرام به آن‌ها بزن تا بروند.
// ============================================================================================

export default {
  id: 'wedding',
  rev: 1,
  color: '#ff5fa8',
  needs: 1,
  name: { fa: 'ماشین عروس', en: 'Wedding Convoy' },
  line: { fa: 'کاروان عروسی را یکپارچه تا تالار ببر', en: 'Bring the wedding convoy to the hall in one piece' },
  about: {
    fa: 'کنار کاروان بران. هر ماشینی که لای کاروان بیاید آن را از هم جدا می‌کند: کنارش بمان، بوق بزن یا هُلش بده تا برود.',
    en: 'Drive beside the convoy. Cars that push in tear it apart: stay at their side, use the horn or nudge them out.',
  },
  start: [140, 150.6],
  giver: 'sohrab',
  brief: [
    ['sohrab', 'اوستا رحیم گفت فقط به تو اعتماد کنم. امشب عروسی من و گلناره، دختر اوستا.'],
    ['sohrab', 'آدم‌های شاپور گفتن نمی‌ذارن کاروان به تالار برسه، چون اوستا بهشون باج نداده.'],
    ['sohrab', 'تو ماشین پشتی بیا. هر کی خواست بین ما بیاد، ردش کن.'],
  ],
  ride: { model: 'brawler', at: [140, 158], color: '#7a1622' },

  // مسیر: چهارراه‌ها [x, z]؛ off = چند متر سمت راست وسط خیابان
  tracks: [{ spec: [[150, 160], [-100, 160], [-100, -208], [92, -208], [92, -160], [500, -160], [500, -272], [455, -272]], off: 2.4 }],
  convoy: {
    pace: 8, // سرعت ماشین عروس (متر بر ثانیه)
    cars: [
      { model: 'rakhsh', color: '#f6f4ef', prop: 'flowers' },
      { model: 'arya', color: '#c9ced4' },
      { model: 'kohan', color: '#2c5b8f' },
      { model: 'nasim', color: '#d8b64a' },
    ],
  },

  // یکپارچگی کاروان: از ۱۰۰ شروع می‌شود
  gauge: {
    id: 'unity',
    split: 4, // کم شدن در هر ثانیه وقتی مزاحم لای کاروان است
    away: 5, // و وقتی خودت دور شده‌ای
    reach: 80, // دورتر از این یعنی دور شده‌ای (متر)
    heal: 1.6, // برگشتن در هر ثانیه وقتی کاروان جمع است
    atLeast: 60, // با شروع از ایست، دست‌کم این‌قدر
  },
  lose: { empty: true },

  pay: { base: 700, bonus: 800 },
  stars: [0.6, 0.85],
  starText: { fa: 'یکپارچگی کاروان', en: 'Convoy together' },

  stages: [
    { do: 'board', goal: { fa: 'سوار پهلوان شو؛ کاروان منتظر است', en: 'Get in the car behind the convoy' } },
    {
      do: 'convoy', save: true, from: 46, to: 462, stop: true, place: 'pier',
      goal: { fa: 'کاروان را تا {place} همراهی کن', en: 'Stay with the convoy to {place}' },
      // at: وقتی ماشین عروس به این‌جای مسیر رسید (متر)؛ gap: بین کدام دو ماشین (۰ = پشت ماشین عروس)
      pests: [
        { at: 120, gap: 2, model: 'sable', color: '#1b1c20' },
        { at: 285, gap: 0, model: 'vortex', color: '#4a0f16' },
      ],
      ride: [[5, 'sohrab', 'بوق بزن همه بفهمن عروسیه!'], [30, 'golnar', 'بابام گفت کنار دریا عکس بگیریم. چند دقیقه بیشتر نیست.']],
      say: [['golnar', 'یه عکس با غروب… خب، بریم که مهمون‌ها منتظرن.']],
    },
    {
      do: 'convoy', save: true, from: 462, to: 880, pause: 6, shop: 'fa_gol',
      goal: { fa: 'کاروان را به سمت تالار همراهی کن', en: 'On to the hall, together' },
      pests: [
        { at: 545, gap: 1, model: 'sable', color: '#1b1c20' },
        { at: 700, gap: 0, model: 'tidal', color: '#26282d' },
      ],
      ride: [[26, 'sohrab', 'اون شاسی‌بلنده! مال آدم‌های شاپوره.']],
    },
    {
      do: 'convoy', save: true, from: 880, to: 1392, pause: 0.1, stop: true, place: 'hall',
      goal: { fa: 'کاروان را به {place} برسان', en: 'Bring them to {place}' },
      pests: [
        { at: 950, gap: 1, model: 'vortex', color: '#4a0f16' },
        { at: 1060, gap: 2, model: 'sable', color: '#1b1c20' },
        { at: 1190, gap: 0, model: 'tidal', color: '#26282d' },
      ],
      ride: [[12, 'golnar', 'چراغ‌های تالار رو می‌بینم! یه کم دیگه.']],
    },
  ],
  end: [
    ['golnar', 'باورم نمی‌شه همه با هم رسیدیم! بیا شام بمون.'],
    ['sohrab', 'نسرین، حسابدار بازار، دنبالت می‌گشت. گفت یه چیزی از شاپور دستشه.'],
  ],
};
