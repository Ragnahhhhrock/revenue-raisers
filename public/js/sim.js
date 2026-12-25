import { BENDS, CROSSINGS, ROADS, SAMPLE, along } from './city.js';
import { giveaway, problem, survey } from './sight.js';

export const LIMIT = 60;
export const LOW_LIMIT = 50;
export const LIMIT_COST = 3500;
export const STEP = 1 / 60;
export const HOUR = 6; // seconds of play per hour of the day
export const DAY = 24 * HOUR;
export const DAWN = 6;
export const TARGETS = [10000, 18000, 28000]; // one, two and three stars
export const MAX_EACH = 3;

// size: how easily drivers spot it. Each extra one costs half as much again.
export const TYPES = {
  wagon: { name: 'Wagon', range: 5, size: 1, free: 2, cost: 2500 },
  bin: { name: 'Bin cam', range: 3.6, size: 0.45, free: 0, cost: 3500 },
  van: { name: 'Van', range: 7.5, size: 1.5, free: 0, cost: 4500 },
};

const TILES_PER_KMH = 1 / 24;
const BRAKE = 55; // km/h per second
const PICKUP = 17;
const SETUP = 1.5; // seconds before a moved camera works
const LOCK = 0.32; // seconds of clear view needed to read a plate
const LEARN = 0.05;
const FORGET = 0.02;
const NEARBY = 5; // tiles within which drivers count it as the same spot
const GREEN = 7, CLEAR = 1.9;
const BEND_SPEED = 46;
const SAFE_SPEED = 58; // entering a bend faster than this risks a crash
const CRASH_RISK = 0.008; // per km/h above it
const WRECK_TIME = 9;

const lanes = ROADS.flatMap((_, road) => [{ road, dir: 0 }, { road, dir: 1 }]);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export function newGame(seed = 1) {
  const g = {
    seed, phase: 'scout', t: 0, clock: 0, money: 0, limit: LIMIT,
    fines: 0, petty: 0, crashes: 0, wrecks: [], nextId: 1,
    lanes: lanes.map((l, i) => ({ ...l, wait: i * 0.2, cars: [] })),
    owned: Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [k, t.free])),
    cameras: [], heat: [], events: [],
  };
  // Run the traffic in so the roads are busy from the first second.
  for (let i = 0; i < 40 / STEP; i++) step(g);
  Object.assign(g, { events: [], crashes: 0, wrecks: [] });
  return g;
}

function random(g) {
  g.seed = (g.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(g.seed ^ (g.seed >>> 15), 1 | g.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const hourOf = g => (DAWN + g.t / HOUR) % 24;
// 0 in full daylight, 1 at night.
export const darkness = h => h > 12 ? clamp((h - 17.5) / 2) : clamp((6.4 - h) / 2);
export const traffic = h =>
  1 - 0.45 * darkness(h) + 0.3 * Math.exp(-((h - 8) ** 2)) + 0.3 * Math.exp(-((h - 17) ** 2));
export const isGreen = (g, stop) => {
  const t = (g.clock + CROSSINGS[stop.crossing].offset) % (2 * (GREEN + CLEAR));
  return stop.phase ? t >= GREEN + CLEAR && t < 2 * GREEN + CLEAR : t < GREEN;
};
// Harsh on purpose: one km/h over already costs a driver dearly.
export const fineFor = over => Math.round((180 + over * 6) / 5) * 5;
export const stars = money => TARGETS.filter(t => money >= t).length;

const placed = (g, type) => g.cameras.filter(c => c.type === type).length;
export const spare = (g, type) => g.owned[type] - placed(g, type);
export const price = (g, type) =>
  Math.round(TYPES[type].cost * 1.5 ** (g.owned[type] - TYPES[type].free) / 500) * 500;
export const canUse = (g, type) =>
  spare(g, type) > 0 || (g.owned[type] < MAX_EACH && g.money >= price(g, type));

// Puts a vehicle down, buying it first if none is spare. Returns the camera.
export function deploy(g, type, x, y) {
  if (g.phase === 'over' || problem(x, y) || !canUse(g, type)) return null;
  if (g.cameras.some(c => Math.hypot(c.x - x, c.y - y) < 1)) return null;
  if (spare(g, type) <= 0) { g.money -= price(g, type); g.owned[type]++; }
  const cam = { id: g.nextId++, type };
  g.cameras.push(cam);
  return settle(g, cam, x, y);
}

export function move(g, id, x, y) {
  const cam = g.cameras.find(c => c.id === id);
  if (g.phase === 'over' || !cam || problem(x, y)) return null;
  if (g.cameras.some(c => c !== cam && Math.hypot(c.x - x, c.y - y) < 1)) return null;
  cam.id = g.nextId++; // drivers have not met it here yet
  return settle(g, cam, x, y);
}

function settle(g, cam, x, y) {
  return Object.assign(cam, { x, y, setup: g.phase === 'scout' ? 0 : SETUP, view: survey(x, y, TYPES[cam.type]) });
}

export function recall(g, id) { g.cameras = g.cameras.filter(c => c.id !== id); }

export function startDay(g) {
  if (g.phase === 'scout') g.phase = 'day';
}

// Nobody drives any faster. There are just more people to fine.
export function dropLimit(g) {
  if (g.phase !== 'day' || g.limit === LOW_LIMIT || g.money < LIMIT_COST) return false;
  g.money -= LIMIT_COST;
  g.limit = LOW_LIMIT;
  return true;
}

const patch = (g, x, y) => g.heat.find(h => Math.hypot(h.x - x, h.y - y) < NEARBY);
export const heatAt = (g, x, y) => patch(g, x, y)?.v || 0;

// Typical speed of moving traffic near a point, for the scouting read-out.
export function speedNear(g, x, y) {
  let sum = 0, n = 0;
  for (const l of g.lanes) for (const c of l.cars)
    if (Math.hypot(c.x - x, c.y - y) < 5) { sum += c.v; n++; }
  return n ? sum / n : 0;
}

export function step(g, dt = STEP) {
  if (g.phase === 'over') return;
  g.clock += dt;
  if (g.phase === 'day') {
    g.t += dt;
    for (const c of g.cameras) c.setup = Math.max(0, c.setup - dt);
    for (const h of g.heat)
      h.v = Math.max(0, h.v - FORGET * dt * (g.cameras.some(c => Math.hypot(c.x - h.x, c.y - h.y) < NEARBY) ? 0.3 : 1));
    g.heat = g.heat.filter(h => h.v > 0);
  }
  for (const w of g.wrecks) w.left -= dt;
  g.wrecks = g.wrecks.filter(w => w.left > 0);
  const hour = hourOf(g);
  for (const lane of g.lanes) driveLane(g, lane, dt, hour);
  if (g.t >= DAY) g.phase = 'over';
}

function driveLane(g, lane, dt, hour) {
  const road = ROADS[lane.road], dark = darkness(hour), live = g.phase === 'day';
  const forward = s => lane.dir ? road.length - s : s;
  lane.wait -= dt;
  const last = lane.cars.at(-1);
  if (lane.wait <= 0 && (!last || last.p > 2)) {
    const want = random(g) < 0.07 ? 54 + random(g) * 6 : 72 + random(g) ** 1.6 * 46 + dark * 10;
    lane.cars.push({
      id: g.nextId++, p: 0, v: Math.min(want, last ? last.v + 10 : want), want,
      look: Math.floor(random(g) * 1000), nerve: -Math.log(1 - random(g)), met: {}, braking: false,
      ...along(road, forward(0)),
    });
    lane.wait = (1.5 + random(g) * 2.2) / traffic(hour);
  }

  let ahead = null;
  for (const c of lane.cars) {
    let target = c.want;
    const stopBy = (room, v = 0) => {
      target = Math.min(target, Math.sqrt(v * v + 2 * BRAKE * 0.75 * Math.max(0, room) / TILES_PER_KMH));
    };
    if (lane.road === 1) for (const b of BENDS) {
      const gap = forward(b.s) - c.p;
      if (gap > -1 && gap < 3) target = Math.min(target, BEND_SPEED + Math.max(0, gap - 1) * 24);
    }
    for (const stop of road.stops) {
      const room = forward(stop.s) - 1.75 - c.p;
      if (room < -0.05 || room > 7 || isGreen(g, stop)) continue;
      // Too close to stop in time: carry on through.
      if (room < c.v * c.v / (2 * BRAKE) * TILES_PER_KMH * 0.95 && c.v > 12) continue;
      stopBy(room);
    }
    if (ahead) stopBy(ahead.p - c.p - 1.15, ahead.v);
    ahead = c;

    let locked = null;
    if (live) for (const cam of g.cameras) {
      if (cam.setup > 0) continue;
      const view = cam.view.views.find(v => v.road === lane.road);
      if (!view) continue;
      const type = TYPES[cam.type], i = Math.round(forward(c.p) / SAMPLE);
      const start = lane.dir ? road.length - view.to * SAMPLE : view.from * SAMPLE;
      const end = lane.dir ? road.length - view.from * SAMPLE : view.to * SAMPLE;
      if (c.p < start - 9 || c.p > end + 1) continue;
      const m = c.met[cam.id] ||= { seen: 0, lock: 0, wary: false, warned: false, done: false };
      if (!m.warned && c.p > start - 4) {
        m.warned = true;
        if (random(g) < heatAt(g, cam.x, cam.y) * 0.95) m.wary = true;
      }
      if (!m.wary && c.p < end && view.shows[i] !== undefined) {
        m.seen += giveaway(type, view.shows[i], dark) * c.v * TILES_PER_KMH * dt;
        if (m.seen > c.nerve) m.wary = true;
      }
      if (m.wary && c.p > start - 5) target = Math.min(target, g.limit - 4);
      if (view.sees[i] && !m.done && Math.round(c.v) > g.limit) {
        m.lock += dt;
        if (m.lock >= LOCK) { m.done = true; locked = cam; }
      }
    }

    c.braking = target < c.v - 2;
    const rate = target < c.v ? BRAKE : PICKUP;
    c.v += clamp(target - c.v, -rate * dt, rate * dt);
    const before = c.p;
    c.p += c.v * TILES_PER_KMH * dt;
    Object.assign(c, along(road, clamp(forward(c.p), 0, road.length)));

    if (locked) {
      const over = Math.max(1, Math.round(c.v) - g.limit), amount = fineFor(over);
      g.money += amount;
      g.fines++;
      if (over < 10) g.petty++;
      const h = patch(g, locked.x, locked.y);
      if (h) h.v = Math.min(1, h.v + LEARN); else g.heat.push({ x: locked.x, y: locked.y, v: LEARN });
      g.events.push({ type: 'fine', x: c.x, y: c.y, camera: locked.id, cx: locked.x, cy: locked.y, amount, over, look: c.look });
    }
    if (lane.road === 1) BENDS.forEach((b, bend) => {
      const mark = forward(b.s) - 2.4;
      if (before >= mark || c.p < mark || c.v <= SAFE_SPEED) return;
      if (random(g) >= (c.v - SAFE_SPEED) * CRASH_RISK) return;
      c.crashed = true;
      if (live) g.crashes++;
      g.wrecks.push({ bend, look: c.look, left: WRECK_TIME });
      if (live) g.events.push({ type: 'crash', bend, x: b.x, y: b.y });
    });
  }
  lane.cars = lane.cars.filter(c => c.p < road.length && !c.crashed);
}
