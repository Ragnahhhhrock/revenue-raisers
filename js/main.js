import { SPOTS } from './road.js';
import {
  CAMERA_COST, DAY, LIMIT_COST, LOW_LIMIT, STEP, TARGETS,
  buyCamera, dropLimit, newGame, place, stars, step,
} from './sim.js';
import { createView } from './render.js';

const $ = id => document.getElementById(id);
const cash = n => '$' + Math.round(n).toLocaleString('en-AU');
const view = createView($('world'));
const DRIVERS = [
  'Nurse, late for a shift', 'Dad on the school run', 'Pensioner, going downhill', 'Tradie, first job of the day',
  'Learner, second lesson', 'Mum with a crying baby', 'Paramedic, heading home', 'Keeping up with traffic',
  'Courier, 40 drops to go', 'Did not see the sign', 'Volunteer firefighter', 'Student, exam at nine',
];

let g = newGame(Date.now() | 0), playing = false, selected = 0;
let clock = 0, owed = 0, tickerUntil = 0;

const pins = SPOTS.map(spot => {
  const b = document.createElement('button');
  b.className = 'pin' + (spot.sneak ? '' : ' safe');
  b.innerHTML = `<span><em style="font-style:normal"></em><div class="dots">${[1, 2, 3].map(n => `<i class="${n <= spot.sneak ? 'on' : ''}"></i>`).join('')}</div></span>`;
  b.addEventListener('click', () => tapSpot(spot));
  $('pins').append(b);
  return { spot, b, speed: b.querySelector('em') };
});

const cards = [0, 1, 2, 3].map(i => {
  const b = document.createElement('button');
  b.innerHTML = '<b></b><small></small>';
  b.addEventListener('click', () => tapCard(i));
  $('cards').append(b);
  return { b, title: b.firstChild, note: b.lastChild };
});

function tapSpot(spot) {
  if (!playing) return;
  const there = g.cameras.findIndex(c => c.spot === spot.id);
  if (there >= 0) selected = there;
  else {
    place(g, selected, spot.id);
    say(spot.sneak ? `Camera going up: ${spot.name}` : 'Drivers can see this one. It may even prevent a crash.', '', 2);
    const idle = g.cameras.findIndex(c => !c.spot);
    if (idle >= 0) selected = idle;
  }
  hud();
}

function tapCard(i) {
  if (!playing) return;
  if (i === 3) {
    if (dropLimit(g)) say(`Limit cut to ${LOW_LIMIT}. Same road, more revenue.`, '', 3);
  } else if (i < g.cameras.length) selected = i;
  else if (buyCamera(g)) { selected = g.cameras.length - 1; say('New camera. Tap a marker to hide it.', '', 3); }
  hud();
}

function say(text, kind = '', hold = 1.6) {
  $('ticker').textContent = text;
  $('ticker').className = kind;
  tickerUntil = clock + hold;
}

// Writing only what changed keeps the DOM quiet at 60 frames a second.
function set(node, key, value) { if (node[key] !== value) node[key] = value; }

function hud() {
  const next = TARGETS.find(t => g.money < t);
  set($('money'), 'textContent', cash(g.money));
  set($('target'), 'textContent', next ? `target ${cash(next)}` : 'all targets met');
  $('progress').style.width = `${Math.min(100, g.money / (next || TARGETS.at(-1)) * 100)}%`;
  const left = Math.max(0, Math.ceil(DAY - g.t));
  set($('clock'), 'textContent', String(left));
  $('clock').classList.toggle('late', left <= 10);
  set($('limit'), 'textContent', String(g.limit));

  for (const { spot, b, speed } of pins) {
    const info = g.spots[spot.id], cam = g.cameras.findIndex(c => c.spot === spot.id);
    set(speed, 'textContent', String(Math.round(info.speed) || '–'));
    b.classList.toggle('taken', cam >= 0);
    b.classList.toggle('selected', cam >= 0 && cam === selected);
    b.classList.toggle('hot', info.heat > 0.5);
    b.style.setProperty('--heat', Math.round(info.heat * 100));
    const label = `${spot.name}, ${spot.sneak ? `sneakiness ${spot.sneak} of 3` : 'in plain sight'}${cam >= 0 ? `, camera ${cam + 1} here` : ''}`;
    if (b.ariaLabel !== label) b.ariaLabel = label;
  }

  cards.forEach(({ b, title, note }, i) => {
    let cls = 'card', off = false, head, text;
    if (i === 3) {
      const done = g.limit === LOW_LIMIT;
      cls += ' buy'; off = done || g.money < LIMIT_COST;
      head = done ? `Limit is ${LOW_LIMIT}` : `Cut limit to ${LOW_LIMIT}`; text = done ? 'Done' : cash(LIMIT_COST);
    } else if (i < g.cameras.length) {
      const cam = g.cameras[i], spot = SPOTS.find(s => s.id === cam.spot);
      if (i === selected) cls += ' selected';
      head = spot ? spot.name : `Camera ${i + 1}`;
      text = !spot ? 'Tap a marker' : cam.setup > 0 ? 'Setting up' : !spot.sneak ? 'Preventing' : g.spots[spot.id].heat > 0.6 ? 'Word is out' : 'Earning';
    } else {
      cls += ' buy'; off = i > g.cameras.length || g.money < CAMERA_COST[i];
      head = 'Add camera'; text = cash(CAMERA_COST[i]);
    }
    set(b, 'className', cls); set(b, 'disabled', off); set(title, 'textContent', head); set(note, 'textContent', text);
  });
}

function best(score) {
  try {
    const old = Number(localStorage.getItem('revenue-raisers-best')) || 0;
    if (score > old) localStorage.setItem('revenue-raisers-best', score);
    return Math.max(old, score);
  } catch { return score; }
}

function finish() {
  playing = false;
  const won = stars(g.money);
  $('panel-title').textContent = ['Underperforming', 'Target met', 'Promoted', 'Minister for Roads'][won];
  $('panel-body').innerHTML = `
    <p class="total">${cash(g.money)}</p>
    <p>${won < 3 ? `Next target ${cash(TARGETS[won])}. ` : ''}Your best is ${cash(best(g.money))}.</p>
    <dl>
      <dt>Drivers fined</dt><dd>${g.fines}</dd>
      <dt>Fined for less than 10 over</dt><dd>${g.petty}</dd>
      <dt>Crashes on the bends</dt><dd>${g.crashes}</dd>
    </dl>
    <p>${g.crashes ? 'Crashes are not part of your target.' : 'No crashes. Nobody at head office asked.'}</p>`;
  $('play').textContent = 'Play again';
  $('panel').hidden = false;
  $('play').focus();
}

function start() {
  g = newGame(Date.now() | 0);
  selected = 0; owed = 0; playing = true;
  view.clear();
  $('panel').hidden = true;
  say('Tap a marker to hide your first camera.', '', 6);
  hud();
}
$('play').addEventListener('click', start);

function layout() {
  view.resize($('hud').offsetHeight + 16, $('tray').offsetHeight + 16);
  for (const { spot, b } of pins) {
    const p = view.pin(spot);
    b.style.left = `${p.x}px`; b.style.top = `${p.y}px`;
  }
}

let prev = 0;
function frame(ms) {
  const dt = Math.min(0.1, (ms - prev) / 1000 || 0);
  prev = ms; clock += dt; owed += dt;
  while (owed >= STEP) {
    owed -= STEP;
    if (!playing && !g.over) g.t = 0; // traffic keeps rolling behind the panel
    if (!g.over) step(g);
    for (const e of g.events) {
      if (!playing) continue;
      if (e.type === 'fine') {
        view.pop(e);
        if (clock > tickerUntil) say(`${DRIVERS[e.look % DRIVERS.length]}. ${e.over} over. ${cash(e.amount)}.`);
      } else if (e.type === 'crash') say('Crash on the bend. No effect on revenue.', 'crash', 2.4);
    }
    g.events = [];
    if (playing && g.over) finish();
  }
  view.draw(g, clock, dt);
  hud();
  requestAnimationFrame(frame);
}

function boot(saved) {
  if (saved?.playing) {
    ({ g, selected } = saved);
    playing = true;
    $('panel').hidden = true;
  } else say('Ready when you are.');
  hud();
  layout();
  addEventListener('resize', layout);
  requestAnimationFrame(frame);
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ g, selected, playing }));
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
