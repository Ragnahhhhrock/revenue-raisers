import {
  DAY, HOUR, LIMIT_COST, LOW_LIMIT, STEP, TARGETS, TYPES,
  canUse, darkness, deploy, dropLimit, heatAt, hourOf, move, newGame, price, recall, spare, speedNear, stars, startDay, step,
} from './sim.js';
import { problem, survey } from './sight.js';
import { createView, vehicleIcon } from './render.js';
import { isOn, play, setNight, setOn, startAudio } from './audio.js';

const $ = id => document.getElementById(id);
const cash = n => '$' + Math.round(n).toLocaleString('en-AU');
const world = $('world'), view = createView(world);
const DRIVERS = [
  'Nurse, late for a shift', 'Dad on the school run', 'Pensioner, going downhill', 'Tradie, first job of the day',
  'Learner, second lesson', 'Mum with a crying baby', 'Paramedic, heading home', 'Keeping up with traffic',
  'Courier, 40 drops to go', 'Did not see the sign', 'Volunteer firefighter', 'Student, exam at nine',
];
const store = {
  get(k) { try { return localStorage.getItem('revenue-raisers-' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('revenue-raisers-' + k, v); } catch { /* private browsing */ } },
};

let g = newGame(Date.now() | 0), open = false; // open: a game is on and the panel is away
let selected = null, drag = null, clock = 0, owed = 0, tickerUntil = 0, seenNight = false;

// Cards -----------------------------------------------------------------
const cards = Object.keys(TYPES).map(type => {
  const b = document.createElement('button');
  b.innerHTML = '<canvas></canvas><b></b><small></small>';
  const [icon, name, note] = b.children;
  vehicleIcon(icon, type);
  name.textContent = TYPES[type].name;
  b.addEventListener('pointerdown', e => {
    if (!open || !canUse(g, type)) return;
    e.preventDefault();
    beginDrag(e, { type });
  });
  b.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (!open || !canUse(g, type) || drag) return;
    const box = world.getBoundingClientRect();
    drag = { type, keys: true, px: box.width / 2, py: box.height / 2 };
    b.blur();
    updateGhost();
    say('Arrow keys move it, Enter puts it down, Escape cancels.', '', 6);
  });
  $('cards').append(b);
  return { type, b, note };
});
const cut = document.createElement('button');
cut.innerHTML = `<span class="sign">${LOW_LIMIT}</span><b>Cut limit</b><small></small>`;
cut.addEventListener('click', () => {
  if (open && dropLimit(g)) { play.register(); say(`Limit cut to ${LOW_LIMIT}. Same road, more revenue.`, '', 3); }
});
$('cards').append(cut);

// Dragging, panning and zooming -------------------------------------------
const fingers = new Map();
function beginDrag(e, what) {
  world.setPointerCapture(e.pointerId);
  // Lift the vehicle clear of a finger so that it can be seen.
  drag = { ...what, pointer: e.pointerId, lift: e.pointerType === 'mouse' ? 0 : 58, px: e.clientX, py: e.clientY, x0: e.clientX, y0: e.clientY };
  if (what.id) selected = what.id;
  updateGhost();
}

function updateGhost() {
  if (!drag) return;
  const { x, y } = view.toTile(drag.px, drag.py - (drag.lift || 0));
  if (drag.view && Math.hypot(drag.x - x, drag.y - y) < 0.02) return;
  drag.x = x; drag.y = y;
  drag.problem = problem(x, y);
  if (!drag.problem && g.cameras.some(c => c.id !== drag.id && Math.hypot(c.x - x, c.y - y) < 1)) drag.problem = 'Too close to another';
  drag.view = survey(x, y, TYPES[drag.type]);
}

const overTray = () => !drag.keys && drag.py > $('cards').getBoundingClientRect().top;

function drop() {
  const d = drag;
  drag = null;
  const moved = d.keys || Math.hypot(d.px - d.x0, d.py - d.y0) > 9;
  if (!moved) {
    if (!d.id) { selected = null; say('Drag it onto the map, beside a road.', '', 3); }
    return;
  }
  drag = d; const back = overTray(); drag = null;
  if (back) {
    if (d.id) { recall(g, d.id); selected = null; say(`${TYPES[d.type].name} back in the depot.`, '', 2); }
    return;
  }
  const cam = !d.problem && (d.id ? move(g, d.id, d.x, d.y) : deploy(g, d.type, d.x, d.y));
  if (!cam) { play.refuse(); say(`${d.problem || 'It does not fit there'}. Try beside the road.`, '', 2.5); return; }
  play.drop();
  selected = cam.id;
}

world.addEventListener('pointerdown', e => {
  if (!open) return;
  if (drag) return;
  const cam = fingers.size === 0 && view.cameraAt(g, e.clientX, e.clientY);
  if (cam) return beginDrag(e, { type: cam.type, id: cam.id });
  world.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
});
world.addEventListener('pointermove', e => {
  if (drag?.pointer === e.pointerId) {
    drag.px = e.clientX; drag.py = e.clientY;
    return;
  }
  const f = fingers.get(e.pointerId);
  if (!f) return;
  const before = [...fingers.values()].map(p => ({ ...p }));
  f.x = e.clientX; f.y = e.clientY;
  const after = [...fingers.values()], mid = (l, k) => l.reduce((s, p) => s + p[k], 0) / l.length;
  view.pan(mid(after, 'x') - mid(before, 'x'), mid(after, 'y') - mid(before, 'y'));
  if (after.length === 2) {
    const gap = l => Math.max(20, Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y));
    view.zoom(gap(after) / gap(before), mid(after, 'x'), mid(after, 'y'));
  }
});
const lift = e => {
  if (drag?.pointer === e.pointerId) {
    if (e.type === 'pointercancel') drag = null;
    else { drag.px = e.clientX; drag.py = e.clientY; updateGhost(); drop(); }
    return;
  }
  const f = fingers.get(e.pointerId);
  if (f && Math.hypot(e.clientX - f.x0, e.clientY - f.y0) < 8) selected = null;
  fingers.delete(e.pointerId);
};
world.addEventListener('pointerup', lift);
world.addEventListener('pointercancel', lift);
world.addEventListener('wheel', e => { e.preventDefault(); view.zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
$('zoom-in').addEventListener('click', () => view.zoom(1.5));
$('zoom-out').addEventListener('click', () => view.zoom(1 / 1.5));

// iOS ignores the page's own zoom limit, so stop it zooming the whole page.
addEventListener('gesturestart', e => e.preventDefault());

addEventListener('keydown', e => {
  if (!drag?.keys) return;
  const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (way) { drag.px += way[0] * 6; drag.py += way[1] * 6; updateGhost(); }
  else if (e.key === 'Enter') { updateGhost(); drop(); }
  else if (e.key === 'Escape') drag = null;
  else return;
  e.preventDefault();
});

// Carry the map along when a vehicle is held near the edge.
function edgePan(dt) {
  if (!drag || drag.keys || overTray()) return;
  const w = world.clientWidth, top = 110, bottom = $('tray').offsetTop, rate = 260 * dt;
  const y = drag.py - drag.lift;
  view.pan(drag.px < 34 ? rate : drag.px > w - 34 ? -rate : 0, y < top ? rate : drag.py > bottom - 14 ? -rate : 0);
}

// Sound buttons ------------------------------------------------------------
for (const kind of ['music', 'sfx']) {
  if (store.get(kind) === 'off') setOn(kind, false);
  $(kind).setAttribute('aria-pressed', isOn(kind));
  $(kind).addEventListener('click', () => {
    startAudio();
    setOn(kind, !isOn(kind));
    store.set(kind, isOn(kind) ? 'on' : 'off');
    $(kind).setAttribute('aria-pressed', isOn(kind));
  });
}

// Read-outs ------------------------------------------------------------------
function say(text, kind = '', hold = 1.6) {
  $('ticker').textContent = text;
  $('ticker').className = kind;
  tickerUntil = clock + hold;
}
// Writing only what changed keeps the DOM quiet at 60 frames a second.
function set(node, key, value) { if (node[key] !== value) node[key] = value; }

function verdict(spot) {
  const { vision, hidden } = spot.view;
  if (spot.problem) return spot.problem;
  if (vision < 0.12) return 'It cannot see the road';
  if (heatAt(g, spot.x, spot.y) > 0.55) return 'Word is out here';
  if (vision < 0.4) return 'View too blocked';
  if (hidden < 0.3) return 'Easy to spot';
  return vision > 0.65 && hidden > 0.5 ? 'Very sneaky' : 'Decent spot';
}

function meter(node, value) {
  node.style.width = `${Math.round(value * 100)}%`;
  set(node, 'className', value < 0.3 ? 'low' : value < 0.5 ? 'fair' : '');
}

function hud() {
  const next = TARGETS.find(t => g.money < t), hour = hourOf(g), dark = darkness(hour);
  set($('money'), 'textContent', cash(g.money));
  set($('target'), 'textContent', next ? `target ${cash(next)}` : 'all targets met');
  $('progress').style.width = `${Math.min(100, g.money / (next || TARGETS.at(-1)) * 100)}%`;
  set($('limit'), 'textContent', String(g.limit));
  const minutes = Math.floor(hour * 6) * 10;
  set($('clock').lastElementChild, 'textContent', `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`);
  $('clock').classList.toggle('night', dark > 0.5);
  $('clock').classList.toggle('late', g.t > DAY - 2 * HOUR);

  const spot = drag?.view ? drag : g.cameras.find(c => c.id === selected);
  const show = open && spot && (drag || g.phase === 'scout');
  set($('readout'), 'hidden', !show);
  set($('ticker'), 'hidden', Boolean(show));
  if (show) {
    set($('verdict'), 'textContent', verdict(spot));
    meter($('m-view'), spot.problem ? 0 : spot.view.vision);
    meter($('m-hidden'), spot.problem ? 0 : spot.view.hidden);
    const v = Math.round(speedNear(g, spot.x, spot.y));
    set($('m-traffic'), 'textContent', v ? `Traffic ${v} km/h` : 'No traffic');
  }
  set($('go'), 'hidden', !(open && g.phase === 'scout' && g.cameras.length && !drag));
  $('tray').classList.toggle('bin', Boolean(drag && !drag.keys && overTray()));

  for (const { type, b, note } of cards) {
    const n = spare(g, type), ok = canUse(g, type);
    set(b, 'className', `card ${n > 0 ? 'ready' : ok ? '' : 'off'}`);
    set(note, 'textContent', n > 0 ? `${n} ready` : g.owned[type] >= 3 ? 'All out' : cash(price(g, type)));
    b.setAttribute('aria-disabled', !ok);
  }
  const done = g.limit === LOW_LIMIT;
  set(cut, 'className', 'card');
  set(cut, 'disabled', done || g.phase !== 'day' || g.money < LIMIT_COST);
  set(cut.lastElementChild, 'textContent', done ? 'Done' : cash(LIMIT_COST));
}

// Game flow --------------------------------------------------------------------
function finish() {
  open = false; drag = null; selected = null;
  play.finish();
  const won = stars(g.money), best = Math.max(Number(store.get('best-day')) || 0, g.money);
  store.set('best-day', best);
  $('panel-title').textContent = ['Underperforming', 'Target met', 'Promoted', 'Minister for Roads'][won];
  $('panel-body').innerHTML = `
    <p class="total">${cash(g.money)}</p>
    <p>${won < 3 ? `Next target ${cash(TARGETS[won])}. ` : ''}Your best day is ${cash(best)}.</p>
    <dl>
      <dt>Drivers fined</dt><dd>${g.fines}</dd>
      <dt>Fined for less than 10 over</dt><dd>${g.petty}</dd>
      <dt>Crashes on the bends</dt><dd>${g.crashes}</dd>
    </dl>
    <p>${g.crashes ? 'Crashes are not part of your target.' : 'No crashes. Nobody at head office asked.'}</p>`;
  $('play').textContent = 'Work another day';
  $('panel').hidden = false;
  $('play').focus();
}

$('play').addEventListener('click', () => {
  startAudio();
  if (g.phase !== 'scout') g = newGame(Date.now() | 0);
  open = true; selected = null; owed = 0; seenNight = false;
  view.clear();
  $('panel').hidden = true;
  say('Drag a wagon beside a road. Pinch to zoom in.', '', 9);
  hud();
});

$('go').addEventListener('click', () => {
  startDay(g);
  selected = null;
  say('Day shift. Move cameras any time.', '', 3);
});

const layout = () => view.resize($('hud').offsetHeight + 16, 150);

let prev = 0;
function frame(ms) {
  const dt = Math.min(0.1, (ms - prev) / 1000 || 0);
  prev = ms; clock += dt; owed += dt;
  while (owed >= STEP) {
    owed -= STEP;
    step(g);
    for (const e of g.events) {
      if (e.type === 'fine') {
        view.flash(e, clock); play.shutter(); play.register();
        if (clock > tickerUntil) say(`${DRIVERS[e.look % DRIVERS.length]}. ${e.over} over. ${cash(e.amount)}.`);
      } else if (e.type === 'crash') { play.crash(); say('Crash on Dogleg Road. No effect on revenue.', 'crash', 2.4); }
    }
    g.events = [];
    if (open && g.phase === 'over') finish();
  }
  const dark = darkness(hourOf(g));
  if (open && g.phase === 'day' && !seenNight && dark > 0.6 && g.t > 30) { seenNight = true; say('Night. Faster drivers, and harder to see you.', '', 3); }
  setNight(dark);
  edgePan(dt);
  updateGhost();
  view.draw(g, clock, dt, { ghost: drag?.view ? drag : null, selected });
  hud();
  requestAnimationFrame(frame);
}

function boot(saved) {
  if (saved?.open && saved.g?.lanes) {
    g = saved.g; open = true;
    $('panel').hidden = true;
    addEventListener('pointerup', startAudio, { once: true }); // no start button this time
  } else say('Ready when you are.');
  layout();
  hud();
  addEventListener('resize', layout);
  requestAnimationFrame(frame);
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ g, open }));
if (hot?.ready) hot.ready(boot); else boot(hot?.data);

export { g as game, view }; // for tests in the browser
