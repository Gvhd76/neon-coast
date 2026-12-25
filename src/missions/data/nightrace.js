// ============================================================================================
//  ماموریت ۷: کورس شبانه
//  فقط شب‌ها. سه رقیب با سه سبک رانندگی، و پلیس که وسط مسابقه می‌رسد.
// ============================================================================================

export default {
  id: 'nightrace',
  rev: 2,
  color: '#e8ecf2',
  after: 'stolen',
  night: true, // فقط شب‌ها؛ در پنجره‌ی شروع می‌شود تا شب صبر کرد
  traffic: 0.6, // ترافیک هنگام مسابقه
  name: { fa: 'کورس شبانه', en: 'Night Race' },
  line: { fa: 'از سه رقیب شاپور جلو بزن، حتی با پلیس پشت سرت', en: 'Beat three rivals, police or no police' },
  about: {
    fa: 'سیامک تمیز می‌راند، کامی به بدنه می‌زند و بهزاد دیوانه‌وار گاز می‌دهد. وسط مسابقه پلیس می‌رسد؛ توقف نکن. اگر خیلی عقب بمانی باخته‌ای.',
    en: 'One drives clean, one drives dirty and one drives mad. The police turn up half-way: do not stop. Fall too far behind and you have lost.',
  },
  start: [-391, 87.6],
  giver: 'siamak',
  brief: [
    ['siamak', 'پس راننده‌ی جدید تویی؟ شاپور می‌خواد ببینه چند مرده حلاجی.'],
    ['siamak', 'از خیابون انقلاب تا میدون آزادی، شمیران و برگشت. قانون نداره؛ هر کی جا بمونه باخته.'],
    ['siamak', 'اوستا رحیم این گردباد رو برات کوک کرده؟ دستش درد نکنه.'],
  ],
  ride: { model: 'vortex', at: [-388, 93], color: '#f2f4f7' },

  tracks: [{ spec: [{ via: [[-380, 99], [-650, 24], [-689, 0], [-711, -150], [-500, -176], [-335, -290], [-200, -493], [-61, -400], [-135, 150], [-132, 350], [-300, 386], [-486, 300], [-502, 150], [-430, 105], [-300, 105], [-200, 100]] }] }],
  finish: 3080,
  // lat: چسبندگی در پیچ، brake: قدرت ترمز، side: چند متر سمت چپ خط، ram: به بدنه می‌زند، wild: گاهی خطا می‌کند
  rivals: [
    { who: 'siamak', model: 'sable', color: '#3fa7ff', lat: 7, brake: 6, top: 23.5, side: 0 },
    { who: 'kami', model: 'brawler', color: '#e2483d', lat: 6.2, brake: 7, top: 23, side: 1.2, ram: true },
    { who: 'behzad', model: 'vortex', color: '#ffb52e', lat: 7.6, brake: 9, top: 26, side: -0.8, wild: true, caught: true },
  ],

  gauge: { id: 'race' },
  lose: { after: 25 }, // چند ثانیه بعد از رسیدن نفر اول، مسابقه تمام است

  pay: { base: 1100, bonus: 1500 },
  stars: [0.6, 0.9],
  starText: { fa: 'رتبه', en: 'Place' },
  starNeed: [{ fa: 'دوم', en: '2nd' }, { fa: 'اول', en: '1st' }], // به جای درصد

  stages: [
    { do: 'board', goal: { fa: 'سوار گردباد شو و سر خط بمان', en: 'Get in the car on the starting line' } },
    {
      do: 'race', save: true, from: 0, to: 1500,
      goal: { fa: 'از دروازه‌ها رد شو و جلو بزن', en: 'Through the gates, past the others' },
      ride: [[14, 'kami', 'برو کنار، بچه‌سوسول!'], [45, 'siamak', 'بد نیستی. ولی پیچ‌ها رو باید نرم‌تر بگیری.']],
    },
    {
      do: 'race', save: true, from: 1500, to: 3080,
      goal: { fa: 'تا خط پایان جلو بزن', en: 'On to the finish' },
      police: 2, // ستاره‌های تعقیب وقتی پلیس می‌رسد
      raid: [['behzad', 'پلیس! پلیس! هیچ‌کی وای‌نسته!']],
    },
  ],
  end: [
    ['siamak', 'دمت گرم. شاپور ازت خوشش اومده؛ می‌گه یکی مثل تو کم داشت.'],
    ['rad', 'عالی شد. حالا راه داری به آدم‌هاش. گوش‌به‌زنگ باش، خبرت می‌کنم.'],
  ],
};
