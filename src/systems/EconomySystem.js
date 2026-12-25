import * as THREE from 'three';
import { SERVICES, QUARTERS, groundHeightAt, waterDepthAt, onRoad, inWorld } from '../world/CityLayout.js';
import { pointInCollider } from '../physics/Collision.js';
import { t, addStrings, num } from '../core/i18n.js';
import { formatMoney } from '../core/math.js';
import { VEHICLES } from '../vehicles/VehicleCatalog.js';
import { PLACES, SHOPS } from '../config/names.js';
import { StartMarker } from '../missions/Markers.js';
import { HOME, PAINTS, PRICES, REWARDS } from '../config/tuning.js';

addStrings('en', {
  svcRefuel: 'Refuel',
  svcRepair: 'Repair & respray',
  svcHome: 'Save and rest',
  homeRested: 'Saved. You rested {n} hours',
  homeWanted: 'The police are after you: you cannot go home',
  homeMission: 'Finish the mission first',
  svcHeal: 'Treatment (full health)',
  tankFull: 'Tank is full',
  healthFull: 'Health is full',
  refueled: 'Refuelled',
  repaired: 'Repaired and resprayed',
  wantedCleared: 'New paint — the cops lost track of you',
  copsWatching: 'The cops saw you go in — still wanted',
  healed: 'Feeling better',
  stashFound: 'Cash stash {n}/{total}',
  escapeBonus: 'Escape bonus',
  driftBank: 'Drift',
  driftFailed: 'Drift failed',
  stopCar: 'Stop the car',
});
addStrings('fa', {
  svcRefuel: 'سوخت‌گیری',
  svcRepair: 'تعمیر و رنگ',
  svcHome: 'ذخیره و استراحت',
  homeRested: 'ذخیره شد. {n} ساعت استراحت کردی',
  homeWanted: 'پلیس دنبالت است؛ الان نمی‌شود رفت خانه',
  homeMission: 'اول مأموریت را تمام کن',
  svcHeal: 'درمان (سلامتی کامل)',
  tankFull: 'باک پر است',
  healthFull: 'سلامتی کامل است',
  refueled: 'باک پر شد',
  repaired: 'تعمیر و رنگ شد',
  wantedCleared: 'رنگ جدید — پلیس ردت را گم کرد',
  copsWatching: 'پلیس دید وارد شدی — هنوز تحت تعقیبی',
  healed: 'حالت بهتر شد',
  stashFound: 'پول مخفی {n}/{total}',
  escapeBonus: 'جایزه فرار',
  driftBank: 'دریفت',
  driftFailed: 'دریفت از دست رفت',
  stopCar: 'ماشین را نگه دار',
});

/** Neighbourhoods with hidden money; each spot is nudged to the nearest free ground at start-up. */
const STASH_SPOTS = [
  ['darband', 400],
  ['tajrish', 200],
  ['kan', 250],
  ['ekbatan', 150],
  ['valiasr', 200],
  ['bazaar', 150],
  ['shahrrey', 300],
  ['yaftabad', 250],
  ['tehranpars', 300],
  ['afsarieh', 350],
  ['vanak', 250],
  ['vardavard', 300],
].map(([id, value]) => {
  const q = QUARTERS.find((k) => k.id === id);
  return [q.x, q.z, value];
});

/**
 * Money sinks and sources: the gas station, the garage (repair, respray, clears the wanted
 * level when unseen), the 24/7 store and the hospital, all through the context action button;
 * hidden cash stashes; drift scoring that pays out; and a bonus for shaking off the police.
 */
export class EconomySystem {
  constructor(game) {
    this.game = game;
    this.collected = new Set();
    this.drift = { active: false, points: 0, time: 0, calm: 0, mult: 1 };
    this.lastStars = 0;
    this.buildStashes();
    const home = SERVICES.find((s) => s.kind === 'home');
    this.homeMark = new StartMarker(game.scene, home.x, home.z, '#49d17a', 'home');
    this.homeMark.group.scale.setScalar(0.65);
    game.bus.on('wanted', ({ stars, reason }) => {
      if (stars > 0) this.lastStars = stars;
      else if (reason === 'lost' && this.lastStars > 0) {
        const bonus = REWARDS.escape[this.lastStars];
        game.addMoney(bonus, 'escape');
        game.hud.toast(`${t('escapeBonus')} +${formatMoney(bonus)}`, 'money', 2600);
        this.lastStars = 0;
      } else this.lastStars = 0;
    });
    game.bus.on('impact', ({ v, speed }) => {
      if (this.drift.active && v === game.player.driving && speed > 5) this.failDrift();
    });
  }

  // ------------------------------------------------------------------ cash stashes
  buildStashes() {
    const g = this.game;
    const bills = new THREE.BoxGeometry(0.5, 0.18, 0.28);
    const band = new THREE.BoxGeometry(0.12, 0.19, 0.29);
    const billMat = new THREE.MeshLambertMaterial({ color: '#4fd16b', emissive: '#1f7a35', emissiveIntensity: 0.6 });
    const bandMat = new THREE.MeshLambertMaterial({ color: '#f4f1e8' });
    const ringMat = new THREE.MeshBasicMaterial({ color: '#59ff8a', transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
    const ringGeo = new THREE.RingGeometry(0.55, 0.85, 20).rotateX(-Math.PI / 2);
    this.stashes = STASH_SPOTS.map(([x0, z0, value], id) => {
      const [x, z] = this.freeSpot(x0, z0);
      const grp = new THREE.Group();
      const stack = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(bills, billMat);
        b.position.y = i * 0.19;
        b.rotation.y = i * 0.25;
        const bd = new THREE.Mesh(band, bandMat);
        bd.position.copy(b.position);
        bd.rotation.copy(b.rotation);
        stack.add(b, bd);
      }
      stack.position.y = 0.55;
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.03;
      grp.add(stack, ring);
      const y = groundHeightAt(x, z);
      grp.position.set(x, y, z);
      grp.visible = false;
      g.scene.add(grp);
      return { id, x, y, z, value, grp, stack };
    });
  }

  /** Nearest spot to (x, z) clear of static colliders, off the road and out of the water. */
  freeSpot(x, z) {
    const phys = this.game.physics;
    const ok = (px, pz) => {
      if (onRoad(px, pz) || waterDepthAt(px, pz) > 0.1 || !inWorld(px, pz, 2)) return false;
      const list = phys.queryStatic(px - 1.2, pz - 1.2, px + 1.2, pz + 1.2, []);
      for (const c of list) if (c.yMax > groundHeightAt(px, pz) + 0.35 && !c.noCharacter && pointInCollider(c, px, pz, 0.9)) return false;
      return true;
    };
    if (ok(x, z)) return [x, z];
    for (let r = 1; r <= 12; r += 1) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        if (ok(px, pz)) return [px, pz];
      }
    }
    return [x, z];
  }

  updateStashes(dt) {
    const g = this.game;
    const p = g.player;
    const reach = p.driving ? 3.2 : 1.6;
    const time = g.world.time;
    for (const s of this.stashes) {
      if (this.collected.has(s.id)) {
        s.grp.visible = false;
        continue;
      }
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      s.grp.visible = d < 70;
      if (!s.grp.visible) continue;
      s.stack.rotation.y = time * 1.8;
      s.stack.position.y = 0.55 + Math.sin(time * 2.4 + s.id) * 0.1;
      if (d < reach && p.alive && (p.state === 'foot' || p.state === 'drive')) this.collect(s);
    }
  }

  collect(s) {
    const g = this.game;
    this.collected.add(s.id);
    s.grp.visible = false;
    g.statsData.stashes = this.collected.size;
    g.addMoney(s.value, 'stash');
    g.fx?.burst('cash', s.x, s.y + 0.8, s.z, 26);
    g.audio?.play('cash');
    g.hud.toast(`${t('stashFound', { n: this.collected.size, total: this.stashes.length })}  +${formatMoney(s.value)}`, 'money', 2600);
    g.save.saveNow('reward');
  }

  // ------------------------------------------------------------------ services
  /** The service zone the player is in, with what it offers right now. */
  context() {
    const g = this.game;
    const p = g.player;
    if (!p.alive) return null;
    const v = p.driving;
    for (const s of SERVICES) {
      if (Math.hypot(p.x - s.x, p.z - s.z) > s.r) continue;
      if (s.vehicle !== !!v) continue;
      if (p.state !== 'drive' && p.state !== 'foot') continue;
      switch (s.kind) {
        case 'fuel': {
          if (v.fuel > 0.98) return { label: '', prompt: t('tankFull') };
          const cost = Math.max(2, Math.ceil((1 - v.fuel) * PRICES.fuelFull));
          return this.offer(`${t('svcRefuel')} — ${formatMoney(cost)}`, cost, () => this.refuel(v, cost), v);
        }
        case 'repair': {
          const stars = g.police?.stars || 0;
          const cost = PRICES.repairBase + Math.round((1000 - v.health) * PRICES.repairPerDamage) + stars * PRICES.repairPerStar;
          return this.offer(`${t('svcRepair')} — ${formatMoney(cost)}`, cost, () => this.repair(v, cost), v);
        }
        case 'shop':
          return { label: t('foodOpen'), prompt: `${SHOPS.mart} — ${t('foodOpen')}`, run: () => this.game.openPanel('food') };
        case 'heal':
          return this.offer(`${t('svcHeal')} — ${formatMoney(PRICES.hospital)}`, PRICES.hospital, () => this.heal(100, PRICES.hospital));
        case 'home':
          return { label: t('hmEnter'), prompt: `${PLACES.home} — ${t('hmEnter')}`, run: () => g.home.enter() };
        default:
          break;
      }
    }
    return null;
  }

  offer(prompt, cost, run, vehicle = null) {
    return {
      label: formatMoney(cost),
      prompt,
      run: () => {
        if (vehicle && vehicle.speed > 2.5) {
          this.game.hud.toast(t('stopCar'), 'bad', 1400);
          return;
        }
        run();
      },
    };
  }

  refuel(v, cost) {
    const g = this.game;
    if (g.money <= 0) return g.hud.toast(t('noMoney'), 'bad');
    const pay = Math.min(cost, g.money);
    g.addMoney(-pay, 'fuel');
    v.fuel = Math.min(1, v.fuel + pay / PRICES.fuelFull);
    g.audio?.play('refuel', v.x, v.z);
    g.hud.toast(`${t('refueled')}  -${formatMoney(pay)}`, 'fuel', 1800);
    g.bus.emit('service', { kind: 'fuel' });
  }

  repair(v, cost) {
    const g = this.game;
    if (!g.spend(cost)) return;
    v.health = 1000;
    v.burning = 0;
    v.fixGlass();
    const spec = VEHICLES[v.model];
    const choices = (v.police ? spec.colors : PAINTS).filter((c) => c !== v.color);
    if (choices.length) v.setPaint(choices[Math.floor(Math.random() * choices.length)]);
    if (v.ownedCar) g.dealer.owned[v.ownedCar] = v.color;
    g.fx?.burst('smoke', v.x, v.y + 1, v.z, 16, { spread: 2 });
    g.audio?.play('repair', v.x, v.z);
    const police = g.police;
    if (police && police.stars > 0) {
      if (police.seen) g.hud.toast(t('copsWatching'), 'bad', 2600);
      else {
        police.clear('respray');
        g.hud.toast(t('wantedCleared'), 'good', 2600);
      }
    } else g.hud.toast(`${t('repaired')}  -${formatMoney(cost)}`, 'repair', 2000);
    g.bus.emit('service', { kind: 'repair' });
    g.save.saveNow('reward');
  }

  /** In bed at home: full health, a few hours pass, and the game is saved. */
  rest() {
    const g = this.game;
    if (g.police?.stars > 0) return g.hud.toast(t('homeWanted'), 'bad', 2200);
    if (g.missions?.active) return g.hud.toast(t('homeMission'), 'bad', 2200);
    g.player.heal(100);
    g.world.hours = (g.world.hours + HOME.restHours) % 24;
    g.audio?.play('door', g.player.x, g.player.z);
    g.save.saveNow('home');
    g.hud.toast(t('homeRested', { n: num(HOME.restHours) }), 'good', 2600);
    g.bus.emit('service', { kind: 'home' });
  }

  heal(amount, cost) {
    const g = this.game;
    const p = g.player;
    if (p.health >= 99.5) return g.hud.toast(t('healthFull'), '', 1400);
    if (!g.spend(cost)) return;
    p.heal(amount);
    g.audio?.play('buy');
    g.hud.toast(`${t('healed')}  -${formatMoney(cost)}`, 'heart', 1800);
    g.bus.emit('service', { kind: 'heal' });
  }

  // ------------------------------------------------------------------ drifting
  updateDrift(dt) {
    const g = this.game;
    const v = g.player.driving;
    const d = this.drift;
    if (!v || v.wrecked) {
      if (d.active) this.bankDrift();
      return;
    }
    const sp = v.speed;
    const drifting = sp > 7 && v.slip > 0.3 && v.forward > 3 && v.slip < 1.4;
    if (drifting) {
      d.active = true;
      d.calm = 0;
      d.time += dt;
      d.mult = Math.min(5, 1 + Math.floor(d.time / 2));
      d.points += sp * (v.slip - 0.2) * dt * 20 * d.mult;
    } else if (d.active) {
      d.calm += dt;
      if (d.calm > 0.8) this.bankDrift();
    }
    g.hud.setDrift(d.active ? Math.round(d.points) : 0, d.mult);
  }

  bankDrift() {
    const g = this.game;
    const d = this.drift;
    const pts = Math.round(d.points);
    if (pts >= 150) {
      const cash = Math.round(pts / REWARDS.driftPointsPerDollar);
      g.addMoney(cash, 'drift');
      g.hud.toast(`${t('driftBank')} ${num(pts)}  +${formatMoney(cash)}`, 'money', 2000);
      g.audio?.play('cash');
      if (pts > g.statsData.bestDrift) g.statsData.bestDrift = pts;
    }
    this.resetDrift();
  }

  failDrift() {
    if (this.drift.points > 150) this.game.hud.toast(t('driftFailed'), 'bad', 1400);
    this.resetDrift();
  }

  resetDrift() {
    Object.assign(this.drift, { active: false, points: 0, time: 0, calm: 0, mult: 1 });
    this.game.hud.setDrift(0, 1);
  }

  // ------------------------------------------------------------------ system hooks
  update(dt) {
    this.homeMark.group.visible = !this.game.home.on; // (or it would shine in at the windows)
    this.homeMark.update(this.game.world.time, this.game.camRig.yaw, this.game.camRig.pos);
    this.updateStashes(dt);
    this.updateDrift(dt);
  }

  blips(list) {
    // Stashes only show up on the radar when you're close.
    const p = this.game.player;
    for (const s of this.stashes) {
      if (this.collected.has(s.id)) continue;
      if (Math.hypot(s.x - p.x, s.z - p.z) < 35) list.push({ x: s.x, z: s.z, type: 'dot', color: '#59ff8a', size: 3.5, edge: false });
    }
  }

  onRespawn() {
    this.resetDrift();
  }

  reset() {
    this.collected.clear();
    this.resetDrift();
  }

  serialize() {
    return { stashes: [...this.collected] };
  }

  load(data) {
    this.collected = new Set(data?.stashes || []);
    this.game.statsData.stashes = this.collected.size;
  }
}
