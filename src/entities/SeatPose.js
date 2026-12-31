// The driving pose, shared by the animator (bone angles) and the car builder (which fits the
// seat into each cabin so the feet stay inside the body and the hair under the roof).
//
// One number describes it: k = 0 sits upright with the shins steep (vans, trucks, tall
// hatchbacks), k = 1 sits low and reclined with the legs stretched out (sports cars).

/** Hips drop (bone units) from standing to seated. */
export const SIT_HIP_Y = -0.42;

/** Bone angles (radians) for a seat lowness k in [0, 1]. */
export function seatPose(k) {
  return {
    // Torso back from the vertical, about the hip joint.
    recline: 0.2 + 0.3 * k,
    // Thighs up from the horizontal (knees a little higher than the hips in a low seat).
    lift: 0.06 + 0.2 * k,
    // Shins down from the horizontal, towards the pedals.
    drop: 0.95 - 0.55 * k,
    // Feet pitched up from the horizontal, resting on the pedals.
    pedal: 0.35,
  };
}

// Measured on the skinned GLB hero (height 1.03, boots) at k = 0, 0.5 and 1, relative to the seat
// origin (metres): the top of the hair and how far back of the seat it is, and the lowest point
// (heels). tools/hero/preview.mjs with measure=seat prints these.
const PTS = [
  // k, top, top's z, lowest, lowest's z
  [0, 1.401, -0.015, 0.048, 0.653],
  [0.5, 1.397, -0.085, 0.186, 0.751],
  [1, 1.38, -0.182, 0.346, 0.815],
];

/** Extent of the seated hero above and below the seat origin (metres), for lowness k. */
export function seatExtent(k) {
  const kk = Math.min(1, Math.max(0, k));
  const i = kk < 0.5 ? 0 : 1;
  const [k0, t0, z0, l0, h0] = PTS[i];
  const [k1, t1, z1, l1, h1] = PTS[i + 1];
  const u = (kk - k0) / (k1 - k0);
  return { top: t0 + (t1 - t0) * u, headZ: z0 + (z1 - z0) * u, low: l0 + (l1 - l0) * u, heelZ: h0 + (h1 - h0) * u };
}

/**
 * Fits the driver into a cabin. floorUpTo(dz): the highest floor (the lowest y the body still
 * hides) under the seat and the footwell up to dz along the car from the seat; roofOver(dz): the
 * roof's underside over the top of the head when it is dz from the seat; prefer: the seat origin
 * y the model asks for. Returns { y, k }: the seat origin and the most upright lowness that fits.
 */
export function fitSeat(floorUpTo, roofOver, prefer, from = 0) {
  let k = from; // (under a high roof with low windows one still sits with the legs stretched out)
  for (;;) {
    const e = seatExtent(k);
    const roof = roofOver(e.headZ);
    const floor = floorUpTo(e.heelZ + 0.06);
    if (k >= 1 || e.top - e.low <= roof - floor - 0.02) {
      const lo = floor - e.low;
      const hi = roof - e.top;
      return { y: lo <= hi ? Math.min(hi, Math.max(lo, prefer)) : hi, k };
    }
    k = Math.min(1, k + 0.05);
  }
}
