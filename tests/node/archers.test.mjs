// archers: the game's logic, run in Node (moved from tests/archers.spec.mjs; see tests/node/game.mjs)
import { test } from 'node:test';
import { expect } from './expect.mjs';
import { sim } from './game.mjs';

test('an archer hunting only shoots with a clear line, not into stones (#173)', async () => {
  expect(await sim.huntClearShots()).toEqual({ shots: true, blind: 0 });
});

test('an archer climbs a tower walled in on three sides (#173)', async () => {
  expect(await sim.climbWalledTower()).toEqual({ up: true });
});

test('an archer stays on a tower when every adjacent exit is blocked (#173)', async () => {
  expect(await sim.climbDownInPocket()).toEqual({ onTower: true, assignmentRetained: true });
});

test('player and enemy archers cannot climb onto towers through blocked sides', async () => {
  expect(await sim.blockedTowerApproach()).toEqual({
    playerStayedOffPlatform: true,
    playerUnassigned: true,
    enemyStayedOffPlatform: true,
    enemyPlatformUnassigned: true
  });
});

test('arrows and bullets disappear past every edge of the map', () => {
  expect(sim.projectilesDisappearBeyondMap()).toEqual({ allGone: true, noArrowsDropped: true });
});
