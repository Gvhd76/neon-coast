// ============================================================================================
//  مرحله‌های شغل‌های آزاد: هر شغل پنج مرحله دارد، هر مرحله سخت‌تر و پردرآمدتر از قبلی.
//  مرحله‌ی یک همان ماموریت اصلی است (taxi.js، courier.js، vanet.js)؛ این‌جا مرحله‌های ۲ تا ۵ آمده.
//  دستمزد هر مرحله: ضریب‌های JOBS.pay در src/config/tuning.js
//
//  The levels of the free jobs. Level 1 is the mission as it is in its own file; here are the others.
//  `atLevel(data, n)` makes the data of level n, which StoryMission.js plays like any other.
// ============================================================================================
import { JOBS } from '../../config/tuning.js';
import { PEOPLE } from '../../config/names.js';
import taxi from './taxi.js';
import courier from './courier.js';
import vanet from './vanet.js';

/**
 * One fare: who, from where [x, z, place], to where, what they say on getting in and on getting out.
 * haste: share of the usual time they give you; tender: how much more the tip suffers from bad driving.
 */
export const fare = (who, [x0, z0, from], [x1, z1, to], hello, bye, { haste, tender, ride } = {}) => [
  { do: 'pickup', save: true, at: [x0, z0], who, place: from, goal: { fa: `${PEOPLE[who]} را از {place} سوار کن`, en: 'Pick up the passenger at {place}' }, say: [[who, hello]] },
  { do: 'drop', at: [x1, z1], who, place: to, goal: { fa: `${PEOPLE[who]} را به {place} برسان`, en: 'Take the passenger to {place}' }, haste, tender, ride, say: [[who, bye]] },
];

export const TYING = { fa: 'صبر کن، دارند بار می‌زنند', en: 'Hold still, they are loading' };
const NUM = { 3: 'سه', 4: 'چهار', 5: 'پنج', 6: 'شش', 7: 'هفت', 8: 'هشت' };
/** Crates to collect. */
export const load = (who, [x, z, place], count, { say, ride } = {}) => ({ do: 'load', save: true, at: [x, z], count, who, place, busy: TYING, ride, say, goal: { fa: `${NUM[count]} جعبه از {place} بردار`, en: `Collect ${count} crates at {place}` } });
export const unload = (who, [x, z, place], ride) => ({ do: 'unload', save: true, at: [x, z], who, place, ride, goal: { fa: 'بار را سالم به {place} برسان', en: 'Take the load to {place}' }, busy: { fa: 'صبر کن، بار را خالی می‌کنند', en: 'Hold still, they are unloading' } });

/** An order. keep: seconds until it is cold. */
const order = (who, [x, z, place], dish, short, keep, say) => ({ at: [x, z], place, dish, short, keep, who, say });
const orders = (...stops) => [
  { do: 'visit', save: true, goal: courier.stages[1].goal, stops },
  { ...courier.stages[2], ride: undefined },
];

const OLD = Object.fromEntries(courier.stages[1].stops.map((s) => [s.who, s.say]));
export const THANKS = {
  ...OLD,
  karimi: 'دستت درد نکنه. درست سر وقت.',
  nima: 'پیتزا! جونم رو نجات دادی.',
  haddad: 'کارگرها از ظهر هیچی نخوردن. خدا خیرت بده.',
  kaveh: 'بوش از دو تا خیابون اون‌ورتر می‌اومد!',
  sabouri: 'پیر شی بابا جان. هنوز داغه.',
  ghorban: 'تا این‌جا اومدی؟ شجاعی! زود برگرد، شب شده.',
};

export const LEVELS = {
  taxi: [
    { title: { fa: 'روز اول', en: 'First day' }, note: { fa: 'سه مسافر آرام، وقت کافی', en: 'Three calm passengers, plenty of time' } },
    {
      title: { fa: 'مسافرهای عجول', en: 'In a hurry' },
      note: { fa: 'همه عجله دارند؛ وقت کم است', en: 'Everybody is in a hurry; the clock is short' },
      brief: [['rahim', 'امروز همه عجله دارن. تند برو، ولی نرم.']],
      pace: { speed: 9, base: 22 },
      stages: [
        ...fare('davoud', [-107, 52, 'hotels'], [202, -116, 'yards'], 'داداش بدو، قطارم می‌ره!', 'رسیدیم؟ دمت گرم!', { haste: 0.95 }),
        ...fare('sharifi', [236, -154, 'square'], [98, 136, 'hospital'], 'شوهرم بیمارستانه. لطفا زود برسونم.', 'خدا عوضت بده.', { haste: 0.92 }),
        ...fare('hotelier', [68, 166, 'dockside'], [-72, -154, 'hotels'], 'مهمون‌هام دم هتل منتظرن. عجله دارم.', 'به موقع رسیدیم. ممنونم.', { haste: 0.9 }),
      ],
    },
    {
      title: { fa: 'مسافرهای حساس', en: 'Handle with care' },
      note: { fa: 'چهار مسافر؛ با هر تکان انعام بیشتر کم می‌شود', en: 'Four passengers who feel every bump' },
      brief: [['rahim', 'این‌ها با یه ترمز تند حالشون بد می‌شه. مثل پر برون.']],
      pace: { speed: 8.8, base: 26 },
      stages: [
        ...fare('mahin', [43, 278, 'south'], [98, 108, 'hospital'], 'مادر، من سرگیجه دارم. یواش برو.', 'الهی خیر ببینی. اصلا تکون نخوردم.', { tender: 1.5 }),
        ...fare('sabouri', [154, -116, 'police'], [361, 80, 'square'], 'کمرم رو تازه عمل کردم، بابا جان. آروم.', 'نه ترمزی، نه تکونی. آفرین بابا.', { tender: 1.7 }),
        ...fare('karimi', [418, 136, 'tehran'], [124, -202, 'industry'], 'یه کیک رو پامه. تولد دخترمه!', 'کیک سالمه! دستت درد نکنه.', { tender: 1.8 }),
        ...fare('nima', [98, -312, 'north'], [-107, -60, 'gas'], 'دیشب تا صبح بازی کردم؛ حالم خوش نیست.', 'زنده موندم! دمت گرم.', { tender: 2 }),
      ],
    },
    {
      title: { fa: 'شیفت شب', en: 'Night shift' },
      note: { fa: 'شب، چهار مسافر، آخری تا بام جنگل', en: 'At night, four passengers, the last one up in the forest' },
      brief: [['rahim', 'شب‌ها کرایه بالاست. یکی‌شون هم می‌ره بام جنگل. شیشه‌ها رو بده بالا.']],
      pace: { speed: 9.6, base: 24 },
      night: true,
      wild: true,
      stages: [
        ...fare('kaveh', [180, 166, 'dockside'], [494, 248, 'tehran'], 'تا این وقت شب سر کار بودم. خیابون البرز.', 'شبت بخیر. دستت درد نکنه.', { haste: 0.95, tender: 1.2 }),
        ...fare('sharifi', [436, 98, 'tehran'], [-16, -266, 'north'], 'تنها این موقع شب می‌ترسم. ممنون که وایستادی.', 'رسیدم خونه. خدا رو شکر.', { haste: 0.95, tender: 1.3 }),
        ...fare('haddad', [180, -202, 'industry'], [361, 80, 'square'], 'دیروقته. زن و بچه منتظرن.', 'پیر شی. شب بخیر.', { haste: 0.9, tender: 1.2 }),
        ...fare('davoud', [460, -278, 'tehran'], [811, -106, 'lookout'], 'بام جنگل. اگه صدایی شنیدی، نگه ندار!', 'تنها برنگرد پایین. خودت مواظب باش.', { haste: 0.95, tender: 1.3, ride: [[24, 'davoud', 'دیدی؟ یه چیزی لای درخت‌ها بود!']] }),
      ],
    },
    {
      title: { fa: 'راننده‌ی طلایی', en: 'The golden driver' },
      note: { fa: 'شب، پنج مسافر عجول، سه راه خاکی توی جنگل', en: 'At night, five hurried passengers, three dirt tracks in the forest' },
      brief: [['rahim', 'این دیگه کار هر کسی نیست. پنج تا مسافر، همه عجول. سه تا راه هم توی جنگل.']],
      pace: { speed: 10.2, base: 22 },
      night: true,
      wild: true,
      stages: [
        ...fare('hotelier', [-107, -144, 'hotels'], [148, -342, 'north'], 'شمیران. فقط چند دقیقه وقت دارم!', 'رکورد زدی!', { haste: 0.9, tender: 1.4 }),
        ...fare('kaveh', [98, -312, 'north'], [552, -152, 'camp'], 'کوره‌ی زغال. بابام اون‌جا تنهاست.', 'بابا! اومدم. ممنون داداش.', { tender: 1.3 }),
        ...fare('ghorban', [620, -282, 'spring'], [202, -4, 'yards'], 'خدا رسوندت. از سر شب یه چیزی دور آلاچیق می‌چرخه.', 'دیگه پامو تو اون جنگل نمی‌ذارم.', { tender: 1.4 }),
        ...fare('nima', [154, 220, 'south'], [-30, 304, 'south'], 'آخرین اتوبوس رفت. ته نازی‌آباد، فقط زود!', 'تو باید مسابقه بدی!', { haste: 0.85, tender: 1.4 }),
        ...fare('karimi', [98, 248, 'south'], [610, 82, 'hut'], 'کلبه‌ی ته جنگل. خواهرم اون‌جا تنهاست.', 'صدای در رو شنیدی؟ برو، برو! من خوبم.', { tender: 1.4, ride: [[34, 'karimi', 'چراغ کلبه خاموشه. خدا به خیر کنه.']] }),
      ],
    },
  ],

  courier: [
    { title: { fa: 'روز اول', en: 'First day' }, note: { fa: 'چهار سفارش', en: 'Four orders' } },
    {
      title: { fa: 'وقت ناهار', en: 'Lunch time' },
      note: { fa: 'چهار سفارش که زودتر سرد می‌شوند', en: 'Four orders that cool faster' },
      brief: [['minoo', 'ظهره و همه گرسنه‌ان. این‌ها زودتر سرد می‌شن!']],
      stages: orders(
        order('nima', [-107, 172, 'dockside'], 'پیتزا', 'پیتزا', 150, THANKS.nima),
        order('mahin', [98, 248, 'south'], 'عدسی', 'عدسی', 185, THANKS.mahin),
        order('haddad', [202, 116, 'yards'], 'چلوکباب', 'چلو', 210, THANKS.haddad),
        order('hotelier', [-72, -154, 'hotels'], 'سوپ', 'سوپ', 300, THANKS.hotelier),
      ),
    },
    {
      title: { fa: 'سفارش دسته‌جمعی', en: 'A big order' },
      note: { fa: 'پنج سفارش در سراسر شهر؛ ضربه غذا را بیشتر سرد می‌کند', en: 'Five orders all over town; a crash cools them more' },
      brief: [['minoo', 'پنج تا سفارش، پنج گوشه‌ی شهر. اول ببین کدوم زودتر سرد می‌شه.']],
      gauge: { hit: 2.2 },
      stages: orders(
        order('sharifi', [-85, -342, 'north'], 'فسنجان', 'فسنجان', 215, THANKS.sharifi),
        order('karimi', [124, -202, 'industry'], 'کوفته', 'کوفته', 235, THANKS.karimi),
        order('sabouri', [236, -154, 'square'], 'حلیم', 'حلیم', 250, THANKS.sabouri),
        order('kaveh', [361, 80, 'square'], 'ساندویچ', 'ساندویچ', 270, THANKS.kaveh),
        order('davoud', [68, 166, 'dockside'], 'کباب', 'کباب', 310, THANKS.davoud),
      ),
    },
    {
      title: { fa: 'شام آخر شب', en: 'Late supper' },
      note: { fa: 'شب، پنج سفارش دور، وقت کم', en: 'At night, five orders far apart, little time' },
      brief: [['minoo', 'شب شده و پیک‌ها رفتن خونه. فقط تو موندی.']],
      night: true,
      gauge: { hit: 2.6 },
      stages: orders(
        order('haddad', [180, -24, 'yards'], 'دیزی', 'دیزی', 135, THANKS.haddad),
        order('kaveh', [344, 304, 'tehran'], 'پیتزا', 'پیتزا', 185, THANKS.kaveh),
        order('davoud', [494, 248, 'tehran'], 'کباب', 'کباب', 200, THANKS.davoud),
        order('nima', [506, -116, 'square'], 'ساندویچ', 'ساندویچ', 235, THANKS.nima),
        order('sharifi', [98, -312, 'north'], 'آش', 'آش', 300, THANKS.sharifi),
      ),
    },
    {
      title: { fa: 'پیک افسانه‌ای', en: 'The legend' },
      note: { fa: 'شب، شش سفارش، دو تا توی راه‌های خاکی جنگل', en: 'At night, six orders, two of them on the dirt tracks of the forest' },
      brief: [['minoo', 'شش تا سفارش! دو تاش ته جنگله. اگه چیزی دیدی، فقط گاز بده.']],
      night: true,
      wild: true,
      gauge: { hit: 3 },
      stages: orders(
        order('haddad', [202, -4, 'yards'], 'دیزی', 'دیزی', 130, THANKS.haddad),
        order('karimi', [361, 80, 'square'], 'کوفته', 'کوفته', 160, THANKS.karimi),
        order('ghorban', [610, 82, 'hut'], 'آش', 'آش', 225, THANKS.ghorban),
        order('kaveh', [552, -152, 'camp'], 'کباب', 'کباب', 250, 'فکر کردم گرگه! خوب شد تویی.'),
        order('sabouri', [460, -278, 'tehran'], 'حلیم', 'حلیم', 295, THANKS.sabouri),
        order('sharifi', [148, -342, 'north'], 'قرمه‌سبزی', 'قرمه', 345, THANKS.sharifi),
      ),
    },
  ],

  vanet: [
    { title: { fa: 'روز اول', en: 'First day' }, note: { fa: 'دوازده جعبه؛ تا شش تا می‌تواند بشکند', en: 'Twelve crates, six may break' } },
    {
      title: { fa: 'چینی عروس', en: 'Bridal china' },
      note: { fa: 'تا پنج جعبه می‌تواند بشکند؛ وقت کمتر', en: 'Five may break, less time' },
      brief: [['morteza', 'این‌ها جهیزیه‌ی مردمه. یه لب‌پر هم نباید داشته باشه.']],
      lose: { broken: 6, late: true },
      pace: { speed: 7.2, base: 30 },
      gauge: { softHit: 1.9, per: 3.1 },
      stages: [
        load('jalal', [98, -312, 'north'], 6),
        load('haddad', [154, 220, 'south'], 6, { ride: [[5, 'morteza', 'از چاله و جدول دور شو. چینی با کسی شوخی نداره.']] }),
        unload('yousef', [344, 304, 'tehran'], [[8, 'morteza', 'آخرهاشه. آروم.']]),
      ],
    },
    {
      title: { fa: 'آینه و شمعدان', en: 'Mirrors' },
      note: { fa: 'سه انبار، تا شمال شهر؛ فقط چهار جعبه می‌تواند بشکند', en: 'Three stores and up to the north, only four may break' },
      brief: [['morteza', 'آینه و شمعدونه. نگاه تند هم بهش بکنی می‌شکنه!']],
      lose: { broken: 5, late: true },
      pace: { speed: 7.6, base: 28 },
      gauge: { softHit: 1.8, per: 2.7 },
      stages: [
        load('ghorban', [98, 248, 'south'], 4),
        load('jalal', [361, 80, 'square'], 4),
        load('haddad', [202, -116, 'yards'], 4),
        unload('sharifi', [-85, -342, 'north'], [[10, 'morteza', 'آخرهاشه. آروم.']]),
      ],
    },
    {
      title: { fa: 'بار کوره', en: 'From the kiln' },
      note: { fa: 'راه خاکی جنگل، بار شکستنی؛ فقط سه جعبه می‌تواند بشکند', en: 'Dirt tracks and a fragile load, only three may break' },
      brief: [['morteza', 'یه کوره‌ی قدیمی ته جنگله. راهش خاکیه، یواش برو.']],
      lose: { broken: 4, late: true },
      pace: { speed: 8, base: 30 },
      gauge: { softHit: 1.7, per: 2.4 },
      stages: [
        load('jalal', [236, -154, 'square'], 3),
        load('ghorban', [552, -152, 'camp'], 5, { say: [['ghorban', 'طناب رو هم سفت کردم. خدا به همراهت.']] }),
        load('haddad', [610, 82, 'hut'], 4),
        unload('hotelier', [-72, 26, 'hotels'], [[10, 'morteza', 'آخرهاشه. آروم.']]),
      ],
    },
    {
      title: { fa: 'بار نیمه‌شب', en: 'The midnight load' },
      note: { fa: 'شب، سه جای جنگل، فقط دو جعبه می‌تواند بشکند', en: 'At night, three places in the forest, only two may break' },
      brief: [['morteza', 'هیچ راننده‌ای شب نمی‌ره تو اون جنگل. واسه همین پولش خوبه.']],
      lose: { broken: 3, late: true },
      pace: { speed: 8.6, base: 28 },
      gauge: { softHit: 1.6, per: 2.2 },
      night: true,
      wild: true,
      stages: [
        load('jalal', [660, 304, 'plane'], 4),
        load('ghorban', [610, 82, 'hut'], 4, { say: [['ghorban', 'صدای زوزه رو شنیدی؟ زود راه بیفت.']] }),
        load('haddad', [620, -282, 'spring'], 4),
        unload('yousef', [-16, -154, 'downtown'], [[12, 'morteza', 'آخرهاشه. آروم.']]),
      ],
    },
  ],
};

const END = {
  taxi: ['rahim', ['مرحله‌ی بعد سخت‌تره، ولی پولش هم بهتره.', 'دیگه تو این شهر راننده‌ای مثل تو نیست!']],
  courier: ['minoo', ['همه راضی بودن! دفعه‌ی بعد سخت‌تره، پولش هم بیشتر.', 'تو بهترین پیک این شهری. دستت طلا!']],
  vanet: ['morteza', ['سالم رسید! بار بعدی از این هم حساس‌تره.', 'سی ساله راننده‌ام؛ مثل تو ندیدم.']],
};

const DONE = new Map();

/** The data of a job at level n (1: as it is in its own file). */
export function atLevel(data, n = 1) {
  const L = LEVELS[data.id]?.[n - 1];
  if (!L || n === 1) return data;
  const key = `${data.id}${n}`;
  if (DONE.has(key)) return DONE.get(key);
  const k = JOBS.pay[n - 1];
  const [who, says] = END[data.id];
  const out = {
    ...data,
    ...L,
    level: n,
    rev: data.rev * 100 + n,
    gauge: { ...data.gauge, ...L.gauge },
    pay: { base: Math.round((data.pay.base * k) / 50) * 50, bonus: Math.round((data.pay.bonus * k) / 50) * 50 },
    stages: [data.stages[0], ...L.stages],
    end: [[who, says[n === LEVELS[data.id].length ? 1 : 0]]],
  };
  DONE.set(key, out);
  return out;
}

/** All of it, level by level (for the tests and the recording of the voices). */
export const allLevels = () => [taxi, courier, vanet].flatMap((d) => LEVELS[d.id].map((_, i) => atLevel(d, i + 1)));
