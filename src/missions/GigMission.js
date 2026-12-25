import { StoryMission, freshMemory } from './StoryMission.js';
import { prepareStoryCast } from './Actor.js';
import { PROPS } from './props.js';
import { kerbStop, standSpot } from './stops.js';
import { GIG_RIDES, stagesOf } from './orders.js';
import { GIGS } from '../config/tuning.js';
import { VEHICLES } from '../vehicles/VehicleCatalog.js';
import { addStrings, t } from '../core/i18n.js';
import taxi from './data/taxi.js';
import vanet from './data/vanet.js';
import courier from './data/courier.js';

addStrings('en', {
  gigBoard: 'Get in: {ride}',
  gigRest: 'Looking for the next order…',
  gigFuel: 'Fuel is low: the petrol station is on the map',
});
addStrings('fa', {
  gigBoard: 'سوار {ride} شو',
  gigRest: 'سفارش بعدی در راه است…',
  gigFuel: 'بنزین کم است؛ پمپ‌بنزین روی نقشه است',
});

/** What of the mission files an endless job keeps: the gauges, the clocks and what can go wrong. */
const RULES = {
  taxi: { data: taxi, color: taxi.ride.color },
  // (Late is not lost here, it only costs; and crates may break until none is left.)
  vanet: { data: { ...vanet, gauge: { ...vanet.gauge, late: 1.2 }, lose: { broken: 99 } }, color: vanet.ride.color, prop: 'crates' },
  courier: { data: courier, color: courier.ride.color, prop: 'foodbox' },
};

/** What goes wrong with one order only: the customer is gone, the work goes on. */
const ORDER_LOST = new Set(['failPassenger', 'failTip', 'failCold', 'failCargo', 'failTime', 'failTest']);

/**
 * Work from the phone: one order after the other, for as long as the player likes. Each is played
 * with the stages of the story's jobs; what is different is what happens around them.
 */
export class GigMission extends StoryMission {
  constructor(sys, kind, order) {
    const { data } = RULES[kind];
    super(sys, { ...data, stages: [], pay: null, brief: null, end: null, traffic: 0, night: false });
    this.gig = kind;
    this.order = order;
    this.done = 0;
    this.earned = 0;
  }

  start() {
    const { game: g, gig } = this;
    const p = g.player;
    this.mem = freshMemory(this.data);
    this.index = 0;
    const own = p.driving;
    if (own && GIG_RIDES[gig].includes(own.model) && !own.wrecked) {
      this.ride = own;
      own.stray = false;
    } else {
      const at = this.freeKerb();
      const model = GIG_RIDES[gig][0];
      const { color } = RULES[gig];
      this.ride = this.spawnCar(model, at.x, at.z, at.h, color ? { color } : {});
    }
    this.ride.reservedBy = null;
    const { prop } = RULES[gig];
    if (prop) {
      this.prop = new PROPS[prop](this.ride, GIGS.vanet.crates[1]);
      this.prop.set([]);
    }
    this.offs = [
      g.bus.on('impact', (e) => e.v === this.ride && this.onHit(e.speed, e)),
      g.bus.on('crime', (e) => this.onCrime(e)),
    ];
    this.take(this.order, { do: 'board', goal: null });
  }

  /** Where the lent vehicle waits: at a kerb near by, where nothing stands. */
  freeKerb() {
    const { game: g } = this;
    const { x, z } = g.player;
    let best = null;
    let bd = Infinity;
    for (let r = 10; r <= 46; r += 9) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const s = kerbStop(g.world.roads, x + Math.sin(a) * r, z + Math.cos(a) * r);
        const d = Math.hypot(s.x - x, s.z - z);
        if (d < 5 || d >= bd || !g.vehicles.isClear(s.x, s.z, 5)) continue;
        best = s;
        bd = d;
      }
      if (best) break;
    }
    return best || kerbStop(g.world.roads, x, z);
  }

  /** The next order, after `first` (getting in, or a short rest). */
  take(order, first = { do: 'rest' }) {
    this.order = order;
    this.data.stages = [first, ...stagesOf(order)];
    if (order.crates) this.data.crates = order.crates;
    this.mem = freshMemory(this.data);
    this.safe = false;
    this.sour = 0;
    this.index = 0;
    prepareStoryCast([order.who, order.loader].filter(Boolean));
    this.enter();
  }

  /** On the way to the customer, nothing has begun yet: another order can still be had instead. */
  get canSwap() {
    return this.index < 2 && !this.over && !this.st.actor?.v && !this.st.n;
  }

  swap(order) {
    if (!this.canSwap) return;
    this.clear();
    this.take(order, this.stage.do === 'board' ? this.stage : { do: 'rest' });
  }

  get patience() {
    return GIGS.patience;
  }

  /** (Nothing to go on from: whoever stops working has finished.) */
  save() {}

  setClock(stop) {
    if (!this.stage.calm) super.setClock(stop);
  }

  /** How well the order went, 0..1. */
  quality() {
    const { mem, gig } = this;
    const mark = mem.marks.at(-1) ?? 0;
    // Half of the heat is what an ordinary ride keeps; pottery that comes too late is worth less.
    if (gig === 'courier') return Math.min(1, mark / 0.5);
    return gig === 'vanet' ? mark * (0.5 + mem.gauge / 200) : mark;
  }

  win() {
    const { order } = this;
    const q = this.quality();
    this.clear();
    this.done++;
    const { next, pay } = this.game.gigs.done(this, order, q);
    this.earned += pay;
    if (order.kind !== 'courier' && order.bye && q >= 0.6) this.sys.speak([order.who, order.bye]);
    this.take(next);
  }

  fail(reason) {
    if (this.over) return;
    this.over = true;
    // (Called from the middle of a stage: what follows from it waits until that is through.)
    if (ORDER_LOST.has(reason)) this.spoiled = reason;
    else this.game.gigs.ended(this, reason);
  }

  lateUpdate(dt) {
    super.lateUpdate(dt);
    if (!this.spoiled) return;
    const reason = this.spoiled;
    this.spoiled = null;
    this.over = false;
    this.clear();
    this.take(this.game.gigs.lost(this, reason));
  }

  /** Puts away what belongs to the order that is over. */
  clear() {
    const { st } = this;
    const a = this.passenger;
    this.passenger = null;
    if (a) {
      if (a.act === 'sit' && a.ok) {
        // Out they get, and off they go.
        this.leaving.push(a);
        a.alight(() => {
          const s = this.stop([this.ride.x, this.ride.z]);
          const to = standSpot(this.game, s);
          a.walkTo(to.x, to.z, 1.6, 0.6, () => a.letGo());
        });
      } else a.letGo();
    }
    for (const k of [st, ...(st.stops || [])]) {
      if (!k.actor) continue;
      k.actor.gesture = null;
      k.actor.byeT = 0.01;
      this.leaving.push(k.actor);
      k.actor = null;
    }
    this.sys.hideDrops();
    this.prop?.set([]);
  }

  update(dt) {
    super.update(dt);
    if (this.over) return;
    const low = this.ride.fuel < 0.15;
    if (low && !this.told) this.game.hud.toast(t('gigFuel'), 'bad', 4200);
    this.told = low;
  }

  showGoal(g, s) {
    if (s.do !== 'board') return super.showGoal(g, s);
    g.hud.setObjective(t('gigBoard', { ride: VEHICLES[this.ride.model].name }));
    g.hud.setMissionTimer('');
  }

  cleanup() {
    super.cleanup();
    this.ride.reservedBy = null;
  }
}
