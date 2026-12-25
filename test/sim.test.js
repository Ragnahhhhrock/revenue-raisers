import test from 'node:test';
import assert from 'node:assert/strict';
import { OBSTACLES, ROADS, nearest } from '../public/js/city.js';
import { problem, survey } from '../public/js/sight.js';
import {
  LIMIT_COST, LOW_LIMIT, TYPES, canUse, darkness, deploy, dropLimit, heatAt, move, newGame, price, recall, spare, startDay, step,
} from '../public/js/sim.js';
import { places, playDay, players } from './players.js';

const total = (name, key, days = 6) => Array.from({ length: days }, (_, i) => playDay(players[name], i + 1)[key]).reduce((a, b) => a + b);
const run = (g, seconds) => { for (let i = 0; i < seconds * 60; i++) step(g); };
const good = places.toSorted((a, b) => b.wagon.vision * b.wagon.hidden - a.wagon.vision * a.wagon.hidden)[0];

test('the same seed gives the same day', () => {
  assert.deepEqual(playDay(players['well hidden, moves'], 7), playDay(players['well hidden, moves'], 7));
});

test('cameras cannot stand on a road or inside something', () => {
  assert.ok(problem(10, 6));
  const house = OBSTACLES.find(o => o.kind === 'house' && o.x > 0 && o.x < 28 && o.y > 0 && o.y < 34);
  assert.ok(problem(house.x, house.y));
  assert.ok(problem(200, 200));
  assert.equal(problem(good.x, good.y), '');
});

test('nothing stands on a road', () => {
  for (const o of OBSTACLES) assert.ok(nearest(o.x, o.y).d > 1.1, `${o.kind} at ${o.x},${o.y}`);
});

test('an obstacle in front of a camera cuts off its view', () => {
  const before = survey(good.x, good.y, TYPES.wagon), a = before.aim;
  const wall = { kind: 'bush', x: good.x + Math.cos(a) * 0.7, y: good.y + Math.sin(a) * 0.7, r: 0.5 };
  OBSTACLES.push(wall);
  const after = survey(good.x, good.y, TYPES.wagon);
  OBSTACLES.pop();
  assert.ok(after.vision < before.vision * 0.6, `${before.vision} then ${after.vision}`);
});

test('a van sees further than a bin camera but is easier to spot', () => {
  const sum = (t, k) => places.reduce((n, p) => n + p[t][k], 0);
  assert.ok(sum('van', 'vision') > sum('bin', 'vision'));
  assert.ok(sum('van', 'hidden') < sum('bin', 'hidden'));
});

test('nobody is fined while scouting, then fines start with the day', () => {
  const g = newGame(1);
  assert.ok(deploy(g, 'wagon', good.x, good.y));
  run(g, 30);
  assert.equal(g.fines, 0);
  assert.equal(g.t, 0);
  startDay(g);
  run(g, 60);
  assert.ok(g.fines > 0);
  assert.ok(heatAt(g, good.x, good.y) > 0);
});

test('word fades once the camera moves on', () => {
  const g = newGame(1), far = places.find(p => Math.hypot(p.x - good.x, p.y - good.y) > 12);
  const cam = deploy(g, 'wagon', good.x, good.y);
  startDay(g);
  run(g, 60);
  const heat = heatAt(g, good.x, good.y);
  assert.ok(move(g, cam.id, far.x, far.y));
  run(g, 5);
  assert.ok(heatAt(g, good.x, good.y) < heat);
});

test('vehicles are bought when none is spare, and come back when recalled', () => {
  const g = newGame(1);
  assert.ok(!canUse(g, 'van'));
  g.money = price(g, 'van');
  const cam = deploy(g, 'van', good.x, good.y);
  assert.ok(cam);
  assert.equal(g.money, 0);
  recall(g, cam.id);
  assert.equal(spare(g, 'van'), 1);
});

test('the limit is cut once and has to be paid for', () => {
  const g = newGame(1);
  startDay(g);
  assert.ok(!dropLimit(g));
  g.money = LIMIT_COST * 2;
  assert.ok(dropLimit(g));
  assert.equal(g.limit, LOW_LIMIT);
  assert.ok(!dropLimit(g));
});

test('it is dark at midnight and light at noon', () => {
  assert.equal(darkness(0), 1);
  assert.equal(darkness(12), 0);
});

test('cars never overlap in a lane or collide at the lights', () => {
  const g = newGame(5);
  for (let i = 0; i < 6000; i++) {
    step(g);
    if (i % 5) continue;
    const cars = [];
    for (const lane of g.lanes) lane.cars.forEach((c, k) => {
      if (k) assert.ok(lane.cars[k - 1].p - c.p > 0.94, `overlap at ${g.clock}`);
      const a = c.angle + lane.dir * Math.PI;
      cars.push({ x: c.x + Math.sin(a) * 0.38, y: c.y - Math.cos(a) * 0.38, road: lane.road });
    });
    for (const a of cars) for (const b of cars)
      if (a.road < b.road) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 0.45, `collision near ${a.x},${a.y}`);
  }
});

test('hiding well beats both standing in the open and hiding too well', () => {
  const hidden = total('well hidden, moves', 'money', 3);
  assert.ok(hidden > total('in the open, moves', 'money', 3) * 1.5);
  assert.ok(hidden > total('buried, never moves', 'money', 3) * 1.5);
});

test('the satire holds: safety earns next to nothing', () => {
  assert.ok(total('cares about safety', 'money', 3) < total('well hidden, moves', 'money', 3) / 5);
});
