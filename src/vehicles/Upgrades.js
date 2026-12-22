import { VEHICLES } from './VehicleCatalog.js';
import { UPGRADES } from '../config/tuning.js';

export const UPGRADE_KINDS = Object.keys(UPGRADES);
export const MAX_LEVEL = 3;

/** A clean { engine, brakes, tyres } record of levels 0..3 from anything (a save, nothing). */
export function levelsOf(raw) {
  const out = {};
  for (const k of UPGRADE_KINDS) out[k] = Math.max(0, Math.min(MAX_LEVEL, Math.floor(Number(raw?.[k])) || 0));
  return out;
}

/** The car's numbers with its upgrades fitted (the catalogue entry itself when it has none). */
export function upgradedSpec(model, raw) {
  const base = VEHICLES[model];
  const levels = levelsOf(raw);
  if (!UPGRADE_KINDS.some((k) => levels[k])) return base;
  const spec = { ...base };
  const gain = {};
  for (const k of UPGRADE_KINDS) for (const [stat, per] of Object.entries(UPGRADES[k])) if (stat !== 'cost') gain[stat] = (gain[stat] || 0) + per * levels[k];
  for (const stat in gain) spec[stat] = base[stat] * (1 + gain[stat]);
  return spec;
}

/** Price of the next level, or null when it is fully upgraded. */
export function upgradePrice(model, kind, level) {
  if (level >= MAX_LEVEL) return null;
  return Math.round((VEHICLES[model].value * UPGRADES[kind].cost[level]) / 10) * 10;
}
