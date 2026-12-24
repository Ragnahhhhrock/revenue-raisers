import { BOUNDS, OBSTACLES, ROADS, SAMPLE, nearest } from './city.js';

export const DRIVER_SIGHT = 9; // tiles from which a driver can make out a camera
const HALF_ANGLE = 40 * Math.PI / 180;
const RAYS = 40;

// Where along a-b (0 to 1) the sight line first hits something, or 1.
function hit(ax, ay, bx, by, o) {
  const dx = bx - ax, dy = by - ay;
  if (o.hx) {
    let t0 = 0, t1 = 1;
    for (const [p, d, c, h] of [[ax, dx, o.x, o.hx], [ay, dy, o.y, o.hy]]) {
      if (Math.abs(d) < 1e-9) { if (Math.abs(p - c) > h) return 1; continue; }
      const a = (c - h - p) / d, b = (c + h - p) / d;
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    }
    return t0 <= t1 ? t0 : 1;
  }
  const fx = ax - o.x, fy = ay - o.y, a = dx * dx + dy * dy, b = fx * dx + fy * dy;
  const q = b * b - a * (fx * fx + fy * fy - o.r * o.r);
  if (q < 0) return 1;
  const t = (-b - Math.sqrt(q)) / a;
  return t > 0 && t < 1 ? t : 1;
}
const reach = (ax, ay, bx, by, obstacles) => {
  let t = 1;
  for (const o of obstacles) t = Math.min(t, hit(ax, ay, bx, by, o));
  return t;
};

// How likely one tile of driving in plain view of a camera is to give it away.
export const giveaway = (type, distance, dark) =>
  0.42 * type.size * Math.max(0, 1 - distance / DRIVER_SIGHT) * (1 - 0.45 * dark);

export function problem(x, y) {
  if (x < BOUNDS.x0 || x > BOUNDS.x1 || y < BOUNDS.y0 || y > BOUNDS.y1) return 'Outside the city';
  const d = nearest(x, y).d;
  if (d < 1.15) return 'Not on the road';
  if (OBSTACLES.some(o => o.hx ? Math.abs(x - o.x) < o.hx + 0.25 && Math.abs(y - o.y) < o.hy + 0.25 : Math.hypot(x - o.x, y - o.y) < o.r + 0.25))
    return 'Something is in the way';
  return '';
}

// Everything the game needs to know about a camera standing at x, y.
// sees: road points the camera can read. shows: road points it can be spotted from.
export function survey(x, y, type) {
  const road = nearest(x, y), aim = Math.atan2(road.y - y, road.x - x);
  const near = OBSTACLES.filter(o => Math.hypot(o.x - x, o.y - y) < DRIVER_SIGHT + 1);
  const fan = [];
  for (let i = 0; i <= RAYS; i++) {
    const a = aim - HALF_ANGLE + 2 * HALF_ANGLE * i / RAYS;
    const ex = x + Math.cos(a) * type.range, ey = y + Math.sin(a) * type.range;
    const t = reach(x, y, ex, ey, near);
    fan.push([x + (ex - x) * t, y + (ey - y) * t]);
  }

  const views = [];
  let seen = 0, spotted = 0;
  ROADS.forEach((r, index) => {
    const sees = {}, shows = {};
    r.samples.forEach((p, i) => {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d > DRIVER_SIGHT || reach(x, y, p.x, p.y, near) < 1) return;
      shows[i] = d;
      const off = Math.atan2(p.y - y, p.x - x) - aim;
      if (d <= type.range && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= HALF_ANGLE) sees[i] = 1;
    });
    const zone = Object.keys(sees).map(Number);
    if (!zone.length) return;
    views.push({ road: index, sees, shows, from: Math.min(...zone), to: Math.max(...zone) });
    // Chance that a driver notices in time, averaged over both directions.
    const middle = zone[zone.length >> 1];
    let before = 0, after = 0;
    for (const [i, d] of Object.entries(shows)) {
      if (i < middle) before += giveaway(type, d, 0) * SAMPLE; else after += giveaway(type, d, 0) * SAMPLE;
    }
    seen += zone.length * SAMPLE;
    spotted += zone.length * SAMPLE * (1 - (Math.exp(-before) + Math.exp(-after)) / 2);
  });
  return {
    aim, fan, views, distance: road.d,
    vision: Math.min(1, seen / 4),
    hidden: seen ? 1 - spotted / seen : 0,
  };
}
