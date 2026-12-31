import * as THREE from 'three';
import { VEHICLES, BIKES } from '../vehicles/VehicleCatalog.js';
import { EventBus } from '../core/EventBus.js';
import { Settings } from '../core/Settings.js';
import { SaveSystem } from '../core/SaveSystem.js';
import { setLanguage, t, carName } from '../core/i18n.js';
import { clamp } from '../core/math.js';
import { Input } from '../input/Input.js';
import { Engine } from './Engine.js';
import { World } from './World.js';
import { VehicleSystem } from '../vehicles/Vehicle.js';
import { CabinLive } from '../vehicles/CabinLive.js';
import { VehicleManager } from '../vehicles/VehicleManager.js';
import { warmBikeModels, bikeInfo } from '../vehicles/BikeModels.js';
import { warmRiders } from '../vehicles/Riders.js';
import { wheelKinds, warmVehicleModels } from '../vehicles/VehicleModels.js';
import { Player } from '../entities/Player.js';
import { CameraRig } from '../camera/CameraRig.js';
import { HUD } from '../ui/HUD.js';
import { Menus } from '../ui/Menus.js';
import { TouchControls } from '../ui/TouchControls.js';
import { viewport } from '../ui/Viewport.js';
import { Character, setFooting, setViewer } from '../entities/Character.js';
import * as CharacterModel from '../entities/CharacterModel.js';
import { loadPeople } from '../entities/People.js';
import { loadBakedLight } from '../world/BakedLight.js';
import { loadCarPack } from '../vehicles/CarAssets.js';
import { loadHeroAsset, heroMaterials, prepareHero, HERO_WET } from '../entities/HeroModel.js';
import { WEAPONS, createWeaponMesh, holdWeapon, wearGuns, showGun, showWorn, setWeaponEnvMap } from '../combat/Weapons.js';
import { MapRenderer } from '../ui/Minimap.js';
import { AudioSystem } from '../audio/Audio.js';
import { VehicleEffects } from '../systems/VehicleEffects.js';
import { ShootingRange } from '../systems/ShootingRange.js';
import { HomeSystem } from '../systems/HomeSystem.js';
import { EconomySystem } from '../systems/EconomySystem.js';
import { WardrobeSystem } from '../systems/WardrobeSystem.js';
import { DealerSystem } from '../systems/DealerSystem.js';
import { MissionSystem } from '../missions/MissionSystem.js';
import { Actor, prepareStoryCast } from '../missions/Actor.js';
import { STORY_MISSIONS } from '../missions/data/index.js';
import { Talk } from '../ai/Talk.js';
import { TrafficSystem } from '../ai/TrafficSystem.js';
import { PedSystem } from '../ai/PedSystem.js';
import { Beasts } from '../ai/Beasts.js';
import { PoliceSystem } from '../ai/PoliceSystem.js';
import { ChaosSystem } from '../ai/ChaosSystem.js';
import { CombatSystem } from '../combat/CombatSystem.js';
import { Backpack } from '../pack/Backpack.js';
import { Phone } from '../ui/Phone.js';
import { Gigs } from '../missions/Gigs.js';
import { Weather } from '../fx/Weather.js';
import { MODEL_DEFS } from '../vehicles/VehicleModels.js';
import { Under } from '../fx/Under.js';
import { NightLights } from './NightLights.js';
import { formatMoney } from '../core/i18n.js';
import { MAP_PLACES } from '../ui/MapPlaces.js';
import * as Layout from '../world/CityLayout.js';
import { SHOPS } from '../config/names.js';
import { landmarkAt } from '../world/Sites.js';
import { MAP_ID, POI, districtAt, streetNameAt, inReach, waterDepthAt } from '../world/CityLayout.js';
import { LOOK, PRICES, RIDING } from '../config/tuning.js';

const START_MONEY = PRICES.startMoney;

/**
 * Top-level orchestrator: owns the engine, world, player, vehicles, camera and UI, runs the
 * main loop and the game state machine (loading -> menu -> playing <-> paused).
 * Feature systems (traffic, police, missions, audio...) plug in through `this.systems`.
 */
const _sunC = new THREE.Color();
const _skyC = new THREE.Color();
const _lp = new THREE.Vector3();

export class Game {
  constructor(root) {
    this.root = root;
    this.bus = new EventBus();
    this.settings = new Settings(this.bus);
    setLanguage(this.settings.get('language'));
    viewport.setFlip(this.settings.get('landscapeFlip'));
    this.save = new SaveSystem(this.bus);
    this.input = new Input();
    this.state = 'loading';
    this.godMode = false;
    this.audio = null;
    this.systems = []; // { update(dt), reset?(), serialize?(), load?(data) }
    this.money = START_MONEY;
    this.wanted = 0;
    this.waypoint = null;
    this.route = null;
    this.routeTimer = 0;
    this.statsData = { playTime: 0, distance: 0, bestDrift: 0, missions: 0, stashes: 0 };
    this.ctxTimer = 0;
    this.areaTimer = 0;
    this.area = '';
    this.street = '';
    this.last = 0;
    this.focus = new THREE.Vector3();
    this.frustum = new THREE.Frustum();
    this._pm = new THREE.Matrix4();
    this._sphere = new THREE.Sphere();
    this.camPos = new THREE.Vector3();
    this.frame = this.frame.bind(this);
  }

  // ------------------------------------------------------------------ boot
  async init() {
    const root = this.root;
    this.glRoot = document.createElement('div');
    this.glRoot.className = 'gl-root';
    this.uiRoot = document.createElement('div');
    this.uiRoot.className = 'ui-root';
    root.append(this.glRoot, this.uiRoot);
    this.menus = new Menus(this.uiRoot, this);
    this.menus.showLoading();
    try {
      // The hero's high-detail model downloads while the city is built.
      const heroAsset = loadHeroAsset();
      const people = loadPeople();
      loadBakedLight();
      const cars = loadCarPack();
      await this.loadFonts();
      this.engine = new Engine(this.glRoot, this.settings);
      this.engine.onShed = () => this.applyQuality(true);
      this.scene = this.engine.scene;
      this.camera = this.engine.camera;
      this.world = new World(this.engine, this.settings);
      this.physics = this.world.physics;
      setFooting(this.physics);
      setViewer(this.camera.position);
      CharacterModel.setPeopleLow(this.settings.level === 'low');
      await this.world.build('Russo One', (p) => this.menus.setProgress(p));
      const q = this.settings.preset;
      await people; // (the riders are made of them)
      await cars;
      warmVehicleModels();
      warmBikeModels();
      warmRiders([...BIKES, 'gasht'], bikeInfo);
      this.vehicleSystem = new VehicleSystem(this.scene, this.world.mats, q, wheelKinds());
      this.weather = new Weather(this.scene, this.world.mats);
      this.weather.setQuality(q);
      this.weather.setStaticLights([...this.world.props.lampLights(), ...this.world.city.lightSpots]);
      this.lights = new NightLights(this);
      this.under = new Under(this.scene);
      this.weather.setNow(0);
      this.weather.setMode(this.settings.get('weather'));
      this.engine.mirror.at = this.world.mats.wet;
      this.world.sky.onEnvChange = (tex) => {
        this.vehicleSystem.setEnvMap(tex);
        setWeaponEnvMap(tex);
        this.combat?.ejecta?.setEnvMap(tex);
        this.world.mats.setEnvMap(tex);
        for (const hm of [CharacterModel.heroMaterial(), ...heroMaterials()]) {
          if (!hm.envMap) hm.needsUpdate = true;
          hm.envMap = tex;
        }
      };
      this.vehicles = new VehicleManager(this, this.vehicleSystem);
      this.cabin = new CabinLive();
      await heroAsset;
      if (this.world.sky.envMap) this.world.sky.onEnvChange(this.world.sky.envMap);
      this.player = new Player(this);
      this.camRig = new CameraRig(this.camera, this.physics, this.settings);
      this.camRig.far = !!this.settings.get('cameraFar');
      this.camRig.cockpit = !!this.settings.get('cameraCockpit');
      this.mapRenderer = new MapRenderer(this.physics);
      this.hud = new HUD(this.uiRoot, this);
      this.hud.initMinimap(this.mapRenderer);
      this.touch = new TouchControls(this.uiRoot, this.input, this.settings);
      this.touch.setVisible(false);
      this.touch.setMode('foot');
      this.bindPhysics();
      this.bindEvents();
      this.vehicles.populateParked(this.world.city, POI);
      this.player.spawn(POI.spawn.x, POI.spawn.z, POI.spawn.heading);
      this.player.ch.setVisible(false);
      this.installSystems();
      // People, officers and the hero's lighter models are built now, not while playing.
      await this.peds.prepareCast(() => new Promise((r) => setTimeout(r)));
      prepareStoryCast(STORY_MISSIONS.map((m) => m.giver));
      this.police.prepareOfficers(q.policeCap + 2);
      this.chaos.prepare();
      if (this.player.ch.mesh.userData.hero) prepareHero(this.player.ch.look);
      this.menus.setProgress(1);
      this.beasts.prepare();
      // Warm up shaders with one render before showing the menu.
      this.world.update(0.016, this.focus.set(POI.plaza.x, 0, POI.plaza.z), this.focus, false);
      this.camRig.updateMenu(0, POI.plaza);
      this.engine.compile();
      this.engine.render();
      this.beasts.clear();
      this.beasts.lateUpdate();
      this.state = 'menu';
      this.menus.show('start');
      this.last = performance.now();
      requestAnimationFrame(this.frame);
      window.__game = this;
      this.bus.emit('ready');
    } catch (err) {
      console.error(err);
      this.menus.showError(String(err && err.message ? err.message : err));
    }
  }

  /** Feature systems. Each may implement update, lateUpdate, reset, serialize, load, blips, context, onRespawn. */
  installSystems() {
    this.audio = new AudioSystem(this);
    this.audio.voices.load();
    this.audio.samples.load();
    this.effects = new VehicleEffects(this);
    this.talk = new Talk(this);
    this.traffic = new TrafficSystem(this);
    this.peds = new PedSystem(this);
    this.police = new PoliceSystem(this);
    this.chaos = new ChaosSystem(this);
    this.combat = new CombatSystem(this);
    if (this.world.sky.envTarget) this.combat.ejecta.setEnvMap(this.world.sky.envTarget.texture);
    this.economy = new EconomySystem(this);
    this.wardrobe = new WardrobeSystem(this);
    this.dealer = new DealerSystem(this);
    this.missions = new MissionSystem(this);
    this.range = new ShootingRange(this);
    this.beasts = new Beasts(this);
    this.pack = new Backpack(this);
    this.gigs = new Gigs(this);
    this.phone = new Phone(this);
    this.home = new HomeSystem(this);
    this.systems.push(this.home, this.talk, this.effects, this.traffic, this.peds, this.police, this.chaos, this.combat, this.missions, this.economy, this.wardrobe, this.dealer, this.range, this.beasts, this.pack, this.gigs);
  }

  async loadFonts() {
    if (!document.fonts?.load) return;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    try {
      await Promise.race([Promise.all([document.fonts.load('64px "Russo One"'), document.fonts.load('16px "Vazirmatn"', 'آ'), document.fonts.load('700 38px "Vazirmatn"', 'میدان'), document.fonts.load('38px "Vazirmatn Heavy"', 'میدان')]), wait(2500)]);
    } catch (_) {
      /* fall back to system fonts */
    }
  }

  bindPhysics() {
    this.physics.onVehicleImpact = (v, other, speed, px, pz, kind) => {
      if (v.bike) this.bikeCrash(v, other, speed, px, pz);
      if (speed > 3) v.damage((speed - 3) * (kind === 'vehicle' ? 9 : 7));
      if (v.driver === 'player') {
        this.camRig.shake(Math.min(0.7, speed * 0.045));
        if (speed > 6 && this.settings.get('vibration')) navigator.vibrate?.(Math.min(80, speed * 4));
        if (speed > 10 && !v.bike) this.player.hurt(Math.min(12, (speed - 10) * 0.6), 'crash');
      }
      this.bus.emit('impact', { v, other, speed, x: px, z: pz, kind });
    };
    this.physics.onCharacterHit = (ch, v, speed, nx, nz) => {
      if (ch === this.player.ch) {
        if (this.player.state !== 'foot') return;
        this.player.knock(v.vx * 0.6 - nx * 3, v.vz * 0.6 - nz * 3, 2 + speed * 0.12);
        this.player.hurt(Math.min(60, speed * 2.4), 'vehicle');
      }
      this.bus.emit('character-hit', { ch, v, speed, nx, nz });
    };
  }

  /** A motorcycle hits something (or is hit): hard enough, and the rider comes off. */
  bikeCrash(v, other, speed, px, pz) {
    if (v.fallen || v.steady) return;
    const rider = v.driver;
    if (!rider) {
      if (speed > RIDING.tipAt && !v.holding && !v.reservedBy) v.fall();
      return;
    }
    if (speed < RIDING.throwAt) return;
    // On over the bars with most of the speed from before the crash.
    const sp = Math.hypot(v.vx0, v.vz0);
    let vx = v.vx0 * 0.55 + v.vx * 0.3;
    let vz = v.vz0 * 0.55 + v.vz * 0.3;
    let vy = Math.min(6.2, 2.4 + sp * 0.25);
    if (other?.info && other.height > 1.6 && v.vx0 * (px - v.x) + v.vz0 * (pz - v.z) > 0) {
      // Too tall to fly over (a van, a pickup): off its side and back onto the road.
      vx = -v.vx0 * 0.14;
      vz = -v.vz0 * 0.14;
      vy = 2.2;
    }
    const side = (px - v.x) * Math.cos(v.h) - (pz - v.z) * Math.sin(v.h) > 0 ? -1 : 1;
    if (rider === 'player') {
      const p = this.player;
      if (p.state !== 'drive' || p.locked) return;
      p.throwOff(vx, vz, vy);
      p.hurt(Math.min(45, (speed - 5) * 2.4), 'crash');
      this.camRig.shake(0.35);
    } else {
      v.setDriverVisible(false);
      v.driver = null;
      v.ai = null;
      v.throttle = v.brake = v.steer = 0;
      v.handbrake = false;
      v.stray = true;
      this.bus.emit('rider-thrown', { v, npc: rider, vx, vz, vy, speed });
    }
    v.fall(side);
  }

  bindEvents() {
    this.bus.on('settings', ({ key, value }) => this.onSetting(key, value));
    this.bus.on('saved', ({ reason }) => {
      if (reason === 'auto' || reason === 'reward') this.hud.toast(t('saved'), 'saved', 1200);
    });
    this.bus.on('player-dead', () => this.onPlayerDead());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && this.state === 'playing') this.pause();
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.state === 'paused' && this.menus.current === 'pause') this.resume();
    });
    const fsChange = () => {
      if (this.state === 'menu' || this.state === 'paused') this.menus.rerender();
      setTimeout(() => this.engine.resize(), 120);
    };
    document.addEventListener('fullscreenchange', fsChange);
    document.addEventListener('webkitfullscreenchange', fsChange);
  }

  /** Re-applies the graphics preset (chosen in settings or lowered by the frame-rate guard). */
  applyQuality(keepScale = false) {
    const scale = this.engine.dynScale;
    this.engine.applyQuality();
    if (keepScale) this.engine.setScale(scale);
    else this.engine.resetPace();
    this.world.applyQuality();
    if (this.vehicleSystem) this.vehicleSystem.beams = !!this.settings.preset.beams;
    // The player's model detail follows the preset (rebuilt in the same outfit).
    const ch = this.player?.ch;
    const lod = this.settings.preset.heroLod || 0;
    if (ch?.mesh?.userData.hero && (ch.mesh.userData.lod || 0) !== lod) {
      ch.mesh.userData.lod = lod;
      ch.setLook(ch.look);
    }
    CharacterModel.setPeopleLow(this.settings.level === 'low');
    this.weather?.setQuality(this.settings.preset);
    this.bus.emit('quality', this.settings.preset);
  }

  onSetting(key, value) {
    if (key === 'landscapeFlip') {
      viewport.setFlip(value);
    } else if (key === 'quality') {
      this.settings.shed = 0;
      this.applyQuality();
    } else if (key === 'dynamicRes' && !value && this.settings.shed) {
      this.settings.shed = 0;
      this.applyQuality();
    } else if (key === 'weather') {
      this.weather?.setMode(value);
    } else if (key === 'language') {
      setLanguage(value);
      this.hud.cache = {};
    } else if (key === 'controlsScale' || key === 'controlsOpacity' || key === 'steerMode' || key === 'driveLayout') {
      this.touch.applySettings();
    }
  }

  // ------------------------------------------------------------------ state machine
  startGame(continueSave, wipe = false) {
    if (wipe) this.save.clear();
    this.tryEnterFullscreen();
    this.audio?.unlock?.();
    const data = continueSave ? this.save.load() : null;
    this.resetRun(data);
    this.state = 'playing';
    this.menus.show('none');
    this.hud.setVisible(true);
    this.touch.setVisible(true);
    this.player.ch.setVisible(true);
    this.camRig.snapBehind(this.player.ch.heading);
    this.updateFrustum();
    this.traffic.populate();
    this.peds.populate();
    this.save.start(() => this.serialize());
    if (!data) this.save.saveNow('start');
    this.bus.emit('game-start', { continued: !!data });
    this.last = performance.now();
  }

  /** Put the world back into a clean state for a new run or a loaded save. */
  resetRun(data) {
    const p = this.player;
    if (p.inVehicle) p.forceExitVehicle();
    for (const s of this.systems) s.reset?.();
    this.money = data?.money ?? START_MONEY;
    this.wanted = 0;
    this.waypoint = null;
    this.route = null;
    Object.assign(this.statsData, { playTime: 0, distance: 0, bestDrift: 0, missions: 0, stashes: 0 }, data?.stats || {});
    this.world.hours = data?.hours ?? LOOK.startHour;
    if (!data) this.weather?.setNow(this.settings.get('weather') === 'rain' ? 1 : 0);
    p.health = data?.health ?? 100;
    this.lastCar = null;
    for (const v of [...this.vehicles.list]) if (v.stray || v.ownedCar) this.vehicles.remove(v);
    // (Saved on an older map: that spot is somewhere else now.)
    const pos = (data?.map === MAP_ID && data.pos) || POI.spawn;
    p.spawn(pos.x, pos.z, pos.heading ?? Math.PI);
    if (data?.car) {
      // Bring the player's last car back, parked next to them.
      const c = data.car;
      const h = pos.heading ?? 0;
      // (Beside them, else the nearest free spot around.)
      const spot = [[3.5, 0], [-3.5, 0], [0, 6.5], [0, -6.5], [7, 0], [-7, 0], [4, 8], [-4, -8]].map(([a, b]) => [pos.x + a * Math.cos(h) + b * Math.sin(h), pos.z - a * Math.sin(h) + b * Math.cos(h)]).find(([x, z]) => this.vehicles.isClear(x, z, 3));
      if (spot && VEHICLES[c.model]) {
        const v = this.vehicles.spawn(c.model, spot[0], spot[1], h, { color: c.color, fuel: c.fuel ?? 1, persistent: true });
        v.health = c.health ?? 1000;
        this.lastCar = v;
      }
    }
    for (const s of this.systems) if (data && s.load) s.load(data);
    if (data) this.audio?.load(data);
    this.hud.cache = {};
    this.hud.syncMoney(this.money);
    this.touch.setMode('foot');
  }

  serialize() {
    const p = this.player;
    const v = p.vehicle || this.lastCar;
    const pos = p.state === 'drive' && p.vehicle ? { x: p.vehicle.x, z: p.vehicle.z, heading: p.vehicle.h } : this.home.savePos({ x: p.ch.x, z: p.ch.z, heading: p.ch.heading });
    // Never save inside the water or a dead/busted state; fall back to the plaza spawn.
    const safe = p.alive && p.state !== 'busted' && inReach(pos.x, pos.z) && waterDepthAt(pos.x, pos.z) < 0.3;
    const data = {
      money: Math.round(this.money),
      health: Math.max(30, Math.round(p.health)),
      hours: this.world.hours,
      map: MAP_ID,
      pos: safe ? pos : POI.spawn,
      stats: { ...this.statsData },
      car: v && !v.wrecked && v.active ? { model: v.model, color: v.color, fuel: v.fuel, health: v.health, own: !!v.ownedCar } : null,
    };
    for (const s of this.systems) if (s.serialize) Object.assign(data, s.serialize());
    if (this.audio) Object.assign(data, this.audio.serialize());
    return data;
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.reset();
    this.touch.setVisible(false);
    this.menus.show('pause');
    this.save.saveNow('pause');
    this.audio?.setPaused?.(true);
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.menus.show('none');
    this.touch.setVisible(true);
    this.input.reset();
    this.audio?.setPaused?.(false);
    this.last = performance.now();
  }

  /** Pause the game behind a panel (mission intro) without the pause menu. */
  openPanel(name) {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.reset();
    this.touch.setVisible(false);
    this.audio?.setPaused?.(true);
    this.menus.show(name);
  }

  /** The phone and the backpack: at hand everywhere but in a cell or a hospital bed. */
  openHandy(name) {
    if (this.state !== 'playing' || !this.player.alive || this.player.state === 'busted' || this.respawnTimer > 0 || this.range.on) return;
    this[name].open();
  }

  openMap() {
    if (this.state !== 'playing') return;
    this.pause();
    // Opened from the HUD: "back" returns straight to the game, not to the pause menu.
    this.menus.show('map', false);
    this.mapFromHud = true;
  }

  /** Called when "back" is pressed with an empty menu stack. */
  menuBack(current) {
    if (this.state === 'paused') {
      if (current === 'lost') this.missions.lost = null;
      if (current === 'mission' || current === 'lost' || current === 'arms' || current === 'clothes' || current === 'dealer' || current === 'pack' || current === 'food' || current === 'phone') this.resume();
      else if (current === 'map' && this.mapFromHud) {
        this.mapFromHud = false;
        this.resume();
      } else this.menus.show('pause');
    } else this.menus.show('start');
  }

  onMenuChanged(name) {
    if (name !== 'map') this.mapFromHud = false;
    // The fitting room and the showroom show only the hero or the car, and the shop panel.
    this.hud?.el.classList.toggle('fitting', name === 'clothes' || name === 'dealer' || name === 'guns');
    if (name !== 'dealer') this.dealer?.close();
    if (name !== 'guns') this.range?.closeView();
    if (name !== 'mission') this.missions?.stopBrief();
  }

  quitToMenu() {
    this.save.saveNow('quit');
    this.save.stop();
    for (const s of this.systems) s.reset?.();
    if (this.player.inVehicle) this.player.forceExitVehicle();
    this.player.ch.setVisible(false);
    this.state = 'menu';
    this.hud.setVisible(false);
    this.touch.setVisible(false);
    this.audio?.setPaused?.(true);
    this.menus.show('start');
  }

  resetProgress() {
    this.save.clear();
    if (this.state === 'menu') this.menus.show('start');
    else {
      this.resetRun(null);
      this.save.saveNow('reset');
      this.menus.rerender();
    }
  }

  // ------------------------------------------------------------------ fullscreen
  fullscreenAvailable() {
    return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  }

  isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  async toggleFullscreen() {
    try {
      if (this.isFullscreen()) {
        await (document.exitFullscreen?.() || document.webkitExitFullscreen?.());
      } else {
        await this.requestFullscreen();
      }
    } catch (_) {
      /* refused (e.g. inside an iframe) */
    }
  }

  async requestFullscreen() {
    const el = document.documentElement;
    const req = el.requestFullscreen?.bind(el) || el.webkitRequestFullscreen?.bind(el);
    if (!req) return;
    await req({ navigationUI: 'hide' });
    try {
      await screen.orientation?.lock?.('landscape');
    } catch (_) {
      /* not supported */
    }
  }

  tryEnterFullscreen() {
    const touch = matchMedia('(pointer: coarse)').matches;
    if (touch && this.fullscreenAvailable() && !this.isFullscreen()) this.requestFullscreen().catch(() => {});
  }

  // ------------------------------------------------------------------ gameplay hooks
  addMoney(amount, reason = '') {
    this.money = Math.max(0, this.money + amount);
    if (amount !== 0) this.bus.emit('money', { amount, reason });
  }

  spend(amount) {
    if (this.money < amount) {
      this.hud.toast(t('noMoney'), 'bad');
      return false;
    }
    this.addMoney(-amount, 'spend');
    return true;
  }

  onCarjack(v) {
    v.setDriverVisible(false);
    const npc = v.driver;
    v.driver = null;
    v.ai = null;
    this.bus.emit('carjack', { v, npc });
  }

  onEnteredVehicle(v) {
    v.reservedBy = null;
    this.lastCar = v;
    v.persistent = true;
    v.stray = true;
    this.touch.setMode('drive', v.bike);
    this.hud.toast(carName(v.spec), 'car', 1600);
    if (v.bike && !this.bikeHint) {
      this.bikeHint = true;
      setTimeout(() => this.player.vehicle?.bike && this.hud.toast(t('wheelieHint'), 'car', 4200), 1700);
    }
    this.audio?.announce();
    this.bus.emit('vehicle-enter', v);
  }

  onExitedVehicle(v, bailed) {
    v.reservedBy = null;
    this.touch.setMode('foot');
    this.bus.emit('vehicle-exit', { v, bailed });
  }

  onBusted() {
    if (this.respawnTimer > 0) return;
    this.hud.bigMessage(t('busted'), '', 'busted', 4);
    this.respawnTimer = 4.2;
    this.respawnKind = 'police';
    this.audio?.play('mission-fail');
    this.bus.emit('player-busted');
  }

  onPlayerDead() {
    this.hud.bigMessage(t('wasted'), '', 'wasted', 4);
    this.respawnTimer = 4.2;
    this.respawnKind = 'hospital';
  }

  /** WASTED / BUSTED: pay a fee and respawn at the hospital or police station. */
  respawn() {
    const kind = this.respawnKind;
    const p = this.player;
    const fee = Math.min(this.money, kind === 'hospital' ? PRICES.respawn : Math.min(1000, PRICES.bailBase + this.wanted * PRICES.bailPerStar));
    this.addMoney(-fee, kind);
    this.wanted = 0;
    for (const s of this.systems) s.onRespawn?.(kind);
    const at = kind === 'hospital' ? POI.hospital : POI.police;
    p.spawn(at.x, at.z, at.heading);
    p.health = 100;
    this.camRig.snapBehind(at.heading);
    this.touch.setMode('foot');
    this.hud.hideBig();
    this.hud.toast(`${kind === 'hospital' ? t('hospitalFee') : t('bailFee')}: -${formatMoney(fee)}`, 'bad', 3000);
    this.save.saveNow('respawn');
  }

  setWaypoint(x, z) {
    this.waypoint = { x, z };
    this.routeTimer = 0;
    this.route = this.missionTarget ? this.route : this.routeTo(x, z);
    this.hud?.toast(t('waypointSet'), '', 1200);
  }

  clearWaypoint() {
    this.waypoint = null;
    this.route = null;
  }

  stats() {
    return this.statsData;
  }

  /** Blips shared by the minimap and the full map. Systems add their own. */
  collectBlips() {
    const blips = [];
    for (const p of MAP_PLACES) blips.push({ x: p.x, z: p.z, symbol: p.symbol, place: p, cat: p.cat });
    for (const s of this.systems) s.blips?.(blips);
    if (this.waypoint) blips.push({ x: this.waypoint.x, z: this.waypoint.z, type: 'pin', color: '#c06bff', size: 7, edge: true });
    return blips;
  }

  mapState() {
    const p = this.player;
    const v = p.driving;
    return {
      x: p.x,
      z: p.z,
      heading: v ? v.h : p.ch.heading,
      camYaw: this.camRig.yaw,
      speed: v ? v.speed : 0,
      blips: this.collectBlips(),
      route: this.route,
      time: performance.now() / 1000, // for blinking symbols (the game's own clock stops in the menus)
    };
  }

  // ------------------------------------------------------------------ main loop
  frame(now) {
    requestAnimationFrame(this.frame);
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (this.state === 'playing') this.engine.adapt(dt);
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.05);
    try {
      if (this.state === 'playing') this.update(dt);
      else if (this.state === 'menu') this.updateMenu(dt);
      else if (this.state === 'paused') this.updatePaused(dt);
      this.engine.render();
    } catch (err) {
      console.error(err);
      if (!this.errorShown) {
        this.errorShown = true;
        this.hud?.toast(`Error: ${err.message}`, 'bad', 6000);
      }
    }
  }

  updateMenu(dt) {
    if (this.menus.current === 'guns') this.range.updateView(dt);
    this.camRig.updateMenu(dt, POI.plaza);
    this.focus.set(POI.plaza.x, 0, POI.plaza.z);
    this.world.update(dt, this.focus, this.camera.position, false);
    this.vehicles.postUpdate(dt, this.world.night, this.world.time, this.camera.position.x, this.camera.position.z, this.settings.preset);
    this.updateAtmosphere(dt);
  }

  /** Weather, wet streets, sky and the look of the picture (bloom, grade, rim light). */
  updateAtmosphere(dt) {
    const w = this.weather;
    const night = this.world.night;
    w.update(dt, night, this.camera);
    this.collectCarLights();
    this.world.sky.overcast = w.rain;
    this.world.sky.flash = w.flash;
    if (!w.onThunder) w.onThunder = (delay, loud, close) => this.audio?.thunder?.(delay, loud, close);
    this.world.mats.setRainLook(w.rain, w.wet);
    this.vehicleSystem.setNight(this.world.night);
    this.vehicleSystem.setWeather(w.rain, w.wet, performance.now() / 1000);
    this.engine.post.setLook(night, w.rain, this.world.time);
    const sky = this.world.sky;
    this.engine.post.setSun(sky.sunDir, sky.sunDir.y > -0.03 ? (1 - w.rain) * (1 - 0.6 * Math.max(0, sky.sunDir.y)) : 0);
    this.under.update(this.vehicles.list, this.camera.position);
    this.updateDepthLook(sky, w);
    // The hero: a warm backlight at night, and wet glossy skin in the rain.
    CharacterModel.HERO_RIM.strength.value = 0.12 + night * 0.4;
    const hm = CharacterModel.heroMaterial();
    hm.roughness = 0.58 - w.wet * 0.26;
    HERO_WET.value = w.wet;
  }

  /** Mist, motion blur and the mirror in the street (medium and high). */
  updateDepthLook(sky, w) {
    const E = this.engine;
    const P = this.player;
    const v = P?.driving;
    // Mist hangs on the mountains in the morning and evening, less at noon, more after rain.
    const low = 1 - Math.min(1, Math.max(0, sky.sunDir.y) / 0.6);
    const dense = LOOK.mist * (0.45 + 0.75 * low + 0.6 * w.wet) * (w.roof ? 0 : 1);
    const day = (1 - sky.night * 0.96) * (1 - w.rain * 0.85);
    const U = sky.uniforms;
    _sunC.copy(U.uSunColor.value).multiplyScalar(LOOK.mistSun * day);
    _skyC.copy(U.uHorizon.value).lerp(U.uTop.value, 0.35).multiplyScalar(0.62);
    E.post.setMist(sky.lightDir, _sunC, _skyC, dense, U.uClouds.value, this.world.time);
    // What moves with the camera stays sharp: the car, or the player on foot.
    const fast = v ? Math.min(1, Math.abs(v.speed) / 12) : 0;
    E.post.motion = this.settings.get('motionBlur') && this.state === 'playing' ? LOOK.motion * (v ? 0.35 + 0.65 * fast : 0.4) : 0;
    if (v) {
      E.post.setKeep(v.root.matrixWorld, v.halfWidth + 0.24, Math.max(v.height + 0.3, 1.9), v.halfLength + 0.15, 0.07);
    } else if (P) {
      const M = P.ch.group;
      M.updateMatrixWorld();
      E.post.setKeep(M.matrixWorld, 0.75, 2.1, 0.75, 0.04);
    }
    // The street: wet, or with a puddle here and there (then only the high preset mirrors it).
    E.street = P ? P.driving?.y ?? P.ch.y : 0;
    E.wetness = Math.max(w.wet, this.settings.preset.mirrorHouses ? LOOK.pools : 0);
  }

  /** Head and tail lights of cars near the camera, for their reflections on the wet street. */
  collectCarLights() {
    const out = this._carLights || (this._carLights = []);
    let n = 0;
    const w = this.weather;
    if (w.carGain > 0.003) {
      const cam = this.camera.position;
      const push = (v, lx, ly, lz, r, g, b, size) => {
        const p = v.localToWorld(lx, ly, lz, _lp);
        const l = out[n] || (out[n] = [0, 0, 0, 0, 0, 0, 0]);
        l[0] = p.x;
        l[1] = p.y;
        l[2] = p.z;
        l[3] = size;
        l[4] = r;
        l[5] = g;
        l[6] = b;
        n++;
      };
      for (const v of this.vehicles.list) {
        if (n >= 120) break;
        if (v.wrecked || !v.driver || !v.lightsOn) continue;
        if (Math.abs(v.x - cam.x) > 60 || Math.abs(v.z - cam.z) > 60) continue;
        if (v.bike) {
          const [h, t] = v.info.lamps;
          push(v, 0, h[0], h[1], 2.2, 2.05, 1.8, 0.36);
          push(v, 0, t[0], t[1], v.brake > 0.1 && v.forward > 0.3 ? 2.4 : 1.2, 0.08, 0.06, 0.26);
          continue;
        }
        const d = MODEL_DEFS[v.model];
        if (!d) continue;
        const h = d.head[0];
        const t = d.tail[0];
        const braking = v.brake > 0.1 && v.forward > 0.3;
        for (const sd of [1, -1]) {
          push(v, h[0] * sd, h[1], h[2], 2.2, 2.05, 1.8, 0.4);
          push(v, t[0] * sd, t[1], t[2], braking ? 2.4 : 1.2, 0.08, 0.06, 0.3);
        }
      }
    }
    out.length = n;
    w.updateStreaks(this.camera.position, out);
  }

  updatePaused(dt) {
    // Keep animating gently in the background without advancing gameplay.
    // (The showroom is always seen in daylight, to judge the paint by.)
    this.world.sky.update(0, this.menus.current === 'dealer' || this.menus.current === 'guns' ? 15 : this.world.hours, this.focus, this.world.time);
    this.home.light();
    this.audio?.update(dt);
    if (this.menus.current === 'clothes') this.wardrobe.updateFitting(dt);
    else if (this.menus.current === 'dealer') this.dealer.updateShowroom(dt);
    else if (this.menus.current === 'guns') this.range.updateView(dt);
  }

  update(dt) {
    const input = this.input;
    const p = this.player;
    if (input.pressed('pause')) {
      this.pause();
      input.endFrame();
      return;
    }
    if (input.pressed('map')) {
      this.openMap();
      input.endFrame();
      return;
    }
    if (input.pressed('phone') || input.pressed('pack')) {
      this.openHandy(input.pressed('phone') ? 'phone' : 'pack');
      input.endFrame();
      return;
    }
    if (input.pressed('camera')) this.camRig.toggleFar(!!this.player.vehicle?.bike);
    if (input.pressed('radio') && this.player.inVehicle) this.audio?.nextStation?.(); // (on foot R loads the gun)

    this.statsData.playTime += dt;
    // Hit-stop: the world holds its breath for a few hundredths of a second when a blow lands.
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      dt *= 0.06;
    }
    p.update(dt, input, this.camRig.yaw);
    const v = p.driving;
    if (v) {
      // Fuel use scales with throttle.
      if (!this.godMode) v.fuel = Math.max(0, v.fuel - dt * (0.0009 + v.throttle * 0.0026));
      if (v.fuel <= 0 && !this.fuelWarned) {
        this.fuelWarned = true;
        this.hud.toast(t('outOfFuel'), 'bad', 3000);
      } else if (v.fuel > 0) this.fuelWarned = false;
    }
    for (const s of this.systems) if (!this.range.sleeps(s)) s.update?.(dt);
    this.vehicles.step(dt);
    this.vehicles.sweep(dt);
    if (this.player.state === 'drive' && this.player.vehicle) {
      const pv = this.player.vehicle;
      if (pv.health < 120 && !pv.warnedFire) {
        pv.warnedFire = true;
        this.hud.toast(t('carOnFire'), 'bad', 2500);
      }
    }
    if (v) this.statsData.distance += v.speed * dt;

    const cam = this.camera.position;
    this.vehicles.postUpdate(dt, this.world.night, this.world.time, cam.x, cam.z, this.settings.preset);
    for (const s of this.systems) s.lateUpdate?.(dt);
    if (p.vehicle && (p.state === 'drive' || (p.state === 'enter' && p.phase === 'close') || (p.state === 'exit' && p.phase === 'open'))) p.seatSync(); // (as moved by the physics)
    this.cabin.update(dt, p, this.world.night);
    this.camRig.update(dt, p, input);
    this.updateFrustum();
    this.talk.place(dt);
    this.focus.set(p.x, 0, p.z);
    this.world.update(dt, this.focus, this.camera.position, true);
    this.home.light();
    this.updateAtmosphere(dt);

    // Death / arrest flow.
    if (this.respawnTimer > 0) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) this.respawn();
    }
    this.updateContext(dt);
    if (input.pressed('action') && this.contextAction?.run) {
      this.audio?.play('ui');
      this.contextAction.run();
      this.ctxTimer = 0;
    }
    this.updateRoute(dt);
    this.updateArea(dt);
    this.audio?.update?.(dt);
    this.hud.update(dt, {
      money: this.money,
      hours: this.world.hours,
      wanted: this.wanted,
      wantedFlash: this.wantedFlash,
      escape: this.police.escape,
      health: p.health,
      armor: p.armor,
      weapon: this.combat.hudInfo(),
      vehicle: p.state === 'drive' ? p.vehicle : null,
      area: this.area,
      street: this.street,
      showFps: this.settings.get('showFps'),
      drawCalls: this.engine.info.calls,
      resScale: this.engine.dynScale,
      map: this.mapState(),
    });
    this.save.update(dt);
    input.endFrame();
  }

  updateContext(dt) {
    this.ctxTimer -= dt;
    if (this.ctxTimer > 0) return;
    this.ctxTimer = 0.15;
    const p = this.player;
    let canEnter = false;
    if (p.state === 'foot' && !this.home.on) canEnter = !!this.vehicles.nearestEnterable(p.ch.x, p.ch.z, 6.5);
    let act = null;
    for (const s of this.range.on ? [] : this.systems) {
      const a = s.context?.();
      if (a) {
        act = a;
        break;
      }
    }
    if (!this.range.on) act ||= this.missions.fallbackContext();
    this.touch.setContext({ canEnter, canAct: !!act?.run, actLabel: act?.run ? act.label : '', canCover: p.state === 'foot' && !this.home.on && !!p.hide.next, covered: !!(p.hide.on || p.hide.run), crouched: p.crouched });
    this.hud.setPrompt(act ? act.prompt : '');
    this.contextAction = act;
  }

  updateRoute(dt) {
    const target = this.missionTarget || this.waypoint;
    if (!target) {
      this.route = null;
      return;
    }
    const p = this.player;
    if (!this.missionTarget && Math.hypot(target.x - p.x, target.z - p.z) < 12) {
      this.clearWaypoint();
      return;
    }
    this.routeTimer -= dt;
    if (this.routeTimer > 0) return;
    this.routeTimer = 1;
    this.route = this.routeTo(target.x, target.z);
  }

  /** The way there along the streets, from where the player is now: [{ x, z }]. */
  routeTo(x, z) {
    const p = this.player;
    const v = p.driving;
    const roads = this.world.roads;
    // Two steps away on foot: straight there.
    const pts = v ? roads.route(p.x, p.z, x, z, v.h) : Math.hypot(x - p.x, z - p.z) < 25 ? [[x, z]] : roads.walk(p.x, p.z, x, z);
    return [{ x: p.x, z: p.z }, ...pts.map(([x, z]) => ({ x, z }))];
  }

  updateArea(dt) {
    this.areaTimer -= dt;
    if (this.areaTimer > 0) return;
    this.areaTimer = 0.6;
    const p = this.player;
    this.area = districtAt(p.x, p.z);
    this.street = SHOPS[landmarkAt(p.x, p.z)] || streetNameAt(p.x, p.z) || '';
    if (this.street === this.area) this.street = ''; // on the Azadi square
  }

  get wantedFlash() {
    return this._wantedFlash || false;
  }
  set wantedFlash(v) {
    this._wantedFlash = v;
  }

  updateFrustum() {
    const cam = this.camera;
    cam.updateMatrixWorld();
    this._pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this._pm);
  }

  /** Is a sphere on screen (and within draw distance)? Used to spawn things out of sight. */
  isVisible(x, y, z, r = 2) {
    const c = this.camera.position;
    if ((x - c.x) ** 2 + (z - c.z) ** 2 > this.settings.preset.drawDistance ** 2) return false;
    this._sphere.center.set(x, y, z);
    this._sphere.radius = r;
    return this.frustum.intersectsSphere(this._sphere);
  }

  /** Building blocks exposed for tests and tools (window.__game.lib). */
  get lib() {
    return { Actor, Character, CharacterModel, WEAPONS, holdWeapon, wearGuns, showGun, showWorn, createWeaponMesh, THREE, Layout };
  }

  debugTeleport(x, z) {
    this.player.spawn(x, z, this.player.ch.heading);
  }

  clampMoney() {
    this.money = clamp(this.money, 0, 99999999);
  }
}
