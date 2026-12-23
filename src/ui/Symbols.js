// The one set of symbols for everything on the maps, in the menus and over the mission markers.
// A symbol is a white picture on a coloured plate. The plate's outline tells the kind (missions are
// round, shops square, services six-sided) and the picture tells what it is, so colour is never the
// only difference. Each picture is a list of [mode, path, width] on a 24 x 24 grid:
//   f  filled white          s  stroked white
//   x  cut out of the white  l  a line cut out of the white

const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0z`;
const star = (x, y, r) => {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const k = i % 2 ? r * 0.44 : r;
    d += `${i ? 'L' : 'M'}${(x + Math.cos(a) * k).toFixed(2)} ${(y + Math.sin(a) * k).toFixed(2)}`;
  }
  return d + 'z';
};
const wheels = (a, b, y) => [
  ['x', circle(a, y, 3.1) + circle(b, y, 3.1)],
  ['f', circle(a, y, 2.1) + circle(b, y, 2.1)],
];
const petals = [0, 1, 2, 3, 4].map((i) => circle(+(12 + Math.sin(i * 1.2566) * 4.1).toFixed(2), +(9 - Math.cos(i * 1.2566) * 4.1).toFixed(2), 3)).join('');
let checks = '';
for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) if ((x + y) % 2) checks += `M${6.6 + x * 3.6} ${3.6 + y * 3.4}h3.6v3.4h-3.6z`;

/** kind: 'mission' | 'shop' | 'service' | 'unit' */
export const SYMBOLS = {
  // ---- Places
  garage: { kind: 'service', color: '#2f73cf', art: [['f', 'M21.3 6.6a5.4 5.4 0 01-7.3 6.2l-6.6 6.6a2.3 2.3 0 01-3.2-3.2l6.6-6.6A5.4 5.4 0 0117 2.3l-3.2 3.2.7 3.2 3.2.7z']] },
  gas: { kind: 'service', color: '#cf6a00', art: [['f', 'M4.5 3.5h9V19h1V21.5H3.500V19h1z'], ['x', 'M6.500 6h5v4h-5z'], ['s', 'M13.500 12h1.300a1.700 1.700 0 011.700 1.700V16.500a1.700 1.700 0 003.400 0V9L16.300 5.200', 2]] },
  police: { kind: 'service', color: '#23479e', art: [['f', 'M12 2l8.500 3.100v6.200c0 5.100-3.500 8.900-8.500 10.700-5-1.800-8.500-5.600-8.500-10.700V5.100z'], ['x', star(12, 11.7, 5.4)]] },
  hospital: { kind: 'service', color: '#d1283a', art: [['f', 'M8.800 3.500h6.400v5.300h5.300v6.400h-5.300v5.300H8.800v-5.300H3.500V8.800h5.300z']] },
  home: { kind: 'service', color: '#23873f', art: [['f', 'M12 2.500L1.800 11.800h2.900V21h14.600v-9.200h2.900z'], ['x', 'M9.800 21v-6.500h4.400V21z']] },
  clothes: { kind: 'shop', color: '#8a3fc0', art: [['f', 'M8.300 3.300L1.900 7l2.400 4.900 2.500-1.200V21h10.400V10.700l2.500 1.200L22.100 7l-6.400-3.700a3.700 3.700 0 01-7.400 0z']] },
  food: { kind: 'shop', color: '#b5411d', art: [['s', 'M2.800 21.200L21.200 2.800', 1.7], ['b', 'M5.900 18.100l2.900-2.900M10.500 13.500l2.900-2.900M15.100 8.900L18 6', 7]] },
  arms: { kind: 'shop', color: '#b01c5c', art: [['f', 'M2.500 6h19v5.200h-8v1.600a2.200 2.200 0 01-2.200 2.200H9.700L8.400 20.500H3.800l2-9.300H2.500z'], ['l', 'M10.300 11.200v2', 1.3]] },
  dealer: { kind: 'shop', color: '#0b7f92', art: [['f', 'M4.800 9.200l1.700-4.600A2 2 0 018.400 3.300h7.200a2 2 0 011.900 1.300l1.700 4.600 1.800 1.500V18.500h-2v2.200h-3.400v-2.200H8.400v2.200H5v-2.200H3v-7.800z'], ['x', `M7 9l1.400-3.600h7.200L17 9z${circle(7.2, 13.4, 1.6)}${circle(16.8, 13.4, 1.6)}`]] },
  // ---- Missions
  race: { kind: 'mission', color: '#b98500', art: [['f', 'M7 2.800h10v1.800h4v2.900a4.400 4.400 0 01-4.600 4.300 5.300 5.300 0 01-2.900 2.300v2.700h3.200v4.400H7.300v-4.400h3.200v-2.700a5.300 5.300 0 01-2.900-2.300A4.400 4.400 0 013 7.500V4.600h4z'], ['x', 'M4.900 6.400H7v3.300a2.300 2.300 0 01-2.100-2.300zM19.100 6.400H17v3.300a2.300 2.300 0 002.100-2.300z']] },
  delivery: { kind: 'mission', color: '#1f82c4', art: [['f', 'M12 2.300l9 4.600v10.200l-9 4.600-9-4.600V6.900z'], ['l', 'M3.300 7.200L12 11.600l8.700-4.400M12 11.600V21.500M7.500 4.700l8.800 4.500', 1.5]] },
  timed: { kind: 'mission', color: '#d96c00', art: [['f', `${circle(12, 13.6, 8.1)}M9.300 1.600h5.400v2.700H9.300zM18.300 4.200l2.500 2.500-1.900 1.900-2.500-2.500z`], ['l', 'M12 8.700v5l3.400 2.200', 2.1]] },
  heat: { kind: 'mission', color: '#d0263a', art: [['f', 'M6 16.500v-4.200a6 6 0 0112 0v4.200zM3.800 17.700h16.400v3.600H3.800z'], ['s', 'M12 1.800v2.400M3.600 5.400l1.800 1.700M20.400 5.400l-1.800 1.700', 2.1]] },
  taxi: { kind: 'mission', color: '#a87b00', art: [['f', 'M9.300 3.300h5.400v2.900H9.300zM1.800 17.300v-4.700l3-.9 2.500-4.600h9.200l2.700 4.600 3 1v4.600z'], ['x', 'M7.100 11.600l1.700-3h2.500v3zM12.700 11.600v-3h2.700l1.700 3z'], ...wheels(6.9, 17.1, 17.5)] },
  courier: { kind: 'mission', color: '#cc4a22', art: [['f', 'M2.500 8.800h19v2.900h-19zM4 12.700h16l-1.500 8.800h-13z'], ['s', 'M8.200 2c1.700 1.700-1.700 3 0 4.900M12.200 2c1.700 1.700-1.700 3 0 4.900M16.200 2c1.700 1.700-1.700 3 0 4.900', 1.7], ['l', 'M8.500 16.800h7', 2]] },
  vanet: { kind: 'mission', color: '#2462c8', art: [['f', 'M1.500 9.700H11V5h5.200l3.300 4.700 3 1.300v6.300h-21z'], ['x', 'M12.700 9.700V6.700h2.600l2 3z'], ['s', 'M2.400 9.700V6.300h6.900v3.400', 1.5], ...wheels(6.4, 17.3, 17.5)] },
  wedding: { kind: 'mission', color: '#cf3f88', art: [['f', petals], ['x', circle(12, 9, 2.2)], ['s', 'M12 15.500V22M12 20.500c-3.300 0-4.700-1.500-4.900-3.500M12 20.500c3.300 0 4.700-1.500 4.900-3.500', 1.9]] },
  thief: { kind: 'mission', color: '#6a48d7', art: [['f', 'M2.500 9h19l-1.400 12H3.900z'], ['s', 'M7.800 9V7.300a4.200 4.200 0 018.400 0V9', 2.1], ['l', 'M3 13.200h18', 1.5], ['x', 'M10 11.800h4v3.400h-4z']] },
  stolen: { kind: 'mission', color: '#1d8577', art: [['s', circle(7, 12, 3.8), 3], ['s', 'M10.800 12H21.500M16.300 12v4.300M20.300 12v3.600', 2.7]] },
  nightrace: { kind: 'mission', color: '#3c4358', art: [['s', 'M5 2.800v19', 2.2], ['f', 'M6 3h15.600v11H6z'], ['x', checks]] },
  tail: { kind: 'mission', color: '#4d3fa8', art: [['f', 'M1 12S5 4.800 12 4.800 23 12 23 12s-4 7.200-11 7.200S1 12 1 12z'], ['x', circle(12, 12, 4.5)], ['f', circle(12, 12, 2.3)]] },
  defend: { kind: 'mission', color: '#0b7a5e', art: [['f', 'M3.200 2.800h17.600l1.700 6.200h-21zM3.500 10.100h17V21.500h-17z'], ['x', 'M12 9.800l4.700 1.700v3.300c0 2.800-1.900 4.800-4.700 5.900-2.800-1.100-4.700-3.100-4.700-5.900v-3.300z'], ['l', 'M8 3v5.700M12 3v5.700M16 3v5.700', 1.2]] },
  azadi: { kind: 'mission', color: '#96702a', art: [['f', 'M1.500 21.500C6 18.600 8 12.800 8.200 2.500h7.600c.2 10.300 2.200 16.100 6.700 19h-5.800c-.4-5-2-8.200-4.700-8.200s-4.300 3.200-4.700 8.200z'], ['l', 'M7.800 5.700h8.400M7.600 8.500h8.800', 1.2]] },
  petition: { kind: 'mission', color: '#1c7f74', art: [['f', 'M4.500 2.200h11l4 4v15.600h-15z'], ['l', 'M7.500 8.200h7.500M7.500 11.600h9', 1.7], ['l', 'M7.300 17.600c1.500-3.200 2.700-3.200 2.300-.4-.2 1.700 1.400-1.500 2.300-1.500.8 0-.3 1.900 1 1.900h3.500', 1.5]] },
  arrest: { kind: 'mission', color: '#2456c4', art: [['s', circle(6.8, 15.2, 4.1), 2.7], ['s', circle(17.2, 15.2, 4.1), 2.7], ['s', 'M8.900 10.800l1.500-3.300M15.100 10.800l-1.500-3.300', 2.2], ['f', 'M9.300 4.200h5.400v3.900H9.300z']] },
  // ---- Things that move or come and go
  ride: { kind: 'unit', color: '#1f82c4', art: [['f', 'M1.800 16.300v-4.700l3-.9 2.500-4.600h9.200l2.700 4.600 3 1v4.600z'], ['x', 'M7.100 10.600l1.700-3h2.500v3zM12.700 10.600v-3h2.700l1.700 3z'], ...wheels(6.9, 17.1, 16.5)] },
  event: { kind: 'unit', color: '#d0263a', art: [['s', 'M12 5v8', 3.4], ['f', circle(12, 18, 2)]] },
};

const GREY = '#6d7280';
const INK = 'rgba(9, 10, 22, 0.92)';
const BADGE = {
  done: { color: '#1fa34a', art: [['s', 'M6 12.500l4.200 4.200L18.300 8', 3.4]] },
  locked: { color: '#20232f', art: [['f', 'M6 11h12v8.500H6z'], ['s', 'M8.500 11V8.500a3.500 3.500 0 017 0V11', 2.4]] },
};

/** Outline of a plate of "radius" 1 as an SVG path scaled by r round (c, c). */
function plate(kind, c, r) {
  const at = (x, y) => `${(c + x * r).toFixed(2)} ${(c + y * r).toFixed(2)}`;
  if (kind === 'mission') return circle(c, c, r);
  if (kind === 'shop') {
    const k = 0.9;
    const q = 0.26;
    const e = (r * q).toFixed(2);
    return `M${at(-k + q, -k)}L${at(k - q, -k)}A${e} ${e} 0 01${at(k, -k + q)}L${at(k, k - q)}A${e} ${e} 0 01${at(k - q, k)}L${at(-k + q, k)}A${e} ${e} 0 01${at(-k, k - q)}L${at(-k, -k + q)}A${e} ${e} 0 01${at(-k + q, -k)}z`;
  }
  if (kind === 'service') return `M${at(0, -1.12)}L${at(0.98, -0.56)}L${at(0.98, 0.56)}L${at(0, 1.12)}L${at(-0.98, 0.56)}L${at(-0.98, -0.56)}z`;
  return `M${at(0, -1.12)}L${at(1.12, 0)}L${at(0, 1.12)}L${at(-1.12, 0)}z`;
}

/**
 * Everything to draw for a symbol on a 48 x 48 field: [{ d, fill?, stroke?, w?, butt?, scale }].
 * Both the canvas and the SVG version are made from this list.
 */
export function layers(id, state = 'ready') {
  const S = SYMBOLS[id];
  const color = state === 'locked' ? GREY : S.color;
  const out = [];
  out.push({ d: plate(S.kind, 24, 19), fill: color, stroke: INK, w: 6.5 });
  out.push({ d: plate(S.kind, 24, 19), fill: color, stroke: '#ffffff', w: 2.4 });
  const k = { unit: 1, mission: 1.18, shop: 1.2, service: 1.18 }[S.kind];
  const put = (art, paper, cx, cy, s) => {
    for (const [mode, d, w] of art) {
      const white = mode === 'f' || mode === 's' || mode === 'b';
      const ink = white ? '#ffffff' : paper;
      out.push({ d, [mode === 'f' || mode === 'x' ? 'fill' : 'stroke']: ink, w, butt: mode === 'b', x: cx - 12 * s, y: cy - 12 * s, s });
    }
  };
  put(S.art, color, 24, 24, k);
  const B = BADGE[state];
  if (B) {
    out.push({ d: circle(37.5, 37.5, 8.6), fill: B.color, stroke: '#ffffff', w: 2 });
    put(B.art, B.color, 37.5, 37.5, 0.58);
  }
  return out;
}

/** The symbol as an inline SVG string for the menus. */
export function symbolSVG(id, state = 'ready') {
  const body = layers(id, state)
    .map((l) => {
      const at = l.s ? ` transform="translate(${l.x.toFixed(2)} ${l.y.toFixed(2)}) scale(${l.s})"` : '';
      const line = l.stroke ? ` stroke="${l.stroke}" stroke-width="${l.w}" stroke-linejoin="round" stroke-linecap="${l.butt ? 'butt' : 'round'}"` : '';
      return `<path d="${l.d}" fill="${l.fill || 'none'}"${line}${at}/>`;
    })
    .join('');
  return `<svg class="sym" viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
}

const cache = new Map();

/** A canvas with the symbol, `px` pixels across. Kept, so drawing one on the map is a single copy. */
export function symbolCanvas(id, state, px) {
  const key = `${id}|${state}|${px}`;
  let cv = cache.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = cv.height = px;
  const c = cv.getContext('2d');
  c.scale(px / 48, px / 48);
  c.lineJoin = 'round';
  for (const l of layers(id, state)) {
    c.save();
    if (l.s) {
      c.translate(l.x, l.y);
      c.scale(l.s, l.s);
    }
    const p = new Path2D(l.d);
    if (l.fill) {
      c.fillStyle = l.fill;
      c.fill(p);
    }
    if (l.stroke) {
      c.lineCap = l.butt ? 'butt' : 'round';
      c.strokeStyle = l.stroke;
      c.lineWidth = l.w;
      c.stroke(p);
    }
    c.restore();
  }
  cache.set(key, cv);
  return cv;
}

/**
 * Draw a symbol with its middle at p; `size` is half its width in pixels. An active mission blinks:
 * a ring runs outwards and the symbol swells (time in seconds).
 */
export function drawSymbol(ctx, p, id, state, size, time = 0) {
  let r = size;
  if (state === 'active') {
    const k = (time * 1.3) % 1;
    ctx.save();
    ctx.globalAlpha = 1 - k * k;
    ctx.beginPath();
    ctx.arc(p.x, p.y, size * (0.85 + k * 0.95), 0, Math.PI * 2);
    // The mission's colour between two dark lines shows on light streets and on dark ones.
    ctx.strokeStyle = INK;
    ctx.lineWidth = size * 0.42;
    ctx.stroke();
    ctx.strokeStyle = SYMBOLS[id].color;
    ctx.lineWidth = size * 0.24;
    ctx.stroke();
    ctx.restore();
    r *= 1 + Math.sin(time * 8) * 0.1;
  }
  const cv = symbolCanvas(id, state, Math.max(8, Math.round(size * 2)));
  ctx.drawImage(cv, p.x - r, p.y - r, r * 2, r * 2);
}

/**
 * Push points apart until no two are closer than `gap`. Takes [{ x, y }] and returns new positions
 * in the same order; a point with no neighbours stays exactly where it is.
 */
export function spread(points, gap, rounds = 24) {
  const out = points.map((p) => ({ x: p.x, y: p.y }));
  for (let k = 0; k < rounds; k++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i];
        const b = out[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= gap - 0.01) continue;
        if (d < 0.01) {
          // The same spot: any direction will do, as long as it is always the same one.
          dx = Math.cos(i * 2.4 + j);
          dy = Math.sin(i * 2.4 + j);
          d = 1;
          a.x -= dx * 0.01;
          a.y -= dy * 0.01;
        }
        const push = (gap - Math.hypot(b.x - a.x, b.y - a.y)) / 2 + 0.01;
        a.x -= (dx / d) * push;
        a.y -= (dy / d) * push;
        b.x += (dx / d) * push;
        b.y += (dy / d) * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out;
}
