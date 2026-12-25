import * as THREE from 'three';
import { ICONS } from './icons.js';
import { t, carName, digits, num } from '../core/i18n.js';
import { POLICE, VEST } from '../config/tuning.js';
import { SIGHTS } from '../config/weapons.js';
import { formatMoney, clamp } from '../core/math.js';
import { Minimap } from './Minimap.js';
import { viewport } from './Viewport.js';
import { HERO_PORTRAIT } from './heroArt.js';

/**
 * In-game heads-up display: minimap, health / fuel, money, wanted stars, clock, speedometer,
 * objective banner, mission timer, toasts, area names and full-screen messages.
 */
export class HUD {
  constructor(root, game) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'hud hidden';
    this.el.innerHTML = `
      <div class="hud-tl">
        <div class="mm"><canvas class="mm-canvas"></canvas></div>
        <button class="hb hb-phone" aria-label="Phone">${ICONS.phone}</button>
        <button class="hb hb-pack" aria-label="Backpack">${ICONS.pack}</button>
        <div class="hero-pic" style="background-image:url(${HERO_PORTRAIT})"></div>
        <div class="bars">
          <div class="bar bar-health"><span class="bar-ico">${ICONS.heart}</span><div class="bar-track"><i></i></div></div>
          <div class="bar bar-vest"><span class="bar-ico">${ICONS.vest}</span><div class="bar-track"><i></i></div></div>
          <div class="bar bar-fuel"><span class="bar-ico">${ICONS.fuel}</span><div class="bar-track"><i></i></div></div>
          <div class="bar bar-car"><span class="bar-ico">${ICONS.wrench}</span><div class="bar-track"><i></i></div></div>
        </div>
      </div>
      <div class="hud-tr">
        <div class="tr-row">
          <button class="hb hb-radio" aria-label="Radio">${ICONS.radio}</button>
          <button class="hb hb-cam" aria-label="Camera view">${ICONS.camera}</button>
          <button class="hb hb-map" aria-label="Map">${ICONS.map}</button>
          <button class="hb hb-pause" aria-label="Pause">${ICONS.pause}</button>
        </div>
        <div class="cash-row"><div class="clock">--:--</div><div class="money"></div></div>
        <div class="stars">${('<span class="star">' + ICONS.star + '</span>').repeat(POLICE.maxStars)}</div>
        <div class="escape" aria-hidden="true"><i></i></div>
        <button class="wpn" aria-label="Switch weapon"><span class="wpn-ico">${ICONS.fist}</span><span class="wpn-ammo"></span><i class="wpn-swap">${ICONS.swap}</i></button>
        <div class="radio-name"></div>
      </div>
      <div class="hud-top">
        <div class="objective"></div>
        <div class="mtimer"></div>
        <div class="mextra"></div>
        <div class="gauges"></div>
        <div class="area"><b></b><span></span></div>
      </div>
      <div class="toasts"></div>
      <div class="bigmsg"><div class="bm-title"></div><div class="bm-stars">${ICONS.star.repeat(3)}</div><div class="bm-sub"></div></div>
      <div class="saying" aria-live="polite"><b></b><span></span></div>
      <div class="prompt"></div>
      <div class="drift"><b></b><span></span></div>
      <div class="speedo">
        <div class="sp-name"></div>
        <svg class="fuelg" viewBox="0 0 60 60" aria-hidden="true">
          <defs><radialGradient id="ncFg" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#2a2f3a"/><stop offset="1" stop-color="#07080b"/></radialGradient></defs>
          <circle cx="30" cy="30" r="28" fill="url(#ncFg)" stroke="#9aa1ab" stroke-width="2"/>
          <path d="M11.6 25.2 A19 19 0 0 1 48.4 25.2" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="4"/>
          <path d="M11.6 25.2 A19 19 0 0 1 16.2 17.6" fill="none" stroke="#ff3b30" stroke-width="4"/>
          <text x="10" y="35" class="fg-t">خالی</text><text x="50" y="35" class="fg-t">پر</text><text x="30" y="16" class="fg-t fg-h">½</text>
          <g class="fg-needle"><path d="M29 31 L30 13 L31 31 Z" fill="#ff4a3d"/></g>
          <circle cx="30" cy="30" r="3.6" fill="#d8dce2"/>
          <path class="fg-ico" d="M25 41h7v9h-7z M32 43l3 2v4" fill="none" stroke="#d8dce2" stroke-width="1.6" stroke-linejoin="round"/>
        </svg>
        <svg class="tach" viewBox="0 0 160 160" aria-hidden="true">
          <defs>
            <radialGradient id="ncTg" cx="50%" cy="38%" r="65%"><stop offset="0" stop-color="#262b35"/><stop offset="1" stop-color="#050608"/></radialGradient>
            <linearGradient id="ncTb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef1f5"/><stop offset="0.5" stop-color="#7d848e"/><stop offset="1" stop-color="#d2d6dc"/></linearGradient>
          </defs>
          <circle cx="80" cy="80" r="77" fill="url(#ncTg)" stroke="url(#ncTb)" stroke-width="4"/>
          <g class="tach-dial"></g>
          <rect x="97" y="69" width="30" height="21" rx="4" class="tach-gbox"/>
          <text x="112" y="85" class="sp-gear">N</text>
          <g class="tach-needle"><path d="M77.4 86 L80 19 L82.6 86 Z" fill="#ff3b30"/><path d="M78.6 86 L80 98 L81.4 86 Z" fill="#a51f18"/></g>
          <circle cx="80" cy="80" r="8" fill="#15171c" stroke="#bfc5cd" stroke-width="2"/>
          <text x="80" y="135" class="sp-num">0</text>
          <text x="80" y="148" class="sp-unit"></text>
        </svg>
      </div>
      <div class="fps"></div>
      <div class="aimui">
        <div class="scope"><div class="scope-ring"></div><i class="sc-h"></i><i class="sc-v"></i><i class="sc-dot"></i></div>
        <div class="reticle"><i class="rt rt-t"></i><i class="rt rt-b"></i><i class="rt rt-l"></i><i class="rt rt-r"></i><i class="rt-dot"></i></div>
        <div class="hitmark"><i></i><i></i><i></i><i></i><b></b></div>
        <div class="lockbox"><i class="lc lc-tl"></i><i class="lc lc-tr"></i><i class="lc lc-bl"></i><i class="lc lc-br"></i><b class="lb-hp"><i></i></b></div>
        <div class="headshot"></div>
      </div>
      <div class="hurt"></div>`;
    root.appendChild(this.el);
    const q = (s) => this.el.querySelector(s);
    this.$ = {
      clock: q('.clock'),
      money: q('.money'),
      stars: [...this.el.querySelectorAll('.star')],
      starsBox: q('.stars'),
      escape: q('.escape'),
      escapeBar: q('.escape i'),
      health: q('.bar-health i'),
      healthBar: q('.bar-health'),
      vest: q('.bar-vest i'),
      vestBar: q('.bar-vest'),
      fuel: q('.bar-fuel i'),
      fuelBar: q('.bar-fuel'),
      car: q('.bar-car i'),
      carBar: q('.bar-car'),
      objective: q('.objective'),
      mtimer: q('.mtimer'),
      mextra: q('.mextra'),
      gauges: q('.gauges'),
      saying: q('.saying'),
      sayWho: q('.saying b'),
      sayText: q('.saying span'),
      bigStars: q('.bm-stars'),
      toasts: q('.toasts'),
      area: q('.area'),
      areaB: q('.area b'),
      areaS: q('.area span'),
      big: q('.bigmsg'),
      bigT: q('.bm-title'),
      bigS: q('.bm-sub'),
      prompt: q('.prompt'),
      drift: q('.drift'),
      driftB: q('.drift b'),
      driftS: q('.drift span'),
      speedo: q('.speedo'),
      spNum: q('.sp-num'),
      spUnit: q('.sp-unit'),
      spGear: q('.sp-gear'),
      spName: q('.sp-name'),
      tachDial: q('.tach-dial'),
      tachNeedle: q('.tach-needle'),
      fuelNeedle: q('.fg-needle'),
      fps: q('.fps'),
      radio: q('.radio-name'),
      wpn: q('.wpn'),
      wpnIco: q('.wpn-ico'),
      wpnAmmo: q('.wpn-ammo'),
      hurt: q('.hurt'),
    };
    this.tachMax = 0;
    q('.hb-pause').addEventListener('click', () => game.pause());
    q('.hb-map').addEventListener('click', () => game.openMap());
    q('.hb-phone').addEventListener('click', () => game.openHandy('phone'));
    q('.hb-pack').addEventListener('click', () => game.openHandy('pack'));
    q('.hb-cam').addEventListener('click', () => game.camRig.toggleFar(!!game.player.vehicle?.bike));
    q('.hb-radio').addEventListener('click', () => game.audio?.nextStation?.());
    q('.wpn').addEventListener('click', () => game.combat?.cycle());
    q('.wpn').addEventListener('pointerdown', (e) => e.stopPropagation());
    for (const b of this.el.querySelectorAll('.hb')) b.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.minimap = null;
    this.cache = {};
    this.moneyShown = 0;
    this.areaTimer = 0;
    this.lastArea = '';
    this.bigTimer = 0;
    this.fpsAcc = 0;
    this.fpsFrames = 0;
    this.radioTimer = 0;
  }

  /** Red flash at the screen edges when the player is hurt. */
  flashHurt() {
    const el = this.$.hurt;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }

  initMinimap(mapRenderer) {
    this.minimap = new Minimap(this.el.querySelector('.mm-canvas'), mapRenderer);
  }

  setVisible(v) {
    this.el.classList.toggle('hidden', !v);
    if (v) this.minimap?.resize();
  }

  set(key, el, value, prop = 'textContent') {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    el[prop] = prop === 'textContent' ? digits(value) : value;
  }

  /** Show a money value immediately (no count-up animation). */
  syncMoney(v) {
    this.moneyShown = v;
    this.cache.money = formatMoney(Math.round(v));
    this.$.money.textContent = this.cache.money;
  }

  toast(text, kind = '', ms = 2600) {
    const d = document.createElement('div');
    d.className = `toast ${kind}`;
    d.textContent = digits(text);
    this.$.toasts.appendChild(d);
    while (this.$.toasts.children.length > 3) this.$.toasts.firstChild.remove();
    setTimeout(() => d.classList.add('out'), ms);
    setTimeout(() => d.remove(), ms + 450);
  }

  showArea(name, sub) {
    this.$.areaB.textContent = name;
    this.$.areaS.textContent = sub || '';
    this.$.area.classList.add('show');
    this.areaTimer = 3.2;
  }

  /** stars: 1 to 3 of them lit under the title. */
  bigMessage(title, sub = '', kind = '', seconds = 3.5, stars = 0) {
    this.$.bigStars.classList.toggle('show', stars > 0);
    [...this.$.bigStars.children].forEach((el, i) => el.classList.toggle('on', i < stars));
    this.$.bigT.textContent = digits(title);
    this.$.bigS.textContent = digits(sub);
    this.$.big.className = `bigmsg show ${kind}`;
    this.bigTimer = seconds;
  }

  hideBig() {
    this.$.big.classList.remove('show');
    this.bigTimer = 0;
  }

  setObjective(text) {
    this.set('obj', this.$.objective, text || '');
    this.$.objective.classList.toggle('show', !!text);
  }

  setMissionTimer(text, urgent = false) {
    this.set('mt', this.$.mtimer, text || '');
    this.$.mtimer.classList.toggle('show', !!text);
    this.$.mtimer.classList.toggle('urgent', urgent);
  }

  setMissionExtra(text) {
    this.set('mx', this.$.mextra, text || '');
    this.$.mextra.classList.toggle('show', !!text);
  }

  /** Small bars under the objective: [{ label, k: 0..1, on (the chosen one), done }]. */
  setGauges(list) {
    const el = this.$.gauges;
    if (el.children.length !== list.length) {
      el.innerHTML = list.map(() => '<div class="gauge"><b></b><i><em></em></i></div>').join('');
      el.classList.toggle('show', list.length > 0);
      this.gaugeKeys = [];
    }
    list.forEach((g, i) => {
      const pct = Math.max(0, Math.round(g.k * 100));
      const key = `${g.label}|${pct}|${g.on}|${g.done}`;
      if (this.gaugeKeys[i] === key) return;
      this.gaugeKeys[i] = key;
      const d = el.children[i];
      d.className = `gauge ${g.done ? 'done' : pct < 30 ? 'low' : pct < 60 ? 'mid' : ''} ${g.on ? 'on' : ''}`;
      d.firstChild.textContent = digits(g.label);
      d.querySelector('em').style.transform = `scaleX(${g.done ? 1 : pct / 100})`;
    });
  }

  /** Someone from the story speaks (always Persian). Without a name the bar goes away. */
  say(who, text = '') {
    this.$.saying.classList.toggle('show', !!who);
    if (!who) return;
    this.$.sayWho.textContent = who;
    this.$.sayText.textContent = text;
    this.placeSaying();
  }

  /** In the widest gap between the touch buttons along the bottom edge, whatever the layout. */
  placeSaying() {
    const bar = this.$.saying;
    const W = this.el.clientWidth;
    const H = this.el.clientHeight;
    const taken = [];
    for (const el of document.querySelectorAll('.touch .tbtns > *')) {
      if (el.offsetWidth && el.offsetTop + el.offsetHeight > H - 74) taken.push([el.offsetLeft, el.offsetLeft + el.offsetWidth]);
    }
    const sp = this.$.speedo;
    if (sp?.offsetWidth && sp.offsetTop + sp.offsetHeight > H - 74) taken.push([sp.offsetLeft, sp.offsetLeft + sp.offsetWidth]);
    taken.sort((a, b) => a[0] - b[0]);
    taken.push([W, W]);
    let from = 0;
    let best = [0, 0];
    for (const [a, b] of taken) {
      if (a - from > best[1] - best[0]) best = [from, a];
      from = Math.max(from, b);
    }
    const room = best[1] - best[0] - 16;
    const fits = room >= 230;
    // Close to the middle of the screen as far as the gap allows.
    const w = Math.min(fits ? room : W * 0.4, 400);
    const x = fits ? Math.max(best[0] + 8 + w / 2, Math.min(best[1] - 8 - w / 2, W / 2)) : W / 2;
    bar.style.maxWidth = `${Math.round(w)}px`;
    bar.style.left = `${Math.round(x)}px`;
    bar.style.bottom = fits ? '' : '140px';
  }

  setPrompt(text) {
    this.set('prompt', this.$.prompt, text || '');
    this.$.prompt.classList.toggle('show', !!text);
  }

  setDrift(score, mult) {
    if (score > 0) {
      this.set('drift', this.$.driftB, `${t('drift')} ${num(score)}`);
      this.set('driftm', this.$.driftS, mult > 1 ? `x${mult}` : '');
    }
    this.$.drift.classList.toggle('show', score > 0);
  }

  showRadio(name) {
    this.$.radio.textContent = name;
    this.$.radio.classList.add('show');
    this.radioTimer = 2.5;
  }

  update(dt, s) {
    const $ = this.$;
    // Money counts up smoothly.
    const target = s.money;
    if (this.moneyShown !== target) {
      const diff = target - this.moneyShown;
      const step = Math.max(1, Math.abs(diff) * Math.min(1, dt * 6));
      this.moneyShown = Math.abs(diff) <= step ? target : this.moneyShown + Math.sign(diff) * step;
      this.set('money', $.money, formatMoney(Math.round(this.moneyShown)));
    }
    // Clock.
    const hh = Math.floor(s.hours);
    const mm = Math.floor((s.hours - hh) * 60);
    this.set('clock', $.clock, `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
    // Wanted stars.
    const wl = s.wanted;
    const flash = s.wantedFlash;
    const key = `${wl}|${flash}`;
    if (this.cache.stars !== key) {
      this.cache.stars = key;
      $.stars.forEach((el, i) => el.classList.toggle('on', i < wl));
      $.starsBox.classList.toggle('flash', !!flash);
      $.starsBox.classList.toggle('active', wl > 0);
    }
    // How close they are to losing the police (fills while out of sight).
    const esc = wl > 0 ? Math.round((s.escape || 0) * 50) / 50 : 0;
    if (this.cache.escape !== esc) {
      this.cache.escape = esc;
      $.escape.classList.toggle('on', esc > 0);
      $.escapeBar.style.transform = `scaleX(${esc})`;
    }
    // Bars.
    const hp = Math.max(0, s.health / 100);
    this.set('hp', $.health.style, `scaleX(${hp.toFixed(3)})`, 'transform');
    $.healthBar.classList.toggle('low', hp < 0.3);
    const vest = Math.max(0, (s.armor || 0) / VEST.max);
    this.set('vest', $.vest.style, `scaleX(${vest.toFixed(3)})`, 'transform');
    $.vestBar.classList.toggle('show', vest > 0);
    const v = s.vehicle;
    $.fuelBar.classList.toggle('show', !!v);
    $.carBar.classList.toggle('show', !!v);
    $.speedo.classList.toggle('show', !!v);
    this.el.classList.toggle('driving', !!v);
    if (v) {
      this.set('fuel', $.fuel.style, `scaleX(${Math.max(0, v.fuel).toFixed(3)})`, 'transform');
      $.fuelBar.classList.toggle('low', v.fuel < 0.15);
      this.set('carhp', $.car.style, `scaleX(${Math.max(0, v.health / 1000).toFixed(3)})`, 'transform');
      $.carBar.classList.toggle('low', v.health < 300);
      const kmh = Math.round(Math.abs(v.forward) * 3.6);
      this.set('spd', $.spNum, String(kmh));
      // Tachometer: scale fits the engine's redline; the needle follows the engine speed.
      const eng = v.spec.engine;
      const max = Math.max(6, Math.ceil(eng.redline / 1000) + 1);
      if (max !== this.tachMax || this.tachRed !== eng.redline) {
        this.tachMax = max;
        this.tachRed = eng.redline;
        $.tachDial.innerHTML = tachDial(max, eng.redline / 1000);
      }
      const rpm = Math.max(0, Math.min(max * 1000, v.rpm || 0));
      this.set('tach', $.tachNeedle.style, `rotate(${(-130 + (rpm / (max * 1000)) * 260).toFixed(1)}deg)`, 'transform');
      this.set('fuelN', $.fuelNeedle.style, `rotate(${(-62 + Math.max(0, Math.min(1, v.fuel)) * 124).toFixed(1)}deg)`, 'transform');
      const gear = v.gear < 0 ? 'R' : Math.abs(v.forward) < 0.5 && v.throttle === 0 ? 'N' : String(v.gear);
      this.set('gear', $.spGear, gear);
      this.set('vname', $.spName, carName(v.spec));
      this.set('unit', $.spUnit, t('speedUnit'));
    }
    // Weapon and ammo.
    const w = s.weapon;
    if (w) {
      if (this.cache.wpnId !== w.id) {
        this.cache.wpnId = w.id;
        $.wpnIco.innerHTML = ICONS[w.id] || ICONS.fist;
        $.wpn.dataset.w = w.id;
      }
      if (this.cache.wpnAmmo !== w.ammo) {
        this.cache.wpnAmmo = w.ammo;
        $.wpnAmmo.innerHTML = digits(w.ammo);
      }
      $.wpn.classList.toggle('reloading', !!w.reloading);
    }
    // Area name on change.
    if (s.area && s.area !== this.lastArea) {
      this.lastArea = s.area;
      this.showArea(s.area, s.street);
    }
    if (this.areaTimer > 0) {
      this.areaTimer -= dt;
      if (this.areaTimer <= 0) $.area.classList.remove('show');
    }
    if (this.bigTimer > 0) {
      this.bigTimer -= dt;
      if (this.bigTimer <= 0) $.big.classList.remove('show');
    }
    if (this.radioTimer > 0) {
      this.radioTimer -= dt;
      if (this.radioTimer <= 0) $.radio.classList.remove('show');
    }
    // FPS meter.
    this.fpsAcc += dt;
    this.fpsFrames++;
    if (this.fpsAcc >= 0.5) {
      const fps = Math.round(this.fpsFrames / this.fpsAcc);
      this.fpsAcc = 0;
      this.fpsFrames = 0;
      this.fps = fps;
      if (s.showFps) $.fps.textContent = digits(`${fps} ${t('fpsLabel')} · ${s.drawCalls} ${t('callsLabel')}${s.resScale < 1 ? ` · ${Math.round(s.resScale * 100)}%` : ''}`);
    }
    $.fps.classList.toggle('show', !!s.showFps);
    this.minimap?.draw(dt, s.map);
    this.updateAim(this.game?.combat?.aimHud());
  }

  /** The sights (as wide open as the bullets spread), bracket with health, scope and hit marks. */
  updateAim(a) {
    const el = this.aimEl || (this.aimEl = {
      root: this.el.querySelector('.aimui'),
      ret: this.el.querySelector('.reticle'),
      mark: this.el.querySelector('.hitmark'),
      box: this.el.querySelector('.lockbox'),
      hp: this.el.querySelector('.lb-hp i'),
      head: this.el.querySelector('.headshot'),
    });
    const mode = a?.mode || '';
    if (this.cache.aimMode !== mode) {
      this.cache.aimMode = mode;
      el.root.dataset.mode = mode;
      this.gap = 0;
    }
    if (!a || (!mode && a.mark.t <= 0 && !this.cache.mark)) return void el.box.classList.remove('on');
    const cam = this.game.camera;
    const W = viewport.w;
    const H = viewport.h;
    // Where the sights are: in the middle, or (unaimed) where the gun points.
    let x = W / 2;
    let y = H / 2;
    let seen = true;
    if (mode === 'hip' && a.at) {
      _v.set(a.at.x, a.at.y, a.at.z).project(cam);
      seen = _v.z < 1;
      x = clamp(((_v.x + 1) / 2) * W, 20, W - 20);
      y = clamp(((1 - _v.y) / 2) * H, 20, H - 20);
    }
    // (The mark stays where the shot was when the gun comes down.)
    if (mode) this.markAt = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    const M = a.mark;
    if (M.n !== this.cache.markN) {
      this.cache.markN = M.n;
      el.mark.dataset.k = '';
      void el.mark.offsetWidth; // (starts the animation again)
      el.mark.dataset.k = M.kind;
      if (M.kind === 'head') el.head.textContent = t('headshot');
    }
    const on = M.t > 0 && M.n > 0;
    if (on) this.set('markAt', el.mark.style, this.markAt || `translate(${W / 2}px, ${H / 2}px)`, 'transform');
    if (on !== this.cache.mark) el.mark.classList.toggle('show', (this.cache.mark = on));
    const head = on && M.kind === 'head';
    if (head !== this.cache.head) el.head.classList.toggle('show', (this.cache.head = head));
    if (!mode) return el.box.classList.remove('on');
    // The gap between the lines is the cone of the gun, seen from here.
    const cone = clamp((Math.tan(a.cone) / Math.tan((cam.fov * Math.PI) / 360)) * (H / 2), SIGHTS.gap[0], SIGHTS.gap[1]);
    this.gap = this.gap ? this.gap + (cone - this.gap) * 0.3 : cone;
    const open = `${(this.gap + a.kick * SIGHTS.jump).toFixed(1)}px`;
    if (open !== this.cache.spread) el.ret.style.setProperty('--spread', (this.cache.spread = open));
    this.set('retAt', el.ret.style, this.markAt, 'transform');
    el.ret.classList.toggle('away', !seen);
    el.ret.classList.toggle('enemy', a.enemy);
    el.ret.classList.toggle('loading', a.reloading);
    el.ret.classList.toggle('round', a.gun === 'shotgun');
    const L = a.lock;
    if (L) {
      _v.set(L.x, L.y, L.z).project(cam);
      const size = Math.max(26, Math.min(160, (H * 0.9 * L.h) / Math.max(1, cam.position.distanceTo(_v2.set(L.x, L.y, L.z))) / Math.tan((cam.fov * Math.PI) / 360) / 2));
      if (_v.z < 1) {
        el.box.style.transform = `translate(${(((_v.x + 1) / 2) * W).toFixed(1)}px, ${(((1 - _v.y) / 2) * H).toFixed(1)}px)`;
        el.box.style.setProperty('--bw', `${(size * 0.55).toFixed(0)}px`);
        el.box.style.setProperty('--bh', `${size.toFixed(0)}px`);
        el.box.style.setProperty('--hpc', L.hp > 0.6 ? '#59ff8a' : L.hp > 0.3 ? '#ffd23f' : '#ff3b4f');
        el.hp.style.transform = `scaleX(${L.hp.toFixed(2)})`;
        el.box.classList.add('on');
      } else el.box.classList.remove('on');
    } else el.box.classList.remove('on');
  }
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

/** Tachometer face: ticks every 500 rpm, numbers every 1000, red zone from the redline. */
function tachDial(max, red) {
  const A0 = -130;
  const SW = 260;
  const pt = (r, a) => {
    const t = (a * Math.PI) / 180;
    return [80 + r * Math.sin(t), 80 - r * Math.cos(t)];
  };
  const ang = (x) => A0 + (x / max) * SW;
  let out = '';
  const [rx0, ry0] = pt(64, ang(red));
  const [rx1, ry1] = pt(64, ang(max));
  const large = ang(max) - ang(red) > 180 ? 1 : 0;
  out += `<path d="M${rx0.toFixed(1)} ${ry0.toFixed(1)} A64 64 0 ${large} 1 ${rx1.toFixed(1)} ${ry1.toFixed(1)}" fill="none" stroke="#e5281d" stroke-width="9"/>`;
  for (let k = 0; k <= max * 2; k++) {
    const x = k / 2;
    const major = k % 2 === 0;
    const a = ang(x);
    const [x0, y0] = pt(major ? 58 : 63, a);
    const [x1, y1] = pt(70, a);
    const hot = x >= red;
    out += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="${hot ? '#ffd6d2' : '#f2f4f7'}" stroke-width="${major ? 3 : 1.6}" stroke-linecap="round"/>`;
    if (major) {
      const [tx, ty] = pt(46, a);
      out += `<text x="${tx.toFixed(1)}" y="${(ty + 5).toFixed(1)}" class="tach-n${hot ? ' hot' : ''}">${digits(x)}</text>`;
    }
  }
  out += `<text x="80" y="60" class="tach-u">${digits('×1000')} ${t('rpm')}</text>`;
  return out;
}
