import { BENDS, CROSSINGS, ROADS, SAMPLE, SCENERY, along } from './city.js';
import { giveaway } from './sight.js';
import { TYPES, darkness, heatAt, hourOf, isGreen } from './sim.js';

const C = {
  ground: '#f3c766', patch: '#ecbb52', verge: '#dba63f', road: '#434a5e', line: '#fff6de',
  wall: '#fff3e0', leaf: '#3f9a78', leaf2: '#58b08a', trunk: '#8a5a3c', dark: '#262c3d', red: '#e5352b',
  glass: '#79b8d4', yellow: '#ffd21f',
};
const ROOFS = ['#d9573c', '#c94b52', '#4f7fb5', '#e07b3a'];
const TOWERS = ['#e9d9c3', '#8fb3c9', '#e9a184'];
const CARS = ['#fffaf0', '#e5352b', '#2f8fce', '#35b39a', '#ff8a3c', '#8d6fd1', '#c9d2dc'];

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const shades = new Map();
function shade(hex, f) {
  const key = hex + f.toFixed(2);
  if (!shades.has(key)) {
    const n = parseInt(hex.slice(1), 16);
    shades.set(key, `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v * f)).join()})`);
  }
  return shades.get(key);
}

const LAMPS = ROADS.flatMap(road => {
  const list = [];
  for (let s = 2, side = 1; s < road.length; s += 3.6, side = -side) {
    const p = along(road, s);
    const x = p.x - Math.sin(p.angle) * side, y = p.y + Math.cos(p.angle) * side;
    if (CROSSINGS.some(c => Math.hypot(c.x - x, c.y - y) < 1.9)) continue;
    list.push({ kind: 'lamp', x, y, depth: x + y });
  }
  return list;
});
const STATIC = [...SCENERY, ...LAMPS].map(o => ({ ...o, depth: o.x + o.y })).sort((a, b) => a.depth - b.depth);

// Drawing tools for blocks and balls, bound to one canvas and projection.
function pen(ctx, u, X, Y) {
  const poly = (points, colour) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    points.forEach(([x, y, z], i) => i ? ctx.lineTo(X(x, y), Y(x, y, z)) : ctx.moveTo(X(x, y), Y(x, y, z)));
    ctx.closePath();
    ctx.fill();
  };
  // An upright block with any rotation. Only sides facing the viewer are drawn.
  const block = (x, y, len, wid, z, h, colour, angle = 0, top = colour) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    const p = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) =>
      [x + (a * len * c - b * wid * s) / 2, y + (a * len * s + b * wid * c) / 2]);
    for (let i = 0; i < 4; i++) {
      const a = p[i], b = p[(i + 1) % 4], nx = b[1] - a[1], ny = a[0] - b[0];
      if (nx + ny > 0) poly([[...a, z], [...b, z], [...b, z + h], [...a, z + h]], shade(colour, 0.76 - 0.1 * (nx - ny) / Math.hypot(nx, ny)));
    }
    poly(p.map(q => [...q, z + h]), top);
  };
  const disc = (x, y, z, r, colour) => {
    ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(X(x, y), Y(x, y, z), r * u, 0, 7); ctx.fill();
  };
  const ball = (x, y, z, r, colour, light) => { disc(x, y, z, r, colour); disc(x - r * 0.25, y, z + r * 0.15, r * 0.62, light); };
  return { ctx, u, X, Y, poly, block, disc, ball };
}

// Still objects are drawn once per zoom level around (0, 0) and then stamped.
const art = {
  shadow({ ctx, u, X, Y }, r) {
    ctx.fillStyle = 'rgba(90,50,10,.17)';
    ctx.beginPath(); ctx.ellipse(X(0, 0) + r * u * 0.5, Y(0, 0, 0) + r * u * 0.15, r * u * 1.3, r * u * 0.62, 0.25, 0, 7); ctx.fill();
  },
  tree(p, o) {
    const k = o.k;
    art.shadow(p, 0.45 * k);
    p.block(0, 0, 0.14, 0.14, 0, 0.8 * k, C.trunk);
    p.ball(0, 0, 1.1 * k, 0.5 * k, C.leaf, C.leaf2);
    p.ball(0.25, -0.2, 1.45 * k, 0.34 * k, C.leaf, C.leaf2);
  },
  bush(p) { art.shadow(p, 0.32); p.ball(0, 0, 0.24, 0.34, C.leaf, C.leaf2); },
  house(p, o) {
    const a = 0.95, b = 0.75, h = 0.85, r = 1.45, e = 0.12, roof = ROOFS[o.roof];
    art.shadow(p, 1.15);
    p.block(0, 0, a * 2, b * 2, 0, h, C.wall);
    p.poly([[a, -0.2, 0], [a, 0.2, 0], [a, 0.2, 0.6], [a, -0.2, 0.6]], C.dark);
    art.houseLit(p, o, C.glass);
    p.poly([[-a - e, -b - e, h], [a + e, -b - e, h], [a + e, 0, r], [-a - e, 0, r]], shade(roof, 0.8));
    p.poly([[a, -b, h], [a, b, h], [a, 0, r]], shade(C.wall, 0.68));
    p.poly([[-a - e, b + e, h], [a + e, b + e, h], [a + e, 0, r], [-a - e, 0, r]], roof);
  },
  houseLit(p, o, colour = '#ffd98a') {
    for (const x of [-0.5, 0.45]) p.poly([[x - 0.2, 0.75, 0.3], [x + 0.2, 0.75, 0.3], [x + 0.2, 0.75, 0.65], [x - 0.2, 0.75, 0.65]], colour);
  },
  tower(p, o) {
    art.shadow(p, 1.2);
    p.block(0, 0, 1.8, 1.8, 0, o.h * 0.62 + 0.2, TOWERS[o.tone]);
    p.block(0.2, -0.2, 0.6, 0.6, o.h * 0.62 + 0.2, 0.22, '#b9c2cc');
    art.towerLit(p, o, shade(C.glass, 0.85), 1);
  },
  towerLit(p, o, colour = '#ffd98a', all = 0) {
    for (let f = 0; f < o.h; f++) for (let i = 0; i < 3; i++) {
      const z = 0.22 + f * 0.62, c = -0.55 + i * 0.55;
      if (all || (f * 3 + i + o.tone) % 3) p.poly([[c - 0.17, 0.9, z], [c + 0.17, 0.9, z], [c + 0.17, 0.9, z + 0.34], [c - 0.17, 0.9, z + 0.34]], colour);
      if (all || (f + i * 2 + o.tone) % 3) p.poly([[0.9, c - 0.17, z], [0.9, c + 0.17, z], [0.9, c + 0.17, z + 0.34], [0.9, c - 0.17, z + 0.34]], all ? shade(C.glass, 0.7) : colour);
    }
  },
  hedgeX(p) { art.shadow(p, 0.6); p.block(0, 0, 1.7, 0.44, 0, 0.62, C.leaf, 0, C.leaf2); },
  hedgeY(p) { art.shadow(p, 0.6); p.block(0, 0, 0.44, 1.7, 0, 0.62, C.leaf, 0, C.leaf2); },
  signX(p) { art.board(p, 0); },
  signY(p) { art.board(p, Math.PI / 2); },
  board(p, a) {
    const c = Math.cos(a) * 0.55, s = Math.sin(a) * 0.55;
    art.shadow(p, 0.5);
    for (const d of [-1, 1]) p.block(c * d, s * d, 0.1, 0.1, 0, 0.5, C.trunk);
    p.block(0, 0, 1.6, 0.14, 0.4, 0.85, '#ff8a3c', a);
    const f = (t, z) => a ? [0.08, t, z] : [t, 0.08, z];
    p.poly([f(-0.68, 0.5), f(0.68, 0.5), f(0.68, 1.15), f(-0.68, 1.15)], C.line);
  },
  bus(p) {
    art.shadow(p, 0.7);
    p.block(0, -0.28, 1.5, 0.08, 0, 0.95, C.glass);
    p.block(0, -0.05, 0.9, 0.22, 0.15, 0.1, C.trunk);
    p.block(-0.72, 0, 0.08, 0.6, 0, 0.95, '#2f8fce');
    p.block(0, 0, 1.65, 0.75, 0.95, 0.12, '#2f8fce');
  },
  lamp(p) { p.block(0, 0, 0.07, 0.07, 0, 1.25, '#6b7285'); p.block(0, 0, 0.24, 0.24, 1.25, 0.08, '#6b7285', 0, C.line); },
  warning(p) {
    const { ctx, u, X, Y } = p, x = X(0, 0), y = Y(0, 0, 1.15), r = u * 0.55;
    p.block(0, 0, 0.09, 0.09, 0, 0.8, C.dark);
    ctx.fillStyle = C.yellow; ctx.strokeStyle = C.dark; ctx.lineWidth = u * 0.09;
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - r * 0.2, y + r * 0.45); ctx.lineTo(x - r * 0.2, y - r * 0.1); ctx.lineTo(x + r * 0.3, y - r * 0.1); ctx.stroke();
  },
};

function drawCar(p, x, y, a, colour, braking) {
  const c = Math.cos(a), s = Math.sin(a);
  p.block(x, y, 0.92, 0.46, 0.03, 0.12, C.dark, a);
  p.block(x, y, 0.94, 0.46, 0.13, 0.17, colour, a);
  p.block(x - c * 0.06, y - s * 0.06, 0.5, 0.4, 0.3, 0.16, '#5f7f9c', a, colour);
  if (braking) for (const d of [-0.15, 0.15]) p.disc(x - c * 0.47 - s * d, y - s * 0.47 + c * d, 0.24, 0.08, '#ff2a1f');
}

export function drawVehicle(p, type, x, y, aim) {
  const a = aim + Math.PI / 2, ax = Math.cos(aim), ay = Math.sin(aim);
  if (type === 'bin') {
    p.block(x, y, 0.42, 0.42, 0, 0.55, '#35b39a', aim);
    p.block(x, y, 0.5, 0.5, 0.55, 0.1, C.red, aim);
    p.disc(x + ax * 0.22, y + ay * 0.22, 0.4, 0.09, C.dark);
  } else if (type === 'van') {
    p.block(x, y, 1.45, 0.62, 0.04, 0.16, C.dark, a);
    p.block(x, y, 1.45, 0.62, 0.18, 0.72, '#fffaf0', a);
    p.block(x + ax * 0.12, y + ay * 0.12, 0.34, 0.3, 0.9, 0.26, C.dark, a);
    p.disc(x + ax * 0.3, y + ay * 0.3, 1.02, 0.09, C.red);
  } else {
    p.block(x, y, 1.1, 0.5, 0.03, 0.13, C.dark, a);
    p.block(x, y, 1.12, 0.5, 0.14, 0.2, '#5d6780', a);
    p.block(x, y, 0.8, 0.44, 0.34, 0.2, '#8fa3b5', a, '#5d6780');
    p.block(x + ax * 0.05, y + ay * 0.05, 0.22, 0.24, 0.54, 0.2, C.dark, a);
    p.disc(x + ax * 0.18, y + ay * 0.18, 0.64, 0.08, C.red);
  }
}

// A picture of a vehicle for its card.
export function vehicleIcon(canvas, type) {
  const scale = 2, w = canvas.width = 64 * scale, h = canvas.height = 40 * scale, u = { wagon: 27, bin: 38, van: 20 }[type] * scale;
  drawVehicle(pen(canvas.getContext('2d'), u, (x, y) => w / 2 + (x - y) * u, (x, y, z) => h * 0.72 + (x + y) * u / 2 - z * u), type, 0, 0, 0.0);
}

function glowImage(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([at, colour]) => r.addColorStop(at, colour));
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return c;
}

export function createView(canvas) {
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const warm = glowImage([[0, 'rgba(255,205,120,.75)'], [0.4, 'rgba(255,180,90,.28)'], [1, 'rgba(255,160,60,0)']]);
  const white = glowImage([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(215,232,255,.75)'], [1, 'rgba(150,190,255,0)']]);
  const sprites = new Map();
  let W = 0, H = 0, dpr = 1, mid = 0, u = 12, lastFlash = -9;
  let look = { a: 0, b: 26 }; // centre of the view: a = x - y, b = x + y
  let effects = [];

  const X = (x, y) => W / 2 + (x - y - look.a) * u;
  const Y = (x, y, z = 0) => mid + (x + y - look.b) * u / 2 - z * u;
  const toTile = (px, py) => {
    const a = (px - W / 2) / u + look.a, b = (py - mid) * 2 / u + look.b;
    return { x: (a + b) / 2, y: (b - a) / 2 };
  };
  const zoomRange = () => [Math.max(W / 56, H / 62), 46];
  const keep = () => {
    look.a = Math.max(-30, Math.min(28, look.a));
    look.b = Math.max(0, Math.min(62, look.b));
  };

  function resize(top, bottom) {
    dpr = Math.min(devicePixelRatio || 1, 2);
    const first = !W;
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    mid = top + (H - top - bottom) / 2;
    const [lo, hi] = zoomRange();
    u = first ? Math.max(lo, W / 38) : Math.max(lo, Math.min(hi, u));
  }
  function pan(dx, dy) { look.a -= dx / u; look.b -= dy * 2 / u; keep(); }
  function zoom(factor, px = W / 2, py = mid) {
    const [lo, hi] = zoomRange(), t = toTile(px, py);
    u = Math.max(lo, Math.min(hi, u * factor));
    // Hold the tile under the fingers still.
    look.a = t.x - t.y - (px - W / 2) / u;
    look.b = t.x + t.y - (py - mid) * 2 / u;
    keep();
  }

  function stamp(kind, o, px, py) {
    const q = 1.25 ** Math.ceil(Math.log(u * dpr) / Math.log(1.25));
    const k = kind === 'tree' ? (o.k < 0.95 ? 0.85 : o.k < 1.15 ? 1.05 : 1.25) : 0;
    const key = `${kind}|${k}|${o.roof ?? ''}|${o.tone ?? ''}${o.h ?? ''}|${q.toFixed(2)}`;
    let s = sprites.get(key);
    if (!s) {
      if (sprites.size > 400) sprites.clear();
      const tall = kind.startsWith('tower') ? 6 : 4;
      s = document.createElement('canvas'); s.width = Math.ceil(q * 5); s.height = Math.ceil(q * tall); s.tall = tall;
      art[kind](pen(s.getContext('2d'), q, (x, y) => (2.5 + x - y) * q, (x, y, z) => (tall - 1.3 + (x + y) / 2 - z) * q), { ...o, k }, undefined);
      sprites.set(key, s);
    }
    ctx.drawImage(s, px - 2.5 * u, py - (s.tall - 1.3) * u, 5 * u, s.tall * u);
  }

  function flat() { ctx.setTransform(dpr * u, dpr * u / 2, -dpr * u, dpr * u / 2, dpr * (W / 2 - look.a * u), dpr * (mid - look.b * u / 2)); }
  function upright() { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }

  function drawGround(g) {
    upright();
    ctx.fillStyle = C.ground; ctx.fillRect(0, 0, W, H);
    flat();
    ctx.fillStyle = C.patch;
    const corners = [toTile(0, 0), toTile(W, 0), toTile(0, H), toTile(W, H)], S = 6;
    const lo = k => Math.floor(Math.min(...corners.map(c => c[k])) / S) * S, hi = k => Math.max(...corners.map(c => c[k]));
    for (let i = lo('x'); i < hi('x'); i += S) for (let j = lo('y'); j < hi('y'); j += S)
      if ((i + j) / S % 2 === 0) ctx.fillRect(i, j, S, S);
    const roads = (w, colour, dash = []) => {
      ctx.lineWidth = w; ctx.strokeStyle = colour; ctx.setLineDash(dash); ctx.lineJoin = 'round';
      for (const r of ROADS) {
        ctx.beginPath(); r.path.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
      }
      ctx.setLineDash([]);
    };
    roads(2.3, C.verge); roads(1.74, C.line); roads(1.6, C.road); roads(0.07, C.line, [0.5, 0.45]);
    ctx.fillStyle = C.road;
    for (const c of CROSSINGS) ctx.fillRect(c.x - 1.1, c.y - 1.1, 2.2, 2.2);
    for (const r of ROADS) for (const stop of r.stops) for (const dir of [0, 1]) {
      const p = along(r, stop.s + (dir ? 1.2 : -1.2)), a = p.angle + dir * Math.PI;
      ctx.strokeStyle = isGreen(g, stop) ? '#3fd08f' : '#ff4a3d'; ctx.lineWidth = 0.2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.sin(a) * 0.78, p.y - Math.cos(a) * 0.78); ctx.stroke();
    }
  }

  function drawFan(view, strong, bad) {
    flat();
    ctx.fillStyle = bad ? 'rgba(229,53,43,.3)' : `rgba(255,235,90,${strong ? 0.5 : 0.24})`;
    ctx.beginPath(); ctx.moveTo(view.x, view.y);
    view.fan.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.closePath(); ctx.fill();
    if (strong) { ctx.strokeStyle = bad ? C.red : '#fff'; ctx.lineWidth = 1.5 / u; ctx.stroke(); }
  }
  // Yellow road: the camera can read plates. Red road: drivers can see the camera coming.
  function drawExposure(view, type) {
    flat();
    for (const v of view.views) {
      const samples = ROADS[v.road].samples;
      for (const [i, d] of Object.entries(v.shows)) {
        const p = samples[i], seen = v.sees[i];
        if (!seen && giveaway(type, d, 0) < 0.03) continue;
        ctx.fillStyle = seen ? 'rgba(255,226,60,.9)' : `rgba(255,70,55,${0.35 + giveaway(type, d, 0) * 1.6})`;
        const across = Math.abs(Math.cos(p.angle)) > 0.5;
        ctx.fillRect(p.x - (across ? SAMPLE / 2 : 0.7), p.y - (across ? 0.7 : SAMPLE / 2), across ? SAMPLE : 1.4, across ? 1.4 : SAMPLE);
      }
    }
  }

  function marker(g, cam, selected) {
    const x = X(cam.x, cam.y), y = Y(cam.x, cam.y, 1.25) - 14, heat = heatAt(g, cam.x, cam.y);
    ctx.fillStyle = C.dark; ctx.beginPath(); ctx.moveTo(x - 5, y + 11); ctx.lineTo(x + 5, y + 11); ctx.lineTo(x, y + 20); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, 15, 0, 7); ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = selected ? C.yellow : '#fff'; ctx.beginPath(); ctx.arc(x, y, 14, 0, 7); ctx.stroke();
    if (heat) { ctx.strokeStyle = C.red; ctx.beginPath(); ctx.arc(x, y, 14, -Math.PI / 2, -Math.PI / 2 + heat * Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = cam.setup > 0 ? '#8a90a0' : '#fff';
    ctx.fillRect(x - 7, y - 4, 14, 9); ctx.fillRect(x - 3, y - 6.5, 6, 3);
    ctx.fillStyle = C.dark; ctx.beginPath(); ctx.arc(x, y + 0.5, 3, 0, 7); ctx.fill();
  }

  // extra: { ghost, selected } where ghost is the vehicle being dragged.
  function draw(g, now, dt, { ghost, selected } = {}) {
    const hour = hourOf(g), dark = darkness(hour);
    drawGround(g);
    for (const cam of g.cameras) if (cam.id !== ghost?.id) drawFan({ ...cam.view, x: cam.x, y: cam.y }, cam.id === selected);
    const chosen = !ghost && g.cameras.find(c => c.id === selected);
    if (chosen) drawExposure(chosen.view, TYPES[chosen.type]);
    if (ghost) { drawFan({ ...ghost.view, x: ghost.x, y: ghost.y }, true, ghost.problem); if (!ghost.problem) drawExposure(ghost.view, TYPES[ghost.type]); }
    upright();

    const p = pen(ctx, u, X, Y);
    const shown = o => { const x = X(o.x, o.y), y = Y(o.x, o.y); return x > -3 * u && x < W + 3 * u && y > -2 * u && y < H + 5 * u; };
    const seen = STATIC.filter(shown), moving = [];
    for (const lane of g.lanes) for (const c of lane.cars) {
      const a = c.angle + lane.dir * Math.PI, x = c.x + Math.sin(a) * 0.38, y = c.y - Math.cos(a) * 0.38;
      const o = { car: c, x, y, a, depth: x + y };
      if (shown(o)) moving.push(o);
    }
    const lit = moving.slice();
    for (const w of g.wrecks) { const b = BENDS[w.bend], x = b.x + b.out[0], y = b.y + b.out[1]; moving.push({ wreck: w, x, y, a: w.look % 3, depth: x + y }); }
    for (const c of g.cameras) if (c.id !== ghost?.id) moving.push({ camera: c, x: c.x, y: c.y, depth: c.x + c.y });
    if (ghost) moving.push({ camera: ghost, x: ghost.x, y: ghost.y, depth: ghost.x + ghost.y });
    moving.sort((a, b) => a.depth - b.depth);

    let m = 0;
    const drawMoving = until => {
      for (; m < moving.length && moving[m].depth <= until; m++) {
        const o = moving[m];
        if (o.car) drawCar(p, o.x, o.y, o.a, CARS[o.car.look % CARS.length], o.car.braking);
        else if (o.camera) drawVehicle(p, o.camera.type, o.x, o.y, o.camera.view.aim);
        else {
          drawCar(p, o.x, o.y, o.a, CARS[o.wreck.look % CARS.length]);
          for (let i = 0; i < 3; i++) {
            const k = still ? i / 3 : (now * 0.5 + i / 3) % 1;
            ctx.globalAlpha = 0.6 * (1 - k);
            p.disc(o.x, o.y + Math.sin(k * 5 + i) * 0.2, 0.5 + k * 1.8, 0.16 + k * 0.4, '#5b6070');
          }
          ctx.globalAlpha = 1;
        }
      }
    };
    for (const o of seen) { drawMoving(o.depth); stamp(o.kind, o, X(o.x, o.y), Y(o.x, o.y)); }
    drawMoving(Infinity);

    // Evening: tint everything, then add the lights back on top.
    const dusk = Math.max(0, 1 - Math.abs(dark - 0.45) / 0.45);
    if (dark > 0) {
      const c = mix(mix([255, 255, 255], [78, 92, 168], dark), [255, 176, 130], dusk * 0.45);
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgb(${c.map(Math.round).join()})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      const glow = (img, x, y, z, r, alpha) => { ctx.globalAlpha = alpha; ctx.drawImage(img, X(x, y) - r * u, Y(x, y, z) - r * u * 0.7, r * u * 2, r * u * 1.4); };
      for (const o of seen) {
        if (o.kind === 'lamp') glow(warm, o.x, o.y, 0.1, 1.9, dark * 0.75);
        else if ((o.kind === 'house' && o.roof !== 1) || o.kind === 'tower') { ctx.globalAlpha = dark * 0.8; stamp(o.kind + 'Lit', o, X(o.x, o.y), Y(o.x, o.y)); }
      }
      for (const o of lit) {
        const c = Math.cos(o.a), s = Math.sin(o.a);
        glow(warm, o.x + c * 1.1, o.y + s * 1.1, 0.1, 0.9, dark * 0.9);
        ctx.globalAlpha = dark; p.disc(o.x - c * 0.47, o.y - s * 0.47, 0.24, 0.1, '#ff3a2a');
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }

    for (const e of effects) {
      e.age += dt;
      const life = 0.14 + 0.3 * dark, k = 1 - e.age / life;
      if (k <= 0 || still) continue;
      // By day a flash is a blink. At night it lights up the whole road.
      const power = (0.45 + 0.55 * dark) * (e.soft ? 0.45 : 1) * k, r = 1.1 + 3.4 * dark;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = power;
      ctx.drawImage(white, X(e.x, e.y) - r * u, Y(e.x, e.y) - r * u * 0.6, r * u * 2, r * u * 1.2);
      const fx = X(e.cx, e.cy), fy = Y(e.cx, e.cy, 0.7), f = Math.max(12, (0.8 + 1.4 * dark) * u);
      ctx.drawImage(white, fx - f, fy - f, f * 2, f * 2);
      if (dark > 0.3) { // starburst
        ctx.drawImage(white, fx - f * 2.6, fy - f * 0.12, f * 5.2, f * 0.24);
        ctx.drawImage(white, fx - f * 0.12, fy - f * 1.8, f * 0.24, f * 3.6);
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }

    for (const c of g.cameras) if (c.id !== ghost?.id) marker(g, c, c.id === selected);

    ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = C.dark;
    for (const e of effects) {
      ctx.globalAlpha = Math.max(0, Math.min(1, (1.3 - e.age) * 3));
      const x = X(e.x, e.y), y = Y(e.x, e.y) + 18 - (still ? 0 : e.age * 16);
      ctx.font = '800 19px Overpass, sans-serif'; ctx.fillStyle = '#fff';
      ctx.strokeText(`$${e.amount}`, x, y); ctx.fillText(`$${e.amount}`, x, y);
      ctx.font = '700 13px Overpass, sans-serif'; ctx.fillStyle = C.yellow;
      ctx.strokeText(`${e.over} over`, x, y + 15); ctx.fillText(`${e.over} over`, x, y + 15);
    }
    ctx.globalAlpha = 1;
    effects = effects.filter(e => e.age < 1.3);
  }

  return {
    resize, draw, pan, zoom, toTile,
    flash(e, now) {
      // At most two full flashes a second, to stay comfortable to look at.
      const soft = now - lastFlash < 0.5;
      if (!soft) lastFlash = now;
      effects.push({ ...e, age: 0, soft });
    },
    clear() { effects = []; },
    cameraAt: (g, px, py) => g.cameras.map(c => ({ c, d: Math.min(Math.hypot(X(c.x, c.y) - px, Y(c.x, c.y, 0.3) - py), Math.hypot(X(c.x, c.y) - px, Y(c.x, c.y, 1.25) - 14 - py)) }))
      .filter(o => o.d < 28).sort((a, b) => a.d - b.d)[0]?.c,
    focus: (x, y) => { look = { a: x - y, b: x + y }; keep(); },
    screen: (x, y) => ({ x: X(x, y), y: Y(x, y) }),
  };
}
