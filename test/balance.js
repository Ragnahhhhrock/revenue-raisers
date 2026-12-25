import { TARGETS } from '../public/js/sim.js';
import { places, playDay, players } from './players.js';

const DAYS = Number(process.argv[2]) || 5;
const spread = f => { const v = places.map(p => f(p.wagon)).sort((a, b) => a - b); return [0.1, 0.5, 0.9].map(q => v[Math.floor(v.length * q)].toFixed(2)).join(' '); };
console.log('Targets', TARGETS.join(' / '), '| vision', spread(v => v.vision), '| hidden', spread(v => v.hidden));
for (const [name, fn] of Object.entries(players)) {
  const days = Array.from({ length: DAYS }, (_, i) => playDay(fn, i + 1));
  const mid = key => days.map(d => d[key]).sort((a, b) => a - b)[DAYS >> 1];
  const money = days.map(d => d.money).sort((a, b) => a - b);
  console.log(name.padEnd(26), `$${money[0]} / $${mid('money')} / $${money.at(-1)}`.padEnd(28),
    'fines', mid('fines'), 'petty', mid('petty'), 'crashes', mid('crashes'));
}
