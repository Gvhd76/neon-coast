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
import { REWARDS } from '../config/tuning.js';
import { PLACES, STREETS } from '../config/names.js';

addStrings('en', {
  m_race: 'Neon Sprint',
  m_race_d: 'Street race around the city against three local drivers. Hit every checkpoint and finish in the top three.',
  m_race_s: 'Beat three local drivers around the city',
  m_race_r: '1st {a} · 2nd {b} · 3rd {c}',
  m_delivery: 'Coastal Courier',
  m_delivery_d: 'Take the parcel van and deliver three packages across town before time runs out. Every bump damages the cargo and cuts your pay.',
  m_delivery_s: 'Three parcels, one van, not much time',
  m_delivery_r: 'Up to {a} + time bonus',
  m_timed: 'Sunset Rush',
  m_timed_d: 'Checkpoint sprint down the coast road and over the canal bridges. Each gate adds a few seconds — keep the clock alive.',
  m_timed_s: 'A sprint against the clock along the sea',
  m_timed_r: 'Gold {a} · Silver {b} · Bronze {c}',
  m_heat: 'Hot Pursuit',
  m_heat_d: 'Start with three wanted stars outside the police station. Grab the car and lose the cops within three minutes.',
  m_heat_s: 'Shake off three stars of police',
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
});
addStrings('fa', {
  m_race: 'مسابقه نئون',
  m_race_d: `مسابقه خیابانی دور شهر با سه راننده محلی، از میان ${PLACES.circle}. از همه ایست‌ها رد شو و جزو سه نفر اول باش.`,
  m_race_s: 'از سه راننده‌ی محلی دور شهر جلو بزن',
  m_race_r: 'اول {a} · دوم {b} · سوم {c}',
  m_delivery: 'پیک ساحلی',
  m_delivery_d: 'با ون پست سه بسته را قبل از تمام شدن وقت در شهر تحویل بده. هر ضربه به بار آسیب می‌زند و دستمزد را کم می‌کند.',
  m_delivery_s: 'سه بسته را با ون به‌موقع و سالم برسان',
  m_delivery_r: 'تا {a} + جایزه زمان',
  m_timed: 'شتاب غروب',
  m_timed_d: `مسابقه با زمان در ${STREETS.ocean}، از روی پل‌های ${PLACES.canal} و دور ${PLACES.circle}. هر دروازه چند ثانیه وقت اضافه می‌دهد.`,
  m_timed_s: 'کنار ساحل از زمان جلو بزن',
  m_timed_r: 'طلا {a} · نقره {b} · برنز {c}',
  m_heat: 'تعقیب داغ',
  m_heat_d: `با سه ستاره تحت تعقیب جلوی ${PLACES.police} شروع کن. ماشین را بردار و ظرف سه دقیقه پلیس را گم کن.`,
  m_heat_s: 'پلیس سه‌ستاره را گم کن',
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
});

/**
 * Each mission's symbol on the map has the mission's own id (Symbols.js). `needs`: how many other
 * missions must be finished before this one opens.
 */
export const MISSIONS = {
  race: { cls: RaceMission, color: '#ffd23f' },
  delivery: { cls: DeliveryMission, color: '#59c3ff' },
  timed: { cls: TimedMission, color: '#ff9f1c' },
  heat: { cls: HeatMission, color: '#ff3b4f' },
};

/** What a mission pays, in words, from the amounts in config/tuning.js. */
export function rewardText(id) {
  const R = REWARDS;
  const pay = { race: R.race, delivery: [R.delivery.base + R.delivery.condition], timed: [R.timed.gold, R.timed.silver, R.timed.bronze], heat: [R.heat] }[id].map((x) => formatMoney(x));
  return t(`m_${id}_r`, { a: pay[0], b: pay[1], c: pay[2] });
}

/**
 * Mission start markers, the intro panel, the active mission's lifecycle, rewards and best
 * records (saved). Missions themselves live in their own classes.
 */
export class MissionSystem {
  constructor(game) {
    this.game = game;
    this.providesMissionBlips = true;
    this.active = null;
    this.activeId = null;
    this.records = {};
    this.introId = null;
    this.checkpoints = [new Checkpoint(game.scene, '#ffd23f'), new Checkpoint(game.scene, '#ffd23f')];
    this.markers = {};
    for (const id in MISSIONS) {
      const m = MISSIONS[id];
      const at = MISSION_STARTS[id];
      this.markers[id] = new StartMarker(game.scene, at.x, at.z, m.color, id);
    }
    game.missions = this;
    game.bus.on('player-dead', () => this.active && this.active.fail('failWasted'));
    game.bus.on('player-busted', () => this.active && this.active.fail('failBusted'));
  }

  // ------------------------------------------------------------------ states
  /** 'locked', 'ready', 'active' or 'done'. */
  state(id) {
    if (this.activeId === id) return 'active';
    if (this.records[id]?.done) return 'done';
    return this.finished < (MISSIONS[id].needs || 0) ? 'locked' : 'ready';
  }

  /** How many different missions have been finished. */
  get finished() {
    let n = 0;
    for (const id in MISSIONS) if (this.records[id]?.done) n++;
    return n;
  }

  /** The markers in the streets show the same state as the map. */
  refreshMarkers() {
    for (const id in this.markers) this.markers[id].setState(this.state(id));
  }

  // ------------------------------------------------------------------ markers & context
  nearMarker() {
    const p = this.game.player;
    const v = p.driving;
    for (const id in MISSIONS) {
      const at = MISSION_STARTS[id];
      const r = v ? 7 : 3.6;
      if (Math.hypot(p.x - at.x, p.z - at.z) < r && (!v || v.speed < 3)) return id;
    }
    return null;
  }

  context() {
    if (this.active || !this.game.player.alive) return null;
    const p = this.game.player;
    if (p.state !== 'foot' && p.state !== 'drive') return null;
    const id = this.nearMarker();
    if (!id) return null;
    if (this.state(id) === 'locked') return { label: '', prompt: `${t('m_' + id)} — ${t('lockedBy', { n: num(MISSIONS[id].needs) })}` };
    return { label: t('start'), prompt: `${t('m_' + id)} — ${t('missionStart')}`, run: () => this.openIntro(id) };
  }

  openIntro(id) {
    this.introId = id;
    this.game.openPanel('mission');
  }

  introHTML() {
    const id = this.introId;
    const m = MISSIONS[id];
    const rec = this.records[id];
    const best = rec?.best ? `${t('bestRecord')}: ${formatTime(rec.best)}${rec.medal ? ' · ' + t(rec.medal) : ''}${rec.place ? ' · ' + t('place' + rec.place) : ''}` : t('notPlayed');
    return `
      <div class="screen screen-mission">
        <div class="panel mission-panel" style="--mc:${m.color}">
          <div class="mission-icon">${symbolSVG(id, this.state(id))}</div>
          <div class="panel-title">${t('m_' + id)}</div>
          <p class="mission-desc">${t('m_' + id + '_d')}</p>
          <div class="mission-meta">
            <div><span>${t('reward')}</span><b>${rewardText(id)}</b></div>
            <div><span>${t('bestRecord')}</span><b>${best}</b></div>
          </div>
          <div class="panel-foot">
            <button class="mbtn primary" data-act="mstart">${ICONS.play}<span>${t('start')}</span></button>
            <button class="mbtn" data-act="mcancel">${t('cancel')}</button>
          </div>
        </div>
      </div>`;
  }

  listHTML() {
    const rows = Object.keys(MISSIONS)
      .map((id) => {
        const m = MISSIONS[id];
        const rec = this.records[id];
        const state = this.state(id);
        const status = state === 'locked' ? t('lockedBy', { n: num(m.needs) }) : rec?.done ? `${t('completedTimes')}: ${rec.done}${rec.best ? ' · ' + t('bestRecord') + ' ' + formatTime(rec.best) : ''}` : t('notPlayed');
        return `<div class="mrow" style="--mc:${m.color}">
          <div class="mrow-icon">${symbolSVG(id, state)}</div>
          <div class="mrow-text"><b>${t('m_' + id)}</b><span>${status}</span></div>
          <button class="mbtn small" data-act="mgps" data-id="${id}">${ICONS.waypoint}<span>${t('gpsTo')}</span></button>
        </div>`;
      })
      .join('');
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
    if (act === 'mstart') {
      g.resume();
      this.start(this.introId);
    } else if (act === 'mcancel') {
      g.resume();
    } else if (act === 'mgps') {
      const at = MISSION_STARTS[el.dataset.id];
      g.setWaypoint(at.x, at.z);
      g.resume();
    } else if (act === 'mabort') {
      if (this.active) this.active.fail('missionAbort');
      g.resume();
    }
  }

  // ------------------------------------------------------------------ lifecycle
  start(id) {
    const g = this.game;
    if (this.active || this.state(id) === 'locked') return;
    g.clearWaypoint();
    const M = MISSIONS[id];
    this.activeId = id;
    this.active = new M.cls(this);
    this.active.id = id;
    for (const k in this.markers) this.markers[k].setVisible(false);
    g.hud.bigMessage(t('m_' + id), rewardText(id), 'mission', 2.4);
    g.audio?.play('mission-start');
    this.active.start();
    g.bus.emit('mission-start', { id });
  }

  onPass(m, reward, record, sub) {
    const g = this.game;
    const id = m.id;
    const rec = (this.records[id] = this.records[id] || { done: 0 });
    rec.done++;
    let newRecord = false;
    if (record?.best && (!rec.best || record.best < rec.best)) {
      newRecord = !!rec.best;
      Object.assign(rec, record);
    }
    g.addMoney(reward, 'mission');
    g.statsData.missions++;
    g.hud.bigMessage(t('passed'), `${sub ? sub + ' · ' : ''}+${formatMoney(reward)}${newRecord ? ' · ' + t('newRecord') : ''}`, 'passed', 4.5);
    g.audio?.play('mission-pass');
    g.fx?.burst('cash', g.player.x, (g.player.driving?.y || g.player.ch.y) + 1.5, g.player.z, 30);
    this.end();
    g.bus.emit('mission-pass', { id, reward });
    g.save.saveNow('reward');
  }

  onFail(m, reasonKey) {
    const g = this.game;
    g.hud.bigMessage(t('failed'), t(reasonKey), 'failed', 3.5);
    g.audio?.play('mission-fail');
    this.end();
    g.bus.emit('mission-fail', { id: m.id, reason: reasonKey });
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
    for (const k in this.markers) this.markers[k].setVisible(true);
    this.refreshMarkers();
  }

  update(dt) {
    const g = this.game;
    const time = g.world.time;
    for (const k in this.markers) this.markers[k].update(time, g.camRig.yaw, g.camRig.pos);
    for (const c of this.checkpoints) c.update(time);
    if (this.active && !this.active.over) this.active.update(dt);
  }

  blips(list) {
    const id = this.activeId;
    if (this.active) {
      // The next goal carries the mission's own symbol, blinking; the one after it is a dot.
      const [now, then] = this.checkpoints;
      if (then.group.visible) list.push({ x: then.x, z: then.z, type: 'dot', color: '#ffd23f', size: 7, edge: false });
      const at = now.group.visible ? now : MISSION_STARTS[id];
      list.push({ x: at.x, z: at.z, symbol: id, state: 'active', mission: id, cat: 'mission', edge: now.group.visible });
      this.active.blips(list);
      return;
    }
    for (const k in MISSIONS) list.push({ x: MISSION_STARTS[k].x, z: MISSION_STARTS[k].z, symbol: k, state: this.state(k), mission: k, cat: 'mission', edge: false });
  }

  onRespawn() {
    if (this.active) this.end();
  }

  reset() {
    if (this.active) this.end();
    this.records = {};
    this.refreshMarkers();
  }

  serialize() {
    return { missions: this.records };
  }

  load(data) {
    this.records = data?.missions && typeof data.missions === 'object' ? data.missions : {};
    this.refreshMarkers();
  }
}

export { TIMED_MEDALS };
