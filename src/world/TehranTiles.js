// The house fronts of Tehran's neighbourhoods, painted on the facade atlas (see Textures.js): white
// travertine and "Roman" columns of the north, cement and brick of the centre, bare brick of the
// south, tiles, bazaar arches ... Each tile is one window wide and one storey high. Light, greyish
// colours, so that the tint of a house can turn them into its own.

const NIGHT = { room: '#f0c27a', cool: '#dfe8f0', shop: '#ffe8b8' };

/** Rows of stone or brick. */
function courses(g, S, rng, base, h, w, spread, joint) {
  g.fillStyle = joint;
  g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += h) {
    const off = (y / h) % 2 ? w / 2 : 0;
    for (let x = -w; x < S; x += w) {
      const v = 1 - spread / 2 + rng.next() * spread;
      g.fillStyle = `rgb(${base.map((c) => Math.min(255, Math.floor(c * v))).join(',')})`;
      // (What sticks out on the right comes back on the left: the tile repeats.)
      for (const o of [0, S]) g.fillRect(((x + off + S) % S) - o + 0.8, y + 0.8, w - 1.6, h - 1.6);
    }
  }
}

/** A path with an arch on top: round or pointed. */
function arch(g, x, y, w, h, rise, pointed = false) {
  g.beginPath();
  g.moveTo(x, y + h);
  g.lineTo(x, y + rise);
  if (pointed) {
    g.quadraticCurveTo(x + w * 0.04, y + rise * 0.3, x + w / 2, y);
    g.quadraticCurveTo(x + w * 0.96, y + rise * 0.3, x + w, y + rise);
  } else g.ellipse(x + w / 2, y + rise, w / 2, rise, 0, Math.PI, 0);
  g.lineTo(x + w, y + h);
  g.closePath();
}

function dark(m, S) {
  m.fillStyle = '#000';
  m.fillRect(0, 0, S, S);
}

/** Uprights and two rails of a railing. */
function railing(g, x, y, w, h, step, color, bar = 3) {
  g.fillStyle = color;
  g.fillRect(x, y, w, 5);
  g.fillRect(x, y + h - 4, w, 4);
  for (let k = x + step / 2; k < x + w; k += step) g.fillRect(k, y, bar, h);
}

export function TEHRAN_TILES(TILE, { S, glassGradient, noiseFill }) {
  const shade = (g, x, y, w, h, a = 0.2) => {
    g.fillStyle = `rgba(20,16,12,${a})`;
    g.fillRect(x, y, w, h);
  };
  return {
    /** White travertine: a tall framed window with a wrought iron rail. */
    [TILE.STONE](g, m, rng) {
      courses(g, S, rng, [243, 238, 228], 32, 128, 0.07, '#d9d2c4');
      noiseFill(g, 0, 0, S, S, rng, 0.05);
      g.fillStyle = '#fbf8f1';
      g.fillRect(48, 34, 160, 206);
      shade(g, 48, 236, 160, 8, 0.25);
      shade(g, 58, 44, 140, 12, 0.35);
      glassGradient(g, 58, 46, 140, 190, '#a9d3e6', '#274659');
      g.fillStyle = '#4a4238';
      g.fillRect(124, 46, 8, 190);
      g.fillRect(58, 92, 140, 5);
      railing(g, 44, 172, 168, 66, 12, '#25231f');
      g.fillStyle = '#e8e1d2';
      g.fillRect(40, 26, 176, 9);
      dark(m, S);
      m.fillStyle = NIGHT.room;
      m.fillRect(60, 48, 136, 122);
    },
    /** What builders call Roman: half columns, an arched window, a deep moulding under each floor. */
    [TILE.ROMAN](g, m, rng) {
      g.fillStyle = '#f3ecdd';
      g.fillRect(0, 0, S, S);
      noiseFill(g, 0, 0, S, S, rng, 0.06);
      for (const x of [-18, 220]) {
        const gr = g.createLinearGradient(x, 0, x + 54, 0);
        gr.addColorStop(0, '#cfc5b0');
        gr.addColorStop(0.4, '#fffaf0');
        gr.addColorStop(1, '#bfb49e');
        g.fillStyle = gr;
        g.fillRect(x, 26, 54, S - 26);
        g.fillStyle = 'rgba(110,96,70,0.22)';
        for (let k = 8; k < 54; k += 10) g.fillRect(x + k, 44, 2.5, S - 60);
        g.fillStyle = '#e9dcc0';
        g.fillRect(x - 5, 24, 64, 20);
        g.fillRect(x - 5, S - 14, 64, 14);
      }
      g.fillStyle = '#fbf6ea';
      g.fillRect(0, 0, S, 18);
      shade(g, 0, 18, S, 8, 0.3);
      g.fillStyle = '#fffaf0';
      arch(g, 54, 42, 148, 190, 62);
      g.fill();
      g.save();
      arch(g, 66, 54, 124, 176, 54);
      g.clip();
      glassGradient(g, 66, 54, 124, 176, '#b7d8e4', '#30485a');
      g.fillStyle = '#6a5638';
      g.fillRect(125, 54, 6, 176);
      g.fillRect(66, 106, 124, 6);
      g.restore();
      railing(g, 58, 182, 140, 50, 14, '#8a6c34', 4);
      dark(m, S);
      m.save();
      arch(m, 68, 56, 120, 126, 52);
      m.clip();
      m.fillStyle = NIGHT.room;
      m.fillRect(66, 54, 124, 128);
      m.restore();
    },
    /** Cement of the fifties and sixties: a band of windows with thin steel frames. */
    [TILE.CEMENT](g, m, rng) {
      g.fillStyle = '#d3d0c9';
      g.fillRect(0, 0, S, S);
      noiseFill(g, 0, 0, S, S, rng, 0.12, 1800);
      // Streaks of rain and soot.
      for (let i = 0; i < 9; i++) shade(g, rng.next() * S, 176, 3 + rng.next() * 9, 40 + rng.next() * 40, 0.05 + rng.next() * 0.05);
      g.fillStyle = '#e6e3db';
      g.fillRect(0, 56, S, 12);
      g.fillRect(0, 172, S, 10);
      shade(g, 0, 68, S, 9, 0.35);
      shade(g, 0, 182, S, 5, 0.22);
      glassGradient(g, 20, 70, 216, 100, '#b3cfd8', '#33474f');
      g.fillStyle = '#5d6462';
      for (const x of [20, 72, 126, 180, 232]) g.fillRect(x, 70, 4, 100);
      g.fillRect(20, 104, 216, 4);
      // One with its blind down.
      g.fillStyle = 'rgba(232,226,208,0.8)';
      g.fillRect(130, 72, 50, 58);
      dark(m, S);
      m.fillStyle = NIGHT.room;
      m.fillRect(24, 74, 104, 94);
      m.fillRect(184, 74, 48, 94);
    },
    /** Old Tehran: fine brick, an arched window with a coloured wooden frame. */
    [TILE.OLDBRICK](g, m, rng) {
      courses(g, S, rng, [214, 176, 132], 8, 32, 0.22, '#a98a66');
      g.fillStyle = '#c79a68';
      arch(g, 70, 40, 116, 172, 44);
      g.fill();
      g.strokeStyle = 'rgba(90,58,30,0.5)';
      g.lineWidth = 2;
      for (let k = 0; k <= 10; k++) {
        const a = Math.PI + (k / 10) * Math.PI;
        g.beginPath();
        g.moveTo(128 + Math.cos(a) * 46, 86 + Math.sin(a) * 34);
        g.lineTo(128 + Math.cos(a) * 58, 86 + Math.sin(a) * 45);
        g.stroke();
      }
      g.save();
      arch(g, 82, 52, 92, 158, 34);
      g.clip();
      glassGradient(g, 82, 52, 92, 158, '#a7c8cf', '#2a3f46');
      // Coloured panes in the arch.
      ['#c8452f', '#e0a52c', '#2f7f9a', '#4b8a4c'].forEach((c, i) => {
        g.fillStyle = c;
        g.globalAlpha = 0.75;
        g.fillRect(82 + i * 23, 52, 23, 36);
        g.globalAlpha = 1;
      });
      g.fillStyle = '#2f8a8c';
      for (const x of [82, 125, 168]) g.fillRect(x, 52, 6, 158);
      for (const y of [86, 146]) g.fillRect(82, y, 92, 6);
      g.restore();
      g.fillStyle = '#e9d9bd';
      g.fillRect(66, 210, 124, 10);
      shade(g, 66, 220, 124, 6, 0.25);
      g.fillStyle = '#b98a59';
      g.fillRect(0, 236, S, 8);
      shade(g, 0, 244, S, 4, 0.25);
      dark(m, S);
      m.fillStyle = NIGHT.room;
      m.fillRect(88, 92, 80, 116);
    },
    /** The latest fashion: dark panels, slats of warm wood, a glass rail before a wide window. */
    [TILE.WOOD](g, m, rng) {
      g.fillStyle = '#4a4d52';
      g.fillRect(0, 0, S, S);
      g.strokeStyle = 'rgba(0,0,0,0.35)';
      g.lineWidth = 2;
      g.strokeRect(1, 1, S - 2, S - 2);
      for (let y = 6; y < S - 8; y += 14) {
        const v = 0.86 + rng.next() * 0.24;
        g.fillStyle = `rgb(${Math.floor(176 * v)},${Math.floor(118 * v)},${Math.floor(70 * v)})`;
        g.fillRect(6, y, 60, 10);
      }
      g.fillStyle = '#23262a';
      g.fillRect(74, 24, 176, 218);
      glassGradient(g, 80, 30, 164, 206, '#9cc6da', '#203a4c');
      g.fillStyle = '#1d2024';
      g.fillRect(158, 30, 6, 206);
      g.fillStyle = 'rgba(190,225,235,0.42)';
      g.fillRect(70, 164, 184, 72);
      g.fillStyle = '#d9dee2';
      g.fillRect(70, 160, 184, 5);
      g.fillStyle = '#e4e2dc';
      g.fillRect(0, 242, S, 14);
      dark(m, S);
      m.fillStyle = NIGHT.room;
      m.fillRect(82, 32, 160, 128);
    },
    /** Ekbatan: raw concrete, each flat with a deep balcony behind a solid parapet. */
    [TILE.SLAB](g, m, rng) {
      g.fillStyle = '#d6d2c8';
      g.fillRect(0, 0, S, S);
      noiseFill(g, 0, 0, S, S, rng, 0.1, 1500);
      g.fillStyle = '#3a3a3c';
      g.fillRect(14, 28, S - 28, 140);
      glassGradient(g, 30, 52, 116, 116, '#9dbcc6', '#2b3c44');
      g.fillStyle = '#bdb8ac';
      g.fillRect(160, 44, 74, 124);
      g.fillStyle = '#7b6a55';
      g.fillRect(176, 72, 40, 96);
      shade(g, 14, 28, S - 28, 26, 0.45);
      g.fillStyle = '#e6e2d8';
      g.fillRect(6, 164, S - 12, 62);
      g.fillStyle = 'rgba(120,112,98,0.35)';
      for (let x = 24; x < S; x += 26) g.fillRect(x, 168, 2, 54);
      shade(g, 6, 226, S - 12, 10, 0.35);
      dark(m, S);
      m.fillStyle = NIGHT.room;
      m.fillRect(32, 56, 112, 106);
    },
    /** A tall block of flats: a window, and a balcony with a steel rail. */
    [TILE.RES](g, m, rng) {
      g.fillStyle = '#ecebe6';
      g.fillRect(0, 0, S, S);
      noiseFill(g, 0, 0, S, S, rng, 0.04);
      g.fillStyle = '#c3b7a3';
      g.fillRect(0, 0, 22, S);
      glassGradient(g, 38, 66, 72, 112, '#b4d6e6', '#2f4b5e');
      g.strokeStyle = '#ffffff';
      g.lineWidth = 5;
      g.strokeRect(38, 66, 72, 112);
      g.fillStyle = '#8f969c';
      g.fillRect(126, 30, 122, 196);
      glassGradient(g, 134, 50, 106, 176, '#a4c8d8', '#26404f');
      g.fillStyle = '#e8edf0';
      g.fillRect(184, 50, 5, 176);
      shade(g, 126, 30, 122, 22, 0.4);
      railing(g, 122, 160, 130, 64, 11, '#eef1f3', 3);
      g.fillStyle = '#d6d2c8';
      g.fillRect(118, 226, 138, 14);
      shade(g, 118, 240, 138, 8, 0.25);
      dark(m, S);
      m.fillStyle = NIGHT.room;
      m.fillRect(41, 69, 66, 106);
      m.fillRect(136, 54, 102, 104);
    },
    /** Street level of a block of flats: the gate of its car park and a front door. */
    [TILE.PILOT](g, m, rng) {
      courses(g, S, rng, [206, 200, 190], 42, 84, 0.08, '#a8a196');
      g.fillStyle = '#3c4046';
      g.fillRect(14, 52, 144, 204);
      g.fillStyle = '#5a6068';
      for (let x = 20; x < 156; x += 17) g.fillRect(x, 58, 13, 198);
      g.fillStyle = '#c9a24a';
      g.fillRect(82, 160, 8, 30);
      g.fillStyle = '#6a4a2c';
      g.fillRect(180, 74, 60, 182);
      glassGradient(g, 188, 82, 44, 104, '#d8c49a', '#5a452a');
      g.fillStyle = '#e8e4da';
      g.fillRect(172, 60, 76, 14);
      g.fillStyle = '#2f3338';
      g.fillRect(164, 120, 9, 30);
      dark(m, S);
      m.fillStyle = NIGHT.shop;
      m.fillRect(188, 82, 44, 104);
    },
    /** The bazaar: a pointed brick arch, behind it a shop full to the ceiling. */
    [TILE.BAZAAR](g, m, rng) {
      courses(g, S, rng, [206, 168, 122], 9, 36, 0.24, '#9c7b56');
      g.fillStyle = '#e2c79b';
      arch(g, 16, 10, 224, 246, 96, true);
      g.fill();
      g.save();
      arch(g, 28, 24, 200, 232, 88, true);
      g.clip();
      g.fillStyle = '#3a2718';
      g.fillRect(0, 0, S, S);
      const goods = ['#a8322a', '#1f5a78', '#c9a227', '#6b2a5e', '#2f6a45', '#d9d0bd', '#b85c22'];
      for (let y = 74; y < 200; y += 26) {
        for (let x = 30; x < 228; ) {
          const w = 9 + rng.next() * 17;
          const h = 13 + rng.next() * 9;
          g.fillStyle = goods[Math.floor(rng.next() * goods.length)];
          g.fillRect(x, y + 23 - h, w, h);
          x += w + 2;
        }
        g.fillStyle = '#7a5532';
        g.fillRect(28, y + 23, 200, 3);
      }
      g.fillStyle = '#6b4526';
      g.fillRect(28, 206, 200, 50);
      g.fillStyle = 'rgba(255,205,130,0.28)';
      g.fillRect(28, 24, 200, 110);
      g.restore();
      // Turquoise tiles in the corners of the arch.
      g.fillStyle = '#2b8f96';
      for (const [x, y] of [[8, 8], [30, 8], [8, 30], [226, 8], [204, 8], [226, 30]]) g.fillRect(x, y, 18, 18);
      dark(m, S);
      m.fillStyle = '#4a3a24'; // (dim: a lamp-lit room, but hardly any glass)
      m.fillRect(34, 76, 188, 122);
    },
    /** Glazed tiles: stars and crosses in turquoise, blue, white and yellow. */
    [TILE.KASHI](g, m) {
      g.fillStyle = '#1c6f8c';
      g.fillRect(0, 0, S, S);
      const N = 4;
      const c = S / N;
      const star = (x, y, r, k, color) => {
        g.fillStyle = color;
        g.beginPath();
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const q = i % 2 ? r * k : r;
          g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
        }
        g.closePath();
        g.fill();
      };
      for (let i = 0; i <= N; i++) {
        for (let j = 0; j <= N; j++) {
          star(i * c, j * c, c * 0.52, 0.62, '#f2f0e4');
          star(i * c, j * c, c * 0.44, 0.62, (i + j) % 2 ? '#2ba3a6' : '#155a86');
          star(i * c, j * c, c * 0.2, 0.55, '#e6b93c');
          star((i + 0.5) * c, (j + 0.5) * c, c * 0.24, 0.6, '#48bdb4');
          star((i + 0.5) * c, (j + 0.5) * c, c * 0.1, 0.6, '#ffffff');
        }
      }
      dark(m, S);
    },
    /** A colonnade of white stone with tall windows behind it. */
    [TILE.COLUMNS](g, m, rng) {
      g.fillStyle = '#e9e4d8';
      g.fillRect(0, 0, S, S);
      noiseFill(g, 0, 0, S, S, rng, 0.05);
      g.fillStyle = '#8c867a';
      g.fillRect(34, 14, 188, S - 14);
      glassGradient(g, 60, 26, 136, 214, '#a5c2ca', '#2b3f48');
      g.fillStyle = '#d8d2c4';
      g.fillRect(124, 26, 7, 214);
      for (const y of [76, 128, 180]) g.fillRect(60, y, 136, 5);
      shade(g, 34, 14, 188, 26, 0.35);
      for (const x of [-34, 222]) {
        const gr = g.createLinearGradient(x, 0, x + 68, 0);
        gr.addColorStop(0, '#c6bfb0');
        gr.addColorStop(0.45, '#fffdf6');
        gr.addColorStop(1, '#b5ad9d');
        g.fillStyle = gr;
        g.fillRect(x, 0, 68, S);
      }
      dark(m, S);
      m.fillStyle = NIGHT.shop;
      m.fillRect(62, 28, 132, 210);
    },
    /** A wall of glass between slim posts (terminals, shopping centres). */
    [TILE.CURTAIN](g, m) {
      glassGradient(g, 0, 0, S, S, '#a7d3e8', '#2c5f7a');
      g.fillStyle = '#e9eef1';
      for (let i = 0; i <= 2; i++) g.fillRect(i * 128 - 4, 0, 8, S);
      g.fillStyle = 'rgba(233,238,241,0.75)';
      for (let y = 0; y < S; y += 64) g.fillRect(0, y - 2, S, 4);
      dark(m, S);
      m.fillStyle = NIGHT.cool;
      m.fillRect(4, 2, 120, S - 4);
      m.fillRect(132, 2, 120, S - 4);
    },
    /** The south of the city: bare brick, a small window, a cooler on its bracket, some washing. */
    [TILE.SOUTH](g, m, rng) {
      courses(g, S, rng, [222, 190, 146], 11, 32, 0.2, '#b59a74');
      shade(g, 0, 214, S, 42, 0.07);
      g.fillStyle = '#8f7a5c';
      g.fillRect(34, 66, 96, 6);
      glassGradient(g, 38, 72, 88, 96, '#a9c3c8', '#2f3f42');
      g.fillStyle = '#6d7f6a';
      for (const x of [38, 80, 122]) g.fillRect(x, 72, 5, 96);
      g.fillRect(38, 104, 89, 4);
      g.fillStyle = '#e4d6ba';
      g.fillRect(30, 168, 104, 9);
      // The cooler and its pipe.
      g.fillStyle = '#c9ccc6';
      g.fillRect(162, 86, 66, 62);
      g.fillStyle = '#8f948e';
      for (let y = 92; y < 144; y += 7) g.fillRect(168, y, 54, 3);
      g.fillStyle = '#6a6d68';
      g.fillRect(158, 148, 74, 5);
      shade(g, 162, 153, 66, 10, 0.25);
      g.fillStyle = '#4a4a46';
      g.fillRect(242, 0, 5, S);
      // Washing under the window.
      ['#c9504a', '#f1efe8', '#3f6d9c', '#e0b84a'].forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(40 + i * 23, 184, 17, 24 + (i % 2) * 8);
      });
      g.fillStyle = '#3a3a36';
      g.fillRect(34, 182, 100, 2);
      dark(m, S);
      m.fillStyle = NIGHT.room;
      m.fillRect(44, 109, 78, 57);
    },
    /** Old villages in the hills: plaster, wooden windows, a beam. */
    [TILE.PLASTER](g, m, rng) {
      g.fillStyle = '#eee4d0';
      g.fillRect(0, 0, S, S);
      noiseFill(g, 0, 0, S, S, rng, 0.1, 1600);
      g.fillStyle = '#7b5433';
      g.fillRect(0, 10, S, 14);
      for (let x = 14; x < S; x += 40) {
        g.fillStyle = '#5f3f25';
        g.beginPath();
        g.arc(x, 34, 7, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#8a5a32';
      g.fillRect(56, 62, 144, 130);
      glassGradient(g, 68, 74, 120, 106, '#bcd2d2', '#3c4a44');
      g.fillStyle = '#8a5a32';
      for (const x of [96, 126, 156]) g.fillRect(x, 74, 5, 106);
      g.fillRect(68, 118, 120, 5);
      // Flower pots on the sill.
      g.fillStyle = '#a56a30';
      g.fillRect(50, 192, 156, 8);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = '#b8542c';
        g.fillRect(64 + i * 28, 178, 15, 14);
        g.fillStyle = i % 2 ? '#4d8a3a' : '#d8405a';
        g.beginPath();
        g.arc(71 + i * 28, 172, 9, 0, Math.PI * 2);
        g.fill();
      }
      dark(m, S);
      m.fillStyle = NIGHT.room;
      m.fillRect(70, 76, 116, 84);
    },
    /** Two narrow old shops side by side, one shut. */
    [TILE.SHOP2](g, m, rng) {
      courses(g, S, rng, [208, 178, 138], 11, 32, 0.18, '#a88a64');
      g.fillStyle = '#6f5a3e';
      g.fillRect(0, 0, S, 44);
      for (const x of [10, 134]) {
        g.fillStyle = x === 10 ? '#2c6a5c' : '#75808a';
        g.fillRect(x, 54, 112, 202);
      }
      g.fillStyle = '#2b2018';
      g.fillRect(18, 62, 96, 194);
      const goods = ['#c23a2c', '#e0b03a', '#3f7d4a', '#2f6a94', '#e8e2d2', '#8c4a22'];
      for (let y = 74; y < 210; y += 27) {
        for (let x = 20; x < 108; x += 13) {
          g.fillStyle = goods[Math.floor(rng.next() * goods.length)];
          g.fillRect(x, y + rng.next() * 5, 10, 20);
        }
        g.fillStyle = '#7a5a38';
        g.fillRect(18, y + 24, 96, 3);
      }
      g.fillStyle = '#5d676f';
      for (let y = 60; y < S; y += 10) g.fillRect(138, y, 104, 3);
      dark(m, S);
      m.fillStyle = NIGHT.shop;
      m.fillRect(18, 64, 96, 146);
    },
    /** Offices of the seventies: upright ribs of concrete, slim windows between them. */
    [TILE.RIB](g, m, rng) {
      g.fillStyle = '#dcd7cb';
      g.fillRect(0, 0, S, S);
      noiseFill(g, 0, 0, S, S, rng, 0.07);
      for (let i = 0; i < 4; i++) {
        const x = i * 64;
        glassGradient(g, x + 22, 30, 34, 184, '#a8c4cc', '#283a42');
        shade(g, x + 22, 30, 9, 184, 0.4);
        g.fillStyle = '#f2ede1';
        g.fillRect(x, 0, 15, S);
        shade(g, x + 15, 0, 6, S, 0.25);
      }
      g.fillStyle = '#c9c2b2';
      g.fillRect(0, 222, S, 12);
      dark(m, S);
      m.fillStyle = NIGHT.cool;
      for (let i = 0; i < 4; i++) m.fillRect(i * 64 + 32, 32, 23, 180);
    },
  };
}

/** Their panes, in pixels of the tile. */
export const TEHRAN_PANES = (TILE) => ({
  [TILE.STONE]: [[58, 46, 140, 126]],
  [TILE.ROMAN]: [[72, 76, 112, 106]],
  [TILE.CEMENT]: [[24, 74, 208, 94]],
  [TILE.OLDBRICK]: [[88, 60, 80, 148]],
  [TILE.WOOD]: [[82, 32, 160, 200]],
  [TILE.SLAB]: [[32, 56, 112, 106]],
  [TILE.RES]: [[41, 69, 66, 106], [136, 54, 102, 104]],
  [TILE.PILOT]: [[188, 82, 44, 104]],
  [TILE.COLUMNS]: [[62, 28, 132, 210]],
  [TILE.CURTAIN]: [[4, 2, 120, 252], [132, 2, 120, 252]],
  [TILE.SOUTH]: [[44, 76, 78, 90]],
  [TILE.PLASTER]: [[70, 76, 116, 96]],
  [TILE.RIB]: [[22, 30, 34, 184], [86, 30, 34, 184], [150, 30, 34, 184], [214, 30, 34, 184]],
});
