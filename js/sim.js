import { BENDS, LENGTH, SPOTS } from './road.js';

export const LIMIT = 60;
export const LOW_LIMIT = 50;
export const LIMIT_COST = 4000;
export const DAY = 90;
export const STEP = 1 / 60;
export const CAMERA_COST = [0, 2500, 5000];
export const TARGETS = [15000, 30000, 45000]; // one, two and three stars
const TILES_PER_KMH = 1 / 24;
const LOOK_AHEAD = { 0: 6, 1: 4, 2: 3.4, 3: 3.4 };
const SETUP = 1.5;
const BRAKE = 55; // km/h per second
const LEARN = 0.075;
const FORGET = 0.045;
const HIDDEN = { 0: 0.05, 1: 0.45, 2: 0.7, 3: 0.92 };
export const MULTIPLIER = { 0: 1, 1: 1, 2: 1.5, 3: 2 };
const BEND_SPEED = 48;
const SAFE_SPEED = 60; // approaching a bend faster than this risks a crash
const CRASH_RISK = 0.007; // per km/h above it
const WRECK_TIME = 9;

export function newGame(seed = 1) {
  const g = {
    seed, t: 0, over: false, money: 0, limit: LIMIT,
    fines: 0, petty: 0, crashes: 0, wrecks: [], nextId: 1, cars: [],
    spawn: [0, 0.6],
    cameras: [{ spot: null, setup: 0 }],
    spots: Object.fromEntries(SPOTS.map(s => [s.id, { heat: 0, speed: 0 }])),
    events: [],
  };
  // Run the traffic in so the road is busy from the first second.
  for (let i = 0; i < 45 / STEP; i++) traffic(g, STEP);
  Object.assign(g, { events: [], crashes: 0, wrecks: [] });
  return g;
}

function random(g) {
  g.seed = (g.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(g.seed ^ (g.seed >>> 15), 1 | g.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const noticeChance = (spot, heat) =>
  Math.min(0.97, 1 - HIDDEN[spot.sneak] * (1 - heat));

// Harsh on purpose: one km/h over already costs a driver dearly.
export const fineFor = (over, sneak) =>
  Math.round((180 + over * 6) * MULTIPLIER[sneak] / 5) * 5;

export function place(g, index, spotId) {
  const cam = g.cameras[index];
  if (g.over || !cam || g.cameras.some(c => c.spot === spotId)) return false;
  cam.spot = spotId;
  cam.setup = SETUP;
  return true;
}

export function buyCamera(g) {
  const cost = CAMERA_COST[g.cameras.length];
  if (g.over || cost === undefined || g.money < cost) return false;
  g.money -= cost;
  g.cameras.push({ spot: null, setup: 0 });
  return true;
}

// Nobody drives any faster. There are just more people to fine.
export function dropLimit(g) {
  if (g.over || g.limit === LOW_LIMIT || g.money < LIMIT_COST) return false;
  g.money -= LIMIT_COST;
  g.limit = LOW_LIMIT;
  return true;
}

export const stars = money => TARGETS.filter(t => money >= t).length;

export function step(g, dt = STEP) {
  if (g.over) return;
  g.t += dt;
  for (const c of g.cameras) c.setup = Math.max(0, c.setup - dt);
  for (const s of SPOTS)
    if (!g.cameras.some(c => c.spot === s.id))
      g.spots[s.id].heat = Math.max(0, g.spots[s.id].heat - FORGET * dt);
  for (const w of g.wrecks) w.left -= dt;
  g.wrecks = g.wrecks.filter(w => w.left > 0);
  traffic(g, dt);
  if (g.t >= DAY) g.over = true;
}

function traffic(g, dt) {
  for (const dir of [0, 1]) {
    g.spawn[dir] -= dt;
    // cars[] is kept in arrival order, so the last car in a lane is the newest.
    const last = g.cars.findLast(c => c.dir === dir);
    if (g.spawn[dir] <= 0 && (!last || last.p > 2)) {
      const calm = random(g) < 0.07;
      const want = calm ? 54 + random(g) * 6 : 74 + random(g) ** 1.6 * 46;
      g.cars.push({
        id: g.nextId++, dir, p: 0, v: Math.min(want, last ? last.v + 10 : want), want,
        look: Math.floor(random(g) * 1000), seen: {}, braking: false,
      });
      g.spawn[dir] = 0.8 + random(g) * 1.3;
    }
  }

  const lead = [null, null];
  for (const c of g.cars) {
    // p is distance driven; s is position along the road.
    const s = c.dir ? LENGTH - c.p : c.p;
    let target = c.want;
    for (const b of BENDS) {
      const gap = (b - s) * (c.dir ? -1 : 1);
      if (gap > -1 && gap < 3) target = Math.min(target, BEND_SPEED + Math.max(0, gap - 1) * 22);
    }

    let wary = false;
    for (const cam of g.cameras) {
      const spot = cam.spot && SPOTS.find(x => x.id === cam.spot);
      if (!spot || cam.setup > 0) continue;
      const gap = (spot.s - s) * (c.dir ? -1 : 1);
      if (gap <= 0.4 || gap > LOOK_AHEAD[spot.sneak]) { if (gap > (spot.sneak ? -0.8 : -3) && gap <= 0.4 && c.seen[spot.id]) wary = true; continue; }
      if (c.seen[spot.id] === undefined) {
        c.seen[spot.id] = random(g) < noticeChance(spot, g.spots[spot.id].heat);
        if (c.seen[spot.id] && c.v > g.limit) g.events.push({ type: 'spotted', car: c.id });
      }
      if (c.seen[spot.id]) wary = true;
    }
    if (wary) target = Math.min(target, g.limit - 4);

    const ahead = lead[c.dir];
    if (ahead) {
      // Fastest speed that can still brake down to the car in front in time.
      const room = Math.max(0, ahead.p - c.p - 1.15) / TILES_PER_KMH;
      target = Math.min(target, Math.sqrt(ahead.v ** 2 + 2 * BRAKE * 0.75 * room));
    }
    lead[c.dir] = c;

    c.braking = target < c.v - 2;
    const rate = target < c.v ? BRAKE : 17;
    c.v += Math.max(-rate * dt, Math.min(rate * dt, target - c.v));
    const before = c.p;
    c.p += c.v * TILES_PER_KMH * dt;

    for (const b of BENDS) {
      const mark = (c.dir ? LENGTH - b : b) - 2.4;
      if (before >= mark || c.p < mark || c.v <= SAFE_SPEED) continue;
      if (random(g) < (c.v - SAFE_SPEED) * CRASH_RISK) {
        c.crashed = true;
        g.crashes++;
        g.wrecks.push({ bend: BENDS.indexOf(b), dir: c.dir, look: c.look, left: WRECK_TIME });
        g.events.push({ type: 'crash', bend: BENDS.indexOf(b) });
      }
    }

    for (const spot of SPOTS) {
      const mark = c.dir ? LENGTH - spot.s : spot.s;
      if (before >= mark || c.p < mark) continue;
      const info = g.spots[spot.id];
      info.speed = info.speed ? info.speed * 0.85 + c.v * 0.15 : c.v;
      if (Math.round(c.v) > g.limit && g.cameras.some(x => x.spot === spot.id && x.setup === 0)) {
        const over = Math.round(c.v) - g.limit;
        const amount = fineFor(over, spot.sneak);
        g.money += amount;
        g.fines++;
        if (over < 10) g.petty++;
        info.heat = Math.min(1, info.heat + LEARN);
        g.events.push({ type: 'fine', spot: spot.id, car: c.id, amount, over, speed: over + g.limit, look: c.look });
      }
    }
  }
  g.cars = g.cars.filter(c => c.p < LENGTH && !c.crashed);
}
