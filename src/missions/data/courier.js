// ============================================================================================
//  ماموریت ۲: پیک موتوری
//  چهار سفارش، هر کدام با سرعت خودش سرد می‌شود. ترتیب رفتن با بازیکن است.
// ============================================================================================

export default {
  id: 'courier',
  rev: 2,
  color: '#ff6a3d',
  job: true, // شغل آزاد با چند مرحله (levels.js)
  name: { fa: 'پیک موتوری', en: 'Hot Food Courier' },
  line: { fa: 'چهار سفارش را پیش از سرد شدن برسان', en: 'Four orders, before the food goes cold' },
  about: {
    fa: 'چهار سفارش داغ داری و ترتیب رفتن با خودت است. هر غذا با سرعت خودش سرد می‌شود؛ تصادف هم در جعبه را باز می‌کند.',
    en: 'Four hot orders, in any order you like. Each dish cools at its own speed, and a crash opens the lid of the box.',
  },
  start: [-304, 88.5],
  giver: 'minoo',
  brief: [
    ['minoo', 'رحیم گفت کارت درسته. چهار تا سفارش داغ دارم و پیکم مریضه.'],
    ['minoo', 'ترتیبش با خودت؛ فقط حواست باشه، کباب زودتر از بقیه سرد می‌شه.'],
    ['minoo', 'موتور دم دره. پولش رو که گرفتی برگرد همین‌جا.'],
  ],
  ride: { model: 'peyk', at: [-316, 91], color: '#c8202c', prop: 'foodbox' },

  gauge: { id: 'heat', softHit: 2.2, hit: 1.6, empty: 'failCold' }, // ضربه همه‌ی غذاهای توی جعبه را سردتر می‌کند
  lose: { empty: true },
  keepWarm: 45, // با شروع از ایست، غذاها دست‌کم این‌قدر گرم‌اند

  pay: { base: 550, bonus: 750 },
  stars: [0.45, 0.62],
  starText: { fa: 'گرمای غذا', en: 'Food heat' },

  stages: [
    { do: 'board', goal: { fa: 'سوار موتور پیک شو', en: 'Get on the courier bike' } },
    {
      do: 'visit', save: true,
      goal: { fa: 'سفارش {dish} را به {place} برسان', en: 'Take the order to {place}' },
      // keep: چند ثانیه تا یخ کردن
      stops: [
        { at: [-330, 150], place: 'lalehzar', dish: 'آش', short: 'آش', keep: 330, who: 'hotelier', say: 'به‌به، هنوز بخار داره! مهمون‌ها منتظر بودن.' },
        { at: [-290, -70], place: 'abbasabad', dish: 'قرمه‌سبزی', short: 'قرمه', keep: 300, who: 'sharifi', say: 'چه زود رسیدی! بوش کل کوچه رو برداشته.' },
        { at: [-452, 60], place: 'enghelab', dish: 'کباب', short: 'کباب', keep: 210, who: 'davoud', say: 'کباب داغ! دمت گرم.' },
        { at: [-184, 264], place: 'sirous', dish: 'جوجه', short: 'جوجه', keep: 260, who: 'mahin', say: 'خیر ببینی. بچه‌ها از گشنگی کلافه شدن.' },
      ],
    },
    {
      do: 'drive', save: true, at: [-316, 91], hold: 0.8,
      goal: { fa: 'پول سفارش‌ها را به {place} ببر', en: 'Take the money back to {place}' }, shop: 'mart',
      ride: [[3, 'minoo', 'همه زنگ زدن تشکر کردن. زود برگرد، کارت دارم.']],
    },
  ],
  end: [
    ['minoo', 'دستت طلا. دیروز آدم‌های شاپور اومدن؛ یا پول، یا مغازه رو آتیش می‌زنن.'],
    ['minoo', 'به آقا مرتضی تو بازار هم همین رو گفتن. برو ببینش، بار داره.'],
  ],
};
