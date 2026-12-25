// ============================================================================================
//  ماموریت ۵: کیف‌قاپ
//  موتورسوار دزد را در خیابان و کوچه‌ها تعقیب کن. هر چه نزدیک‌تر باشی زودتر خسته می‌شود و زمین می‌خورد.
// ============================================================================================

export default {
  id: 'thief',
  rev: 2,
  color: '#b07bff',
  after: 'wedding',
  name: { fa: 'کیف‌قاپ', en: 'Bag Snatcher' },
  line: { fa: 'دزد موتورسوار را بگیر و کیف را پس بده', en: 'Catch the thief on the motorcycle and bring the bag back' },
  about: {
    fa: 'پشت سرش بمان: هر چه نزدیک‌تر باشی زودتر کم می‌آورد، و ضربه‌ی چرخ به چرخ کارش را جلو می‌اندازد. از دور شدن بترس؛ گمش می‌کنی.',
    en: 'Stay on his tail: the closer you are, the sooner he gives up, and a knock helps. Fall too far behind and he is gone.',
  },
  start: [-196, 167],
  giver: 'nasrin',
  brief: [
    ['nasrin', 'کیفم! اون موتوری کیفم رو زد!'],
    ['nasrin', 'دفتر حساب شاپور توشه؛ اسم همه‌ی اون‌هایی که ازشون باج گرفته.'],
    ['nasrin', 'موتورش خاموش کرده. این صحرا رو بردار، بجنب!'],
  ],
  ride: { model: 'sahra', at: [-200, 171], color: '#2f6b4f' },

  // way ۰ و ۱: راه فرار، دور بازار و بعد به طرف جنوب شهر
  tracks: [
    { round: 6, spec: [{ via: [[-190, 178], [-330, 120], [-407, 150], [-360, 184], [-325, 230], [-250, 274], [-222, 215], [-290, 176]] }] },
    { round: 6, spec: [{ via: [[-290, 176], [-331, 240], [-380, 267], [-412, 300], [-300, 346], [-255, 385], [-245, 500], [-262, 600]] }] },
  ],
  thief: {
    model: 'peyk', color: '#26282c',
    lead: 14, // فاصله‌اش در شروع (متر)
    fast: 17, // سرعتش وقتی پشتش باشی
    slow: 10.5, // و وقتی خیال می‌کند گمش کرده‌ای
    lat: 6, // چقدر تند می‌پیچد
    lost: 95, // دورتر از این، چند ثانیه بعد گم می‌شود
    par: 230, // گرفتنش زودتر از این ثانیه ستاره‌ی بیشتر دارد
    fell: [['thief', 'آخ! بسه، بسه! کیف مال خودت!']],
  },

  // نفس دزد: به صفر برسد زمین می‌خورد
  gauge: { id: 'nerve', close: 1.05, near: 0.6, calm: 1, bump: 6 },
  lose: { empty: false },

  pay: { base: 750, bonus: 850 },
  stars: [0.35, 0.6],
  starText: { fa: 'سرعت گرفتن دزد', en: 'How quickly' },

  stages: [
    { do: 'board', goal: { fa: 'سوار موتور صحرا شو', en: 'Get on the motorcycle' } },
    {
      do: 'chase', save: true, way: 0, from: 20,
      goal: { fa: 'پشت دزد بمان تا کم بیاورد', en: 'Stay on his tail until he gives up' },
      ride: [[4, 'nasrin', 'می‌پیچه تو کوچه‌ها! چشم ازش برندار.'], [38, 'nasrin', 'این شاگرد شاپوره. می‌دونه تو کیف چیه.']],
    },
    {
      do: 'chase', save: true, way: 1, from: 14,
      goal: { fa: 'نگذار از شهر بیرون برود', en: 'Do not let him get out of town' },
      ride: [[20, 'thief', 'ول کن دیگه! مگه کیف توئه؟']],
    },
    { do: 'grab', save: true, goal: { fa: 'کیف را از زمین بردار', en: 'Pick up the bag' } },
    {
      do: 'drive', save: true, at: [-395, 475], hold: 0.6, place: 'naziabad',
      goal: { fa: 'کیف را به نسرین در {place} برسان', en: 'Take the bag back to its owner in {place}' },
      ride: [[4, 'nasrin', 'گرفتیش؟! خدا خیرت بده. در خونه‌مونم، نازی‌آباد.']],
    },
  ],
  end: [
    ['nasrin', 'همه‌ی برگه‌ها سر جاشه. ولی دفتر دوم تو صندوق ماشینمه…'],
    ['nasrin', 'صبر کن. ماشینم کو؟ همین‌جا پارکش کرده بودم!'],
  ],
};
