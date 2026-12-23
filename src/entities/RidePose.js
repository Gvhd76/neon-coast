// Where a motorcycle rider's feet go (metres, in the bike's own frame), shared by the player's
// controller and the builder of the traffic's riders.

const ANKLE = 0.085; // ankle above the sole
const BALL = 0.07; // the ball of the foot rests on the peg, ahead of the ankle

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const mixTo = (o, x, y, z, k) => {
  o.x += (x - o.x) * k;
  o.y += (y - o.y) * k;
  o.z += (z - o.z) * k;
};

/**
 * Ankle positions with `k` of the way into the saddle (0 standing beside the bike, 1 riding).
 * side: +1 mounted from the left, -1 from the right; the foot on that side stays on the ground
 * while the other swings over the back, and is the one put down when the bike stops (down: 0..1).
 */
export function rideFeet(info, k, side, down, outL, outR) {
  const [px, py, pz] = info.ride.peg;
  const [fx, fz] = info.doorFoot;
  const seat = info.ride.seatTop;
  for (const [o, sd] of [[outL, 1], [outR, -1]]) {
    const ax = sd * px;
    const ay = py + ANKLE;
    const az = pz - BALL;
    if (sd === side) {
      // The standing foot: beside the bike, then up on its peg (or left on the ground).
      o.set(side * (fx - 0.1), ANKLE, fz);
      mixTo(o, side * 0.3, ANKLE, info.seat[2] + 0.16, smooth(k / 0.8));
      const up = smooth((k - 0.75) / 0.25) * (1 - down);
      mixTo(o, ax, ay, az, up);
      o.y += Math.sin(up * Math.PI) * 0.05;
    } else {
      // The other leg swings up over the tail and down to its peg.
      const t = smooth(k / 0.9);
      const x0 = side * (fx + 0.1);
      const mx = side * 0.04;
      const my = seat + 0.17;
      const mz = info.seat[2] - 0.5;
      const a = (1 - t) * (1 - t);
      const b = 2 * t * (1 - t);
      const c = t * t;
      o.x = a * x0 + b * (2 * mx - (x0 + ax) / 2) + c * ax;
      o.y = a * ANKLE + b * (2 * my - (ANKLE + ay) / 2) + c * ay;
      o.z = a * fz + b * (2 * mz - (fz + az) / 2) + c * az;
    }
  }
}
