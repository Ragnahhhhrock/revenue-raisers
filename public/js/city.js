// The city, in tile units. +x runs down-right on screen, +y runs down-left.
const BEND = 1.6;
export const SAMPLE = 0.25; // spacing of the points used for lines of sight
export const BOUNDS = { x0: -4, x1: 30, y0: -4, y1: 36 }; // where cameras may stand

const rounded = corners => {
  const pts = [corners[0]];
  for (let i = 1; i < corners.length - 1; i++) {
    const [px, py] = corners[i - 1], [cx, cy] = corners[i], [nx, ny] = corners[i + 1];
    const a = Math.hypot(cx - px, cy - py), b = Math.hypot(nx - cx, ny - cy);
    const sx = cx - (cx - px) / a * BEND, sy = cy - (cy - py) / a * BEND;
    const ex = cx + (nx - cx) / b * BEND, ey = cy + (ny - cy) / b * BEND;
    for (let k = 0; k <= 12; k++) {
      const t = k / 12, u = 1 - t;
      pts.push([u * u * sx + 2 * u * t * cx + t * t * ex, u * u * sy + 2 * u * t * cy + t * t * ey]);
    }
  }
  pts.push(corners.at(-1));
  let s = 0;
  return pts.map(([x, y], i) => {
    if (i) s += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
    return { x, y, s };
  });
};

export function along(road, s) {
  const p = road.path;
  let lo = 1, hi = p.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (p[m].s < s) lo = m + 1; else hi = m; }
  const a = p[lo - 1], b = p[lo], t = (s - a.s) / (b.s - a.s);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x) };
}

export const ROADS = [
  { name: 'Northern Highway', corners: [[-24, 6], [52, 6]] },
  { name: 'Dogleg Road', corners: [[-24, 18], [12, 18], [12, 27], [52, 27]] },
  { name: 'Hospital Avenue', corners: [[4, -24], [4, 56]] },
  { name: 'School Parade', corners: [[22, -24], [22, 56]] },
].map(r => {
  const path = rounded(r.corners), road = { ...r, path, length: path.at(-1).s, stops: [] };
  road.samples = Array.from({ length: Math.floor(road.length / SAMPLE) + 1 }, (_, i) => along(road, i * SAMPLE));
  return road;
});

export function nearest(x, y, roads = ROADS) {
  let best = { d: Infinity };
  roads.forEach((road, r) => road.samples.forEach((p, i) => {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < best.d) best = { d, road: r, s: i * SAMPLE, x: p.x, y: p.y };
  }));
  return best;
}

export const CROSSINGS = [[0, 2, 4, 6], [0, 3, 22, 6], [1, 2, 4, 18], [1, 3, 22, 27]].map(([a, b, x, y], i) => {
  [a, b].forEach((r, phase) => ROADS[r].stops.push({ crossing: i, phase, s: nearest(x, y, [ROADS[r]]).s }));
  return { x, y, offset: i * 3.7 };
});

export const BENDS = [
  { road: 1, x: 12, y: 18, out: [1.5, -0.6] },
  { road: 1, x: 12, y: 27, out: [-1.5, 0.6] },
].map(b => ({ ...b, s: nearest(b.x, b.y, [ROADS[b.road]]).s }));

// Everything that stands beside the road. r is a round obstacle, hx and hy half
// the sides of a square one. Both block sight for cameras and drivers alike.
export const SCENERY = buildScenery();
export const OBSTACLES = SCENERY.filter(o => o.r || o.hx);

function buildScenery() {
  let seed = 4711;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const size = o => o.hx ? Math.hypot(o.hx, o.hy) : o.r || 0.3;
  const list = BENDS.map(b => ({ kind: 'warning', x: b.x + b.out[0] * 1.35, y: b.y + b.out[1] * 1.35 - 0.6 }));
  const cells = new Map();
  const cell = (x, y) => `${Math.floor(x / 3)},${Math.floor(y / 3)}`;
  const add = (o, gap = 0.15, road = 1.25) => {
    const dr = nearest(o.x, o.y).d;
    if (dr < road + (o.hx ? size(o) * 0.8 : o.r || 0)) return;
    if (BENDS.some(b => Math.hypot(b.x + b.out[0] - o.x, b.y + b.out[1] - o.y) < 1.4 + size(o))) return;
    const cx = Math.floor(o.x / 3), cy = Math.floor(o.y / 3);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++)
      for (const q of cells.get(`${cx + i},${cy + j}`) || [])
        if (Math.hypot(q.x - o.x, q.y - o.y) < size(q) + size(o) + gap) return;
    list.push(o);
    const k = cell(o.x, o.y);
    cells.set(k, [...(cells.get(k) || []), o]);
  };
  const inTown = () => [-20 + rnd() * 68, -20 + rnd() * 72];

  // Cover along the verges: this is what cameras hide behind.
  ROADS.forEach(road => {
    for (let s = 3; s < road.length - 3; s += 0.7) {
      const p = along(road, s), side = rnd() < 0.5 ? -1 : 1, d = (1.75 + rnd() * 1.1) * side;
      const x = p.x - Math.sin(p.angle) * d, y = p.y + Math.cos(p.angle) * d, pick = rnd();
      const flat = Math.abs(Math.cos(p.angle)) > 0.5;
      if (pick < 0.3) add({ kind: 'bush', x, y, r: 0.32 });
      else if (pick < 0.5) add({ kind: 'tree', x, y, r: 0.3, k: 0.85 + rnd() * 0.4 });
      else if (pick < 0.6) add({ kind: flat ? 'hedgeX' : 'hedgeY', x, y, hx: flat ? 0.85 : 0.22, hy: flat ? 0.22 : 0.85 });
      else if (pick < 0.65) add({ kind: flat ? 'signY' : 'signX', x, y, hx: flat ? 0.1 : 0.8, hy: flat ? 0.8 : 0.1 });
      else if (pick < 0.69 && flat) add({ kind: 'bus', x, y, hx: 0.8, hy: 0.35 });
    }
  });
  for (let i = 0; i < 1300; i++) {
    const [x, y] = inTown();
    if (nearest(x, y).d < 3.4) continue;
    const centre = Math.hypot(x - 13, y - 12) < 7;
    if (centre && rnd() < 0.6) add({ kind: 'tower', x, y, hx: 0.9, hy: 0.9, h: 2 + Math.floor(rnd() * 4), tone: Math.floor(rnd() * 3) }, 0.3);
    else add({ kind: 'house', x, y, hx: 0.95, hy: 0.75, roof: Math.floor(rnd() * 4) }, 0.35);
  }
  for (let i = 0; i < 1500; i++) {
    const [x, y] = inTown();
    if (i % 3) add({ kind: 'tree', x, y, r: 0.3, k: 0.8 + rnd() * 0.5 }, 0.5, 2.6);
    else add({ kind: 'bush', x, y, r: 0.32 }, 0.5, 2.2);
  }
  return list.sort((a, b) => a.x + a.y - b.x - b.y);
}
