import { ICONS } from './icons.js';
import { t, getLanguage, num, localizeDigits } from '../core/i18n.js';
import { GAME } from '../config/names.js';
import { drawBlip, drawArrow, drawRoute, MAP_VIEW } from './Minimap.js';
import { inWorld } from '../world/CityLayout.js';
import { formatMoney, formatTime } from '../core/math.js';
import { viewport } from './Viewport.js';
import { HERO_SPLASH } from './heroArt.js';

/* global GAME_VERSION */
const VERSION = typeof GAME_VERSION === 'string' ? GAME_VERSION : 'dev';
// The first word of the game's name is painted, the rest glows.
const [WORD, ...REST] = GAME.title.split(' ');
const LOGO = `<div class="logo"><span class="logo-coast">${WORD}</span><span class="logo-neon">${REST.join(' ')}</span></div>`;

/**
 * Menu screens: loading, start, pause, settings, how-to-play, full map and confirm dialog.
 * Re-rendered when the language changes.
 */
export class Menus {
  constructor(root, game) {
    this.game = game;
    this.root = root;
    this.el = document.createElement('div');
    this.el.className = 'menus';
    root.appendChild(this.el);
    this.current = null;
    this.stack = [];
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('input', (e) => this.onInput(e));
    this.el.addEventListener('pointerdown', (e) => this.onSliderDown(e));
    this.mapCanvas = null;
  }

  // ---------------------------------------------------------------- screens
  showLoading() {
    this.el.innerHTML = `
      <div class="screen screen-loading">
        ${LOGO}
        <div class="load-bar"><i></i></div>
        <div class="load-text">${t('loading')}…</div>
      </div>`;
    this.current = 'loading';
  }

  setProgress(p, text) {
    const bar = this.el.querySelector('.load-bar i');
    if (bar) bar.style.transform = `scaleX(${Math.max(0.02, Math.min(1, p))})`;
    if (text) {
      const tx = this.el.querySelector('.load-text');
      if (tx) tx.textContent = text;
    }
  }

  showError(message) {
    this.el.innerHTML = `<div class="screen screen-loading">${LOGO}<div class="load-error">${message}</div></div>`;
  }

  show(name, push = false) {
    if (push && this.current) this.stack.push(this.current);
    else if (!push) this.stack.length = 0;
    this.current = name;
    const g = this.game;
    const fsAvail = g.fullscreenAvailable();
    const fsLabel = g.isFullscreen() ? t('exitFullscreen') : t('fullscreen');
    let html = '';
    if (name === 'start') {
      const hasSave = g.save.hasSave();
      html = `
        <div class="screen screen-start">
          <div class="hero-art" style="background-image:url(${HERO_SPLASH})"></div>
          <div class="start-left">
            ${LOGO}
            <div class="tagline">${t('tagline')}</div>
            <div class="menu-list">
              ${hasSave ? `<button class="mbtn primary" data-act="continue">${ICONS.play}<span>${t('continue')}</span></button>` : ''}
              <button class="mbtn ${hasSave ? '' : 'primary'}" data-act="${hasSave ? 'newgame' : 'play'}">${hasSave ? '' : ICONS.play}<span>${hasSave ? t('newGame') : t('play')}</span></button>
              <button class="mbtn" data-act="settings">${ICONS.settings}<span>${t('settings')}</span></button>
              <button class="mbtn" data-act="howto">${ICONS.hand}<span>${t('howTo')}</span></button>
              ${fsAvail ? `<button class="mbtn" data-act="fullscreen">${ICONS.fullscreen}<span>${fsLabel}</span></button>` : ''}
            </div>
          </div>
          <div class="lang-switch">
            <button class="seg ${getLanguage() === 'en' ? 'on' : ''}" data-set="language" data-val="en">EN</button>
            <button class="seg ${getLanguage() === 'fa' ? 'on' : ''}" data-set="language" data-val="fa">فا</button>
          </div>
          <div class="credit">${GAME.title} · ${VERSION}</div>
        </div>`;
    } else if (name === 'pause') {
      const st = g.stats();
      html = `
        <div class="screen screen-pause">
          <div class="panel">
            <div class="panel-title">${t('paused')}</div>
            <div class="pause-grid">
              <div class="menu-list">
                <button class="mbtn primary" data-act="resume">${ICONS.play}<span>${t('resume')}</span></button>
                <button class="mbtn" data-act="map">${ICONS.map}<span>${t('map')}</span></button>
                <button class="mbtn" data-act="missions">${ICONS.flag}<span>${t('missions')}</span></button>
                <button class="mbtn" data-act="settings">${ICONS.settings}<span>${t('settings')}</span></button>
                <button class="mbtn" data-act="howto">${ICONS.hand}<span>${t('howTo')}</span></button>
                ${fsAvail ? `<button class="mbtn" data-act="fullscreen">${ICONS.fullscreen}<span>${fsLabel}</span></button>` : ''}
                <button class="mbtn ghost" data-act="quit">${ICONS.exit}<span>${t('quit')}</span></button>
              </div>
              <div class="stats">
                <div class="stats-title">${t('stats')}</div>
                <div class="stat"><span>${t('playTime')}</span><b>${formatTime(st.playTime)}</b></div>
                <div class="stat"><span>${t('distance')}</span><b>${(st.distance / 1000).toFixed(1)} ${t('km')}</b></div>
                <div class="stat"><span>${t('bestDrift')}</span><b>${num(st.bestDrift)}</b></div>
                <div class="stat"><span>${t('missionsDone')}</span><b>${st.missions}</b></div>
                <div class="stat"><span>${t('packages')}</span><b>${st.stashes}</b></div>
              </div>
            </div>
          </div>
        </div>`;
    } else if (name === 'mission') {
      html = g.missions.introHTML();
    } else if (name === 'missions') {
      html = g.missions.listHTML();
    } else if (name === 'arms') {
      html = g.combat.shopHTML();
    } else if (name === 'clothes') {
      html = g.wardrobe.shopHTML();
    } else if (name === 'dealer') {
      html = g.dealer.shopHTML();
    } else if (name === 'settings') {
      html = this.settingsHTML();
    } else if (name === 'howto') {
      html = `
        <div class="screen screen-howto">
          <div class="panel wide">
            <div class="panel-title">${t('howTo')}</div>
            <ul class="howto">${t('howList').map((l) => `<li>${l}</li>`).join('')}</ul>
            <div class="panel-foot"><button class="mbtn primary small" data-act="back">${t('back')}</button></div>
          </div>
        </div>`;
    } else if (name === 'map') {
      html = `
        <div class="screen screen-map">
          <canvas class="bigmap"></canvas>
          <div class="map-ui">
            <div class="map-hint">${t('setWaypoint')}</div>
            <div class="map-legend">
              <span><i class="lg lg-you"></i>${t('legendYou')}</span>
              <span><i class="lg lg-mission"></i>${t('legendMission')}</span>
              <span><i class="lg lg-service"></i>${t('legendService')}</span>
            </div>
            <div class="map-btns">
              <button class="mbtn small map-zoom" data-act="mapzoom" aria-label="zoom">+</button>
              <button class="mbtn small" data-act="clearwp">${t('clearWaypoint')}</button>
              <button class="mbtn primary small" data-act="back">${ICONS.close}<span>${t('back')}</span></button>
            </div>
          </div>
        </div>`;
    } else if (name === 'none') {
      html = '';
    }
    this.el.innerHTML = html;
    localizeDigits(this.el);
    this.el.classList.toggle('active', name !== 'none');
    if (name === 'map') this.setupMap();
    this.game.onMenuChanged?.(name);
  }

  settingsHTML() {
    const s = this.game.settings;
    const seg = (key, vals) => vals.map(([v, label]) => `<button class="seg ${s.get(key) === v ? 'on' : ''}" data-set="${key}" data-val="${v}">${label}</button>`).join('');
    const range = (key, min, max, step) => `<input type="range" min="${min}" max="${max}" step="${step}" value="${s.get(key)}" data-range="${key}">`;
    const tog = (key) => `<button class="toggle ${s.get(key) ? 'on' : ''}" data-toggle="${key}"><i></i><span>${s.get(key) ? t('on') : t('off')}</span></button>`;
    return `
      <div class="screen screen-settings">
        <div class="panel wide">
          <div class="panel-title">${t('settings')}</div>
          <div class="settings">
            <div class="srow"><label>${t('graphics')}</label><div class="segs">${seg('quality', [['low', t('low')], ['medium', t('medium')], ['high', t('high')]])}</div></div>
            <div class="srow note"><span>${t('aaNote')}</span></div>
            <div class="srow"><label>${t('weather')}</label><div class="segs">${seg('weather', [['auto', t('weatherAuto')], ['clear', t('weatherClear')], ['rain', t('weatherRain')]])}</div></div>
            <div class="srow"><label>${t('chaos')}</label><div class="segs">${seg('chaos', [['low', t('chaosLow')], ['medium', t('chaosMedium')], ['high', t('chaosHigh')]])}</div></div>
            <div class="srow"><label>${t('music')}</label>${range('musicVolume', 0, 1, 0.05)}</div>
            <div class="srow"><label>${t('sfx')}</label>${range('sfxVolume', 0, 1, 0.05)}</div>
            <div class="srow"><label>${t('steering')}</label><div class="segs">${seg('steerMode', [['arrows', t('steerArrows')], ['joystick', t('steerJoystick')]])}</div></div>
            <div class="srow"><label>${t('driveLayout')}</label><div class="segs">${seg('driveLayout', [['pedals', t('layoutPedals')], ['classic', t('layoutClassic')]])}</div></div>
            <div class="srow"><label>${t('driveAssist')}</label>${tog('driveAssist')}</div>
            <div class="srow"><label>${t('sensitivity')}</label>${range('sensitivity', 0.3, 2.5, 0.1)}</div>
            <div class="srow"><label>${t('controlsSize')}</label>${range('controlsScale', 0.75, 1.35, 0.05)}</div>
            <div class="srow"><label>${t('controlsOpacity')}</label>${range('controlsOpacity', 0.25, 1, 0.05)}</div>
            ${viewport.rotated ? `<div class="srow"><label>${t('landscapeFlip')}</label>${tog('landscapeFlip')}</div>` : ''}
            <div class="srow"><label>${t('dynamicRes')}</label>${tog('dynamicRes')}</div>
            <div class="srow"><label>${t('showFps')}</label>${tog('showFps')}</div>
            <div class="srow"><label>${t('vibration')}</label>${tog('vibration')}</div>
            <div class="srow"><label>${t('language')}</label><div class="segs">${seg('language', [['en', 'English'], ['fa', 'فارسی']])}</div></div>
            <div class="srow"><label>${t('resetProgress')}</label><button class="mbtn danger small" data-act="reset">${t('resetProgress')}</button></div>
          </div>
          <div class="panel-foot"><button class="mbtn primary small" data-act="back">${t('back')}</button></div>
        </div>
      </div>`;
  }

  confirm(text, onYes) {
    const d = document.createElement('div');
    d.className = 'confirm';
    d.innerHTML = `<div class="panel small"><div class="confirm-text">${text}</div><div class="panel-foot"><button class="mbtn danger small" data-c="yes">${t('yes')}</button><button class="mbtn small" data-c="no">${t('no')}</button></div></div>`;
    localizeDigits(d);
    d.addEventListener('click', (e) => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      e.stopPropagation();
      d.remove();
      if (b.dataset.c === 'yes') onYes();
    });
    this.el.appendChild(d);
  }

  /** Re-render the current screen, keeping the back stack. */
  rerender() {
    const keep = [...this.stack];
    this.show(this.current, false);
    this.stack = keep;
  }

  // ---------------------------------------------------------------- events
  onClick(e) {
    const g = this.game;
    const a = e.target.closest('[data-act]');
    if (a) {
      g.audio?.play('ui');
      const act = a.dataset.act;
      switch (act) {
        case 'play':
          g.startGame(false);
          break;
        case 'continue':
          g.startGame(true);
          break;
        case 'newgame':
          this.confirm(t('resetConfirm'), () => g.startGame(false, true));
          break;
        case 'resume':
          g.resume();
          break;
        case 'settings':
          this.show('settings', true);
          break;
        case 'howto':
          this.show('howto', true);
          break;
        case 'map':
          this.show('map', true);
          break;
        case 'fullscreen':
          g.toggleFullscreen().then(() => this.rerender());
          break;
        case 'quit':
          g.quitToMenu();
          break;
        case 'back':
          this.goBack();
          break;
        case 'reset':
          this.confirm(t('resetConfirm'), () => {
            g.resetProgress();
          });
          break;
        case 'clearwp':
          g.clearWaypoint();
          this.drawMap();
          break;
        case 'mapzoom':
          this.mapZoom = this.mapZoom > 1 ? 1 : 2.4;
          a.textContent = this.mapZoom > 1 ? '−' : '+';
          this.drawMap();
          break;
        case 'missions':
          this.show('missions', true);
          break;
        default:
          if (act.startsWith('arms')) g.combat?.onMenuAct(act, a);
          else if (act.startsWith('clothes')) g.wardrobe?.onMenuAct(act, a);
          else if (act.startsWith('dealer')) g.dealer?.onMenuAct(act, a);
          else g.missions?.onMenuAct(act, a);
          break;
      }
      return;
    }
    const sb = e.target.closest('[data-set]');
    if (sb) {
      g.audio?.play('ui');
      g.settings.set(sb.dataset.set, sb.dataset.val);
      this.rerender();
      return;
    }
    const tb = e.target.closest('[data-toggle]');
    if (tb) {
      g.audio?.play('ui');
      const k = tb.dataset.toggle;
      g.settings.set(k, !g.settings.get(k));
      tb.classList.toggle('on', g.settings.get(k));
      tb.querySelector('span').textContent = g.settings.get(k) ? t('on') : t('off');
    }
  }

  goBack() {
    const prev = this.stack.pop();
    if (prev) {
      const keep = [...this.stack];
      this.show(prev, false);
      this.stack = keep;
    } else this.game.menuBack(this.current);
  }

  /**
   * Sliders while the game is turned to landscape (see Viewport.js): the browser's own slider
   * reads the finger in screen space, so the drag is handled here in game space instead.
   */
  onSliderDown(e) {
    const input = e.target.closest?.('input[type="range"]');
    if (!input || !viewport.rotated) return;
    e.preventDefault();
    try {
      input.setPointerCapture(e.pointerId);
    } catch (_) {
      /* synthetic pointer */
    }
    const set = (ev) => {
      const r = viewport.rect(input);
      const x = viewport.toGame(ev.clientX, ev.clientY).x - r.left;
      const thumb = Math.min(10, r.width / 4); // the track ends half a thumb in from the edges
      let f = Math.min(1, Math.max(0, (x - thumb) / Math.max(1, r.width - thumb * 2)));
      if (getComputedStyle(input).direction === 'rtl') f = 1 - f;
      const min = Number(input.min) || 0;
      const max = Number(input.max) || 100;
      const v = String(min + f * (max - min));
      if (input.value === v) return;
      input.value = v; // the browser snaps it to the step
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const move = (ev) => ev.pointerId === e.pointerId && set(ev);
    const end = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      input.removeEventListener('pointermove', move);
      input.removeEventListener('pointerup', end);
      input.removeEventListener('pointercancel', end);
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    input.addEventListener('pointermove', move);
    input.addEventListener('pointerup', end);
    input.addEventListener('pointercancel', end);
    set(e);
  }

  onInput(e) {
    const r = e.target.closest('[data-range]');
    if (r) this.game.settings.set(r.dataset.range, parseFloat(r.value));
  }

  // ---------------------------------------------------------------- full map
  setupMap() {
    const c = this.el.querySelector('.bigmap');
    this.mapCanvas = c;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(viewport.w * dpr);
    c.height = Math.round(viewport.h * dpr);
    this.mapDpr = dpr;
    this.mapZoom = 1;
    const me = this.game.mapState();
    this.mapAt = { x: me.x, z: me.z }; // the middle of the view when zoomed in
    // Drag to move the map (when zoomed in), tap to set the waypoint.
    let drag = null;
    c.addEventListener('pointerdown', (e) => {
      if (drag) return;
      const p = viewport.local(e, c);
      drag = { id: e.pointerId, x: p.x, y: p.y, moved: false };
      try {
        c.setPointerCapture(e.pointerId);
      } catch (_) {
        /* synthetic pointer */
      }
    });
    c.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const p = viewport.local(e, c);
      if (!drag.moved && Math.hypot(p.x - drag.x, p.y - drag.y) < 9) return;
      drag.moved = true;
      if (this.mapZoom > 1) {
        this.mapAt = { x: this.mapView.cx - ((p.x - drag.x) * dpr) / this.mapView.scale, z: this.mapView.cz - ((p.y - drag.y) * dpr) / this.mapView.scale };
        this.drawMap();
      }
      drag.x = p.x;
      drag.y = p.y;
    });
    const end = (e) => {
      if (drag?.id === e.pointerId) this.mapDragged = drag.moved;
      drag = null;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('click', (e) => {
      const dragged = this.mapDragged;
      this.mapDragged = false;
      if (dragged) return;
      const p = viewport.local(e, c);
      const v = this.mapView;
      const x = (p.x * dpr - v.w / 2) / v.scale + v.cx;
      const z = (p.y * dpr - v.h / 2) / v.scale + v.cz;
      if (inWorld(x, z)) {
        this.game.setWaypoint(x, z);
        this.drawMap();
      }
    });
    this.drawMap();
  }

  drawMap() {
    const c = this.mapCanvas;
    if (!c || !this.game.mapRenderer) return;
    const ctx = c.getContext('2d');
    const w = c.width;
    const h = c.height;
    ctx.fillStyle = '#2f84ad';
    ctx.fillRect(0, 0, w, h);
    const zoom = this.mapZoom || 1;
    const scale = Math.min(w / MAP_VIEW.w, h / MAP_VIEW.h) * zoom;
    // Zoomed in, the view follows the finger but stays over the city.
    const mid = (v, c, size, view) => {
      const room = Math.max(0, size / 2 - view / scale / 2);
      return Math.min(c + room, Math.max(c - room, v));
    };
    if (zoom > 1) this.mapAt = { x: mid(this.mapAt.x, MAP_VIEW.cx, MAP_VIEW.w, w), z: mid(this.mapAt.z, MAP_VIEW.cz, MAP_VIEW.h, h) };
    this.mapView = { cx: zoom > 1 ? this.mapAt.x : MAP_VIEW.cx, cz: zoom > 1 ? this.mapAt.z : MAP_VIEW.cz, rot: 0, scale, w, h };
    const project = this.game.mapRenderer.drawBase(ctx, this.mapView);
    const dpr = this.mapDpr;
    // District labels: the ones that fit without covering each other or an icon.
    const st = this.game.mapState();
    ctx.save();
    const size = Math.round((zoom > 1 ? 11 : 8.5) * dpr);
    ctx.font = `700 ${size}px "Vazirmatn", sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.5 * dpr;
    ctx.strokeStyle = 'rgba(240, 240, 235, 0.75)';
    ctx.fillStyle = 'rgba(20, 24, 40, 0.9)';
    const r = 8 * dpr;
    const taken = st.blips.map((b) => project(b.x, b.z)).map((p) => [p.x - r, p.y - r, p.x + r, p.y + r]);
    for (const l of this.game.mapRenderer.labels) {
      const p = project(l.x, l.z);
      const text = l.text;
      const half = ctx.measureText(text).width / 2 + 3 * dpr;
      for (const dy of [0, 13 * dpr, -13 * dpr, 22 * dpr, -20 * dpr, 30 * dpr]) {
        const box = [p.x - half, p.y + dy - size, p.x + half, p.y + dy + 4 * dpr];
        if (taken.some((q) => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1])) continue;
        taken.push(box);
        ctx.strokeText(text, p.x, p.y + dy);
        ctx.fillText(text, p.x, p.y + dy);
        break;
      }
    }
    ctx.restore();
    if (st.route) drawRoute(ctx, project, st.route, '#c06bff', 4 * dpr);
    for (const b of st.blips) drawBlip(ctx, project(b.x, b.z), b.type, b.color, (b.size || 6) * dpr * 1.3, b.label || '');
    const pa = Math.atan2(Math.cos(st.heading), Math.sin(st.heading)) + Math.PI / 2;
    drawArrow(ctx, project(st.x, st.z), pa, 11 * dpr);
  }
}
