// ============================================================================================
//  ماموریت ۱۱: شکایت محل
//  شاپور آزاد شده چون کسی شاکی نیست. از اهالی امضا بگیر، آدم‌هایش را از دورشان دور کن و برگه‌ها را
//  به بازپرس برسان.
// ============================================================================================

export default {
  id: 'petition',
  rev: 2,
  color: '#4fb6a8',
  after: 'azadi',
  selfDefence: true,
  armour: 0.6,
  name: { fa: 'شکایت محل', en: 'The Complaint' },
  line: { fa: 'از همه‌ی محل علیه شاپور امضا جمع کن', en: 'Collect complaints against Shapour from the whole neighbourhood' },
  about: {
    fa: 'شاکی‌ها با نشان روی نقشه‌اند؛ به هر ترتیبی که خواستی برو. هر دقیقه که بگذرد جرئتشان کمتر می‌شود و هر امضا دلگرمشان می‌کند. اگر آدم‌های شاپور آن‌جا بودند، اول آن‌ها را دور کن.',
    en: 'The people who can sign are marked; go to them in any order. Their courage fades with every minute and grows with every signature. If his men are there, drive them off first.',
  },
  start: [-324, 133],
  giver: 'rad',
  brief: [
    ['rad', 'شاپور رو آزاد کردن. قاضی گفت مدرک هست، ولی شاکی نیست.'],
    ['nasrin', 'همه ازش می‌ترسن. هیچ‌کس پای برگه رو امضا نکرده.'],
    ['rad', 'ولی حرف تو رو قبول دارن، راننده. برو در خونه‌ها و مغازه‌هاشون.'],
    ['rad', 'زود باش! آدم‌هاش هم راه افتادن که بترسونن‌شون.'],
  ],
  ride: { model: 'arya', at: [-328, 133], color: '#e8e6df' },
  lend: { weapon: 'bat' },

  gauge: {
    id: 'nerve',
    // جرئت اهالی: از ۱۰۰؛ به صفر برسد دیگر کسی امضا نمی‌کند
    fade: 0.42, // کم شدن در هر ثانیه
    sign: 12, // هر امضا
    freed: 8, // هر بار که کسی را از دست آدم‌های شاپور درمی‌آوری
    // بدنه‌ی ماشین (راه بازپرس): هر ضربه‌ی تندتر از softHit
    softHit: 2.2, hit: 3,
  },
  lose: { empty: false },

  pay: { base: 1800, bonus: 2000 },
  stars: [0.55, 0.8],
  starText: { fa: 'دلگرمی اهالی', en: 'Their courage' },

  stages: [
    { do: 'board', goal: { fa: 'سوار آریانا شو', en: 'Get in the car' } },
    {
      do: 'sign', save: true,
      goal: { fa: 'از {who} در {place} امضا بگیر', en: 'Get a signature in {place}' },
      ride: [[5, 'nasrin', 'از هر کدوم خواستی شروع کن. فقط نذار دلشون خالی بشه.']],
      stops: [
        { who: 'sabouri', at: [-275, 266], place: 'bazaar', say: [['sabouri', 'سه ساله هر ماه می‌آن در حجره‌م. بده امضا کنم پسرم، بسه دیگه.']] },
        { who: 'karimi', at: [-396, 60], place: 'valiasr', say: [['karimi', 'شیشه‌ی ماشینم رو جلوی بچه‌م شکستن. اسمم رو درشت بنویس.']] },
        { who: 'minoo', at: [-316, 91], shop: 'mart', say: [['minoo', 'نصف دخل هر شبم مال شاپور بود. کجا رو امضا کنم؟']] },
        {
          who: 'morteza', at: [-199, 184], shop: 'super2',
          thugs: [{ who: 'kami', weapon: 'bat', hp: 130 }, { hp: 80 }],
          come: [['kami', 'پیرمرد، دستت به اون برگه بخوره، مغازه‌ت رو آتیش می‌زنم!']],
          say: [['morteza', 'دیدی با مغازه‌م چی کار کردن. من نفر اول دادگاهم.']],
        },
        { who: 'haddad', at: [-484, 310], place: 'rahahan', say: [['haddad', 'انبارم رو خالی کردن و گفتن صداش رو درنیار. حالا صداش رو درمی‌آرم!']] },
        {
          who: 'mahin', at: [-395, 475], place: 'naziabad',
          thugs: [{ weapon: 'bat', hp: 80 }, { hp: 80 }],
          come: [['mahin', 'برین از جلوی خونه‌م! دیگه ازتون نمی‌ترسم!']],
          say: [['mahin', 'پسرم از ترس این‌ها رفت یه شهر دیگه. امضا می‌کنم که برگرده.']],
        },
      ],
      say: [['nasrin', 'همه امضا کردن؟ همه‌شون؟ باورم نمی‌شه…']],
    },
    { do: 'board', goal: { fa: 'با برگه‌ها به ماشینت برگرد', en: 'Back to your car with the papers' } },
    {
      do: 'carry', save: true, at: [-562, 94], place: 'square', ruined: 'failWrecked',
      goal: { fa: 'شکایت‌نامه را به بازپرس در {place} برسان', en: 'Take the complaint to the magistrate at {place}' },
      ride: [[2, 'rad', 'کلانتری نه، هنوز آدم‌هاش اون‌جان. ببرش پیش بازپرس، میدون آزادی.']],
      hunters: {
        after: 5,
        cars: [{ model: 'sable', color: '#1b1c20', top: 21 }, { model: 'kohan', color: '#3b3f45', top: 20 }],
        lose: 120, time: 50, hits: 3,
        say: [['shapour', 'اون برگه‌ها نباید برسه دست بازپرس. جلوش رو بگیرین!']],
      },
    },
    {
      do: 'crowd', save: true, at: [-562, 94], who: 'kiani', place: 'square',
      people: ['kiani', 'morteza', 'mahin', 'rad', 'minoo', 'sabouri', 'nasrin', 'haddad', 'karimi'],
      goal: { fa: 'برگه‌ها را به بازپرس بده؛ همه‌ی محل آمده‌اند', en: 'Hand the papers over; the whole neighbourhood has come' },
      words: [
        ['morteza', 'ما همه از شاپور شاکی‌ایم.'],
        ['mahin', 'همه‌ی محل اومدن، خانم بازپرس. دیگه نمی‌ترسیم.'],
        ['kiani', 'با این همه شاکی، دیگه هیچ‌کس نمی‌تونه آزادش کنه.'],
        ['kiani', 'حکم جلبش همین الان صادر شد.'],
      ],
    },
  ],
  end: [['rad', 'حکم دستمه. فقط باید بگیریمش. بیا جلوی کلانتری، راننده.']],
};
