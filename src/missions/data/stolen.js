// ============================================================================================
//  ماموریت ۶: ماشین دزدی
//  از سه نفر سرنخ بگیر، ماشین را در پارکینگ طبقاتی پیدا کن و سالم به صاحبش برسان.
// ============================================================================================

export default {
  id: 'stolen',
  rev: 2,
  color: '#4fb8ff',
  after: 'thief',
  name: { fa: 'ماشین دزدی', en: 'The Stolen Car' },
  line: { fa: 'ماشین نسرین را پیدا کن و سالم برگردان', en: 'Find the stolen car and bring it back unharmed' },
  about: {
    fa: 'به حرف شاهدها گوش کن: مدل، رنگ و جای ماشین را می‌گویند. کلید را در ماشین اشتباهی امتحان نکن، و توی راه برگشت مواظب بدنه باش.',
    en: 'Listen to the witnesses: they know the model, the colour and the place. Do not try the key on the wrong car, and look after the paint on the way back.',
  },
  start: [-388, 471],
  giver: 'nasrin',
  brief: [
    ['nasrin', 'ماشینم سورن سفیده. دفتر دوم شاپور تو صندوقشه، حتما برای همون بردنش.'],
    ['nasrin', 'کاوه، پسر دکه‌دار، دیده کدوم طرف رفته. از اون شروع کن.'],
    ['nasrin', 'کلید یدک رو بگیر. این پراید رو هم فعلا قرض کردم.'],
  ],
  ride: { model: 'nasim', at: [-396, 475], color: '#8c2f39' },

  // بدنه‌ی ماشین: از ۱۰۰، با هر ضربه کمتر
  gauge: {
    id: 'car',
    softHit: 1.8,
    hit: 4.2, // به ازای هر متر بر ثانیه ضربه‌ی بیشتر از softHit
    wrong: 0.12, // سهم هر بار امتحان کردن ماشین اشتباهی از امتیاز
  },
  lose: { empty: true, wrong: 3 }, // wrong: با سومین دزدگیر، نگهبان می‌رسد

  pay: { base: 900, bonus: 1100 },
  stars: [0.45, 0.75],
  starText: { fa: 'سلامت ماشین', en: 'Car condition' },

  stages: [
    { do: 'board', goal: { fa: 'سوار پراید شو', en: 'Get in the borrowed car' } },
    {
      do: 'meet', save: true, at: [-372, 176], who: 'kaveh', street: 'jomhuri',
      goal: { fa: 'با کاوه در {place} حرف بزن', en: 'Talk to the boy at {place}' },
      say: [['kaveh', 'سورن سفید؟ آره دیدمش! دیشب رفت طرف یافت‌آباد، در تعمیرگاه اوس اکبر.']],
    },
    {
      do: 'meet', save: true, at: [-900, 334], who: 'akbar', place: 'yaftabad',
      goal: { fa: 'اوس اکبر را در {place} پیدا کن', en: 'Find the painter in {place}' },
      say: [['akbar', 'به جون بچه‌هام نمی‌دونستم دزدیه! گفتن رنگش کن، آبی. منم آبی زدم.'], ['akbar', 'کجا بردنش؟ از سروان راد بپرس، دوربین‌ها دست اونه.']],
    },
    {
      do: 'meet', save: true, at: [-383, -40], who: 'rad', street: 'valiasr',
      goal: { fa: 'سروان راد در {place} منتظر است', en: 'The captain is waiting at {place}' },
      say: [['rad', 'یه سورن آبی رفته پارکینگ طبقاتی مرکز، طبقه‌ی بالا. من رسمی نمی‌تونم برم تو.'], ['rad', 'بی‌سروصدا برش دار. دزدگیر ماشین‌های دیگه رو هم در نیار.']],
    },
    {
      do: 'search', save: true, place: 'parking',
      goal: { fa: 'ماشین را در {place} پیدا کن', en: 'Find the car in {place}' },
      clue: { fa: 'سورن آبی', en: 'blue Soren' },
      // به ترتیب جای پارک در طبقه‌ی بالا، از غرب به شرق
      cars: [
        { model: 'arya', color: '#2457a6', look: { fa: 'آبی', en: 'blue' } },
        { model: 'rakhsh', color: '#f2f1ec', look: { fa: 'سفید', en: 'white' } },
        { model: 'kohan', color: '#2457a6', look: { fa: 'آبی', en: 'blue' } },
        { model: 'rakhsh', color: '#2457a6', look: { fa: 'آبی', en: 'blue' }, right: true },
        { model: 'rakhsh', color: '#8f2430', look: { fa: 'قرمز', en: 'red' } },
      ],
    },
    {
      do: 'escape', save: true, at: [-395, 475], place: 'naziabad',
      goal: { fa: 'ماشین را سالم به {place} برسان', en: 'Bring the car safely to {place}' },
      hunters: {
        after: 3, // چند ثانیه بعد از بیرون آمدن از پارکینگ
        cars: [{ model: 'sable', color: '#1b1c20', top: 21 }, { model: 'tidal', color: '#26282d', top: 19 }],
        lose: 120, // دورتر از این، چند ثانیه بعد گم می‌کنند
        time: 55, // بعد از این‌قدر ثانیه خسته می‌شوند
        hits: 4, // یا بعد از این‌قدر ضربه
        say: [['nasrin', 'یکی دنبالته! آدم‌های شاپورن. نذار بهت بزنن.']],
      },
    },
  ],
  end: [
    ['nasrin', 'دفتر هنوز تو صندوقه! با این دو تا دفتر کار شاپور تمومه.'],
    ['rad', 'مدرک خوبه، ولی باید سر قرار بگیریمش. شاپور شب‌ها کورس می‌ذاره. می‌تونی واردش بشی؟'],
  ],
};
