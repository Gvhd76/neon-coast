const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ease = (x) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};
/** 0 -> 1 -> 0 between t0 and t1, turning round at `mid` of the way. */
const there = (t, t0, t1, mid = 0.42) => {
  if (t <= t0 || t >= t1) return 0;
  const u = (t - t0) / (t1 - t0);
  return ease(u < mid ? u / mid : 1 - (u - mid) / (1 - mid));
};

/**
 * The works of one gun in somebody's hands: after every shot the slide or bolt runs back, the pump
 * is racked, the bolt handle is lifted, pulled and pushed home, or the revolver's hammer is cocked
 * and its cylinder turns to the next chamber. The reload pose sets `rack` (cocking by hand) and
 * `open` (the revolver's cylinder swung out).
 */
export class GunMotion {
  constructor(model, parts) {
    this.model = model;
    this.parts = parts || {};
    this.shotT = 9; // seconds since the last shot
    this.turns = 0; // chambers the cylinder has moved on
    this.rack = 0;
    this.open = 0;
    this.back = 0; // how far back the slide / bolt / pump is (0..1)
    this.pull = 0; // trigger
  }

  shoot() {
    this.shotT = 0;
    if (this.model.action === 'revolver') this.turns++;
  }

  /** empty: no round left (the pistol's slide stays back); ready: the gun is up. */
  update(dt, empty, ready) {
    const M = this.model;
    const P = this.parts;
    const t = (this.shotT += dt);
    let back = 0;
    let lift = 0;
    if (M.action === 'pump') back = there(t, 0.22, 0.62);
    else if (M.action === 'bolt') {
      // Handle up, bolt back, home again, handle down.
      lift = Math.min(ease((t - 0.3) / 0.12), 1 - ease((t - 0.92) / 0.12));
      back = there(t, 0.4, 0.92, 0.45);
      if (this.rack > 0) {
        lift = ease(this.rack / 0.3);
        back = Math.max(back, clamp01((this.rack - 0.3) / 0.7));
      }
    } else if (M.action === 'slide') back = t < 0.022 ? t / 0.022 : t < 0.08 ? 1 - (t - 0.022) / 0.058 : 0;
    if (M.lockBack && empty) back = 1;
    if (M.action !== 'bolt' && !M.handleTravel) back = Math.max(back, this.rack);
    if (M.handleTravel) back = Math.max(back, this.rack);
    this.back = back;
    if (P.slide) {
      const r = P.slide.userData.rest;
      P.slide.position.set(r.x, r.y, r.z - (M.slideTravel || 0) * back);
      if (M.boltTurn) P.slide.rotation.z = M.boltTurn * lift;
    }
    if (P.bolt) P.bolt.position.z = -0.066 * back;
    if (P.handle) P.handle.position.z = -(M.handleTravel || 0) * this.rack;
    this.pull = t < 0.05 ? 1 : 1 - ease((t - 0.05) / 0.1);
    if (P.trigger) P.trigger.rotation.x = 0.3 * this.pull;
    // Cocked while the gun is up; it falls with the shot and is thumbed (or pushed) back after it.
    const turn = M.action === 'revolver' ? ease((t - 0.24) / 0.2) : 1;
    if (P.hammer) P.hammer.rotation.x = (M.hammerTurn || 0) * (ready && !this.open ? (M.action === 'revolver' ? turn : t < 0.012 ? 0 : 1) : 0);
    if (P.cylinder) P.cylinder.rotation.z = -((this.turns - 1 + turn) * Math.PI * 2) / M.chambers;
    if (P.crane) P.crane.rotation.z = M.craneTurn * ease(this.open);
  }
}
