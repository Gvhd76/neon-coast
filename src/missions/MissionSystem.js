import { MISSION_STARTS } from '../world/CityLayout.js';
import { ICONS } from '../ui/icons.js';
import { symbolSVG } from '../ui/Symbols.js';
import { t, addStrings, num } from '../core/i18n.js';
import { formatMoney, formatTime } from '../core/math.js';
import { Checkpoint, StartMarker } from './Markers.js';
import { RaceMission } from './RaceMission.js';
import { DeliveryMission } from './DeliveryMission.js';
import { TimedMission, TIMED_MEDALS } from './TimedMission.js';
import { HeatMission } from './HeatMission.js';
import { GigMission } from './GigMission.js';
import { StoryMission, isNight, snapshotAt, validSnapshot, words } from './StoryMission.js';
import { STORY_MISSIONS } from './data/index.js';
import { LEVELS, atLevel } from './data/levels.js';
import { REMARKS } from './data/remarks.js';
import { Lines } from '../ai/Mind.js';
import { STEPS } from './steps.js';
import { Actor } from './Actor.js';
import { standSpot } from './stops.js';
import { JOBS, MISSIONS_OPEN, POLICE, REWARDS, STORY, VEST, VOICE } from '../config/tuning.js';
import { BEAST_NAMES, PEOPLE, PLACES, STREETS } from '../config/names.js';

addStrings('en', {
  m_race: 'Neon Sprint',
  m_race_d: 'Street race around the city against three local drivers. Hit every checkpoint and finish in the top three.',
  m_race_s: 'Beat three local drivers around the city',
  m_race_r: '1st {a} · 2nd {b} · 3rd {c}',
  m_delivery: 'Coastal Courier',
  m_delivery_d: 'Take the parcel van and deliver the packages across town before time runs out. Every bump damages the cargo and cuts your pay.',
  m_delivery_s: 'Parcels, one van, not much time',
  m_delivery_r: 'Up to {a} + time bonus',
  m_timed: 'Sunset Rush',
  m_timed_d: 'Checkpoint sprint down the coast road and over the canal bridges. Each gate adds a few seconds — keep the clock alive.',
  m_timed_s: 'A sprint against the clock along the sea',
  m_timed_r: 'Gold {a} · Silver {b} · Bronze {c}',
  m_heat: 'Hot Pursuit',
  m_heat_d: 'Start with wanted stars outside the police station. Grab the car and lose the cops before time runs out.',
  m_heat_s: 'Shake off the police in time',
  m_heat_r: '{a} + escape bonus',
  missionStart: 'Start mission',
  missionsTitle: 'Missions',
  bestRecord: 'Best',
  completedTimes: 'Completed',
  notPlayed: 'Not played yet',
  gpsTo: 'GPS',
  go: 'GO!',
  objRace: 'Race! Drive through the checkpoints',
  objBackInCar: 'Get back in your car',
  objBackInVan: 'Get back in the van',
  objGetInVan: 'Get in the parcel van',
  objDeliver: 'Deliver the package to {place}',
  objStopToDeliver: 'Stop in the marker to deliver',
  objTimed: 'Reach the next checkpoint before the clock runs out',
  objHeat: 'Lose the cops! Break line of sight and hide (or respray at the garage)',
  heatChased: 'They have eyes on you',
  heatSearching: 'Searching… stay hidden',
  position: 'POS',
  checkpoint: 'CP',
  package: 'Package',
  packageHit: 'Package damaged',
  drop: 'Drop',
  delivered: 'Delivered',
  place1: '1st place',
  place2: '2nd place',
  place3: '3rd place',
  gold: 'Gold',
  silver: 'Silver',
  bronze: 'Bronze',
  failWrecked: 'Your vehicle was destroyed',
  failLeftCar: 'You abandoned the vehicle',
  failTime: 'Out of time',
  failRaceLost: 'You finished last',
  failPackage: 'The package was destroyed',
  failWasted: 'You were wasted',
  failBusted: 'You were busted',
  missionAbort: 'Abandon mission',
  newRecord: 'New record!',
  upTo: 'Up to {a}',
  objStopHere: 'Stop inside the marker',
  objGettingIn: 'Wait for the passenger',
  objHandOver: 'Handing over…',
  objBackTo: 'Go back to {ride}',
  fareTip: 'Tip',
  heat: 'heat',
  cargo: 'Load',
  crateBroken: 'One crate broke',
  cratesBroken: '{n} crates broke',
  lidOpen: 'The box flew open, the food is cooling',
  nextOrder: 'Next order',
  failTip: 'The passenger had enough and got out',
  failPassenger: 'Your passenger was hurt',
  failCold: 'The food went cold',
  failCargo: 'Too much of the load is broken',
  failTest: 'Lost from the test menu',
  cpSaved: 'Checkpoint',
  starsAt: '{s} from {n}%',
  best: 'Best',
  onward: 'Go on from the checkpoint',
  fromStart: 'From the start',
  tryAgain: 'Try again',
  leaveIt: 'Leave it',
  testMenu: 'Test menu',
  testStars: '6 stars, rifle and vest',
  testNote: 'Start any mission, at any stage.',
  testStage: 'Part {n}',
  testWin: 'Win now',
  testLose: 'Lose now',
  testUnlock: 'Unlock all missions',
  onlyNight: 'Only at night.',
  waitNight: 'Wait until night',
  convoyBar: 'Convoy',
  pestComes: 'Somebody is pushing in!',
  pestGone: 'Gone! The convoy is together again',
  objPestComing: 'Stop the intruder (red mark) from getting in',
  objPestIn: 'Push the intruder out: stay beside it, honk or nudge',
  objConvoyFar: 'Go back to the convoy',
  failConvoy: 'The convoy was torn apart',
  failConvoyCar: 'A car of the convoy was wrecked',
  thiefBar: 'His nerve',
  thiefHit: 'He is wobbling!',
  thiefFell: 'He is down! Get the bag',
  objThiefFar: 'He is getting away — catch up!',
  bagBack: 'You have the bag',
  failThiefGone: 'You lost the thief',
  failThiefHome: 'The thief reached his hideout',
  failWitness: 'The witness got hurt',
  tryKey: 'Try the key',
  tryKeyLong: 'try the key',
  keyTurns: 'The key turns! This is the one',
  keyWrong: 'Wrong car! The alarm went off',
  objToDeck: 'Go up to the top deck of the car park',
  objFindCar: 'Find the {car} and try the key in it',
  objGetInFound: 'Get in the car',
  carBar: 'Car',
  objShake: 'Shake them off, on the way to {place}',
  huntersGone: 'They have given up',
  failAlarm: 'The guard heard the alarms',
  failCarRuined: 'There was nothing left to bring back',
  objReady: 'Ready…',
  objRaceCops: 'Police! Do not stop, on to the finish',
  raceWon: '{who} is over the line first',
  rivalCaught: 'The police got {who}!',
  failRaceOver: 'The race was over before you got there',
  place4: '4th place',
  gap: 'Distance',
  metres: 'm',
  hidden: 'Unnoticed',
  heard: 'Heard',
  heardAll: 'You heard everything',
  objMirror: 'He is looking in the mirror — hang back!',
  objTailFar: 'You are losing him, closer!',
  objTailNear: 'Too close, he will notice!',
  objHide: 'He is turning round — hide or stand still!',
  objHear: 'Stay here and listen',
  objOnFoot: 'Get out and go on foot',
  failSeen: 'You were noticed',
  failTailLost: 'You lost him',
  shopBar: 'Shop',
  objFightOff: 'Fight them off ({n} left)',
  objBackToShop: 'Back to the shop!',
  waveDone: 'They ran! The next ones are coming',
  failShop: 'The shop was smashed to pieces',
  failShopLeft: 'You left the shop alone',
  trailBar: 'On his trail',
  preyHit: 'Good hit! He is slowing down',
  objHeStopped: 'He has stopped — get to him',
  objPreyFar: 'He is getting away, faster!',
  failShapourGone: 'Shapour got away',
  bossBar: 'Shapour',
  objTakeHim: 'He gives up — go to him',
  objOutAndFight: 'Get out of the car and fight',
  objBackToSquare: 'Back to the square!',
  objSigning: 'Hold on, signing…',
  signed: 'Signature {a} of {n}',
  signBar: 'Signatures',
  nerveBar: 'Courage',
  nextPerson: 'Next one',
  objFreeThem: 'Get Shapour\'s men away from {who}',
  failScared: 'They were all too frightened to sign',
  objListen: 'Listen to them',
  objBackToYard: 'Back to the warehouse!',
  objIntoCar: 'Into the police car, quick!',
  preyBar: 'Shapour\'s car',
  failNotAlive: 'Shapour had to be taken alive',
  gotHim: 'You have got him!',
  objCuffs: 'Hold him until the officers arrive',
  objOutAfterHim: 'Get out and after him, on foot!',
  objItIsOver: 'It is over',
  objStayWithHim: 'Do not leave Shapour behind',
  lockedAfter: 'After “{m}”',
  moving: 'The missions are moving to the new streets of Tehran and open again soon. Until then the jobs on the phone are there for you.',
  storyTitle: 'The story of Shapour',
  jobsTitle: 'Jobs and races',
  chapterOf: 'Chapter {n} of {of}',
  chapterNew: 'New chapter: {m}',
  chapterNewSub: 'It is on the map now',
  storyOver: 'The story of Shapour is over',
  moreChapters: '{n} more chapters to come',
  levelN: 'Level {n}',
  levelOf: 'Level {n} of {of}',
  levelNew: 'Level {n} of “{m}” is open: up to {a}',
  levelsDone: 'All levels finished',
  levelLocked: 'Win level {n} first',
  lv_race: 'Rivals {a}% faster',
  lv_race_1: 'Rivals at an easy pace',
  lv_delivery: '{a} parcels, less time, a more fragile load',
  lv_delivery_1: '{a} parcels, plenty of time',
  lv_timed: '{a}% less time',
  lv_timed_1: 'Plenty of time',
  lv_heat: '{a} stars, {b} to lose them',
});
addStrings('fa', {
  m_race: 'مسابقه نئون',
  m_race_d: `مسابقه خیابانی دور شهر با سه راننده محلی، از میان ${PLACES.circle}. از همه ایست‌ها رد شو و جزو سه نفر اول باش.`,
  m_race_s: 'از سه راننده‌ی محلی دور شهر جلو بزن',
  m_race_r: 'اول {a} · دوم {b} · سوم {c}',
  m_delivery: 'پیک ساحلی',
  m_delivery_d: 'با ون پست بسته‌ها را قبل از تمام شدن وقت در شهر تحویل بده. هر ضربه به بار آسیب می‌زند و دستمزد را کم می‌کند.',
  m_delivery_s: 'بسته‌ها را با ون به‌موقع و سالم برسان',
  m_delivery_r: 'تا {a} + جایزه زمان',
  m_timed: 'شتاب غروب',
  m_timed_d: `مسابقه با زمان در ${STREETS.ocean}، از روی پل‌های ${PLACES.canal} و دور ${PLACES.circle}. هر دروازه چند ثانیه وقت اضافه می‌دهد.`,
  m_timed_s: 'کنار ساحل از زمان جلو بزن',
  m_timed_r: 'طلا {a} · نقره {b} · برنز {c}',
  m_heat: 'تعقیب داغ',
  m_heat_d: `تحت تعقیب، جلوی ${PLACES.police} شروع کن. ماشین را بردار و پیش از تمام شدن وقت پلیس را گم کن.`,
  m_heat_s: 'پلیس را به‌موقع گم کن',
  m_heat_r: '{a} + جایزه فرار',
  missionStart: 'شروع مأموریت',
  missionsTitle: 'مأموریت‌ها',
  bestRecord: 'بهترین',
  completedTimes: 'دفعات انجام',
  notPlayed: 'هنوز بازی نشده',
  gpsTo: 'مسیریاب',
  go: 'برو!',
  objRace: 'مسابقه! از ایست‌ها عبور کن',
  objBackInCar: 'به ماشینت برگرد',
  objBackInVan: 'به ون برگرد',
  objGetInVan: 'سوار ون پست شو',
  objDeliver: 'بسته را به {place} برسان',
  objStopToDeliver: 'برای تحویل داخل نشانگر توقف کن',
  objTimed: 'قبل از تمام شدن وقت به ایست بعدی برس',
  objHeat: `پلیس را گم کن! از دیدشان خارج شو و پنهان شو (یا در ${PLACES.garage} رنگ کن)`,
  heatChased: 'تو را می‌بینند',
  heatSearching: 'در حال جستجو… پنهان بمان',
  position: 'رتبه',
  checkpoint: 'ایست',
  package: 'بسته',
  packageHit: 'بسته آسیب دید',
  drop: 'تحویل',
  delivered: 'تحویل شد',
  place1: 'مقام اول',
  place2: 'مقام دوم',
  place3: 'مقام سوم',
  gold: 'طلا',
  silver: 'نقره',
  bronze: 'برنز',
  failWrecked: 'وسیله نقلیه‌ات نابود شد',
  failLeftCar: 'وسیله نقلیه را رها کردی',
  failTime: 'وقت تمام شد',
  failRaceLost: 'نفر آخر شدی',
  failPackage: 'بسته از بین رفت',
  failWasted: 'از پا افتادی',
  failBusted: 'دستگیر شدی',
  missionAbort: 'لغو مأموریت',
  newRecord: 'رکورد جدید!',
  upTo: 'تا {a}',
  objStopHere: 'داخل نشانگر بایست',
  objGettingIn: 'صبر کن مسافر سوار شود',
  objHandOver: 'در حال تحویل…',
  objBackTo: 'به {ride} برگرد',
  fareTip: 'انعام',
  heat: 'گرما',
  cargo: 'بار سالم',
  crateBroken: 'یک جعبه شکست',
  cratesBroken: '{n} جعبه شکست',
  lidOpen: 'در جعبه باز شد، غذا دارد سرد می‌شود',
  nextOrder: 'سفارش بعدی',
  failTip: 'مسافر از رانندگی‌ات خسته شد و پیاده شد',
  failPassenger: 'مسافر آسیب دید',
  failCold: 'غذا یخ کرد',
  failCargo: 'بیشتر بار شکست',
  failTest: 'باخت از منوی تست',
  cpSaved: 'پیشرفت ذخیره شد',
  starsAt: '{s} از {n}٪',
  best: 'بهترین',
  onward: 'ادامه از آخرین ذخیره',
  fromStart: 'از اول',
  tryAgain: 'دوباره',
  leaveIt: 'رها کردن',
  testMenu: 'منوی تست',
  testStars: '۶ ستاره با اسلحه و جلیقه',
  testNote: 'هر مأموریت را از هر مرحله شروع کن.',
  testStage: 'بخش {n}',
  testWin: 'برد فوری',
  testLose: 'باخت فوری',
  testUnlock: 'باز کردن همه‌ی مأموریت‌ها',
  onlyNight: 'فقط شب‌ها.',
  waitNight: 'تا شب صبر کن',
  convoyBar: 'کاروان',
  pestComes: 'یکی می‌خواهد لای کاروان بیاید!',
  pestGone: 'رفت! کاروان دوباره جمع شد',
  objPestComing: 'نگذار مزاحم (نشان قرمز) وارد کاروان شود',
  objPestIn: 'مزاحم را بیرون کن: کنارش بمان، بوق بزن یا هُلش بده',
  objConvoyFar: 'به کاروان برگرد',
  failConvoy: 'کاروان از هم پاشید',
  failConvoyCar: 'یکی از ماشین‌های کاروان نابود شد',
  thiefBar: 'نفس دزد',
  thiefHit: 'تعادلش به هم خورد!',
  thiefFell: 'زمین خورد! کیف را بردار',
  objThiefFar: 'دارد فرار می‌کند، خودت را برسان!',
  bagBack: 'کیف را پس گرفتی',
  failThiefGone: 'دزد را گم کردی',
  failThiefHome: 'دزد به مخفیگاهش رسید',
  failWitness: 'شاهد آسیب دید',
  tryKey: 'امتحان کلید',
  tryKeyLong: 'کلید را امتحان کن',
  keyTurns: 'کلید چرخید! خودش است',
  keyWrong: 'اشتباه بود! دزدگیرش صدا کرد',
  objToDeck: 'به طبقه‌ی بالای پارکینگ برو',
  objFindCar: '{car} را پیدا کن و کلید را امتحان کن',
  objGetInFound: 'سوار ماشین شو',
  carBar: 'ماشین',
  objShake: 'جایشان بگذار و به {place} برو',
  huntersGone: 'دست از سرت برداشتند',
  failAlarm: 'نگهبان با صدای دزدگیرها رسید',
  failCarRuined: 'از ماشین چیزی نماند که پس بدهی',
  objReady: 'آماده…',
  objRaceCops: 'پلیس! نایست، تا خط پایان برو',
  raceWon: '{who} اول رسید',
  rivalCaught: 'پلیس {who} را گرفت!',
  failRaceOver: 'پیش از رسیدنت مسابقه تمام شد',
  place4: 'مقام چهارم',
  gap: 'فاصله',
  metres: 'متر',
  hidden: 'پنهان',
  heard: 'شنیدن',
  heardAll: 'همه‌چیز را شنیدی',
  objMirror: 'دارد آینه را نگاه می‌کند، عقب بمان!',
  objTailFar: 'داری گمش می‌کنی، نزدیک‌تر!',
  objTailNear: 'زیادی پیدایی، شک می‌کند!',
  objHide: 'دارد برمی‌گردد، پنهان شو یا بایست!',
  objHear: 'همین‌جا بمان و گوش بده',
  objOnFoot: 'پیاده شو و پیاده دنبالش برو',
  failSeen: 'متوجه‌ات شدند',
  failTailLost: 'گمش کردی',
  shopBar: 'مغازه',
  objFightOff: 'زورگیرها را عقب بزن ({n} نفر مانده)',
  objBackToShop: 'به مغازه برگرد!',
  waveDone: 'فرار کردند! دسته‌ی بعد در راه است',
  failShop: 'از مغازه چیزی نماند',
  failShopLeft: 'مغازه را تنها گذاشتی',
  trailBar: 'رد شاپور',
  preyHit: 'خوب زدی! سرعتش کم شد',
  objHeStopped: 'ایستاد! خودت را به او برسان',
  objPreyFar: 'دارد در می‌رود، تندتر!',
  failShapourGone: 'شاپور فرار کرد',
  bossBar: 'شاپور',
  objTakeHim: 'تسلیم شد؛ برو سراغش',
  objOutAndFight: 'از ماشین پیاده شو و بجنگ',
  objBackToSquare: 'به میدان برگرد!',
  objSigning: 'صبر کن، دارد امضا می‌کند…',
  signed: 'امضای {a} از {n}',
  signBar: 'امضاها',
  nerveBar: 'جرئت اهالی',
  nextPerson: 'نفر بعدی',
  objFreeThem: 'آدم‌های شاپور را از {who} دور کن',
  failScared: 'همه ترسیدند و کسی امضا نکرد',
  objListen: 'به حرفشان گوش بده',
  objBackToYard: 'به انبار برگرد!',
  objIntoCar: 'زود سوار ماشین پلیس شو!',
  preyBar: 'ماشین شاپور',
  failNotAlive: 'شاپور باید زنده دستگیر می‌شد',
  gotHim: 'گرفتی‌اش!',
  objCuffs: 'نگهش دار تا مأمورها برسند',
  objOutAfterHim: 'پیاده شو و دنبالش بدو!',
  objItIsOver: 'تمام شد',
  objStayWithHim: 'شاپور را تنها نگذار',
  lockedAfter: 'بعد از «{m}»',
  moving: 'مأموریت‌ها دارند به خیابان‌های جدید تهران می‌آیند و به‌زودی باز می‌شوند. تا آن موقع کارهای داخل موبایل (تاکسی، وانت‌بار و پیک) باز است.',
  storyTitle: 'داستان شاپور',
  jobsTitle: 'شغل‌ها و مسابقه‌ها',
  chapterOf: 'فصل {n} از {of}',
  chapterNew: 'فصل تازه: {m}',
  chapterNewSub: 'روی نقشه پیدا شد',
  storyOver: 'داستان شاپور تمام شد',
  moreChapters: '{n} فصل دیگر در راه است',
  levelN: 'مرحله‌ی {n}',
  levelOf: 'مرحله‌ی {n} از {of}',
  levelNew: 'مرحله‌ی {n} «{m}» باز شد: تا {a}',
  levelsDone: 'همه‌ی مرحله‌ها تمام شد',
  levelLocked: 'اول مرحله‌ی {n} را ببر',
  lv_race: 'رقیب‌ها {a}٪ تندتر',
  lv_race_1: 'رقیب‌ها آرام می‌رانند',
  lv_delivery: '{a} بسته، وقت کمتر، بار شکستنی‌تر',
  lv_delivery_1: '{a} بسته، وقت کافی',
  lv_timed: '{a}٪ وقت کمتر',
  lv_timed_1: 'وقت کافی',
  lv_heat: '{a} ستاره، {b} وقت برای گم کردنشان',
});

for (const m of STORY_MISSIONS) {
  for (const lang of ['en', 'fa']) addStrings(lang, { [`m_${m.id}`]: m.name[lang], [`m_${m.id}_d`]: m.about[lang], [`m_${m.id}_s`]: m.line[lang] });
}

/**
 * Each mission's symbol on the map has the mission's own id (Symbols.js). Two kinds:
 * `job`: free work, open from the start, in five levels, each harder and better paid (config/tuning.js
 * JOBS, data/levels.js); the others are the chapters of the story: each appears when the one before
 * (`after`) has been won. Those with `data` are data files (missions/data), played by StoryMission.
 */
export const MISSIONS = {
  race: { cls: RaceMission, color: '#ffd23f', job: true },
  delivery: { cls: DeliveryMission, color: '#59c3ff', job: true },
  timed: { cls: TimedMission, color: '#ff9f1c', job: true },
  heat: { cls: HeatMission, color: '#ff3b4f', job: true },
};
for (const data of STORY_MISSIONS) MISSIONS[data.id] = { cls: StoryMission, data, color: data.color, job: !!data.job, after: data.after };

/** The chapters of the story, in order. */
export const CHAPTERS = STORY_MISSIONS.filter((d) => !d.job).map((d) => d.id);
const JOB_IDS = Object.keys(MISSIONS).filter((id) => MISSIONS[id].job);

/** Where a mission starts: { x, z }. */
export const startOf = (id) => MISSION_STARTS[id] || { x: MISSIONS[id].data.start[0], z: MISSIONS[id].data.start[1] };

/** What a mission pays (at a level), in words, from the amounts in config/tuning.js (or in its own file). */
export function rewardText(id, level = 1) {
  const { data } = MISSIONS[id];
  if (data) {
    const { pay } = atLevel(data, level);
    return t('upTo', { a: formatMoney(pay.base + pay.bonus) });
  }
  const R = REWARDS;
  const pay = { race: R.race, delivery: [R.delivery.base + R.delivery.condition], timed: [R.timed.gold, R.timed.silver, R.timed.bronze], heat: [R.heat] }[id].map((x) => formatMoney(Math.round(x * JOBS.pay[level - 1])));
  return t(`m_${id}_r`, { a: pay[0], b: pay[1], c: pay[2] });
}

/** What is new at a level of a job, in one line. */
function levelText(id, n) {
  if (LEVELS[id]) return `${words(LEVELS[id][n - 1].title)}: ${words(LEVELS[id][n - 1].note)}`;
  const k = n - 1;
  if (id === 'heat') return t('lv_heat', { a: num(JOBS.heat.stars[k]), b: formatTime(JOBS.heat.limit[k]) });
  const a = { race: Math.round((JOBS.race.pace[k] - 1) * 100), delivery: JOBS.delivery.drops[k], timed: Math.round((1 - JOBS.timed.time[k]) * 100) }[id];
  return t(`lv_${id}${k ? '' : '_1'}`, { a: num(a) });
}

/** Three stars, n of them lit. */
export const starsHTML = (n) => `<span class="mstars" aria-label="${n}/3">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}">${ICONS.star}</i>`).join('')}</span>`;

/**
 * Mission start markers, the intro panel, the active mission's lifecycle, save points, what people
 * say, rewards and best records (saved). Missions themselves live in their own classes.
 */
/** What is said before a mission: one block for each speaker in a row. */
function briefHTML(brief) {
  const out = [];
  let last = null;
  for (const [who, text] of brief) {
    if (who !== last) out.push([who, []]);
    out[out.length - 1][1].push(`<span>${text}</span>`);
    last = who;
  }
  return out.map(([who, texts]) => `<p><b>${PEOPLE[who]}:</b> ${texts.join(' ')}</p>`).join('');
}

/** The records of a save: a job finished before there were levels counts as its first level. */
export function levelled(old) {
  const out = old && typeof old === 'object' ? structuredClone(old) : {};
  for (const id of JOB_IDS) {
    const rec = out[id];
    if (!rec?.done || rec.level) continue;
    const { done, ...run } = rec;
    out[id] = { done, level: 1, runs: { 1: run } };
  }
  return out;
}

export class MissionSystem {
  constructor(game) {
    this.game = game;
    this.providesMissionBlips = true;
    this.active = null;
    this.activeId = null;
    this.records = {};
    this.saved = {}; // id: the last save point of a story mission that is not finished yet
    this.lost = null; // the mission just lost: { id, reason, detail, wait, ride }
    this.introId = null;
    this.introLevel = 1;
    this.news = null; // what has just opened, told when nobody talks any more
    this.unlocked = false; // (test menu)
    this.checkpoints = [new Checkpoint(game.scene, '#ffd23f'), new Checkpoint(game.scene, '#ffd23f')];
    this.drops = [];
    this.lines = []; // what is still to be said: [name, text]
    this.lineT = 0;
    this.oftenT = {};
    this.remarks = new Lines(REMARKS);
    this.givers = {};
    this.giverT = 0;
    this.giverRest = {}; // id: nobody stands there before this time
    this.markers = {};
    for (const id in MISSIONS) {
      const at = startOf(id);
      this.markers[id] = new StartMarker(game.scene, at.x, at.z, MISSIONS[id].color, id);
    }
    game.missions = this;
    game.bus.on('player-dead', () => this.active && this.active.fail('failWasted'));
    game.bus.on('player-busted', () => this.active && this.active.fail('failBusted'));
  }

  // ------------------------------------------------------------------ states
  /** 'locked' (a chapter that has not appeared yet), 'ready', 'active' or 'done' (a job: every level). */
  state(id) {
    if (this.activeId === id) return 'active';
    if (!MISSIONS_OPEN) return 'locked';
    const { job, after } = MISSIONS[id];
    if (job) return this.levelsWon(id) >= JOBS.levels ? 'done' : 'ready';
    if (this.records[id]?.done) return 'done';
    // (Whoever got this far in an older version keeps what was open: finished or begun.)
    return !this.unlocked && after && !this.records[after]?.done && !this.saved[id] ? 'locked' : 'ready';
  }

  /** How many levels of a job have been won. */
  levelsWon(id) {
    return this.records[id]?.level || 0;
  }

  /** The highest level of a job that can be played. */
  nextLevel(id) {
    return MISSIONS[id].job ? Math.min(this.levelsWon(id) + 1, JOBS.levels) : 1;
  }

  /** The best run: of a chapter, or of one level of a job. */
  bestRun(id, level = 1) {
    return MISSIONS[id].job ? this.records[id]?.runs?.[level] : this.records[id];
  }

  /** The chapter the story is at. */
  get chapter() {
    return CHAPTERS.find((id) => this.state(id) === 'ready') || null;
  }

  /** The markers in the streets show the same state as the map; chapters to come are not there yet. */
  refreshMarkers() {
    for (const id in this.markers) {
      const state = this.state(id);
      this.markers[id].setState(state);
      this.markers[id].setVisible(!this.active && state !== 'locked');
    }
  }

  // ------------------------------------------------------------------ markers & context
  nearMarker() {
    const p = this.game.player;
    const v = p.driving;
    for (const id in MISSIONS) {
      const at = startOf(id);
      const r = v ? 7 : 3.6;
      if (this.state(id) !== 'locked' && Math.hypot(p.x - at.x, p.z - at.z) < r && (!v || v.speed < 3)) return id;
    }
    return null;
  }

  context() {
    if (this.active || this.lost || !this.game.player.alive) return null;
    const p = this.game.player;
    if (p.state !== 'foot' && p.state !== 'drive') return null;
    const id = this.nearMarker();
    if (!id) return null;
    return { label: t('start'), prompt: `${t('m_' + id)} — ${t('missionStart')}`, run: () => this.openIntro(id) };
  }

  openIntro(id) {
    this.introId = id;
    this.introLevel = this.saved[id]?.level || (this.saved[id] ? 1 : this.nextLevel(id));
    this.game.openPanel('mission');
    this.readBrief(this.introData?.brief);
  }

  /** The data file of the mission in the panel, at the chosen level. */
  get introData() {
    const { data } = MISSIONS[this.introId];
    return data && atLevel(data, this.introLevel);
  }

  /** The levels of a job to choose from: won, open and still locked. */
  levelsHTML(id, now) {
    const open = this.unlocked ? JOBS.levels : this.nextLevel(id);
    const won = this.levelsWon(id);
    const chips = JOBS.pay.map((_, i) => {
      const n = i + 1;
      const state = n > open ? 'locked' : n <= won ? 'won' : 'open';
      return `<button class="lvl ${state} ${n === now ? 'on' : ''}" data-act="mlevel" data-n="${n}" aria-pressed="${n === now}" ${n > open ? 'disabled' : ''} aria-label="${t('levelN', { n: num(n) })}"><b>${num(n)}</b><i>${n > open ? ICONS.lock : n <= won ? ICONS.check : ''}</i></button>`;
    }).join('');
    return `<div class="levels"><span>${t('levelOf', { n: num(now), of: num(JOBS.levels) })}</span><div>${chips}</div></div><p class="lvl-text">${levelText(id, now)}</p>`;
  }

  /** The people of the panel read out what they have to say; the line they are at is lit. */
  readBrief(brief) {
    if (!brief) return;
    this.reading = true;
    this.game.audio?.voices.read(brief, (i) => {
      document.querySelectorAll('.brief span').forEach((el, k) => el.classList.toggle('now', k === i));
      if (i < 0) this.reading = false;
    });
  }

  /** The panel is closed. */
  stopBrief() {
    if (this.reading) this.game.audio?.voices.hush();
    this.reading = false;
  }

  introHTML() {
    const id = this.introId;
    const m = MISSIONS[id];
    if (m.data) return this.storyIntroHTML(id, this.introData);
    const n = this.introLevel;
    const rec = this.bestRun(id, n);
    const best = rec?.best ? `${t('bestRecord')}: ${formatTime(rec.best)}${rec.medal ? ' · ' + t(rec.medal) : ''}${rec.place ? ' · ' + t('place' + rec.place) : ''}` : t('notPlayed');
    return `
      <div class="screen screen-mission">
        <div class="panel mission-panel" style="--mc:${m.color}">
          <div class="mission-icon">${symbolSVG(id, this.state(id))}</div>
          <div class="panel-title">${t('m_' + id)}</div>
          <p class="mission-desc">${t('m_' + id + '_d')}</p>
          ${this.levelsHTML(id, n)}
          <div class="mission-meta">
            <div><span>${t('reward')}</span><b>${rewardText(id, n)}</b></div>
            <div><span>${t('bestRecord')}</span><b>${best}</b></div>
          </div>
          <div class="panel-foot">
            <button class="mbtn primary" data-act="mstart">${ICONS.play}<span>${t('start')}</span></button>
            <button class="mbtn" data-act="mcancel">${t('cancel')}</button>
          </div>
        </div>
      </div>`;
  }

  storyIntroHTML(id, data) {
    const n = this.introLevel;
    const { job } = MISSIONS[id];
    const rec = this.bestRun(id, n);
    const best = rec?.stars ? `${starsHTML(rec.stars)} ${rec.best ? formatTime(rec.best) : ''}` : t('notPlayed');
    const cp = this.saved[id] && (this.saved[id].level || 1) === n ? this.saved[id] : null;
    const wait = data.night && !isNight(this.game.world.hours);
    const need = data.stars.map((s, i) => `<span>${'★'.repeat(i + 2)} ${data.starNeed ? words(data.starNeed[i]) : num(s * 100) + '٪'}</span>`).join('');
    return `
      <div class="screen screen-mission">
        <div class="panel mission-panel story" style="--mc:${data.color}">
          <div class="mission-icon">${symbolSVG(id, this.state(id))}</div>
          <div class="panel-title">${t('m_' + id)}${job ? '' : `<small>${t('storyTitle')} · ${t('chapterOf', { n: num(CHAPTERS.indexOf(id) + 1), of: num(CHAPTERS.length) })}</small>`}</div>
          ${job ? this.levelsHTML(id, n) : ''}
          <div class="brief">${briefHTML(data.brief)}</div>
          <p class="mission-desc">${job && n > 1 ? '' : t('m_' + id + '_d')}${wait ? ` <b>${t('onlyNight')}</b>` : ''}</p>
          <div class="mission-meta">
            <div><span>${t('reward')}</span><b>${rewardText(id, n)}</b></div>
            <div><span>${words(data.starText)}</span><b class="need">${need}</b></div>
            <div><span>${t('bestRecord')}</span><b>${best}</b></div>
          </div>
          <div class="panel-foot">
            ${wait ? `<button class="mbtn primary" data-act="mnight">${t('waitNight')}</button>` : `${cp ? `<button class="mbtn primary" data-act="mcontinue">${ICONS.play}<span>${t('onward')}</span></button>` : ''}
            <button class="mbtn ${cp ? '' : 'primary'}" data-act="mstart">${cp ? '' : ICONS.play}<span>${t(cp ? 'fromStart' : 'start')}</span></button>`}
            <button class="mbtn" data-act="mcancel">${t('cancel')}</button>
          </div>
        </div>
      </div>`;
  }

  /** After losing: again at once, from the last save point or from the start. */
  lostHTML() {
    const { id, reason, detail } = this.lost;
    const cp = this.saved[id];
    return `
      <div class="screen screen-mission screen-lost">
        <div class="panel small mission-panel" style="--mc:${MISSIONS[id].color}">
          <div class="mission-icon">${symbolSVG(id, 'ready')}</div>
          <div class="panel-title bad">${t('failed')}</div>
          <p class="mission-desc">${t(reason)}${detail ? ` (${detail})` : ''}</p>
          <div class="menu-list">
            ${cp ? `<button class="mbtn primary" data-act="mretry">${ICONS.play}<span>${t('onward')}</span></button>` : ''}
            <button class="mbtn ${cp ? '' : 'primary'}" data-act="magain">${cp ? '' : ICONS.play}<span>${t(cp ? 'fromStart' : 'tryAgain')}</span></button>
            <button class="mbtn ghost" data-act="mleave">${t('leaveIt')}</button>
          </div>
        </div>
      </div>`;
  }

  /** The hidden test menu (five taps on the version, or on the title of the pause menu). */
  testHTML() {
    const rows = Object.keys(MISSIONS)
      .map((id) => {
        const { data: first, color, job } = MISSIONS[id];
        const data = first && atLevel(first, this.nextLevel(id));
        const levels = job ? JOBS.pay.map((_, i) => `<button class="mbtn small primary" data-act="mtest" data-id="${id}" data-level="${i + 1}">${t('levelN', { n: num(i + 1) })}</button>`).join('') : `<button class="mbtn small primary" data-act="mtest" data-id="${id}">${t('start')}</button>`;
        const stages = data ? data.stages.map((s, i) => (i ? `<button class="mbtn small" data-act="mtest" data-id="${id}" data-stage="${i}">${t('testStage', { n: num(i + 1) })}</button>` : '')).join('') : '';
        return `<div class="mrow trow" style="--mc:${color}">
          <div class="mrow-icon">${symbolSVG(id, 'ready')}</div>
          <div class="mrow-text"><b>${t('m_' + id)}</b><div class="trun">
            ${levels}${stages}
            <button class="mbtn small" data-act="mtest" data-id="${id}" data-end="win">${t('testWin')}</button>
            <button class="mbtn small" data-act="mtest" data-id="${id}" data-end="lose">${t('testLose')}</button></div></div>
        </div>`;
      })
      .join('');
    return `
      <div class="screen screen-missions screen-test">
        <div class="panel wide">
          <div class="panel-title">${t('testMenu')}</div>
          <p class="mission-desc">${t('testNote')}</p>
          <p class="mission-desc" dir="ltr">sound: ${this.game.audio.report()}</p>
          <div class="mlist">${rows}</div>
          <div class="panel-foot">
            <button class="mbtn small primary" data-act="rangego">${t('range')}</button>
            <button class="mbtn small" data-act="rangelook">${t('rgLook')}</button>
            <button class="mbtn small" data-act="mbeast" data-id="">${t('forestNight')}</button>
            ${['wolf', 'boar', 'bear', 'al', 'div'].map((k) => `<button class="mbtn small" data-act="mbeast" data-id="${k}">${BEAST_NAMES[k]}</button>`).join('')}
            <button class="mbtn small ${this.unlocked ? 'primary' : ''}" data-act="munlock">${t('testUnlock')}</button>
            <button class="mbtn small" data-act="mstars">${t('testStars')}</button>
            <button class="mbtn primary small" data-act="back">${t('back')}</button>
          </div>
        </div>
      </div>`;
  }

  listHTML() {
    const row = (id, title, status, state = this.state(id)) => `<div class="mrow ${state}" style="--mc:${MISSIONS[id].color}">
          <div class="mrow-icon">${symbolSVG(id, state)}</div>
          <div class="mrow-text"><b>${title}</b><span>${status}</span></div>
          ${state === 'locked' ? '' : `<button class="mbtn small" data-act="mgps" data-id="${id}">${ICONS.waypoint}<span>${t('gpsTo')}</span></button>`}
        </div>`;
    const times = (rec) => (rec?.done ? `${t('completedTimes')}: ${rec.done}` : t('notPlayed'));
    // The chapters so far, the next one still under a lock, and how many are left after it.
    const seen = CHAPTERS.filter((id) => this.state(id) !== 'locked');
    const later = CHAPTERS.filter((id) => this.state(id) === 'locked');
    const story = seen.map((id) => {
      const rec = this.records[id];
      const status = this.state(id) === 'ready' ? t(`m_${id}_s`) : `${times(rec)}${rec?.best ? ' · ' + t('bestRecord') + ' ' + formatTime(rec.best) : ''}`;
      return row(id, `${num(CHAPTERS.indexOf(id) + 1)}. ${t('m_' + id)}${rec?.stars ? starsHTML(rec.stars) : ''}`, status);
    });
    if (later.length && MISSIONS_OPEN) {
      const [id] = later;
      const more = later.length > 1 ? ` · ${t('moreChapters', { n: num(later.length - 1) })}` : '';
      story.push(row(id, `${num(CHAPTERS.indexOf(id) + 1)}. …`, `${t('lockedAfter', { m: t('m_' + MISSIONS[id].after) })}${more}`));
    }
    const jobs = JOB_IDS.map((id) => {
      const won = this.levelsWon(id);
      const pips = `<span class="pips" aria-label="${won}/${JOBS.levels}">${JOBS.pay.map((_, i) => `<i class="${i < won ? 'on' : ''}"></i>`).join('')}</span>`;
      const n = this.nextLevel(id);
      return row(id, t('m_' + id) + pips, won >= JOBS.levels ? t('levelsDone') : `${t('levelN', { n: num(n) })}: ${rewardText(id, n)}`);
    });
    const rows = !MISSIONS_OPEN ? `<p class="mnote">${t('moving')}</p>` : `<h4>${t('storyTitle')}</h4>${story.join('')}<h4>${t('jobsTitle')}</h4>${jobs.join('')}`;
    const abort = this.active ? `<button class="mbtn danger small" data-act="mabort">${t('missionAbort')}</button>` : '';
    return `
      <div class="screen screen-missions">
        <div class="panel wide">
          <div class="panel-title">${t('missionsTitle')}</div>
          <div class="mlist">${rows}</div>
          <div class="panel-foot">${abort}<button class="mbtn primary small" data-act="back">${t('back')}</button></div>
        </div>
      </div>`;
  }

  onMenuAct(act, el) {
    const g = this.game;
    if (act === 'mstart' || act === 'mcontinue') {
      g.resume();
      this.start(this.introId, act === 'mcontinue' ? { snap: this.saved[this.introId] } : { level: this.introLevel });
    } else if (act === 'mlevel') {
      this.stopBrief();
      this.introLevel = Number(el.dataset.n);
      g.menus.rerender();
      this.readBrief(this.introData?.brief);
    } else if (act === 'mnight') {
      g.world.hours = STORY.nightAt;
      g.menus.rerender();
    } else if (act === 'mcancel') {
      g.resume();
    } else if (act === 'mgps') {
      const at = startOf(el.dataset.id);
      g.setWaypoint(at.x, at.z);
      g.resume();
    } else if (act === 'mabort') {
      if (this.active) this.active.fail('missionAbort');
      g.resume();
    } else if (act === 'mretry' || act === 'magain') {
      const { id, level } = this.lost;
      g.resume();
      this.revive();
      this.start(id, { snap: act === 'mretry' ? this.saved[id] : null, level, inCar: true, force: true });
    } else if (act === 'mleave') {
      this.lost = null;
      g.resume();
    } else if (act === 'mbeast') {
      this.end();
      g.range.leave();
      g.resume();
      g.combat.give('shotgun', 40);
      g.beasts.test(el.dataset.id);
    } else if (act === 'mstars') {
      g.range.leave();
      g.resume();
      g.combat.give('rifle', 240);
      g.player.setArmor(VEST.max);
      Object.assign(g.police.lastKnown, { x: g.player.x, z: g.player.z });
      g.police.heat = POLICE.maxStars + 0.5;
    } else if (act === 'munlock') {
      this.unlocked = !this.unlocked;
      this.refreshMarkers();
      g.menus.rerender();
    } else if (act === 'mtest') this.test(el.dataset.id, Number(el.dataset.stage || 0), el.dataset.end, Number(el.dataset.level) || undefined);
  }

  /** From the test menu, wherever the game is: a mission from the given stage, or straight to its end. */
  test(id, stage = 0, end = '', level = this.nextLevel(id)) {
    const g = this.game;
    if (!MISSIONS_OPEN) return;
    g.range.leave();
    if (g.state === 'menu') g.startGame(g.save.hasSave());
    else g.resume();
    if (this.active) this.active.fail('missionAbort');
    this.revive();
    const data = MISSIONS[id].data && atLevel(MISSIONS[id].data, level);
    if (stage) {
      const snap = snapshotAt(g.world.roads, data, stage);
      this.start(id, { snap, force: true });
    } else {
      const at = startOf(id);
      g.player.spawn(at.x, at.z, g.player.ch.heading);
      this.start(id, { inCar: !!data, level, force: true });
    }
    const m = this.active;
    if (m) m.test = stage > 0 || !!end;
    if (!end || !m) return;
    if (end === 'lose') m.fail('failTest');
    else if (data) {
      while (m.index < data.stages.length) STEPS[m.stage.do].skip(m, m.stage), m.index++;
      m.index--;
      m.win();
    } else m.pass(100, {});
  }

  // ------------------------------------------------------------------ lifecycle
  /** snap: a save point to go on from; level: of a job (a save point knows its own); inCar: seated at once (a retry); force: even when locked. */
  start(id, { snap = null, level = 1, inCar = false, force = false } = {}) {
    const g = this.game;
    if (this.active || (!force && this.state(id) === 'locked')) return;
    g.clearWaypoint();
    this.lost = null;
    this.dismissGivers();
    const M = MISSIONS[id];
    this.activeId = id;
    this.news = null;
    if (snap) level = snap.level || 1;
    const data = M.data && atLevel(M.data, level);
    this.active = new M.cls(this, data);
    this.active.id = id;
    this.active.level = level;
    for (const k in this.markers) this.markers[k].setVisible(false);
    if (!snap && M.data) delete this.saved[id];
    const about = M.job ? `${t('levelN', { n: num(level) })} · ${rewardText(id, level)}` : t(`m_${id}_s`);
    g.hud.bigMessage(t('m_' + id), about, 'mission', 2.4);
    g.audio?.play('mission-start');
    this.active.start(snap, inCar);
    g.bus.emit('mission-start', { id });
  }

  /** Work from the phone (Gigs.js keeps the books). */
  startGig(kind, order) {
    if (this.active) return;
    this.game.clearWaypoint();
    this.lost = null;
    this.news = null;
    this.dismissGivers();
    this.active = new GigMission(this, kind, order);
    this.active.id = this.activeId = kind;
    for (const k in this.markers) this.markers[k].setVisible(false);
    this.game.audio?.play('mission-start');
    this.active.start();
  }

  /** In the middle of a mission? (The endless work of the phone is everyday life, and does not count.) */
  get busy() {
    return !!this.active && !this.active.gig;
  }

  /** Before trying again: on their feet, healthy, and nobody after them. */
  revive() {
    const g = this.game;
    const p = g.player;
    const old = this.lost?.ride;
    this.lost = null;
    this.silence();
    if (g.respawnTimer > 0) {
      g.respawnTimer = 0;
      p.spawn(p.x, p.z, p.ch.heading);
    }
    g.hud.hideBig();
    if (p.vehicle || p.target) p.forceExitVehicle();
    if (p.state !== 'foot') p.spawn(p.x, p.z, p.ch.heading);
    if (old?.active) g.vehicles.remove(old);
    p.health = 100;
    if (g.police.stars > 0) g.police.onRespawn();
    g.touch.setMode('foot');
  }

  onPass(m, reward, record, sub) {
    const g = this.game;
    const id = m.id;
    const all = (this.records[id] = this.records[id] || { done: 0 });
    const before = CHAPTERS.filter((k) => this.state(k) !== 'locked');
    const { job } = MISSIONS[id];
    all.done++;
    // (A job keeps the best run of each level.)
    const rec = job ? ((all.runs ||= {})[m.level] ||= {}) : all;
    const up = job && m.level > this.levelsWon(id);
    if (up) all.level = m.level;
    let newRecord = false;
    const { data } = m;
    if (data) {
      // Stars first, then time: the best run is kept as a whole. What came from the test menu counts
      // as finished, but gives way to the first real run.
      const old = rec.test ? null : rec.stars;
      const better = m.test ? !rec.stars : !old || record.stars > old || (record.stars === old && record.best < rec.best);
      newRecord = !!old && better;
      if (better) {
        rec.stars = record.stars;
        delete rec.test;
        delete rec.best;
        if (m.test) rec.test = true;
        else rec.best = Math.round(record.best * 100) / 100;
      }
      delete this.saved[id];
    } else if (record?.best && (!rec.best || record.best < rec.best)) {
      newRecord = !!rec.best;
      Object.assign(rec, record);
    }
    g.addMoney(reward, 'mission');
    g.statsData.missions++;
    g.hud.bigMessage(t('passed'), `${sub ? sub + ' · ' : ''}+${formatMoney(reward)}${newRecord ? ' · ' + t('newRecord') : ''}`, 'passed', record?.stars ? 5.5 : 4.5, record?.stars);
    g.audio?.play('mission-pass');
    g.fx?.burst('cash', g.player.x, (g.player.driving?.y || g.player.ch.y) + 1.5, g.player.z, 30);
    this.end();
    if (data) this.speak(...data.end);
    this.news = this.opened(id, up && m.level, before);
    g.bus.emit('mission-pass', { id, reward });
    g.save.saveNow('reward');
  }

  /** What a victory has opened: the next chapter, or the next level of the job. */
  opened(id, level, before) {
    const chapter = CHAPTERS.find((k) => this.state(k) !== 'locked' && !before.includes(k));
    if (chapter) return { chapter };
    if (id === CHAPTERS.at(-1) && this.records[id].done === 1) return { over: true };
    return level ? { id, level } : null;
  }

  /** Told once the big message and the talking are over. */
  tellNews() {
    const { chapter, over, id, level } = this.news;
    const g = this.game;
    this.news = null;
    if (chapter) {
      g.hud.bigMessage(t('chapterNew', { m: t('m_' + chapter) }), t('chapterNewSub'), 'mission', 3.6);
      g.audio?.play('mission-start');
    } else if (over) g.hud.bigMessage(t('storyOver'), '', 'passed', 4);
    else if (level < JOBS.levels) g.hud.toast(t('levelNew', { n: num(level + 1), m: t('m_' + id), a: formatMoney(this.topPay(id, level + 1)) }), 'good', 5200);
    else g.hud.toast(`${t('m_' + id)}: ${t('levelsDone')}`, 'good', 4200);
  }

  /** The most a level of a job can pay. */
  topPay(id, level) {
    const { data } = MISSIONS[id];
    if (data) {
      const { pay } = atLevel(data, level);
      return pay.base + pay.bonus;
    }
    const R = REWARDS;
    return Math.round({ race: R.race[0], delivery: R.delivery.base + R.delivery.condition, timed: R.timed.gold, heat: R.heat }[id] * JOBS.pay[level - 1]);
  }

  onFail(m, reasonKey) {
    const g = this.game;
    const { id } = m;
    const again = MISSIONS[id].data && reasonKey !== 'missionAbort';
    const fallen = reasonKey === 'failWasted' || reasonKey === 'failBusted';
    // (WASTED and BUSTED have their own big words already.)
    if (!fallen) g.hud.bigMessage(t('failed'), t(reasonKey), 'failed', 3.5);
    g.audio?.play('mission-fail');
    const ride = m.ride;
    const detail = m.detail || '';
    this.end();
    this.silence();
    if (again) this.lost = { id, level: m.level, reason: reasonKey, detail, ride, wait: fallen ? STORY.fallWait : STORY.lostWait };
    g.bus.emit('mission-fail', { id, reason: reasonKey });
    g.save.saveNow('mission');
  }

  end() {
    const g = this.game;
    this.active?.cleanup();
    this.active = null;
    this.activeId = null;
    g.missionTarget = null;
    g.route = null;
    g.hud.setObjective('');
    g.hud.setMissionTimer('');
    g.hud.setMissionExtra('');
    g.hud.setGauges([]);
    this.refreshMarkers();
  }

  // ------------------------------------------------------------------ save points, extra markers
  keep(id, snap) {
    this.saved[id] = snap;
    if (this.active?.t > 1) this.game.hud.toast(t('cpSaved'), 'saved', 1400);
    this.game.save.saveNow('mission');
  }

  /** The nth plain marker, for missions with several goals at once. */
  drop(n) {
    while (this.drops.length <= n) this.drops.push(new Checkpoint(this.game.scene, '#ffd23f'));
    return this.drops[n];
  }

  hideDrops() {
    for (const d of this.drops) d.hide();
  }

  // ------------------------------------------------------------------ talking
  /** Puts lines in the queue: [person, text]. */
  speak(...lines) {
    this.lines.push(...lines);
  }

  /** Nobody says anything any more. */
  silence() {
    this.lines.length = 0;
    this.lineT = 0;
    this.game.hud.say('');
    this.game.audio?.voices.hush();
  }

  get talking() {
    return this.lineT > 0 || this.lines.length > 0;
  }

  /** A remark on something that keeps happening: only now and then, and never the same twice running. */
  speakOften(who, topic) {
    const now = this.game.world.time;
    if (this.talking || now - (this.oftenT.at ?? -99) < 5) return;
    const text = this.remarks.next(topic);
    if (!text) return;
    this.oftenT.at = now;
    this.speak([who, text]);
  }

  updateTalk(dt) {
    if (this.lineT > 0) {
      this.lineT -= dt;
      if (this.lineT > 0) return;
      if (!this.lines.length) this.game.hud.say('');
    }
    if (this.game.hud.bigTimer > 0) return; // the big message first
    const next = this.lines.shift();
    if (!next) return;
    const [who, text] = next;
    this.game.hud.say(PEOPLE[who] || who, text);
    const spoken = this.game.audio?.voices.say(text, who) || 0;
    this.lineT = Math.max(STORY.talk[0] + text.length * STORY.talk[1], spoken && spoken + VOICE.tail);
  }

  // ------------------------------------------------------------------ who gives the jobs
  /** Whoever offers a story mission stands beside its marker while the player is near. */
  updateGivers(dt) {
    this.giverT -= dt;
    if (this.giverT > 0) return;
    this.giverT = 0.5;
    const p = this.game.player;
    for (const id in MISSIONS) {
      const { data } = MISSIONS[id];
      if (!data || (!this.givers[id] && this.state(id) === 'locked')) continue;
      const [x, z] = data.start;
      const d = Math.hypot(p.x - x, p.z - z);
      const a = this.givers[id];
      if (a && (!a.ok || d > 75 || this.active)) {
        if (a.ok && d > 75) a.remove();
        else {
          a.letGo();
          this.giverRest[id] = this.game.world.time + 20;
        }
        delete this.givers[id];
      } else if (!a && d < 60 && !this.active && !(this.giverRest[id] > this.game.world.time)) {
        const s = { sx: x + 1.3, sz: z + 1.3, fx: 1, fz: 0, rx: 0, rz: 1 };
        const at = standSpot(this.game, s);
        this.givers[id] = new Actor(this.game, data.giver, at.x, at.z, Math.atan2(x - at.x, z - at.z));
      } else if (a) {
        a.look = d < 12 ? p : null;
        a.gesture = d < 12 && d > 3.5 ? 'wave' : d <= 3.5 ? 'talk' : null;
      }
    }
  }

  dismissGivers() {
    for (const id in this.givers) {
      this.givers[id].letGo();
      this.giverRest[id] = this.game.world.time + 20;
    }
    this.givers = {};
  }

  update(dt) {
    const g = this.game;
    const time = g.world.time;
    for (const k in this.markers) this.markers[k].update(time, g.camRig.yaw, g.camRig.pos);
    for (const c of this.checkpoints) c.update(time);
    for (const c of this.drops) c.update(time);
    this.updateTalk(dt);
    this.updateGivers(dt);
    if (this.news && !this.active && !this.lost && !this.talking && g.hud.bigTimer <= 0) this.tellNews();
    if (this.active && !this.active.over) this.active.update(dt);
    else if (this.lost && !this.lost.shown) {
      this.lost.wait -= dt;
      if (this.lost.wait > 0) return;
      this.lost.shown = true;
      g.hud.hideBig();
      g.openPanel('lost');
    }
  }

  lateUpdate(dt) {
    this.active?.lateUpdate?.(dt);
  }

  /** When nothing else is offered: with several goals open, the action button picks the next one. */
  fallbackContext() {
    const m = this.active;
    const own = m?.data && !m.over && m.step.action?.(m, m.stage);
    if (own) return own;
    if (!m || m.stage?.do !== 'visit' || !m.riding || STEPS.visit.left(m).length < 2) return null;
    return { label: t('nextOrder'), prompt: '', run: () => m.pickNext() };
  }

  blips(list) {
    const id = this.activeId;
    if (this.active) {
      // The next goal carries the mission's own symbol, blinking; the one after it is a dot.
      const [now, then] = this.checkpoints;
      if (then.group.visible) list.push({ x: then.x, z: then.z, type: 'dot', color: '#ffd23f', size: 7, edge: false });
      if (this.active.gig && !now.group.visible) return this.active.blips(list);
      const at = now.group.visible ? now : startOf(id);
      list.push({ x: at.x, z: at.z, symbol: id, state: 'active', mission: id, cat: 'mission', edge: now.group.visible });
      this.active.blips(list);
      return;
    }
    // (The chapter the story is at stays in sight at the edge of the minimap.)
    const { chapter } = this;
    for (const k in MISSIONS) {
      const state = this.state(k);
      if (state !== 'locked') list.push({ ...startOf(k), symbol: k, state, mission: k, cat: 'mission', edge: k === chapter });
    }
  }

  onRespawn() {
    if (this.active) this.end();
    this.lost = null;
  }

  reset() {
    if (this.active) this.end();
    this.records = {};
    this.saved = {};
    this.lost = null;
    this.news = null;
    this.silence();
    for (const id in this.givers) this.givers[id].remove();
    this.givers = {};
    this.refreshMarkers();
  }

  serialize() {
    return { missions: this.records, missionPoints: this.saved };
  }

  load(data) {
    this.records = levelled(data?.missions);
    this.news = null;
    // (Older saves have no save points; ones from another version of a mission are dropped.)
    this.saved = {};
    for (const m of STORY_MISSIONS) {
      const s = data?.missionPoints?.[m.id];
      if (s && validSnapshot(m.job ? atLevel(m, s.level || 1) : m, s)) this.saved[m.id] = s;
    }
    this.refreshMarkers();
  }
}

export { TIMED_MEDALS };
