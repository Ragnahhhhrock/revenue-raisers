import test from 'node:test';
import assert from 'node:assert/strict';
import { SPOTS } from '../js/road.js';
import { CAMERA_COST, LIMIT_COST, LOW_LIMIT, buyCamera, dropLimit, fineFor, newGame, noticeChance, place, step } from '../js/sim.js';
import { playDay, players } from './players.js';

const total = (name, key) => Array.from({ length: 30 }, (_, i) => playDay(players[name], i + 1)[key]).reduce((a, b) => a + b);

test('the same seed gives the same day', () => {
  assert.deepEqual(playDay(players['buys and moves well'], 7), playDay(players['buys and moves well'], 7));
});

test('a sneakier spot is noticed less and fines more', () => {
  const spot = n => SPOTS.find(s => s.sneak === n);
  for (const n of [1, 2, 3]) {
    assert.ok(noticeChance(spot(n), 0) < noticeChance(spot(n - 1), 0));
    if (n > 1) assert.ok(fineFor(5, n) > fineFor(5, n - 1));
  }
});

test('word gets out at a used spot and fades once the camera leaves', () => {
  const g = newGame(2);
  place(g, 0, 'hedge');
  for (let i = 0; i < 1200; i++) step(g);
  const heat = g.spots.hedge.heat;
  assert.ok(heat > 0);
  place(g, 0, 'van');
  for (let i = 0; i < 300; i++) step(g);
  assert.ok(g.spots.hedge.heat < heat);
});

test('two cameras cannot share a spot', () => {
  const g = newGame(1);
  g.money = CAMERA_COST[1];
  assert.ok(buyCamera(g));
  assert.equal(g.money, 0);
  assert.ok(place(g, 0, 'van'));
  assert.ok(!place(g, 1, 'van'));
});

test('the limit is cut once and has to be paid for', () => {
  const g = newGame(1);
  assert.ok(!dropLimit(g));
  g.money = LIMIT_COST * 2;
  assert.ok(dropLimit(g));
  assert.equal(g.limit, LOW_LIMIT);
  assert.ok(!dropLimit(g));
});

test('cars in a lane never overlap', () => {
  const g = newGame(5);
  g.cameras = [{ spot: 'bend1', setup: 0 }, { spot: 'bend2', setup: 0 }, { spot: 'van', setup: 0 }];
  for (let i = 0; i < 5000; i++) {
    step(g);
    for (const dir of [0, 1]) {
      const lane = g.cars.filter(c => c.dir === dir);
      for (let k = 1; k < lane.length; k++) assert.ok(lane[k - 1].p - lane[k].p > 0.94, `overlap at ${g.t}`);
    }
  }
});

test('the satire holds: safety prevents crashes and pays nothing', () => {
  assert.ok(total('cares about safety', 'crashes') < total('idle', 'crashes') * 0.8);
  assert.ok(total('cares about safety', 'money') < total('buys and moves well', 'money') / 20);
});
