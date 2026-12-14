// soldiers' and necromancers' own between waves (#199): the game's logic, run in Node (see tests/node/game.mjs)
import { test } from 'node:test';
import { expect } from './expect.mjs';
import { sim } from './game.mjs';

test('a soldier on patrol walks round the base just past its edge', () => {
  expect(sim.dutyPatrol({})).toEqual({ roundTheEdge: true, turned: true, activity: 'idlePatrol' });
});

test('a soldier trains at a dummy: it earns experience toward a level', () => {
  const result = sim.dutyTrain({});
  expect(result.atDummy).toBe(true);
  expect(result.experience).toBeGreaterThan(0.8);
  expect(result.experience).toBeLessThan(1.1);
  expect(result.stronger).toBe(false);
  expect(result.activity).toBe('idleTrain');
});

test('an idle soldier guards a worker gathering far out of the base', () => {
  expect(sim.dutyGuard({})).toEqual({ byWorker: true, clear: true, activity: 'escortGatherers', guarding: true });
});

test('between waves a necromancer takes the bones from a corpse; in a wave it raises it', () => {
  expect(sim.dutyBones({})).toEqual({ corpseGone: true, bones: 3, raised: false });
  expect(sim.dutyBones({ wave: true })).toMatchObject({ corpseGone: true, raised: true });
});

test('an enemy closing in: the colony\'s necromancer steps back towards the town hall with a corpse to raise; with none it fights (#232)', () => {
  expect(sim.dutyKeepBack({})).toMatchObject({ away: true, nearerHall: true });
  expect(sim.dutyKeepBack({ corpse: false })).toMatchObject({ away: false, fought: true });
});

test('an archer out of arrows neither hunts nor trains at the dummy (#232)', () => {
  expect(sim.dutyArcherNoArrows({})).toEqual({ hunted: false, trained: false, dummy: true });
});
