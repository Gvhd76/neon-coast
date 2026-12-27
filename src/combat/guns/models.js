import { GunKit } from './GunKit.js';

// The guns and the bat, piece by piece in millimetres.
//
// Moving parts, by name (see GunMotion.js): `slide` (slide, bolt, pump), `bolt` (what shows in
// the ejection port when `slide` is something else), `handle` (charging handle), `mag` (magazine,
// or the revolver's speed loader), `round` (a loose cartridge in the hand), `hammer`, `trigger`,
// `crane` and on it `cylinder` with its `rounds`.
//
// Every gun has the same points (metres in the finished model):
//   right   right hand, the middle of the grip          left   left hand on the fore-end or grip
//   muzzle  where the bullet leaves                     eject  where the empty case leaves
//   mag     where a hand takes hold of the magazine
// and where it applies: stock (butt in the shoulder), eye (line of sight), charge (what the left
// hand pulls to cock it), load (loading port).

const V = (a) => a.map((v) => v / 1000);

function finish(b, points, motion) {
  const p = {};
  for (const k in points) p[k] = V(points[k]);
  p.right = [0, 0, 0];
  const m = { ...motion };
  for (const k of ['slideTravel', 'handleTravel']) if (m[k]) m[k] /= 1000;
  return { parts: b.build(), points: p, ...m };
}

/** Points on an arc (degrees) round (a, b), for outlines. */
const arc = (a, b, r, from, to, n = 6) => {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    out.push([a + Math.cos(t) * r, b + Math.sin(t) * r]);
  }
  return out;
};

/** A warp that narrows a grip towards its top, from height y0 up to y1. */
const slim = (y0, y1, k) => (p) => {
  const t = Math.min(1, Math.max(0, (p[1] - y0) / (y1 - y0)));
  p[0] *= 1 + (k - 1) * t * t * (3 - 2 * t);
};

/** Curved trigger with its pivot at (z, y). */
function trigger(b, z, y, mat = 'bright', w = 6.5) {
  b.to('trigger', [0, y, z]);
  b.side([[z - 4, y + 3], [z + 4, y + 3], [z + 3, y - 6, 4], [z + 1.5, y - 13, 5], [z + 5, y - 21, 1], [z + 1.5, y - 21.5, 1], [z - 3.2, y - 13, 5], [z - 3.5, y - 5, 4]], w, mat, { bevel: 1.2 });
  b.to('body');
}

const MODELS = {
  bat(b) {
    b.lathe([[-92, 0], [-92, 17], [-88, 21], [-82, 21], [-76, 15.5], [-60, 14.5], [140, 15.5]], 0, 0, 'tape', { segs: 16 });
    b.fine(() => {
      for (let i = 0; i < 9; i++) b.lathe([[-62 + i * 22, 15], [-61 + i * 22, 16.6], [-46 + i * 22, 16.4], [-45 + i * 22, 15]], 0, 0, 'tape', { segs: 14 });
    });
    b.lathe([[140, 16], [260, 18.5], [430, 26], [560, 31.5], [690, 33], [712, 31], [722, 24], [726, 0]], 0, 0, 'ash', { segs: 18 });
    return finish(b, { muzzle: [0, 0, 700], left: [0, 0, 110] });
  },

  // -------------------------------------------------------------------------- pistol, 20 cm
  pistol(b) {
    // Frame: beavertail, dust cover; a slim, rounded grip that stands square to the barrel.
    b.side([[-62, 47], [-68, 43, 2], [-60, 36, 6], [-44, 28, 8], [34, 27], [122, 32, 2], [127, 38, 2], [127, 47]], 25, 'poly', { bevel: 2.2, segs: 2 });
    b.side([[-50, 38], [-42, 24, 14], [-31, 8, 24], [-34.5, -36, 60], [-37, -68, 7], [-35, -78, 3], [8, -80, 4], [11, -72, 6], [11.5, -52, 9], [9.5, -34, 9], [12.5, -16, 9], [12, 6, 20], [19, 26, 8], [30, 38]], 29, 'poly', { bevel: 9, segs: 3, worn: 0, warp: slim(14, 34, 0.82) });
    b.fine(() => {
      // Grip panels, inset and rougher, with a row of ribs down the back.
      b.side([[-26, 2, 8], [-29.5, -36, 30], [-31, -66, 6], [4, -68, 6], [5, -34, 30], [7, 0, 10]], 30, 'gripCut', { bevel: 1.4, r: 3, worn: 0 });
      // A round badge, without a word on it.
      for (const s of [1, -1]) b.pin(4.2, 1.2, s * 15, -20, -12, 'steelDark');
      b.pin(1.8, 26, 0, 33, -28, 'steelDark');
      b.pin(2, 26, 0, 35, 20, 'steelDark');
      b.rail(80, 118, 24, 'poly', 19);
      b.box(13, 8, 38, 0, 29, 99, 'poly');
    });
    // Trigger guard, squared and undercut.
    b.side([[17, 14, 4], [22, 1, 7], [60, 0, 12], [68, 16, 8], [69, 32], [62, 32], [61, 17, 6], [55, 6, 8], [28, 7, 6], [23, 18, 4], [24, 30], [17, 30]], 11, 'poly', { bevel: 2, segs: 2 });
    // Barrel with its chamber block, seen in the port and when the slide is back.
    b.tube([[24, 7.4], [133, 7.4], [134, 6.6]], 4.6, 0, 62, 'bright', { depth: 24 });
    b.box(16, 15, 36, 0, 64.5, 46, 'bright', { bevel: 1 });
    b.rod(4.4, 62, 128, 0, 50, 'steelDark');
    // Controls: slide stop, take-down lever, magazine release, safety.
    b.side([[22, 41], [22, 45], [46, 46], [52, 44], [52, 41]], 2.4, 'steelDark', { x: 13.4, bevel: 0.7 });
    b.side([[66, 38, 2], [66, 44, 2], [80, 44, 2], [80, 38, 2]], 2.2, 'steelDark', { x: 13.2, bevel: 0.6 });
    b.fine(() => {
      b.pin(3.6, 3, 15.2, 18, 15, 'steelDark');
      for (const s of [1, -1]) b.side([[-50, 41, 1], [-50, 46, 1], [-30, 47, 1], [-26, 43, 1], [-32, 41, 1]], 2.6, 'steelDark', { x: s * 13.6, bevel: 0.8 });
    });
    trigger(b, 38, 27, 'steelDark');
    // Ring hammer in the notch behind the slide.
    b.to('hammer', [0, 47, -52]);
    b.side([[-56, 44], [-49, 44], [-50, 56, 3], [-56, 66, 3], [-64, 69, 2], [-66, 64, 2], [-60, 58, 3]], 6.5, 'steelDark', { bevel: 1.2 });
    // Slide: a rear block, a thin left wall beside the ejection port, a front block.
    b.to('slide');
    const sec = [[-13, 45], [13, 45], [13, 66, 3], [9, 76.5, 2], [-9, 76.5, 2], [-13, 66, 3]];
    b.bar(sec, -56, 29, 'steel', { bevel: 1.4, flat: 'w1' });
    b.bar(sec, 64, 130, 'steel', { bevel: 1.6, flat: 'w0' });
    b.bar([[8.8, 45], [13, 45], [13, 66, 3], [9, 76.5, 2], [6.5, 76.5], [8.8, 60]], 28, 65, 'steel', { segs: 0 });
    b.bar([[-13, 45], [-9, 45], [-9, 57], [-13, 57]], 28, 65, 'steel', { bevel: 0.5 });
    b.fine(() => {
      for (const s of [13, -13]) {
        for (let i = 0; i < 7; i++) b.chip(0.7, 22, 2, s, 57.5, -48 + i * 5, 'hole', -0.22);
        for (let i = 0; i < 5; i++) b.chip(0.7, 18, 2, s, 57, 98 + i * 5, 'hole', -0.22);
        // The step along the flank, a machined line that catches light.
        b.chip(0.5, 0.8, 180, s, 68.2, 36, 'hole');
      }
      b.box(2, 3, 26, -13, 63.5, 16, 'bright', { bevel: 0.4 }); // extractor
    });
    b.box(4, 5, 8, 0, 78, 119, 'steelDark');
    b.side([[-46, 76], [-46, 82, 1], [-36, 82, 1], [-31, 76]], 6, 'steelDark', { x: 7 });
    b.side([[-46, 76], [-46, 82, 1], [-36, 82, 1], [-31, 76]], 6, 'steelDark', { x: -7 });
    b.fine(() => {
      b.ball(1.2, 0, 79, 114.8, 'white', 8);
      for (const s of [7, -7]) b.ball(1.1, s, 79.6, -46.2, 'white', 8);
    });
    // Magazine: steel body inside the grip, foot plate below it, the top round.
    b.to('mag');
    b.side([[-24, 22, 3], [-31, -78], [4, -79], [8, 26, 3]], 20, 'steelDark', { bevel: 3, worn: 0.45 });
    b.side([[-38, -78, 2], [-39, -87, 2], [11, -90, 3], [13, -80, 2]], 30, 'poly', { bevel: 2.4, segs: 2 });
    b.fine(() => b.lathe([[-22, 0], [-22, 4.6], [-2, 4.6], [-1, 4.4, 'copper'], [5, 3.8, 'copper'], [8, 2, 'copper'], [9, 0]], 0, 30, 'brass', { segs: 10 }));
    return finish(
      b,
      { left: [20, -30, 10], muzzle: [0, 62, 134], eject: [-11, 67, 46], mag: [0, -86, -13], charge: [0, 64, -38], eye: [0, 84, -60] },
      { action: 'slide', slideTravel: 27, lockBack: true, hammerTurn: -0.75 },
    );
  },

  // ------------------------------------------------------------------------ revolver, 24 cm
  revolver(b) {
    // Frame round the cylinder window.
    b.side([[74, 83, 2], [2, 83, 3], [-14, 72, 6], [-24, 52, 10], [-34, 40, 6], [-30, 20], [6, 18], [16, 22], [16, 74], [68, 74], [68, 36], [16, 34], [16, 20, 2], [76, 24, 6], [82, 34, 4], [82, 78, 3]], 16.5, 'steel', { bevel: 2.4, segs: 2 });
    b.rod(19, 11, 18.5, 0, 54, 'steel', { segs: 26 }); // recoil shield
    // Barrel with a solid rib and a full underlug.
    b.tube([[80, 10.5], [188, 10], [190, 9]], 5.6, 0, 66.5, 'steel', { segs: 22, depth: 40 });
    b.bar([[-4.2, 70], [4.2, 70], [4.2, 82, 0.8], [-4.2, 82, 0.8]], 78, 188, 'steel', { bevel: 1 });
    b.side([[80, 68], [80, 44, 4], [172, 44, 6], [184, 56, 5], [184, 68]], 13, 'steel', { bevel: 5, segs: 3, worn: 0.5 });
    b.fine(() => {
      for (let i = 0; i < 4; i++) for (const s of [4.3, -4.3]) b.side([[94 + i * 20, 74.5, 1.4], [94 + i * 20, 79, 1.4], [107 + i * 20, 79, 1.4], [107 + i * 20, 74.5, 1.4]], 0.6, 'hole', { x: s, segs: 0 });
      b.box(17, 5, 7, 0, 84.5, 9, 'steelDark');
      b.chip(3.2, 3.4, 7.4, 0, 86, 9, 'hole');
      for (let i = 0; i < 9; i++) b.chip(6, 0.7, 1.4, 0, 82.2, 86 + i * 9, 'hole');
      for (const [z, y] of [[-6, 34], [28, 27], [66, 30]]) b.pin(2.4, 17.2, 0, y, z, 'steelDark');
    });
    b.side([[152, 81], [174, 90, 2], [181, 90, 1], [183, 81]], 3.4, 'steelDark', { bevel: 0.6 });
    b.side([[156.5, 82.6], [172, 89], [174, 87], [160, 81]], 2.2, 'red', { bevel: 0.3 });
    // Trigger guard.
    b.side([[4, 22], [6, 6, 8], [14, -5, 9], [44, -6, 14], [58, 8, 12], [62, 26], [56, 26], [52, 11, 9], [42, 0, 9], [18, 1, 7], [12, 9, 5], [11, 22]], 9, 'steel', { bevel: 2, segs: 2 });
    trigger(b, 34, 26, 'steelDark', 7);
    // Walnut grip, full in the palm and flared at the foot.
    b.side([[-34, 42, 6], [-30, 24, 30], [-24, 2, 60], [-26, -40, 80], [-33, -72, 12], [-29, -85, 9], [10, -84, 10], [13, -70, 12], [8, -46, 16], [6.5, -30, 16], [10, -12, 14], [6, 4, 14], [11, 18, 10], [2, 32, 12]], 32, 'wood', {
      bevel: 12, segs: 4, worn: 0, warp: (p) => (p[0] *= 0.84 + 0.2 * Math.min(1, Math.max(0, (8 - p[1]) / 80))),
    });
    b.fine(() => {
      for (const s of [1, -1]) {
        // Chequered panels, and the medallion above them.
        b.side([[-18, -14, 6], [-20, -46, 30], [-23, -68, 5], [3, -69, 6], [0, -36, 40], [2, -14, 5]], 2.4, 'woodCut', { x: s * 14.6, bevel: 0.9, worn: 0, warp: (p) => (p[0] *= 0.92 + 0.1 * Math.min(1, Math.max(0, (8 - p[1]) / 80))) });
        b.pin(4.4, 1.6, s * 13.6, 10, -10, 'brass');
      }
    });
    b.side([[10, 45], [10, 52, 2], [24, 54, 2], [27, 49, 2], [22, 45]], 2.6, 'steelDark', { x: 9.2, bevel: 0.8 }); // latch
    // Hammer with a chequered spur.
    b.to('hammer', [0, 48, 0]);
    b.side([[-7, 44], [6, 44], [8, 72, 3], [2, 80, 3], [-14, 90, 2], [-24, 91, 1], [-23, 87, 1], [-12, 80, 6], [-8, 66, 8]], 7.5, 'steelDark', { bevel: 1.4 });
    // Cylinder on its crane: swings out to the left.
    b.to('crane', [6, 32, 0]);
    b.bar([[2, 28, 3], [10, 28, 3], [6, 58, 4], [-6, 58, 4]], 62.5, 67.5, 'steelDark');
    b.rod(3.2, 14, 142, 0, 54, 'steelDark', { segs: 10 });
    b.to('cylinder', [0, 54, 0], 'crane');
    const flutes = [];
    for (let i = 0; i < 6; i++) {
      const c = i * 60 + 30;
      flutes.push(...arc(0, 54, 19.4, c - 17, c + 17, 4));
      // (a shallow scoop between two chambers)
      const f = ((c + 30) * Math.PI) / 180;
      flutes.push(...[-1, 0, 1].map((k) => [Math.cos(f + k * 0.12) * (15.6 + Math.abs(k) * 0.8), 54 + Math.sin(f + k * 0.12) * (15.6 + Math.abs(k) * 0.8)]));
    }
    b.lathe([[20.5, 0], [20.5, 18.6], [21.3, 19.4], [36, 19.4], [37, 15]], 0, 54, 'steel', { segs: 30 });
    b.bar(flutes, 34, 61.5, 'steel', { bevel: 1.2, r: 0 });
    for (let i = 0; i < 6; i++) {
      const a = ((i * 60 + 90) * Math.PI) / 180;
      b.fine(() => {
        b.rod(5.4, 61, 61.8, Math.cos(a) * 12.5, 54 + Math.sin(a) * 12.5, 'hole', { ch: 0, segs: 12 });
        b.chip(3, 1.6, 4, Math.cos(a - 0.52) * 19.2, 54 + Math.sin(a - 0.52) * 19.2, 29, 'hole', 0, 0, a - 0.52 - Math.PI / 2);
      });
    }
    const six = (z, back) => {
      for (let i = 0; i < 6; i++) {
        const a = ((i * 60 + 90) * Math.PI) / 180;
        const x = Math.cos(a) * 12.5;
        const y = 54 + Math.sin(a) * 12.5;
        b.lathe([[z, 0], [z, 1.8, 'copper'], [z, 1.9], [z, 6.2], [z + 1.2, 6.2], [z + 1.4, 5.4], [z + back, 5.4]], x, y, 'brass', { segs: 12 });
      }
    };
    b.to('rounds', [0, 54, 0], 'cylinder');
    six(19.3, 4);
    // Speed loader: six cartridges held by their heads, with a knob (only seen while loading).
    b.to('mag', [0, 54, 0]);
    six(-6, 26);
    for (let i = 0; i < 6; i++) {
      const a = ((i * 60 + 90) * Math.PI) / 180;
      b.lathe([[20, 5.2], [26, 4.6], [31, 3], [33, 0]], Math.cos(a) * 12.5, 54 + Math.sin(a) * 12.5, 'copper', { segs: 10 });
    }
    b.rod(17.5, -13, -5.6, 0, 54, 'polySmooth', { segs: 20, ch: 1.4 });
    b.rod(8.5, -29, -12, 0, 54, 'alu', { segs: 12, ch: 2 });
    return finish(
      b,
      { left: [20, -28, 10], muzzle: [0, 66.5, 190], eject: [28.8, 32.9, 18], mag: [28.8, 32.9, -22], charge: [22, 56, 40], eye: [0, 90, -40] },
      { action: 'revolver', hammerTurn: -0.7, craneTurn: -1.8, chambers: 6, loader: true, openAt: V([28.8, 32.9]) },
    );
  },

  // ------------------------------------------------------------------- submachine gun, 55 cm
  smg(b) {
    // Upper: a rounded steel tube of a receiver; lower and grip of polymer.
    const up = [[-19, 34], [19, 34], [21, 48, 6], [17, 68, 8], [8, 74, 4], [-8, 74, 4], [-17, 68, 8], [-21, 48, 6]];
    b.bar(up, -62, 60, 'parker', { bevel: 1.6, flat: 'w1' });
    b.bar(up, 104, 186, 'parker', { bevel: 1.2, flat: 'w0' });
    b.bar([[4, 34], [19, 34], [21, 48, 6], [17, 68, 8], [8, 74, 4], [-8, 74, 4], [-13, 71], [2, 68]], 59, 105, 'parker', { segs: 0 });
    b.bar([[-21, 42], [-19, 34], [4, 34], [4, 40], [-17, 42]], 59, 105, 'parker', { segs: 0 });
    b.side([[-64, 38], [-64, 26, 6], [-44, 20, 10], [30, 16, 8], [70, 10, 4], [124, 8, 3], [126, 38]], 33, 'poly', { bevel: 3, segs: 2 });
    b.side([[-46, 30], [-38, 12, 20], [-31, -4, 30], [-39, -44, 70], [-46, -73, 8], [-42, -82, 4], [-2, -86, 6], [3, -74, 10], [8, -34, 70], [15, 2, 26], [24, 20, 8], [28, 30]], 30, 'poly', { bevel: 9, segs: 3, worn: 0 });
    b.fine(() => {
      b.side([[-26, -6, 8], [-34, -44, 40], [-39, -68, 6], [-3, -73, 6], [2, -34, 50], [8, -6, 10]], 31, 'gripCut', { bevel: 1.4, worn: 0 });
      for (const [z, y] of [[-52, 30], [36, 24], [112, 22]]) b.pin(2.8, 34.4, 0, y, z, 'steelDark');
      b.side([[-6, 27, 3], [-6, 33, 3], [14, 34, 2], [14, 29, 2]], 3, 'steelDark', { x: 17.6, bevel: 0.8 }); // selector
      b.pin(1.6, 1, 17.2, 26, 22, 'white');
      b.pin(1.6, 1, 17.2, 24, 30, 'red');
      b.box(3, 9, 12, 17.6, 14, 74, 'steelDark'); // magazine catch
    });
    b.side([[18, 18, 4], [22, 2, 7], [56, 1, 10], [64, 14], [58, 14], [53, 7, 5], [28, 8, 5], [24, 22, 4]], 12, 'poly', { bevel: 2, segs: 2 });
    trigger(b, 38, 21, 'steelDark');
    b.side([[74, 14], [76, -10, 3], [122, -14, 3], [124, 14]], 32, 'poly', { bevel: 3, segs: 2 }); // magazine well
    // Fore-end with cooling slots over the barrel jacket.
    b.bar([[-16, 26, 6], [16, 26, 6], [23, 44, 10], [18, 66, 9], [-18, 66, 9], [-23, 44, 10]], 128, 262, 'poly', { bevel: 3.4, segs: 2 });
    b.fine(() => {
      for (let i = 0; i < 5; i++) for (const s of [1, -1]) b.side([[146 + i * 22, 45, 3], [146 + i * 22, 52, 3], [160 + i * 22, 52, 3], [160 + i * 22, 45, 3]], 1, 'hole', { x: s * 21.6, segs: 0 });
      for (let i = 0; i < 11; i++) b.box(30, 2.4, 3, 0, 26, 142 + i * 10.4, 'poly', { bevel: 0.8 });
    });
    b.side([[250, 28, 3], [252, 14, 5], [260, 10, 3], [265, 14, 3], [263, 30]], 26, 'poly', { bevel: 3 }); // hand stop
    // Barrel and a slotted flash hider.
    b.tube([[262, 9], [284, 9], [285, 12], [287, 13], [315, 13], [318, 11.5]], 7, 0, 50, 'steel', { segs: 20, depth: 26 });
    b.fine(() => {
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; b.chip(3.4, 1, 20, Math.cos(a) * 12.8, 50 + Math.sin(a) * 12.8, 302, 'hole', 0, 0, a - Math.PI / 2); }
    });
    // Sights: a hooded post in front, a compact red dot on the rail.
    b.rail(-44, 100, 74, 'parker');
    b.side([[166, 72], [170, 92, 2], [180, 92, 2], [186, 72]], 4, 'steelDark');
    b.at(0, 92, 175, 0, 0, 0, () => b.lathe([[-5, 9], [-5, 11.4], [5, 11.4], [5, 9], [-5, 9]], 0, 0, 'steelDark', { segs: 18 }));
    b.box(2, 12, 2.4, 0, 89, 175, 'steelDark', { bevel: 0.3 });
    redDot(b, 18, 80, 9.5);
    // Telescopic stock: two rods and a butt plate with a rubber pad.
    for (const s of [14, -14]) b.rod(4.4, -214, -58, s, 52, 'steel', { segs: 10 });
    b.side([[-212, 62, 5], [-212, -28, 14], [-222, -44, 4], [-226, -40, 4], [-226, 66, 5]], 32, 'poly', { bevel: 3, segs: 2 });
    b.side([[-225, 64, 4], [-225, -41, 4], [-232, -39, 4], [-234, 20, 60], [-232, 62, 4]], 30, 'rubber', { bevel: 2.6, segs: 2 });
    b.box(34, 14, 18, 0, 52, -60, 'poly', { bevel: 2.4 });
    b.swivel(0, 16, -58);
    // Bolt in the port and the cocking knob, which runs with it.
    b.to('slide');
    b.rod(13, 62, 118, -2, 52, 'bright', { segs: 16 });
    b.fine(() => { b.chip(1, 4, 12, -15, 56, 72, 'steelDark'); });
    b.pin(4, 14, 24, 60, 172, 'steelDark');
    b.pin(6.4, 12, 34, 60, 172, 'steelDark');
    b.fine(() => b.chip(1, 5, 74, 20.4, 60, 150, 'hole'));
    // Curved 30-round magazine.
    b.to('mag');
    b.side([[82, 20], [82, -30, 60], [88, -90, 90], [101, -146], [136, -138], [124, -88, 90], [118, -30, 60], [118, 22]], 23, 'steelDark', { bevel: 3, segs: 2, worn: 0.45 });
    b.fine(() => {
      for (const s of [11.6, -11.6]) for (const k of [0.3, 0.7]) b.side([[80 + 40 * k, -20, 1], [84 + 40 * k, -20, 1], [89 + 38 * k, -92, 1], [98 + 37 * k, -134, 1], [94 + 37 * k, -134, 1], [85 + 38 * k, -92, 1]], 0.8, 'hole', { x: s, segs: 0 });
      b.lathe([[84, 0], [84, 4.6], [103, 4.6], [104, 4.4, 'copper'], [110, 3.6, 'copper'], [114, 0]], 0, 25, 'brass', { segs: 10 });
    });
    b.side([[98, -143, 2], [100, -154, 2], [141, -146, 2], [139, -135, 2]], 27, 'poly', { bevel: 2 });
    return finish(
      b,
      { left: [0, 24, 205], muzzle: [0, 50, 318], eject: [-19, 55, 82], mag: [0, -110, 112], stock: [0, 14, -233], charge: [36, 60, 172], eye: [0, 100, -80] },
      { action: 'slide', slideTravel: 40 },
    );
  },

  // --------------------------------------------------------------------------- rifle, 90 cm
  rifle(b) {
    const up = [[-17, 44], [17, 44], [19, 54, 3], [17, 78, 5], [9, 86, 3], [-9, 86, 3], [-17, 78, 5], [-19, 54, 3]];
    b.bar(up, -72, 58, 'alu', { bevel: 1.4, flat: 'w1' });
    b.bar(up, 122, 194, 'alu', { bevel: 1.4, flat: 'w0' });
    // Round the port: the left wall with the roof, and a sill.
    b.bar([[6, 44], [17, 44], [19, 54, 3], [17, 78, 5], [9, 86, 3], [-9, 86, 3], [-16, 79], [4, 76]], 57, 123, 'alu', { segs: 0 });
    b.bar([[-19, 54], [-17, 44], [6, 44], [6, 52], [-14, 54]], 57, 123, 'alu', { segs: 0 });
    b.side([[52, 52], [38, 66, 3], [38, 76], [52, 78]], 5, 'alu', { x: -19, bevel: 1.6 }); // brass deflector
    // Lower receiver with a flared magazine well.
    b.side([[-74, 48], [-74, 34, 8], [-40, 24, 10], [24, 18, 6], [78, 16, 4], [80, -12, 3], [142, -18, 3], [148, 12, 6], [168, 34, 10], [170, 48]], 32, 'sand', { bevel: 3, segs: 2 });
    b.side([[76, 2, 2], [77, -16, 3], [145, -22, 3], [147, -2, 2]], 37, 'sand', { bevel: 3, segs: 2 });
    // Grip.
    b.side([[-50, 32], [-40, 14, 20], [-33, -4, 30], [-42, -46, 70], [-50, -77, 8], [-46, -87, 4], [-4, -92, 6], [1, -78, 10], [6, -36, 70], [14, 0, 26], [22, 20, 8], [28, 32]], 31, 'sand', { bevel: 9.5, segs: 3, worn: 0 });
    b.fine(() => {
      b.side([[-28, -6, 8], [-37, -46, 40], [-43, -72, 6], [-5, -78, 6], [0, -36, 50], [6, -6, 10]], 32, 'gripCut', { bevel: 1.4, worn: 0 });
      for (const [z, y] of [[-60, 36], [30, 27], [158, 36]]) b.pin(3.2, 33, 0, y, z, 'steelDark');
      b.side([[-16, 34, 3], [-16, 40, 3], [6, 41, 2], [6, 36, 2]], 3.4, 'steelDark', { x: 17, bevel: 0.9 }); // selector
      b.pin(1.7, 1, 16.6, 33, 14, 'white');
      b.pin(1.7, 1, 16.6, 30, 24, 'red');
      b.box(4, 8, 13, -17.4, 20, 72, 'steelDark'); // magazine catch
      b.side([[52, 24, 2], [52, 40, 2], [62, 40, 2], [64, 24, 2]], 3, 'steelDark', { x: 17, bevel: 0.8 }); // bolt catch
    });
    b.side([[17, 20, 4], [21, 2, 7], [62, 1, 12], [76, 14], [70, 16], [60, 7, 7], [27, 8, 6], [23, 24, 4]], 12, 'poly', { bevel: 2, segs: 2 });
    trigger(b, 38, 23, 'steelDark');
    // Fore-end: an angular shroud with long cooling windows, the barrel showing through.
    const fo = [[-15, 38, 4], [15, 38, 4], [23, 50, 5], [22, 76, 5], [12, 86, 4], [-12, 86, 4], [-22, 76, 5], [-23, 50, 5]];
    b.bar(fo, 192, 232, 'alu', { bevel: 1.6, flat: 'w1' });
    b.bar(fo, 398, 428, 'alu', { bevel: 1.8, flat: 'w0' });
    b.bar([[-15, 38, 4], [15, 38, 4], [23, 50, 5], [22.5, 56], [-22.5, 56], [-23, 50, 5]], 231, 399, 'alu', { segs: 0 });
    b.bar([[22.2, 71], [22, 76, 5], [12, 86, 4], [-12, 86, 4], [-22, 76, 5], [-22.2, 71]], 231, 399, 'alu', { segs: 0 });
    for (const z of [272, 315, 358]) b.bar([[-22.5, 55], [22.5, 55], [22.2, 72], [-22.2, 72]], z - 5, z + 5, 'alu', { bevel: 1 });
    b.fine(() => {
      for (let i = 0; i < 12; i++) b.box(27, 2.6, 4, 0, 38, 212 + i * 16, 'sandDark', { bevel: 1 });
    });
    b.side([[372, 40], [376, 24, 4], [388, 14, 4], [394, 18, 3], [398, 40]], 24, 'sand', { bevel: 3, segs: 2 }); // hand stop
    // Barrel, gas block, muzzle brake.
    b.tube([[186, 9.6], [470, 9], [470.5, 8], [556, 8], [557, 10.5], [559, 12], [604, 12], [608, 10]], 5, 0, 63, 'steel', { segs: 20, depth: 30 });
    b.side([[440, 53, 2], [440, 80, 3], [470, 82, 3], [470, 53, 2]], 19, 'steelDark', { bevel: 2.4 });
    b.rod(4, 196, 450, 0, 76, 'steelDark', { segs: 8 });
    b.fine(() => {
      for (const s of [1, -1]) for (let i = 0; i < 3; i++) b.side([[568 + i * 11, 58, 2], [568 + i * 11, 68, 2], [574 + i * 11, 68, 2], [574 + i * 11, 58, 2]], 1, 'hole', { x: s * 11.4, segs: 0 });
      for (let i = 0; i < 3; i++) b.chip(8, 1, 5, 0, 74.8, 571 + i * 11, 'hole');
    });
    b.rail(-66, 426, 86, 'alu');
    // Folding post in front, sight on top.
    b.side([[402, 92], [402, 100, 2], [408, 114, 2], [414, 114, 2], [420, 100, 2], [420, 92]], 13, 'steelDark', { bevel: 1.4 });
    b.fine(() => b.chip(6, 12, 13, 0, 110, 411, 'hole'));
    b.box(1.8, 13, 1.8, 0, 107, 411, 'steelDark', { bevel: 0.2 });
    redDot(b, 30, 92, 13);
    // Stock: a triangular polymer frame, cheek piece, rubber butt.
    b.lathe([[-150, 0], [-150, 15], [-70, 15], [-68, 18], [-62, 18]], 0, 64, 'alu', { segs: 18 });
    b.side([[-110, 80, 4], [-272, 82, 6], [-280, 76, 4], [-284, -36, 6], [-276, -44, 5], [-262, -42, 6], [-240, -4, 30], [-196, 22, 24], [-130, 42, 14], [-108, 46, 5]], 30, 'sand', { bevel: 5, segs: 3, worn: 0.4 });
    b.fine(() => {
      for (const s of [1, -1]) b.side([[-150, 54, 4], [-256, 32, 5], [-262, 12, 6], [-250, 8, 6], [-204, 34, 12], [-152, 46, 4]], 1, 'hole', { x: s * 14.7, segs: 0 });
      b.pin(4.5, 31, 0, 66, -232, 'steelDark');
    });
    b.side([[-126, 78, 3], [-130, 88, 5], [-250, 90, 6], [-256, 78, 3]], 27, 'rubber', { bevel: 6, segs: 3, worn: 0 });
    b.side([[-280, 78, 4], [-283, -40, 4], [-291, -36, 4], [-293, 24, 60], [-290, 76, 4]], 31, 'rubber', { bevel: 3, segs: 2, worn: 0 });
    b.swivel(0, 26, -70);
    b.swivel(0, 34, 424);
    // Bolt carrier in the port; charging handle on the left, which stays put while firing.
    b.to('slide');
    b.rod(12.5, 48, 128, -3, 65, 'bright', { segs: 16 });
    b.fine(() => { b.chip(1, 5, 14, -15.6, 69, 100, 'steelDark'); b.chip(1, 1, 60, -15.4, 60, 88, 'steelDark'); });
    b.to('handle');
    b.pin(3.6, 12, 22, 72, 168, 'steelDark');
    b.pin(6, 16, 34, 72, 168, 'steelDark');
    b.to('mag');
    b.side([[86, 20], [86, -30, 80], [92, -84, 90], [106, -136, 90], [122, -172], [170, -152], [156, -112, 90], [146, -70, 90], [141, -26, 80], [140, 22]], 25, 'poly', { bevel: 3.4, segs: 2 });
    b.fine(() => {
      for (const s of [12.7, -12.7]) for (let i = 0; i < 4; i++) {
        const t = i / 3;
        b.at(s, -48 - i * 28, 116 + t * t * 20, -0.12 - t * 0.28, 0, 0, () => b.box(1.6, 16, 34, 0, 0, 0, 'poly', { bevel: 0.7 }));
      }
      b.lathe([[88, 0], [88, 4.8], [118, 4.8], [122, 3.2], [128, 3.1], [129, 3, 'copper'], [139, 0]], 0, 25, 'brass', { segs: 10 });
    });
    b.side([[119, -169, 2], [123, -182, 3], [177, -160, 3], [172, -148, 2]], 30, 'poly', { bevel: 2.6 });
    return finish(
      b,
      { left: [0, 34, 230], muzzle: [0, 63, 608], eject: [-19, 67, 90], mag: [0, -122, 128], stock: [0, 24, -292], charge: [36, 72, 168], eye: [0, 111, -90] },
      { action: 'slide', slideTravel: 52, handleTravel: 60 },
    );
  },

  // ------------------------------------------------------------------------------ AK, 88 cm
  ak(b) {
    // Pressed steel receiver, its ribbed top cover, the block of the rear sight.
    b.side([[-66, 62], [-66, 24, 4], [-40, 20, 6], [60, 19], [62, 14], [122, 14], [124, 19], [168, 24, 4], [168, 62]], 32, 'parker', { bevel: 1.6, segs: 2 });
    b.bar([[-16, 60], [16, 60], [16, 68, 5], [11, 81, 6], [-11, 81, 6], [-16, 68, 5]], -64, 118, 'parker', { bevel: 1.6, segs: 2, flat: 'w1' });
    b.fine(() => {
      for (let i = 0; i < 6; i++) b.bar([[-16.8, 64], [16.8, 64], [16.8, 68.4, 5], [11.6, 81.9, 6], [-11.6, 81.9, 6], [-16.8, 68.4, 5]], -50 + i * 14, -46 + i * 14, 'parker', { bevel: 1 });
      for (const [z, y] of [[-46, 30], [-6, 30], [18, 30], [140, 30], [150, 40]]) b.pin(3, 33.6, 0, y, z, 'steelDark');
      for (const s of [1, -1]) b.side([[70, 44, 4], [70, 52, 4], [116, 52, 4], [116, 44, 4]], 0.8, 'hole', { x: s * 15.8, segs: 0 });
      // The long safety lever on the right flank, up under the cover.
      b.side([[-20, 30, 6], [-24, 42, 6], [58, 60, 3], [72, 60, 2], [72, 55, 2], [54, 52, 3], [-8, 30, 5]], 1.8, 'steel', { x: -17, bevel: 0.6 });
      b.pin(5, 3, -17.6, 34, -14, 'steel');
      b.box(6, 4, 12, -18.6, 57, 64, 'steel');
      b.box(4, 12, 10, 0, 10, 130, 'steelDark'); // magazine catch
    });
    b.box(9, 15, 60, -13.2, 65.5, 88, 'hole', { bevel: 0 }); // the slot of the bolt
    b.bar([[-15, 24], [15, 24], [15, 66, 4], [11, 84, 4], [-11, 84, 4], [-15, 66, 4]], 118, 172, 'steelDark', { bevel: 2 });
    b.side([[124, 82], [126, 90, 2], [176, 88, 2], [178, 82]], 11, 'steelDark', { bevel: 1 });
    b.fine(() => { b.box(15, 9, 5, 0, 92, 126, 'steelDark'); b.chip(2.4, 4, 5.4, 0, 95.6, 126, 'hole'); b.box(17, 6, 9, 0, 88, 150, 'steelDark'); });
    // Guard and trigger.
    b.side([[14, 22, 3], [18, -3, 6], [58, -4, 6], [62, 14], [58, 14], [54, 1, 5], [22, 2, 5], [18.5, 22]], 11, 'parker', { bevel: 1.4, segs: 2 });
    trigger(b, 38, 21, 'steelDark');
    // Grip: turned from wood, close to square with the barrel.
    b.side([[-46, 26], [-38, 12, 16], [-31, -4, 28], [-35, -42, 70], [-41, -76, 7], [-37, -84, 4], [4, -86, 6], [8, -74, 10], [8, -34, 70], [13, 2, 20], [16, 22, 6]], 29, 'wood', { bevel: 9.5, segs: 3, worn: 0 });
    b.fine(() => { for (const s of [1, -1]) b.side([[-26, -12, 8], [-29, -44, 40], [-34, -70, 6], [0, -74, 6], [1, -36, 50], [4, -12, 10]], 1.6, 'woodCut', { x: s * 13.9, bevel: 0.7, worn: 0 }); });
    // Stock of laminated wood, dropping towards a steel butt plate.
    b.side([[-62, 60, 5], [-62, 24, 5], [-104, 20, 22], [-296, -62, 8], [-303, 45, 7], [-150, 56, 60]], 35, 'wood', {
      bevel: 11, segs: 4, worn: 0,
      warp: (p) => { const t = Math.min(1, Math.max(0, (-62 - p[2]) / 160)); p[0] *= 0.8 + 0.24 * t * t * (3 - 2 * t); },
    });
    b.side([[-296, 46, 4], [-291, -63, 5], [-298, -62, 5], [-305, 45, 4]], 34, 'steel', { bevel: 3, segs: 2, worn: 0.8 });
    b.fine(() => { b.pin(3.4, 1, 0, 20, -304, 'steelDark', 'x'); b.swivel(0, -28, -226); });
    // Handguards: wood below and round the gas tube, steel caps at both ends.
    b.side([[170, 60], [170, 27, 6], [214, 21, 26], [306, 27, 10], [310, 60]], 44, 'wood', { bevel: 13, segs: 4, worn: 0 });
    b.fine(() => { for (const s of [1, -1]) for (const y of [38, 46]) b.side([[186, y, 1.6], [186, y + 3, 1.6], [294, y + 3, 1.6], [294, y, 1.6]], 0.6, 'hole', { x: s * 21.6, segs: 0 }); });
    b.lathe([[176, 11], [178, 15], [196, 17], [286, 16.4], [300, 14], [302, 10]], 0, 75, 'wood', { segs: 22 });
    b.bar([[-17, 26, 8], [17, 26, 8], [18, 60, 4], [12, 84, 8], [-12, 84, 8], [-18, 60, 4]], 306, 317, 'steelDark', { bevel: 1.6 });
    b.rod(8.4, 302, 352, 0, 75, 'steel', { segs: 18 });
    // Barrel with gas block, cleaning rod, front sight and the slanted brake.
    b.tube([[172, 9.4], [330, 9.2], [331, 7.6], [552, 7.6], [553, 9.8], [574, 9.8], [576, 9]], 4.4, 0, 52, 'steel', { segs: 20, depth: 30 });
    b.side([[340, 41, 3], [342, 70], [350, 87, 4], [366, 87, 4], [378, 60, 4], [378, 42, 3]], 18, 'steelDark', { bevel: 2.6 });
    b.rod(2.4, 318, 540, 0, 36.5, 'bright', { segs: 8 });
    b.side([[504, 40, 3], [504, 64, 3], [512, 84, 3], [530, 84, 3], [538, 62, 3], [538, 40, 3]], 17, 'steelDark', { bevel: 2.4 });
    for (const s of [1, -1]) b.side([[512, 82], [511, 106, 5], [530, 106, 5], [531, 82]], 3, 'steelDark', { x: s * 7.6, bevel: 0.8 });
    b.box(2, 20, 2.4, 0, 92, 521, 'steelDark', { bevel: 0.3 });
    b.fine(() => { b.swivel(-12, 52, 350); b.chip(8, 1, 8, 0, 60.8, 568, 'hole'); });
    // Bolt and its handle, which runs along the right flank.
    b.to('slide');
    b.rod(9, 60, 118, -7, 65, 'bright', { segs: 14 });
    b.at(-24, 65, 104, 0, 0.3, 0, () => b.pin(4.4, 22, 0, 0, 0, 'steel'));
    b.ball(5.4, -34, 65, 107, 'steel', 12);
    // Curved thirty-round magazine of ribbed steel.
    b.to('mag');
    b.side([[66, 24], [66, -14, 60], [74, -72, 100], [96, -130, 100], [118, -166], [164, -142], [142, -104, 90], [127, -56, 90], [120, -10, 60], [120, 24]], 25, 'steelDark', { bevel: 3, segs: 2, worn: 0.6 });
    b.fine(() => {
      for (const s of [12.9, -12.9]) for (const k of [0.24, 0.5, 0.76]) b.side([[66 + 54 * k - 2, -8, 1], [66 + 54 * k + 2, -8, 1], [75 + 52 * k + 2, -64, 1], [97 + 47 * k + 2, -122, 1], [113 + 44 * k, -146, 1], [109 + 44 * k, -146, 1], [97 + 47 * k - 2, -122, 1], [75 + 52 * k - 2, -64, 1]], 1.8, 'steelDark', { x: s, bevel: 0.6 });
      b.lathe([[72, 0], [72, 5.4], [102, 5.2], [104, 3.8], [109, 3.7], [110, 3.6, 'copper'], [120, 0]], 0, 26, 'brass', { segs: 10 });
    });
    b.side([[116, -163, 2], [120, -173, 3], [171, -147, 3], [167, -138, 2]], 28, 'steelDark', { bevel: 2 });
    return finish(
      b,
      { left: [0, 24, 236], muzzle: [0, 52, 576], eject: [-19, 66, 92], mag: [0, -112, 120], stock: [0, -8, -304], charge: [-34, 65, 107], eye: [0, 104, -90] },
      { action: 'slide', slideTravel: 48, rightCharge: true },
    );
  },

  // ------------------------------------------------------------- rocket launcher, 126 cm loaded
  rpg(b) {
    const y = 92; // the line of the tube
    // Tube with a flared rear, wooden heat shields where it lies on the shoulder.
    b.lathe([[-560, 24], [-560, 49], [-552, 50], [-548, 48], [-470, 30], [-452, 27.5], [-440, 23.5], [300, 23.5], [302, 27], [328, 27], [330, 25.5], [330, 21], [298, 20.4, 'hole'], [298, 0]], 0, y, 'olive', { segs: 26 });
    b.lathe([[-560, 24], [-548, 23, 'hole'], [-470, 20.4, 'hole'], [-470, 0]].reverse(), 0, y, 'steelDark', { segs: 22 });
    b.lathe([[-392, 24], [-390, 30], [-380, 33], [-232, 33], [-224, 30.5], [-216, 33], [-92, 33], [-82, 30], [-80, 24]], 0, y, 'wood', { segs: 26 });
    b.fine(() => {
      for (const z of [-386, -224, -86]) b.lathe([[z - 5, 30], [z - 5, 34], [z + 5, 34], [z + 5, 30]], 0, y, 'steelDark', { segs: 24 });
      for (const z of [-60, 40, 262]) b.lathe([[z - 7, 23], [z - 7, 26], [z + 7, 26], [z + 7, 23]], 0, y, 'steelDark', { segs: 24 });
    });
    // Trigger housing with the front grip, guard and hammer.
    b.side([[-44, 72], [-46, 44, 6], [-34, 28, 8], [22, 26, 6], [72, 40, 8], [78, 72]], 25, 'steelDark', { bevel: 3, segs: 2 });
    b.side([[-40, 40], [-36, 22, 14], [-29, 4, 26], [-32, -38, 70], [-36, -70, 8], [-32, -78, 4], [8, -79, 6], [11, -70, 10], [10, -34, 70], [13, 6, 20], [18, 30, 6]], 29, 'wood', { bevel: 9.5, segs: 3, worn: 0 });
    b.fine(() => { for (const s of [1, -1]) b.side([[-24, -8, 8], [-27, -40, 40], [-30, -64, 6], [2, -66, 6], [3, -34, 50], [6, -8, 10]], 1.6, 'woodCut', { x: s * 13.9, bevel: 0.7, worn: 0 }); });
    b.side([[14, 30, 3], [18, 2, 7], [58, 2, 8], [66, 40], [61, 40], [55, 8, 6], [23, 8, 5], [19, 30]], 10, 'steelDark', { bevel: 1.4, segs: 2 });
    trigger(b, 38, 28, 'bright');
    // The second grip further back, and the sights on the left.
    b.side([[-168, 70], [-164, 44, 8], [-160, 10, 20], [-166, -18, 8], [-160, -26, 5], [-128, -26, 6], [-124, -14, 10], [-126, 20, 20], [-122, 44, 8], [-118, 70]], 27, 'woodDark', { bevel: 8, segs: 3, worn: 0 });
    b.side([[-20, 112], [-20, 122, 3], [70, 122, 3], [70, 112]], 12, 'steelDark', { bevel: 1.4 });
    b.side([[-14, 120], [-12, 164, 3], [-6, 164, 3], [-4, 120]], 14, 'steelDark', { x: 0, bevel: 1.2 });
    b.fine(() => b.chip(7, 26, 11, 0, 146, -9, 'hole'));
    b.side([[262, 114], [264, 158, 3], [270, 158, 3], [272, 114]], 3, 'steelDark', { bevel: 0.8 });
    // Optical sight in its bracket.
    b.box(8, 34, 46, 28, y + 22, -20, 'steelDark', { bevel: 2 });
    b.box(30, 40, 78, 44, y + 50, -22, 'parker', { bevel: 5 });
    b.lathe([[-92, 0], [-92, 15], [-60, 15], [-58, 12], [18, 12], [20, 16], [34, 16], [34, 13, 'glass'], [33, 0, 'glass']], 44, y + 56, 'rubber', { segs: 18 });
    b.swivel(0, y - 28, -410);
    b.swivel(0, y - 28, 286);
    b.to('hammer', [0, 48, -44]);
    b.side([[-50, 42], [-40, 42], [-42, 58, 3], [-56, 68, 2], [-60, 64, 2], [-50, 56, 3]], 7, 'bright', { bevel: 1.2 });
    // The grenade: booster in the tube, neck, the double cone of the warhead.
    b.to('mag');
    b.lathe([[180, 0], [180, 18], [330, 18], [334, 13], [372, 13], [380, 20], [412, 24], [470, 41], [480, 42.5], [492, 42.5], [500, 41], [640, 13.5], [646, 11], [664, 10], [668, 8], [694, 7], [700, 0]], 0, y, 'olive', { segs: 26 });
    b.fine(() => {
      b.lathe([[486, 42], [486, 43.2], [491, 43.2], [491, 42]], 0, y, 'steelDark', { segs: 26 });
      b.lathe([[646, 11], [646, 12], [663, 11], [663, 10]], 0, y, 'brass', { segs: 16 });
      for (const a of [0.5, 2.07, 3.64, 5.21]) b.at(Math.cos(a) * 19, y + Math.sin(a) * 19, 352, 0, 0, a, () => b.box(20, 1.4, 34, 0, 0, 0, 'steelDark', { bevel: 0.4 }));
    });
    return finish(
      b,
      { left: [0, 66, 172], muzzle: [0, y, 330], eject: [-20, y, -560], mag: [0, y, 440], stock: [0, 58, -236], charge: [0, 64, -44], eye: [44, 148, -120], rear: [0, y, -560] },
      { action: 'tube', hammerTurn: -0.7, over: true },
    );
  },

  // ----------------------------------------------------------------------- shotgun, 100 cm
  shotgun(b) {
    // Steel receiver with softly rounded shoulders.
    b.side([[-14, 84, 8], [-20, 40, 6], [-10, 20, 4], [60, 18], [60, 86]], 34, 'steel', { bevel: 5, segs: 3, worn: 0.8 });
    b.side([[156, 86], [156, 18], [188, 20, 3], [192, 82, 5]], 34, 'steel', { bevel: 5, segs: 3, worn: 0.8 });
    // Round the ejection port on the right.
    b.bar([[6, 18], [17, 24, 3], [17, 78, 6], [9, 86, 4], [-9, 86, 4], [-17, 80, 3], [-16, 78], [6, 78]], 59, 157, 'steel', { segs: 0 });
    b.bar([[-17, 56], [-17, 24, 3], [-11, 18], [-11, 30], [-14, 54]], 59, 157, 'steel', { segs: 0 });
    b.bar([[-11.5, 44], [6.5, 44], [6.5, 50], [-11.5, 50]], 59, 157, 'hole', { segs: 0 });
    b.fine(() => {
      for (const [z, y] of [[2, 30], [42, 28], [172, 32]]) b.pin(3, 34.6, 0, y, z, 'steelDark');
      b.pin(4, 40, 0, 28, 12, 'bright');
      // Engraved line round the flank.
      for (const s of [17.1, -17.1]) b.chip(0.5, 0.8, 190, s, 78.5, 88, 'hole');
    });
    b.side([[12, 22, 4], [16, -2, 8], [58, -3, 13], [72, 12, 6], [72, 22], [65, 22], [64, 13, 5], [54, 4, 9], [24, 5, 7], [20, 22]], 11, 'steelDark', { bevel: 2, segs: 2 });
    trigger(b, 38, 23, 'bright', 7);
    // Walnut stock: pistol grip, comb, swelling towards the butt.
    b.side([[-8, 82, 10], [-34, 76, 24], [-70, 66, 30], [-110, 68, 40], [-268, 60, 4], [-274, -68, 6], [-256, -72, 10], [-160, -14, 60], [-104, 14, 40], [-60, 16, 18], [-42, -10, 24], [-46, -54, 30], [-50, -86, 8], [-14, -88, 9], [-3, -66, 20], [4, -28, 40], [12, 6, 16], [10, 22, 6]], 37, 'wood', {
      bevel: 13, segs: 4, worn: 0,
      warp: (p) => {
        // (Slim at the wrist, full at the shoulder.)
        const t = Math.min(1, Math.max(0, (-60 - p[2]) / 200));
        p[0] *= 0.86 + 0.26 * t * t * (3 - 2 * t);
      },
    });
    b.fine(() => {
      for (const s of [1, -1]) b.side([[-46, -22, 10], [-50, -54, 20], [-44, -76, 6], [-18, -78, 6], [-9, -60, 20], [-6, -30, 20], [-14, -18, 10]], 2, 'woodCut', { x: s * 15.4, bevel: 0.9, worn: 0 });
    });
    b.side([[-268, 58, 5], [-273, -66, 6], [-278, -66, 5], [-274, 58, 5]], 41, 'steelDark', { bevel: 9, segs: 2, worn: 0 }); // spacer
    b.side([[-273, 57, 5], [-277, -65, 6], [-292, -60, 8], [-287, 0, 120], [-289, 54, 8]], 40, 'rubber', { bevel: 9, segs: 3, worn: 0 });
    // Barrel, ventilated rib and bead; magazine tube with its cap and barrel band.
    b.tube([[190, 13.6], [196, 13.6], [204, 11.6], [684, 10.8], [707, 10.8], [709, 10]], 8.8, 0, 66, 'steel', { segs: 24, depth: 60 });
    b.bar([[-3.6, 79.4], [3.6, 79.4], [3.6, 82.6, 0.6], [-3.6, 82.6, 0.6]], 188, 704, 'steelDark', { bevel: 0.4 });
    for (let i = 0; i < 12; i++) b.box(3, 4, 7, 0, 78, 212 + i * 43.5, 'steelDark', { bevel: 0.3 });
    b.ball(2.6, 0, 85, 699, 'brass', 10);
    b.lathe([[186, 12.6], [512, 12.6], [512.5, 14.6], [540, 14.6], [544, 12], [546, 0]], 0, 37, 'steelDark', { segs: 20 });
    b.fine(() => { for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; b.chip(1.4, 0.8, 22, Math.cos(a) * 14.4, 37 + Math.sin(a) * 14.4, 526, 'hole', 0, 0, a - Math.PI / 2); } });
    b.bar([[-15.5, 37, 10], [0, 21, 14], [15.5, 37, 10], [13, 66, 8], [0, 79.5, 12], [-13, 66, 8]], 494, 508, 'steelDark', { bevel: 1.6 });
    b.swivel(0, 14, 501);
    b.swivel(0, -66, -240);
    // Side carrier with four spare shells.
    b.fine(() => {
      b.box(3, 44, 96, 18.4, 50, 106, 'polySmooth', { bevel: 1.2 });
      for (let i = 0; i < 4; i++) b.at(29, 0, 74 + i * 22.5, -Math.PI / 2, 0, 0, () => shell(b, 24));
      b.box(18, 9, 92, 27, 50, 107.5, 'rubber', { bevel: 2 });
    });
    // Bolt in the port, the pump with its action bars.
    b.to('bolt');
    b.rod(13.5, 62, 152, -2, 66, 'bright', { segs: 16 });
    b.fine(() => b.chip(1, 5, 18, -15.6, 70, 134, 'steelDark'));
    b.to('slide');
    const ribs = [[248, 17], [250, 21]];
    for (let i = 0; i < 12; i++) ribs.push([255 + i * 12, 22.5], [260 + i * 12, 22.5], [261.5 + i * 12, 20.6], [265 + i * 12, 20.6]);
    ribs.push([400, 22.5], [410, 21.5], [414, 17], [414, 12.6]);
    b.lathe(b.lite ? [[248, 12.6], [250, 21.5], [410, 21.5], [414, 12.6]] : [[248, 12.6], ...ribs], 0, 37, 'woodDark', { segs: 22 });
    for (const s of [11, -11]) b.box(2.2, 5, 96, s, 40, 212, 'steel', { bevel: 0.5 });
    // The shell in the hand while loading.
    b.to('round', [0, 0, 0]);
    shell(b, -34);
    return finish(
      b,
      { left: [0, 16, 280], muzzle: [0, 66, 709], eject: [-17, 67, 112], mag: [0, 12, 104], load: [0, 12, 104], stock: [0, -4, -290], charge: [0, 16, 280], eye: [0, 86, -70] },
      { action: 'pump', pump: true, slideTravel: 56 },
    );
  },

  // -------------------------------------------------------------------- sniper rifle, 115 cm
  sniper(b) {
    // Polymer stock: thumb rest behind the grip, straight comb, hooked underside.
    b.side([[16, 50], [-20, 52, 8], [-60, 44, 16], [-104, 46, 20], [-150, 58, 12], [-340, 58, 4], [-344, -66, 6], [-322, -74, 10], [-300, -52, 16], [-236, -34, 24], [-170, -20, 30], [-108, 16, 30], [-64, 23, 14], [-10, 22], [16, 16]], 42, 'olive', { bevel: 10, segs: 3, worn: 0.25 });
    b.side([[-56, 30], [-43, 12, 22], [-35, -6, 34], [-45, -48, 70], [-54, -79, 9], [-48, -90, 6], [-6, -94, 8], [1, -78, 12], [6, -36, 70], [15, 4, 30], [26, 30]], 34, 'olive', { bevel: 11, segs: 3, worn: 0 });
    b.side([[14, 50], [14, 12, 6], [66, 4, 8], [140, 0, 8], [170, 8, 20], [430, 18, 10], [446, 28, 8], [444, 44, 6], [430, 50]], 46, 'olive', { bevel: 9, segs: 3, worn: 0.25 });
    b.fine(() => {
      for (const s of [1, -1]) {
        b.side([[-30, -10, 8], [-40, -48, 40], [-46, -74, 6], [-7, -80, 6], [0, -36, 50], [6, -10, 10]], 1.4, 'gripCut', { x: s * 16.8, bevel: 0.6, worn: 0 });
        for (let i = 0; i < 9; i++) b.side([[196 + i * 18, 22, 2], [202 + i * 18, 38, 2], [207 + i * 18, 38, 2], [201 + i * 18, 22, 2]], 1.2, 'rubber', { x: s * 22.8, segs: 0 });
      }
    });
    // Adjustable cheek rest and butt.
    b.side([[-160, 62, 4], [-166, 80, 8], [-286, 82, 8], [-292, 62, 4]], 34, 'polySmooth', { bevel: 9, segs: 3, worn: 0 });
    b.fine(() => {
      for (const z of [-190, -262]) b.pin(4, 16, 0, 60, z, 'bright', 'y');
      b.pin(7, 6, 21, 40, -226, 'steelDark');
      for (const y of [30, -30]) b.rod(4, -352, -336, 0, y, 'bright', { segs: 10 });
    });
    b.side([[-348, 60, 5], [-350, -64, 6], [-362, -60, 6], [-360, 0, 90], [-362, 58, 6]], 40, 'rubber', { bevel: 6, segs: 3, worn: 0 });
    // Action: tube with the port cut into its right side, loading flat, recoil lug.
    b.lathe([[-24, 0], [-24, 15], [-20, 17.5], [46, 17.5], [46, 0]], 0, 64, 'steel', { segs: 24 });
    b.lathe([[136, 0], [136, 17.5], [196, 17.5], [198, 16], [198, 14]], 0, 64, 'steel', { segs: 24 });
    b.bar([[4, 47.2], [12, 51.2, 6], [17.5, 64, 8], [12, 76.8, 6], [0, 81.5, 6], [-9, 79], [-8, 77], [4, 76]], 45, 137, 'steel', { segs: 0 });
    b.bar([[-15, 54], [-8, 48.2, 4], [4, 47.2], [4, 51], [-12, 55]], 45, 137, 'steel', { segs: 0 });
    // Heavy, fluted barrel and a two-chamber brake.
    b.tube([[196, 14.5], [240, 14.5], [262, 12.4], [730, 10.6], [731, 9], [736, 9], [737, 14], [739, 15.4], [782, 15.4], [785, 13]], 5.4, 0, 64, 'steel', { segs: 24, depth: 40 });
    b.fine(() => {
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.5; b.chip(3.4, 0.9, 400, Math.cos(a) * 11.5, 64 + Math.sin(a) * 11.5, 490, 'hole', Math.sin(a) * 0.0038, -Math.cos(a) * 0.0038, a - Math.PI / 2); }
      for (const s of [1, -1]) for (const z of [746, 764]) b.side([[z, 55, 3], [z, 73, 3], [z + 12, 73, 3], [z + 12, 55, 3]], 1.4, 'hole', { x: s * 14.9, segs: 0 });
    });
    // Scope on its rail: tube, bells, turrets, lenses.
    b.rail(-16, 176, 80, 'steelDark');
    const sy = 114;
    b.lathe([[-114, 0], [-114, 18], [-112, 21.5], [-76, 21.5], [-70, 20], [-52, 15.2], [146, 15.2], [178, 26], [214, 27.5], [217, 27.5], [217, 24.5], [206, 24, 'hole'], [206, 0]], 0, sy, 'alu', { segs: 26 });
    b.lathe([[-116.5, 0], [-116.5, 19], [-114, 19]], 0, sy, 'rubber', { segs: 22 });
    b.lathe([[-117, 0], [-117.2, 15.5]], 0, sy, 'glass', { segs: 22 });
    b.lathe([[208, 24.2], [210, 14], [210.8, 0]], 0, sy, 'glass', { segs: 22 });
    b.fine(() => {
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; b.chip(2.4, 1, 12, Math.cos(a) * 21.6, sy + Math.sin(a) * 21.6, -88, 'hole', 0, 0, a - Math.PI / 2); }
      b.lathe([[38, 15], [40, 18], [66, 18], [68, 15]], 0, sy, 'alu', { segs: 24 });
    });
    b.pin(11, 26, 0, sy + 24, 53, 'alu', 'y', 18);
    b.pin(10, 24, -23, sy, 53, 'alu', 'x', 18);
    b.pin(11, 18, 21, sy, 53, 'alu', 'x', 18);
    b.fine(() => {
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.chip(1.6, 10, 0.9, Math.cos(a) * 11, sy + 29, 53 + Math.sin(a) * 11, 'hole', 0, Math.PI / 2 - a); }
      b.chip(0.8, 6, 0.9, 0, sy + 18, 42.2, 'white');
    });
    for (const z of [6, 118]) {
      b.bar([[-19, sy, 8], [-13, sy + 17, 7], [13, sy + 17, 7], [19, sy, 8], [15, 88, 3], [-15, 88, 3]], z - 9, z + 9, 'steelDark', { bevel: 1.6 });
      b.fine(() => { for (const s of [16.5, -16.5]) b.pin(3, 6, s, sy, z, 'bright', 'y'); b.pin(4.4, 6, 17, 93, z, 'steelDark'); });
    }
    b.side([[17, 16, 4], [21, -2, 7], [62, -3, 12], [70, 8], [63, 8], [57, 4, 8], [27, 4, 6], [23, 18, 4]], 12, 'steelDark', { bevel: 2, segs: 2 });
    trigger(b, 38, 21, 'bright');
    // Folded bipod.
    b.box(34, 16, 26, 0, 16, 418, 'steelDark', { bevel: 2 });
    for (const s of [1, -1]) {
      b.at(s * 15, 9, 412, 0.035, Math.PI, 0, () => {
        b.rod(5, 0, 120, 0, 0, 'steelDark', { segs: 12 });
        b.rod(3.6, 118, 178, 0, 0, 'bright', { segs: 10 });
        b.rod(6, 176, 196, 0, 0, 'rubber', { segs: 10, ch: 1.6 });
      });
    }
    b.swivel(0, -76, -306);
    // Bolt: turns up about its own axis, then comes back.
    b.to('slide', [0, 64, 0]);
    b.rod(11, -40, 140, 0, 64, 'bright', { segs: 18 });
    b.lathe([[-62, 0], [-62, 10], [-58, 13], [-42, 13], [-38, 16.5], [-25, 16.5], [-25, 0]], 0, 64, 'steelDark', { segs: 20 });
    b.fine(() => { for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; b.chip(4, 1, 46, Math.cos(a) * 10.8, 64 + Math.sin(a) * 10.8, 80, 'steelDark', 0, 0, a - Math.PI / 2); } });
    b.at(-15, 62, -31, 0, 0, 0, () => {
      b.at(-17, -10, 0, 0, 0, 0.53, () => b.at(0, 0, 0, 0, Math.PI / 2, 0, () => b.lathe([[-21, 5.4], [-6, 4.4], [10, 3.8], [21, 4.6]], 0, 0, 'steel', { segs: 12 })));
      b.ball(9, -38, -22, 0, 'polySmooth', 16);
    });
    b.to('mag');
    b.side([[74, 18], [76, -34, 4], [134, -38, 4], [136, 18]], 26, 'polySmooth', { bevel: 3, segs: 2 });
    b.fine(() => {
      for (const s of [13.2, -13.2]) for (const z of [90, 105, 120]) b.box(1.2, 22, 5, s, -18, z, 'polySmooth', { bevel: 0.5 });
      b.lathe([[76, 0], [76, 5.8], [112, 5.8], [117, 4], [123, 3.9], [124, 3.8, 'copper'], [134, 0]], 0, 24, 'brass', { segs: 10 });
    });
    b.side([[72, -32, 2], [74, -43, 3], [138, -47, 3], [138, -36, 2]], 30, 'polySmooth', { bevel: 2.4 });
    return finish(
      b,
      { left: [0, 6, 170], muzzle: [0, 64, 785], eject: [-18, 70, 92], mag: [0, -38, 106], stock: [0, -4, -361], charge: [-53, 40, -31], eye: [0, sy, -175] },
      { action: 'bolt', bolt: true, slideTravel: 82, boltTurn: -1.15 },
    );
  },
};

/** A small open sight with a glowing dot: base, hood and lens round the line (0, y0 + r + 4). */
function redDot(b, z, y0, r) {
  const y = y0 + r + 5;
  b.box(24, 8, 40, 0, y0 + 2, z, 'alu', { bevel: 1.4 });
  b.bar([[-r - 3, y0 + 4], [r + 3, y0 + 4], [r + 4, y, 6], [r, y + r + 2, 6], [-r, y + r + 2, 6], [-r - 4, y, 6]], z + 10, z + 17, 'alu', { bevel: 1.2 });
  // (The lens in front of the hood hides that it is solid.)
  b.bar([[-r, y0 + 7, 3], [r, y0 + 7, 3], [r + 0.8, y, 5], [r - 2, y + r - 0.5, 5], [-r + 2, y + r - 0.5, 5], [-r - 0.8, y, 5]], z + 9.4, z + 17.6, 'glass', { segs: 0 });
  b.ball(1.1, 0, y, z + 9, 'glow', 8);
  b.fine(() => {
    b.pin(5, 5, 14, y0 + 3, z - 4, 'alu');
    b.pin(3.4, 4, 0, y0 + 7, z - 10, 'steelDark', 'y');
  });
}

/** A shotgun shell along z, its brass head at z0. */
function shell(b, z0) {
  b.lathe([[z0, 0], [z0, 2.6, 'copper'], [z0, 2.7], [z0, 11.2], [z0 + 1.6, 11.2], [z0 + 2, 10.4], [z0 + 17, 10.4], [z0 + 17.2, 10.1, 'hull'], [z0 + 63, 10.1, 'hull'], [z0 + 65, 8.6, 'hull'], [z0 + 64, 5, 'hull'], [z0 + 63, 0]], 0, 0, 'brass', { segs: 16 });
}

const cache = { full: {}, lite: {} };

/** Points, parts and way of working of a weapon; `lite`: the plain model for other people. */
export function gunModel(id, lite = false) {
  if (!MODELS[id]) return null;
  const c = lite ? cache.lite : cache.full;
  return (c[id] ||= MODELS[id](new GunKit(lite)));
}

