// soldiers: the game's logic, run in Node (moved from tests/soldiers.spec.mjs; see tests/node/game.mjs)
import { test } from 'node:test';
import { expect } from './expect.mjs';
import { sim } from './game.mjs';

test('with fewer soldiers than two squads, each stands at a post of its own (#155)', async () => {
  expect(await sim.soldiersSingles()).toEqual({ posts: 4, slots: [0, 0, 0, 0] });
});

test('an enemy close to the base is gone for, however far from the posts (#155)', async () => {
  expect(await sim.soldiersNearBase()).toEqual({ farFromPosts: true, engaged: true });
});

test('soldiers hold their posts until only one reachable wave enemy remains, then finish it', async () => {
  expect(await sim.soldiersChaseLastWaveEnemy()).toEqual({
    farFromPosts: true,
    heldWhileSeveral: true,
    chased: true,
    enemyDefeated: true
  });
});

test('soldiers keep their posts instead of chasing an unreachable final wave enemy', async () => {
  expect(await sim.soldiersStayPostedForUnreachableLastWaveEnemy()).toEqual({
    unreachable: true,
    stayedPosted: true
  });
});

test('archers climb a tower ahead of a wave with their own arrows, and stay up when enemies reach the hall (#155)', async () => {
  expect(await sim.soldiersTower()).toEqual({ up: true, stillUp: true, shotAt: true });
});

test('an enemy the player points at draws three soldiers, not all of them (#155)', async () => {
  expect(await sim.soldiersMarked()).toEqual({ goingForIt: 3 });
});

test('enemies break the wall in front of them rather than walk round to a far door, and walk over spikes (#155)', async () => {
  expect(await sim.soldiersWayIn({ ring: 'walls' })).toMatchObject({ throughWall: true, viaDoor: false });
  expect(await sim.soldiersWayIn({ ring: 'spikes' })).toMatchObject({ overSpikes: true });
});

test('tapping an enemy at a damaged wall, next to a soldier, marks it: not the wall\'s repair, not the soldier (#202)', () => {
  const r = (() => {
    const { makeSettler, placeBuilding, clearResources, tileCenter } = window.sim.helpers;
    window.sim.start('mark-at-wall');
    clearResources();
    const g = getGridPos(townHall.x, townHall.y);
    const at = tileCenter(g.gx + 5, g.gy);
    const wall = placeBuilding('wall_wood', at.x, at.y);
    wall.hp = wall.maxHp / 2;
    const en = createConfiguredEnemy({ x: at.x + 12, y: at.y }, 'raider'); // breaking the wall, over its tile
    const soldier = makeSettler(1, en.x + 22, en.y, { weapon: 'sword', role: 'soldier' });
    settlers = [soldier]; enemies = [en]; selectedSettler = null;
    setMode('interact');
    mouse.x = en.x - 4; mouse.y = en.y; // on the wall's tile too
    handleCanvasClick();
    return { marked: !!en.markedTarget, repair: !!wall.repairRequested, selected: selectedSettler === soldier };
  })();
  expect(r).toEqual({ marked: true, repair: false, selected: false });
});

test('a tap on an enemy tent marks it: three soldiers leave their posts and destroy it, before the nearer one (#203)', async () => {
  expect(await sim.soldiersMarkedTent()).toEqual({ marked: true, alert: true, going: 3, farDestroyed: true, nearStands: true });
});

test('once a wave is on the map, the posts move to the side it comes from (#202)', async () => {
  expect(await sim.soldiersPostsToThreat()).toEqual({ westBefore: true, eastAfter: true });
});

test('soldiers defend the base first, do not target the enemy camp, and may engage a wave enemy outside it', async () => {
  expect(await sim.soldiersDoNotChaseEnemyCamp()).toEqual({
    baseThreatChosen: true,
    campIgnored: true,
    waveThreatAllowed: true
  });
});

test('soldiers engage enemies anywhere in battle mode, even when they are not wave enemies', async () => {
  expect(await sim.soldiersBattleTargetsEnemies()).toEqual({
    outsideBase: true,
    notWaveEnemy: true,
    acted: true,
    targetChosen: true
  });
});

test('a settler keeps retaliating at one archer when another hits, then switches after the lock expires', () => {
  expect(sim.soldiersRetaliationTargetStaysStable()).toEqual({
    startsWithFirst: true,
    ignoresOtherShot: true,
    keepsMovingTowardFirst: true,
    switchesAfterLock: true,
    movesTowardSecond: true
  });
});

test('after its retaliation target dies, a settler picks the nearest living enemy', () => {
  expect(sim.soldiersPicksNearestAfterRetaliationDies()).toEqual({
    retaliationCleared: true,
    nearestChosen: true
  });
});

test('soldiers destroy active wave spawners when only a few wave enemies remain', async () => {
  expect(await sim.soldiersClearWaveSpawner()).toEqual({
    waveAssaultEnabled: true,
    activeSpawnerDamaged: true,
    inactiveSpawnerIgnored: true
  });
});

test('soldiers clear wave tents, graves, and portals after the enemies are gone', () => {
  expect(sim.clearWaveStructuresAfterEnemiesGone()).toEqual({ allDestroyed: true });
});
