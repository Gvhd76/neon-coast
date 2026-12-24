import * as THREE from 'three';
import { GunHold, handTurn, curl, LEFT, RIGHT, Pose } from './GunHold.js';

// A driver's hands: closed round the rim of the steering wheel wherever it has turned to, the
// right one over on the gear stick while a gear is changed. The arms, wrists and fingers are the
// ones that hold guns (GunHold), solved once the back has its pose for the frame.
//
// s.gripL / s.gripR: the point on the rim; s.rim: { q, a }: how the wheel is tilted and turned, all
// in the frame of the character's group. s.gear: { k, at }: the right hand's way to the knob.

const V3 = THREE.Vector3;
const Q4 = THREE.Quaternion;

// Round the rim (x: outwards along the spoke, y: along the rim, upwards, z: away from the driver).
const round = (sd) => ({
  q: handTurn([0.12 * sd, 0.3, 0.95], [-sd, 0.05, 0.12], sd),
  k: new V3(0.021 * sd, 0.012, 0.022),
  g: curl(0.95, 1.0, 0.55, 0.9, 0.95, [0.35, -0.15, 0.1, 0.35]),
});
const RIM = [round(1), round(-1)];
const KNOB = { q: handTurn([0.1, -0.35, 0.93], [0.15, -0.95, -0.35], -1), k: new V3(-0.004, 0.03, 0.03), g: curl(0.7, 0.75, 0.4, 0.6, 0.7, [0.2, 0.1, 0, 0.3]) };

const POLE = [new V3(0.75, -1, -0.25), new V3(-0.75, -1, -0.25)];
const _t = [new Pose(), new Pose()];
const _k = new Pose();
const _q = new Q4();
const _p = new V3();
const _v = new V3();
const _pole = new V3();

export class WheelHold {
  constructor(anim) {
    this.anim = anim;
    this.chest = new Pose();
    this.hips = new Pose();
    this.sp3 = new Pose();
    this.now = [new Pose(), new Pose()];
    this.elbow = new V3();
    this.elbows = [new V3(), new V3()];
    this.err = [0, 0];
    this.w = 0;
  }

  /** A point and a turn of the group's frame, brought into the chest's. */
  toChest(p, q, H, out) {
    const sc = this.anim.mesh.scale.x || 1;
    out.q.multiplyQuaternions(q, H.q);
    _v.copy(this.anim.rest[H.sd]).applyQuaternion(out.q); // from the wrist to the knuckles
    out.p.copy(H.k).divideScalar(sc).applyQuaternion(q).add(_p.copy(p).divideScalar(sc)).sub(_v).sub(this.chest.p);
    _q.copy(this.chest.q).invert();
    out.p.applyQuaternion(_q);
    out.q.premultiply(_q);
    return out;
  }

  solve(dt, s, on) {
    this.w = Math.min(1, Math.max(0, this.w + (on ? dt / 0.3 : -dt / 0.15)));
    if (this.w <= 0 || !s.gripL || !s.rim) {
      if (this.shown) {
        this.fingers(LEFT, null, 0);
        this.fingers(RIGHT, null, 0);
      }
      this.shown = false;
      return;
    }
    this.shown = true;
    const w = this.w * this.w * (3 - 2 * this.w);
    this.frames();
    const sides = [LEFT, RIGHT];
    for (let i = 0; i < 2; i++) {
      this.handNow(sides[i], this.now[i]);
      this.elbows[i].copy(this.elbow);
    }
    for (let i = 0; i < 2; i++) {
      const S = sides[i];
      const H = RIM[i];
      H.sd = S.fingers;
      this.toChest(i ? s.gripR : s.gripL, s.rim, H, _t[i]);
      let g = H.g;
      if (i && s.gear && s.gear.k > 0) {
        KNOB.sd = S.fingers;
        this.toChest(s.gear.at, UPRIGHT, KNOB, _k);
        // (Off the rim towards the lap first, so that the hand does not pass through the wheel.)
        _t[1].mix(_t[1], _k, s.gear.k);
        _p.set(0, 0.02, -0.07).multiplyScalar(Math.sin(Math.PI * s.gear.k)).applyQuaternion(_q.copy(this.chest.q).invert());
        _t[1].p.add(_p);
        if (s.gear.k > 0.5) g = KNOB.g;
      }
      if (w < 1) _t[i].mix(this.now[i], _t[i], w);
      this.arm(S, _t[i], _pole.copy(POLE[i]), this.elbows[i], w);
      this.fingers(S, g, w);
    }
  }
}
const UPRIGHT = new Q4();
for (const k of ['frames', 'handNow', 'arm', 'fingers']) WheelHold.prototype[k] = GunHold.prototype[k];
