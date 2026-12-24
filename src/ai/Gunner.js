import { clamp } from '../core/math.js';
import { placeOn } from '../combat/Cover.js';
import { overCrouch, overTip } from '../entities/TakeCover.js';
import { COVER, NPC_COVER } from '../config/weapons.js';

// Officers, crooks and gangs behind cover. They use the same places as the player (Cover.js), no
// two of them the same one: run there, stay down, come up (or step out at the end of a wall) to
// shoot, and load out of sight. The state is kept on the fighter: cover (the place), coverT (until
// they look for a better one), coverRun (seconds on the way), noCover (seconds without any).

const P = {};
const OUT = { vx: 0, vz: 0, run: false, hid: false, ready: true, face: 0 };

/** Forgets the place behind cover; `rest`: does without one for so many seconds. */
export function leaveCover(game, who, rest = 0) {
  if (who.cover) game.combat?.covers.drop(who);
  who.cover = null;
  who.coverRun = 0;
  who.noCover = rest;
}

/** From where they would look at their enemy: { x, z }. */
export function eyeOf(who, ch) {
  const c = who.cover;
  return c?.tall ? placeOn(c.f, c.end * (c.f.half + 0.25), COVER.gap, P) : ch;
}

/**
 * One step behind cover against the enemy at `f` ({ x, z }). up: wants to shoot now. go(x, z,
 * speed, stop): the way there. Returns null when there is nothing to hide behind, otherwise
 * { vx, vz, run (still on the way), hid, ready (far enough out to shoot), face (heading) }.
 */
export function behind(game, who, ch, f, dt, up, go, reach = NPC_COVER.reach) {
  const C = game.combat.covers;
  const now = game.combat.clock;
  who.noCover = (who.noCover || 0) - dt;
  who.coverT = (who.coverT || 0) - dt;
  if (who.cover && !C.good(who.cover, f)) leaveCover(game, who);
  if (!who.cover) {
    if (who.noCover > 0 || who.coverT > 0) return null;
    who.coverT = 1.2 + (ch.pace || 1) * 0.6;
    who.cover = C.spot(who, ch, f, now, reach);
    who.coverRun = 0;
    if (!who.cover) return null;
  }
  const c = who.cover;
  C.hold(who, c.x, c.z, now);
  const s = ch.animState;
  const d = Math.hypot(c.x - ch.x, c.z - ch.z);
  OUT.face = Math.atan2(f.x - ch.x, f.z - ch.z);
  OUT.run = d > 1;
  OUT.hid = OUT.ready = false;
  if (OUT.run) {
    who.coverRun += dt;
    if (who.coverRun > 6) {
      leaveCover(game, who, 5);
      return null;
    }
    [OUT.vx, OUT.vz] = go(c.x, c.z, NPC_COVER.speed, 0.3);
    if (d < 2.5 && !c.tall) s.crouchTo = 1;
    return OUT;
  }
  who.coverRun = 0;
  const load = ch.loadT > 0;
  const out = up && !load;
  // Hidden, or as far out as it takes.
  const at = c.tall ? placeOn(c.f, c.end * (c.f.half + (out ? COVER.peek[c.end > 0 ? 0 : 1] : -COVER.end)), COVER.gap, P) : c;
  const ex = at.x - ch.x;
  const ez = at.z - ch.z;
  const l = Math.hypot(ex, ez) || 1e-3;
  const v = Math.min(2.6, l * 7);
  OUT.vx = (ex / l) * v;
  OUT.vz = (ez / l) * v;
  OUT.hid = !out;
  if (out) {
    s.crouchTo = c.tall ? 0 : overCrouch(c.top);
    s.tipTo = c.tall ? 0 : overTip(c.top);
    s.leanTo = c.tall ? c.end : 0;
    OUT.ready = c.tall ? l < 0.16 : s.tuck < 0.25;
  } else {
    s.crouchTo = c.tall ? 0 : 1;
    s.tuckTo = c.tall ? 0 : clamp((1.32 - c.top) / 0.3, 0, 1);
    s.coverTo = 1;
    if (c.tall) OUT.face = Math.atan2(c.nz * c.end * 0.88 + c.nx * 0.48, -c.nx * c.end * 0.88 + c.nz * 0.48);
  }
  return OUT;
}
