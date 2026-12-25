import { JOB_PLACES } from './data/places.js';
import { QUARTERS } from '../config/names.js';
import { Track } from './Track.js';

// The ways of the free jobs that are not in the data files of the story: the city race and the
// sprint against the clock. Both follow the streets (Track.js); the gates stand along them.

const made = new Map();
const trackFor = (id) => {
  if (!made.has(id)) made.set(id, new Track([{ via: JOB_PLACES[id].via }]));
  return made.get(id);
};

/** { track, start (metres along it), gates: [[x, z], ...] } */
export function course(id) {
  const { start, gate } = JOB_PLACES[id];
  const track = trackFor(id);
  const n = Math.round((track.length - start) / gate);
  const gates = Array.from({ length: n }, (_, i) => {
    const p = track.at(start + ((track.length - start - 1) * (i + 1)) / n);
    return [p.x, p.z];
  });
  return { track, start, gates };
}

/** A place on a course: `side` metres to the right of the line. */
export function beside(track, s, side) {
  const p = track.at(s);
  return { x: p.x - Math.cos(p.h) * side, z: p.z + Math.sin(p.h) * side, h: p.h };
}

/** Where parcels go: { x, z, name }. */
export const DROPS = JOB_PLACES.delivery.drops.map(([x, z, quarter]) => ({ x, z, quarter, name: QUARTERS[quarter] }));
