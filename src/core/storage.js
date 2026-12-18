// localStorage can be missing or throw (private mode, sandboxed frames). Fall back to memory.
const memory = new Map();

export function readJSON(key, fallback = null) {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw != null) return JSON.parse(raw);
  } catch (_) {
    /* ignore */
  }
  return memory.has(key) ? JSON.parse(memory.get(key)) : fallback;
}

export function writeJSON(key, value) {
  const raw = JSON.stringify(value);
  memory.set(key, raw);
  try {
    window.localStorage.setItem(key, raw);
    return true;
  } catch (_) {
    return false;
  }
}

export function remove(key) {
  memory.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch (_) {
    /* ignore */
  }
}
