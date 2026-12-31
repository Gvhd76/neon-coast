import * as THREE from 'three';

// Pictures drawn at the start of the game, packed into the format the graphics chip reads directly:
// half a byte for each point instead of four, so that a texture of four times as many points still
// takes half the memory, and is faster to read. Phones know ETC, desktop computers S3TC (BC1); where
// there is neither, the picture stays as it is. Colours only: no transparency.

/** 'etc', 's3tc' or null: what this graphics chip can read. */
export function packing(gl) {
  if (!gl) return null;
  if (gl.getExtension('WEBGL_compressed_texture_etc')) return 'etc';
  return gl.getExtension('WEBGL_compressed_texture_s3tc') && gl.getExtension('WEBGL_compressed_texture_s3tc_srgb') ? 's3tc' : null;
}

/** Half the size: the mean of every four points. (Rows of `w` RGBA points.) */
export function halve(px, w, h) {
  const W = Math.max(1, w >> 1);
  const H = Math.max(1, h >> 1);
  const out = new Uint8Array(W * H * 4);
  const dx = w > 1 ? 4 : 0;
  const dy = h > 1 ? w * 4 : 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (x * 2 + y * 2 * w) * 4;
      const o = (x + y * W) * 4;
      for (let k = 0; k < 4; k++) out[o + k] = (px[i + k] + px[i + dx + k] + px[i + dy + k] + px[i + dx + dy + k] + 2) >> 2;
    }
  }
  return out;
}

const SMALL = [2, 5, 9, 13, 18, 24, 33, 47];
const LARGE = [8, 17, 29, 42, 60, 80, 106, 183];

/** ETC1 (which every ETC2 reader knows), 8 bytes for 4 x 4 points. */
export function packETC(px, w, h) {
  const bw = Math.max(1, (w + 3) >> 2);
  const bh = Math.max(1, (h + 3) >> 2);
  const out = new Uint8Array(bw * bh * 8);
  const L = new Float32Array(16);
  const at = new Int32Array(16);
  for (let by = 0, o = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++, o += 8) {
      // (Points go column by column.)
      const s = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; // sums: left, right, top, bottom half
      for (let x = 0; x < 4; x++) {
        for (let y = 0; y < 4; y++) {
          const i = (Math.min(w - 1, bx * 4 + x) + Math.min(h - 1, by * 4 + y) * w) * 4;
          at[x * 4 + y] = i;
          const a = x < 2 ? 0 : 3;
          const b = y < 2 ? 6 : 9;
          for (let k = 0; k < 3; k++) {
            s[a + k] += px[i + k];
            s[b + k] += px[i + k];
          }
          L[x * 4 + y] = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
        }
      }
      // Cut it where the halves differ more.
      const lr = Math.abs(s[0] - s[3]) + Math.abs(s[1] - s[4]) + Math.abs(s[2] - s[5]);
      const tb = Math.abs(s[6] - s[9]) + Math.abs(s[7] - s[10]) + Math.abs(s[8] - s[11]);
      const flip = tb > lr ? 1 : 0;
      const f = flip ? 6 : 0;
      const base = [0, 0, 0, 0, 0, 0];
      // Five bits a colour and the step to the other half, or four bits each where that is too far.
      let near = true;
      const five = [0, 0, 0, 0, 0, 0];
      for (let k = 0; k < 6; k++) five[k] = Math.round((s[f + k] / 8) * (31 / 255));
      for (let k = 0; k < 3; k++) {
        const d = five[k + 3] - five[k];
        if (d < -4 || d > 3) near = false;
      }
      for (let k = 0; k < 3; k++) {
        if (near) {
          out[o + k] = (five[k] << 3) | ((five[k + 3] - five[k]) & 7);
          base[k] = (five[k] << 3) | (five[k] >> 2);
          base[k + 3] = (five[k + 3] << 3) | (five[k + 3] >> 2);
        } else {
          const a = Math.round((s[f + k] / 8) * (15 / 255));
          const b = Math.round((s[f + k + 3] / 8) * (15 / 255));
          out[o + k] = (a << 4) | b;
          base[k] = a * 17;
          base[k + 3] = b * 17;
        }
      }
      let table = 0;
      let lo = 0; // two bits a point: large or small step (lo), down or up (hi)
      let hi = 0;
      for (let half = 0; half < 2; half++) {
        const b = base[half * 3] * 0.299 + base[half * 3 + 1] * 0.587 + base[half * 3 + 2] * 0.114;
        let far = 0;
        let sum = 0;
        for (let i = 0; i < 16; i++) {
          if ((flip ? (i & 3) >> 1 : i >> 3) !== half) continue;
          const d = Math.abs(L[i] - b);
          sum += d;
          if (d > far) far = d;
        }
        const want = far * 0.7 + (sum / 8) * 0.45;
        let t = 0;
        while (t < 7 && LARGE[t] < want) t++;
        if (t > 0 && want - LARGE[t - 1] < LARGE[t] - want) t--;
        table |= t << (half ? 2 : 5);
        const mid = (SMALL[t] + LARGE[t]) / 2;
        for (let i = 0; i < 16; i++) {
          if ((flip ? (i & 3) >> 1 : i >> 3) !== half) continue;
          const d = L[i] - b;
          if (Math.abs(d) > mid) lo |= 1 << i;
          if (d < 0) hi |= 1 << i;
        }
      }
      out[o + 3] = table | (near ? 2 : 0) | flip;
      out[o + 4] = hi >> 8;
      out[o + 5] = hi & 255;
      out[o + 6] = lo >> 8;
      out[o + 7] = lo & 255;
    }
  }
  return out;
}

/** BC1 / DXT1, 8 bytes for 4 x 4 points. */
export function packBC1(px, w, h) {
  const bw = Math.max(1, (w + 3) >> 2);
  const bh = Math.max(1, (h + 3) >> 2);
  const out = new Uint8Array(bw * bh * 8);
  const at = new Int32Array(16);
  const c565 = (r, g, b) => (Math.round((r * 31) / 255) << 11) | (Math.round((g * 63) / 255) << 5) | Math.round((b * 31) / 255);
  for (let by = 0, o = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++, o += 8) {
      let lo = 1e9;
      let hi = -1;
      let pl = 0;
      let ph = 0;
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const i = (Math.min(w - 1, bx * 4 + x) + Math.min(h - 1, by * 4 + y) * w) * 4;
          at[x + y * 4] = i;
          const l = px[i] * 2 + px[i + 1] * 4 + px[i + 2];
          if (l < lo) (lo = l), (pl = i);
          if (l > hi) (hi = l), (ph = i);
        }
      }
      // The ends of the scale lie a little inside the brightest and the darkest point.
      const e = (k) => (px[ph + k] - px[pl + k]) / 16;
      let a = c565(px[ph] - e(0), px[ph + 1] - e(1), px[ph + 2] - e(2));
      let b = c565(px[pl] + e(0), px[pl + 1] + e(1), px[pl + 2] + e(2));
      if (a < b) [a, b] = [b, a];
      out[o] = a & 255;
      out[o + 1] = a >> 8;
      out[o + 2] = b & 255;
      out[o + 3] = b >> 8;
      if (a === b) continue;
      const dr = ((a >> 11) - (b >> 11)) * (255 / 31);
      const dg = (((a >> 5) & 63) - ((b >> 5) & 63)) * (255 / 63);
      const db = ((a & 31) - (b & 31)) * (255 / 31);
      const len = dr * dr + dg * dg + db * db;
      const r0 = (b >> 11) * (255 / 31);
      const g0 = ((b >> 5) & 63) * (255 / 63);
      const b0 = (b & 31) * (255 / 31);
      for (let i = 0; i < 16; i++) {
        const p = at[i];
        const t = ((px[p] - r0) * dr + (px[p + 1] - g0) * dg + (px[p + 2] - b0) * db) / len;
        const k = t > 5 / 6 ? 0 : t > 0.5 ? 2 : t > 1 / 6 ? 3 : 1;
        out[o + 4 + (i >> 2)] |= k << ((i & 3) * 2);
      }
    }
  }
  return out;
}

/**
 * A canvas as a packed texture with all its smaller sizes. (Its rows are turned over first: packed
 * pictures cannot be turned while they are handed to the graphics chip.)
 */
export function packedTexture(canvas, kind, { srgb = true, anisotropy = 4 } = {}) {
  let w = canvas.width;
  let h = canvas.height;
  const src = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  let px = new Uint8Array(src.length);
  for (let y = 0; y < h; y++) px.set(src.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4);
  const pack = kind === 'etc' ? packETC : packBC1;
  const mips = [];
  let bytes = 0;
  for (;;) {
    const data = pack(px, w, h);
    bytes += data.length;
    mips.push({ data, width: w, height: h });
    if (w === 1 && h === 1) break;
    px = halve(px, w, h);
    w = Math.max(1, w >> 1);
    h = Math.max(1, h >> 1);
  }
  const t = new THREE.CompressedTexture(mips, canvas.width, canvas.height, kind === 'etc' ? THREE.RGB_ETC2_Format : THREE.RGB_S3TC_DXT1_Format);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = anisotropy;
  t.userData.bytes = bytes;
  t.needsUpdate = true;
  return t;
}
