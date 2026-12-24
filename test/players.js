import { SPOTS } from '../js/road.js';
import { STEP, buyCamera, newGame, dropLimit, place, step } from '../js/sim.js';

const free = g => SPOTS.filter(s => !g.cameras.some(c => c.spot === s.id));
const worth = (g, s) => Math.max(0, g.spots[s.id].speed - g.limit + 25) * (1 - g.spots[s.id].heat) * s.sneak;
const best = g => free(g).sort((a, b) => worth(g, b) - worth(g, a))[0];

export const players = {
  idle: () => {},
  'worst spot, never moves': g => { if (!g.cameras[0].spot) place(g, 0, 'verge'); },
  'one camera, never moves': g => { if (!g.cameras[0].spot) place(g, 0, 'hedge'); },
  'buys cameras, never moves': g => {
    buyCamera(g);
    g.cameras.forEach((c, i) => { if (!c.spot) place(g, i, best(g).id); });
  },
  'one camera, moves when hot': g => move(g, 0.6),
  'buys and moves lazily': g => { buyCamera(g); move(g, 0.85); },
  'buys and moves well': g => { buyCamera(g); move(g, 0.5); },
  'and drops the limit': g => { buyCamera(g); if (g.cameras.length > 1) dropLimit(g); move(g, 0.5); },
  'cares about safety': g => {
    buyCamera(g);
    if (!g.cameras[0].spot) place(g, 0, 'bend1');
    if (g.cameras[1] && !g.cameras[1].spot) place(g, 1, 'bend2');
  },
};

function move(g, hot) {
  g.cameras.forEach((c, i) => {
    if (!c.spot || g.spots[c.spot].heat > hot) place(g, i, best(g).id);
  });
}

export function playDay(player, seed) {
  const g = newGame(seed);
  // Players act once a second, about as fast as a person.
  for (let i = 0; !g.over; i++) {
    if (i % Math.round(1 / STEP) === 0) player(g);
    step(g);
    g.events = [];
  }
  return g;
}
