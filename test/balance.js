import { TARGETS } from '../js/sim.js';
import { SPOTS } from '../js/road.js';
import { newGame } from '../js/sim.js';
import { playDay, players } from './players.js';

console.log('Targets', TARGETS.join(' / '));
for (const [name, fn] of Object.entries(players)) {
  const days = Array.from({ length: 20 }, (_, i) => playDay(fn, i + 1));
  const mid = key => days.map(d => d[key]).sort((a, b) => a - b)[10];
  const money = days.map(d => d.money).sort((a, b) => a - b);
  console.log(name.padEnd(28), `$${money[0]} / $${money[10]} / $${money[19]}`.padEnd(26),
    'fines', mid('fines'), 'petty', mid('petty'), 'crashes', mid('crashes'));
}
const g = newGame(3);
console.log(SPOTS.map(s => `${s.name} ${Math.round(g.spots[s.id].speed)} km/h`).join(', '));
