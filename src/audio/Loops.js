/**
 * The sounds that go on and on (surf, rain, tyres that slide, the rotor of the helicopter), written
 * into buffers once. Each ends exactly where it begins, so it can be looped without a tick. They are
 * built from things one can recognise (drops, blades, a squeal): plain filtered noise that swells and
 * fades sounds like a bad connection on the small speaker of a phone.
 */

const TAU = Math.PI * 2;

/** Cheap repeatable random numbers. */
function random(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** The blades of a rotor: `beat` soft low thumps a second, with a thin whine of the turbine over them. */
export function rotor(rate) {
  const beat = 11;
  const n = Math.round((rate * 11) / beat); // eleven beats: one second
  const d = new Float32Array(n);
  const period = n / 11;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let v = 0;
    // The last beats ring on under the next, so that it never falls silent in between.
    for (let k = 0; k < 3; k++) {
      const x = ((i % period) + k * period) / rate;
      v += Math.sin(TAU * (52 * x + 1.1 * (1 - Math.exp(-x * 30)))) * Math.min(1, x / 0.012) * Math.exp(-x * 15);
      v += 0.45 * Math.sin(TAU * 168 * x) * Math.min(1, x / 0.006) * Math.exp(-x * 34);
    }
    d[i] = v * 0.62 + 0.018 * Math.sin(TAU * 420 * t) + 0.01 * Math.sin(TAU * 843 * t);
  }
  return d;
}

/** Tyres that slide: a squeal of a few wavering tones close together. */
export function squeal(rate) {
  const n = Math.round(rate * 2);
  const d = new Float32Array(n);
  const tones = [[620, 0.5, 5, 7], [935, 1, 7, 9], [1241, 0.7, 4, 8], [1874, 0.32, 9, 12]];
  for (const [f, a, w, depth] of tones) {
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      // (Whole numbers of turns in two seconds: seamless.)
      d[i] += a * 0.24 * Math.sin(TAU * f * t + (depth / w) * Math.sin(TAU * w * t) + 0.9 * Math.sin(TAU * 31 * t)) * (0.8 + 0.2 * Math.sin(TAU * (w + 2) * t));
    }
  }
  return d;
}

/** Rain: single drops on stone and tin, thick and thin, over a very soft wash. */
export function drops(rate) {
  const n = Math.round(rate * 4);
  const d = new Float32Array(n);
  const r = random(4711);
  for (let k = 0; k < 900; k++) {
    const at = Math.floor(r() * n);
    const f = 500 + r() * r() * 3200;
    const a = 0.03 + r() * r() * r() * 0.3;
    const len = 0.012 + (1 - f / 3700) * 0.03;
    const m = Math.floor(len * 5 * rate);
    for (let i = 0; i < m; i++) {
      const x = i / rate;
      d[(at + i) % n] += a * Math.sin(TAU * f * (x + x * x * 6)) * Math.min(1, x / 0.0008) * Math.exp(-x / len);
    }
  }
  wash(d, r, 0.06, 0.012);
  return d;
}

/** The sea: one long, low wave after another. They overlap, so it never stops and starts. */
export function surf(rate) {
  const n = Math.round(rate * 12);
  const d = new Float32Array(n);
  const r = random(99);
  wash(d, r, 0.045, 0.5);
  const e = new Float32Array(n);
  wash(e, r, 0.16, 0.16);
  for (let i = 0; i < n; i++) {
    const p = (i / n) * TAU;
    const a = 0.7 + 0.3 * Math.sin(p * 2);
    const b = 0.5 + 0.5 * Math.sin(p * 2 - 1.1); // the foam comes a little after the wave
    d[i] = (d[i] * a + e[i] * b * b * 0.5) * 0.9; // (just below full scale)
  }
  return d;
}

/** Adds soft noise: `k` = how open the filter is (two in a row), `amp` = its loudness. Wraps around. */
function wash(d, r, k, amp) {
  const n = d.length;
  let a = 0;
  let b = 0;
  const lead = Math.min(n, 9000);
  const src = Float32Array.from({ length: n }, () => r() * 2 - 1);
  const gain = (amp * 1.7) / Math.sqrt(k);
  for (let i = -lead; i < n; i++) {
    a += (src[(i + n) % n] - a) * k;
    b += (a - b) * k;
    if (i >= 0) d[i] += b * gain;
  }
}
