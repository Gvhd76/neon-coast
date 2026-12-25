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
        ...fare('davoud', [-330, 150, 'lalehzar'], [-484, 310, 'rahahan'], 'داداش بدو، قطارم می‌ره!', 'رسیدیم؟ دمت گرم!', { haste: 0.95 }),
        ...fare('sharifi', [-620, -120, 'sadeghieh'], [-314, -90, 'hospital'], 'شوهرم بیمارستانه. لطفا زود برسونم.', 'خدا عوضت بده.', { haste: 0.92 }),
        ...fare('hotelier', [-300, 332, 'shush'], [-330, 150, 'lalehzar'], 'مهمون‌هام دم هتل منتظرن. عجله دارم.', 'به موقع رسیدیم. ممنونم.', { haste: 0.9 }),
      ],
    },
    {
      title: { fa: 'مسافرهای حساس', en: 'Handle with care' },
      note: { fa: 'چهار مسافر؛ با هر تکان انعام بیشتر کم می‌شود', en: 'Four passengers who feel every bump' },
      brief: [['rahim', 'این‌ها با یه ترمز تند حالشون بد می‌شه. مثل پر برون.']],
      pace: { speed: 8.8, base: 26 },
      stages: [
        ...fare('mahin', [-395, 475, 'naziabad'], [-314, -90, 'hospital'], 'مادر، من سرگیجه دارم. یواش برو.', 'الهی خیر ببینی. اصلا تکون نخوردم.', { tender: 1.5 }),
        ...fare('sabouri', [-330, 150, 'police'], [-562, 94, 'square'], 'کمرم رو تازه عمل کردم، بابا جان. آروم.', 'نه ترمزی، نه تکونی. آفرین بابا.', { tender: 1.7 }),
        ...fare('karimi', [-700, -160, 'sadeghieh'], [-389, -385, 'evin'], 'یه کیک رو پامه. تولد دخترمه!', 'کیک سالمه! دستت درد نکنه.', { tender: 1.8 }),
        ...fare('nima', [-307, -432, 'tajrish'], [-520, 168, 'gas'], 'دیشب تا صبح بازی کردم؛ حالم خوش نیست.', 'زنده موندم! دمت گرم.', { tender: 2 }),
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
        ...fare('kaveh', [-300, 332, 'shush'], [75, -132, 'narmak'], 'تا این وقت شب سر کار بودم. می‌رم نارمک.', 'شبت بخیر. دستت درد نکنه.', { haste: 0.95, tender: 1.2 }),
        ...fare('sharifi', [64, -200, 'narmak'], [-134, -315, 'pasdaran'], 'تنها این موقع شب می‌ترسم. ممنون که وایستادی.', 'رسیدم خونه. خدا رو شکر.', { haste: 0.95, tender: 1.3 }),
        ...fare('haddad', [-180, -132, 'seyedkhandan'], [-562, 94, 'square'], 'دیروقته. زن و بچه منتظرن.', 'پیر شی. شب بخیر.', { haste: 0.9, tender: 1.2 }),
        ...fare('davoud', [262, -200, 'tehranpars'], [811, -106, 'lookout'], 'بام جنگل. اگه صدایی شنیدی، نگه ندار!', 'تنها برنگرد پایین. خودت مواظب باش.', { haste: 0.95, tender: 1.3, ride: [[24, 'davoud', 'دیدی؟ یه چیزی لای درخت‌ها بود!']] }),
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
        ...fare('hotelier', [-330, 150, 'lalehzar'], [-307, -432, 'tajrish'], 'شمیران. فقط چند دقیقه وقت دارم!', 'رکورد زدی!', { haste: 0.9, tender: 1.4 }),
        ...fare('kaveh', [-134, -315, 'pasdaran'], [552, -152, 'camp'], 'کوره‌ی زغال. بابام اون‌جا تنهاست.', 'بابا! اومدم. ممنون داداش.', { tender: 1.3 }),
        ...fare('ghorban', [620, -282, 'spring'], [25, 84, 'niroohavayi'], 'خدا رسوندت. از سر شب یه چیزی دور آلاچیق می‌چرخه.', 'دیگه پامو تو اون جنگل نمی‌ذارم.', { tender: 1.4 }),
        ...fare('nima', [-184, 330, 'khorasan'], [-395, 475, 'naziabad'], 'آخرین اتوبوس رفت. ته نازی‌آباد، فقط زود!', 'تو باید مسابقه بدی!', { haste: 0.85, tender: 1.4 }),
        ...fare('karimi', [-103, 416, 'khavaran'], [610, 82, 'hut'], 'کلبه‌ی ته جنگل. خواهرم اون‌جا تنهاست.', 'صدای در رو شنیدی؟ برو، برو! من خوبم.', { tender: 1.4, ride: [[34, 'karimi', 'چراغ کلبه خاموشه. خدا به خیر کنه.']] }),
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
        order('nima', [-300, 332, 'shush'], 'پیتزا', 'پیتزا', 165, THANKS.nima),
        order('mahin', [-395, 475, 'naziabad'], 'عدسی', 'عدسی', 220, THANKS.mahin),
        order('haddad', [-484, 310, 'rahahan'], 'چلوکباب', 'چلو', 240, THANKS.haddad),
        order('hotelier', [-330, 150, 'lalehzar'], 'سوپ', 'سوپ', 260, THANKS.hotelier),
      ),
    },
    {
      title: { fa: 'سفارش دسته‌جمعی', en: 'A big order' },
      note: { fa: 'پنج سفارش در سراسر شهر؛ ضربه غذا را بیشتر سرد می‌کند', en: 'Five orders all over town; a crash cools them more' },
      brief: [['minoo', 'پنج تا سفارش، پنج گوشه‌ی شهر. اول ببین کدوم زودتر سرد می‌شه.']],
      gauge: { hit: 2.2 },
      stages: orders(
        order('sharifi', [-307, -432, 'tajrish'], 'فسنجان', 'فسنجان', 250, THANKS.sharifi),
        order('karimi', [-134, -315, 'pasdaran'], 'کوفته', 'کوفته', 265, THANKS.karimi),
        order('sabouri', [-180, -132, 'seyedkhandan'], 'حلیم', 'حلیم', 330, THANKS.sabouri),
        order('kaveh', [-620, -120, 'sadeghieh'], 'ساندویچ', 'ساندویچ', 340, THANKS.kaveh),
        order('davoud', [-484, 310, 'rahahan'], 'کباب', 'کباب', 390, THANKS.davoud),
      ),
    },
    {
      title: { fa: 'شام آخر شب', en: 'Late supper' },
      note: { fa: 'شب، پنج سفارش دور، وقت کم', en: 'At night, five orders far apart, little time' },
      brief: [['minoo', 'شب شده و پیک‌ها رفتن خونه. فقط تو موندی.']],
      night: true,
      gauge: { hit: 2.6 },
      stages: orders(
        order('haddad', [-184, 330, 'khorasan'], 'دیزی', 'دیزی', 205, THANKS.haddad),
        order('kaveh', [25, 84, 'niroohavayi'], 'پیتزا', 'پیتزا', 275, THANKS.kaveh),
        order('davoud', [75, -132, 'narmak'], 'کباب', 'کباب', 285, THANKS.davoud),
        order('nima', [262, -200, 'tehranpars'], 'ساندویچ', 'ساندویچ', 315, THANKS.nima),
        order('sharifi', [-134, -315, 'pasdaran'], 'آش', 'آش', 360, THANKS.sharifi),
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
        order('haddad', [-184, 330, 'khorasan'], 'دیزی', 'دیزی', 205, THANKS.haddad),
        order('karimi', [25, 84, 'niroohavayi'], 'کوفته', 'کوفته', 285, THANKS.karimi),
        order('ghorban', [610, 82, 'hut'], 'آش', 'آش', 360, THANKS.ghorban),
        order('kaveh', [552, -152, 'camp'], 'کباب', 'کباب', 370, 'فکر کردم گرگه! خوب شد تویی.'),
        order('sabouri', [262, -200, 'tehranpars'], 'حلیم', 'حلیم', 445, THANKS.sabouri),
        order('sharifi', [75, -132, 'narmak'], 'قرمه‌سبزی', 'قرمه', 490, THANKS.sharifi),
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
        load('jalal', [-300, 332, 'shush'], 6),
        load('haddad', [-484, 310, 'rahahan'], 6, { ride: [[5, 'morteza', 'از چاله و جدول دور شو. چینی با کسی شوخی نداره.']] }),
        unload('yousef', [-562, 94, 'square'], [[8, 'morteza', 'آخرهاشه. آروم.']]),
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
        load('ghorban', [-395, 475, 'naziabad'], 4),
        load('jalal', [-593, 252, 'jey'], 4),
        load('haddad', [-452, 60, 'enghelab'], 4),
        unload('sharifi', [-262, -488, 'darband'], [[10, 'morteza', 'آخرهاشه. آروم.']]),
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
        load('jalal', [-184, 330, 'khorasan'], 3),
        load('ghorban', [552, -152, 'camp'], 5, { say: [['ghorban', 'طناب رو هم سفت کردم. خدا به همراهت.']] }),
        load('haddad', [610, 82, 'hut'], 4),
        unload('hotelier', [-330, 150, 'lalehzar'], [[10, 'morteza', 'آخرهاشه. آروم.']]),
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
        unload('yousef', [-275, 266, 'bazaar'], [[12, 'morteza', 'آخرهاشه. آروم.']]),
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
