import { BENDS } from '../public/js/city.js';
import { problem, survey } from '../public/js/sight.js';
import { DAY, STEP, TYPES, canUse, deploy, dropLimit, heatAt, move, newGame, spare, startDay, step } from '../public/js/sim.js';

// A fixed sample of places to stand, surveyed once per vehicle.
let seed = 99;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const places = [];
while (places.length < 260) {
  const x = -3 + rnd() * 32, y = -3 + rnd() * 38;
  if (problem(x, y)) continue;
  const view = survey(x, y, TYPES.wagon);
  if (view.distance < 4.5) places.push({ x, y, wagon: view });
}
for (const p of places) for (const t of ['bin', 'van']) p[t] = survey(p.x, p.y, TYPES[t]);
export { places };

const styles = {
  open: v => v.vision * (1 - v.hidden),
  buried: v => (v.vision > 0.02 ? 1 - v.vision : 0) * v.hidden,
  smart: v => Math.min(1, v.vision * 1.3) * v.hidden,
};
const pick = (g, type, style) => {
  const free = places.filter(p => !g.cameras.some(c => Math.hypot(c.x - p.x, c.y - p.y) < 6));
  const score = p => styles[style](p[type]) * (1 - heatAt(g, p.x, p.y));
  return free.reduce((a, b) => score(b) > score(a) ? b : a);
};

const player = (style, { hot = 2, buy = false, cut = false } = {}) => g => {
  for (const type of Object.keys(TYPES)) {
    if (!(spare(g, type) > 0 || (buy && g.t < DAY * 0.5 && canUse(g, type)))) continue;
    const p = pick(g, type, style);
    deploy(g, type, p.x, p.y);
  }
  if (cut && g.t < DAY * 0.6) dropLimit(g);
  // One thing at a time, like a person.
  const cam = g.cameras.filter(c => heatAt(g, c.x, c.y) > hot).sort((a, b) => heatAt(g, b.x, b.y) - heatAt(g, a.x, a.y))[0];
  if (cam) { const p = pick(g, cam.type, style); move(g, cam.id, p.x, p.y); }
};

const bendSpots = BENDS.map((b, i) => places.filter(p => p.wagon.views.some(v => v.road === 1))
  .sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))
  .slice(0, 8).sort((p, q) => p.wagon.hidden - q.wagon.hidden)[0]);

export const players = {
  idle: () => {},
  'in the open, never moves': player('open'),
  'buried, never moves': player('buried'),
  'well hidden, never moves': player('smart'),
  'in the open, moves': player('open', { hot: 0.5 }),
  'well hidden, moves': player('smart', { hot: 0.5 }),
  'and buys more': player('smart', { hot: 0.5, buy: true }),
  'and cuts the limit': player('smart', { hot: 0.5, buy: true, cut: true }),
  'cares about safety': g => bendSpots.forEach((p, i) => { if (g.cameras.length === i) deploy(g, 'wagon', p.x, p.y); }),
};

export function playDay(play, seed) {
  const g = newGame(seed);
  play(g);
  startDay(g);
  // Players act every two seconds, about as fast as a person.
  for (let i = 1; g.phase !== 'over'; i++) {
    if (i % Math.round(2 / STEP) === 0) play(g);
    step(g);
    g.events = [];
  }
  return g;
}
