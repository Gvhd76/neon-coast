import { readJSON, writeJSON, remove } from './storage.js';

const KEY = 'neoncoast.save.v1';
export const SAVE_VERSION = 1;

/**
 * Auto-save. Progress is written to localStorage periodically, after rewards and purchases,
 * and when the page is hidden. Inside the Claude artifact viewer the state is additionally
 * handed to `claude.hot` so a page reload keeps the run.
 */
export class SaveSystem {
  constructor(bus) {
    this.bus = bus;
    this.getState = null;
    this.timer = 0;
    this.interval = 20;
    this.enabled = false;
    this.hotData = null;
    const hot = typeof window !== 'undefined' ? window.claude?.hot : null;
    if (hot?.snapshot) {
      try {
        hot.snapshot(() => {
          const state = this.getState && this.enabled ? this.getState() : this.load();
          if (!state) return {};
          state.version = SAVE_VERSION;
          state.savedAt = state.savedAt && !this.enabled ? state.savedAt : Date.now();
          return state;
        });
      } catch (_) {
        /* ignore */
      }
    }
    const flush = () => this.saveNow('hidden');
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
      window.addEventListener('pagehide', flush);
    }
  }

  /** Data handed back by claude.hot.ready (if any) wins when it is newer. */
  adoptHotData(data) {
    if (data && data.version === SAVE_VERSION && data.savedAt) {
      const local = readJSON(KEY, null);
      if (!local || (local.savedAt || 0) < data.savedAt) writeJSON(KEY, data);
    }
  }

  hasSave() {
    const s = readJSON(KEY, null);
    return !!(s && s.version === SAVE_VERSION);
  }

  load() {
    const s = readJSON(KEY, null);
    return s && s.version === SAVE_VERSION ? s : null;
  }

  clear() {
    remove(KEY);
  }

  start(getState) {
    this.getState = getState;
    this.enabled = true;
    this.timer = 0;
  }

  stop() {
    this.enabled = false;
  }

  update(dt) {
    if (!this.enabled) return;
    this.timer += dt;
    if (this.timer >= this.interval) this.saveNow('auto');
  }

  saveNow(reason = 'manual') {
    if (!this.enabled || !this.getState) return false;
    this.timer = 0;
    const state = this.getState();
    if (!state) return false;
    state.version = SAVE_VERSION;
    state.savedAt = Date.now();
    writeJSON(KEY, state);
    this.bus?.emit('saved', { reason });
    return true;
  }
}
