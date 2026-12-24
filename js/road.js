// Road geometry in tile units. +x runs down-right on screen, +y runs down-left.
const CORNERS = [[-20, 2], [8, 2], [8, 11], [36, 11]];
const BEND = 1.5;

function buildPath() {
  const pts = [];
  const push = (x, y) => pts.push([x, y]);
  push(...CORNERS[0]);
  for (let i = 1; i < CORNERS.length - 1; i++) {
    const [px, py] = CORNERS[i - 1], [cx, cy] = CORNERS[i], [nx, ny] = CORNERS[i + 1];
    const a = Math.hypot(cx - px, cy - py), b = Math.hypot(nx - cx, ny - cy);
    const sx = cx - (cx - px) / a * BEND, sy = cy - (cy - py) / a * BEND;
    const ex = cx + (nx - cx) / b * BEND, ey = cy + (ny - cy) / b * BEND;
    for (let k = 0; k <= 12; k++) {
      const t = k / 12, u = 1 - t;
      push(u * u * sx + 2 * u * t * cx + t * t * ex, u * u * sy + 2 * u * t * cy + t * t * ey);
    }
  }
  push(...CORNERS.at(-1));
  let s = 0;
  return pts.map(([x, y], i) => {
    if (i) s += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
    return { x, y, s };
  });
}

export const PATH = buildPath();
export const LENGTH = PATH.at(-1).s;

export function at(s) {
  let i = 1;
  while (i < PATH.length - 1 && PATH[i].s < s) i++;
  const a = PATH[i - 1], b = PATH[i], t = (s - a.s) / (b.s - a.s);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x) };
}

export function nearest(x, y) {
  let best = { d: Infinity, s: 0 };
  for (let s = 0; s <= LENGTH; s += 0.05) {
    const p = at(s), d = Math.hypot(p.x - x, p.y - y);
    if (d < best.d) best = { d, s };
  }
  return best;
}

export const BENDS = CORNERS.slice(1, -1).map(([x, y]) => nearest(x, y).s);

// sneak 0 to 3: how well the camera is hidden. The 0s stand on the dangerous
// bends in plain sight: they prevent crashes and earn next to nothing.
export const SPOTS = [
  { id: 'verge', name: 'Open verge', x: -2.4, y: 0.7, sneak: 1 },
  { id: 'bus', name: 'Bus shelter', x: 0.6, y: 3.4, sneak: 2 },
  { id: 'tree', name: 'Gum tree', x: 3.6, y: 0.6, sneak: 3 },
  { id: 'bend1', name: 'Dangerous bend', x: 9, y: 1, sneak: 0 },
  { id: 'bins', name: 'Wheelie bins', x: 6.5, y: 4.7, sneak: 3 },
  { id: 'sign', name: 'Billboard', x: 9.5, y: 7.5, sneak: 2 },
  { id: 'bend2', name: 'Dangerous bend', x: 7, y: 12, sneak: 0 },
  { id: 'hedge', name: 'Hedge', x: 11.8, y: 12.4, sneak: 3 },
  { id: 'van', name: 'Parked van', x: 15, y: 9.6, sneak: 2 },
].map(p => ({ ...p, s: nearest(p.x, p.y).s }));
