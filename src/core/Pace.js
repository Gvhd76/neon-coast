/**
 * Holds the frame rate: decides, from the time of every frame, how much of the picture to give up.
 *
 * It looks at whole windows of frames without their slowest few, so that a hitch (a part of town
 * being built, a shader compiled) costs nothing. Too slow for a while: one rung down the ladder,
 * and so on. If even the last rung made no difference, the picture was not what took the time (a
 * phone that saves its battery shows 30 frames a second whatever one does): all of it comes back.
 * Time to spare: back up, one rung at a time; a rung that did not hold is waited on for longer.
 */
export const PACE = {
  slow: 1 / 50, // s a frame: slower than this is too slow
  fast: 1 / 57, // ...and faster than this leaves time to spare
  window: 1.2, // s of frames looked at together
  drop: 0.1, // the share of the slowest frames left out
  settle: 0.4, // s not looked at after a change
  grace: 4, // s not looked at after a start
  helped: 0.9, // the frame time must fall to this share, or giving up was no use
  rest: 90, // s before it is tried again (then twice as long, and so on)
  upWait: 6, // s of spare time before a rung back up
  upMost: 45, // ...at most, when a rung did not hold
};

/** The ladder: how much of the resolution, and how many quality steps are taken (Settings.SHED). */
export function ladder(steps) {
  if (!steps) return [[1, 0], [0.9, 0], [0.8, 0], [0.7, 0]];
  // First the finest effects go, then a little of the resolution, then the rest step by step.
  const out = [[1, 0], [1, 1], [0.9, 1], [0.85, 1]];
  for (let s = 2; s <= steps; s++) out.push([0.85, s]);
  out.push([0.75, steps]);
  return out;
}

export class Pace {
  constructor(steps = 5) {
    this.reset(steps);
  }

  /** Starts again from the full picture. */
  reset(steps = this.steps) {
    this.steps = steps;
    this.rungs = ladder(steps);
    this.rung = 0;
    this.sharp = false; // the resolution was given back: it was not what took the time
    this.frames = [];
    this.time = 0;
    this.skip = PACE.grace;
    this.slowRuns = 0;
    this.first = 0; // the frame time of the full picture, when it was too slow
    this.spare = 0;
    this.upWait = PACE.upWait;
    this.sinceUp = 1e9;
    this.rest = 0;
    this.useless = 0; // how often giving up was no use
    this.probe = 0; // the frame time on the last rung, while its resolution is tried in full
    this.last = 0; // the frame time of the last window
    this.long = 0; // very long frames in a row
  }

  get scale() {
    return this.sharp ? 1 : this.rungs[this.rung][0];
  }

  get shed() {
    return this.rungs[this.rung][1];
  }

  /** One frame took dt seconds. Returns true when `scale` or `shed` has changed. */
  feed(dt) {
    // A long frame is the tab having been away, or a hitch. Several in a row are a picture far too heavy.
    this.long = dt > 0.25 ? this.long + 1 : 0;
    if (!(dt > 0) || dt > 2 || (this.long && this.long < 3)) return false;
    this.sinceUp += dt;
    if (this.rest > 0) this.rest -= dt;
    if (this.skip > 0) {
      this.skip -= dt;
      return false;
    }
    this.frames.push(dt);
    this.time += dt;
    if (this.time < PACE.window) return false;
    const f = this.frames.sort((a, b) => a - b);
    const n = Math.max(1, Math.floor(f.length * (1 - PACE.drop)));
    let sum = 0;
    for (let i = 0; i < n; i++) sum += f[i];
    const took = this.time;
    this.frames = [];
    this.time = 0;
    return this.judge(sum / n, took);
  }

  judge(ms, took) {
    this.last = ms;
    const before = `${this.scale}|${this.shed}`;
    const end = this.rungs.length - 1;
    if (this.probe) {
      // The last rung, with its resolution back in full: is it any slower?
      if (ms > this.probe * 1.05) this.sharp = false;
      this.probe = 0;
    } else if (ms > PACE.slow) {
      this.spare = 0;
      this.slowRuns++;
      if (this.sinceUp < 8) {
        this.upWait = Math.min(PACE.upMost, this.upWait * 2.5);
        this.sinceUp = 1e9;
        this.move(this.rung + 1);
      } else if (this.rung === 0) {
        if (this.slowRuns >= 2 && this.rest <= 0) {
          this.first = ms;
          // (It was no use before: only the last rung is worth a look.)
          this.move(this.useless ? end : 1);
        }
      } else if (this.rung < end) this.move(this.rung + 1);
      else if (ms > this.first * PACE.helped) {
        this.useless++;
        this.rest = PACE.rest * 2 ** (this.useless - 1);
        this.sharp = false;
        this.move(0);
      } else if (!this.sharp && !this.probed) {
        this.probed = true;
        this.probe = ms;
        this.sharp = true;
      }
    } else {
      this.slowRuns = 0;
      this.spare = ms < PACE.fast ? this.spare + took : 0;
      if (this.rung > 0 && this.spare >= this.upWait) {
        this.move(this.rung - 1);
        this.sinceUp = 0;
      }
    }
    const changed = before !== `${this.scale}|${this.shed}`;
    if (changed) this.skip = PACE.settle;
    return changed;
  }

  move(to) {
    this.rung = Math.min(this.rungs.length - 1, Math.max(0, to));
    this.spare = 0;
    this.slowRuns = 0;
    this.probed = false;
    if (this.rung < this.rungs.length - 1) this.sharp = false;
  }
}
