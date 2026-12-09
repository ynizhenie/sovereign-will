import { test, expect } from './helpers.mjs';
import { openGame, sim } from './helpers.mjs';

test('enemy camps are only attackable during a player-started raid', async ({ page }) => {
  const errors = await openGame(page);
  const r = await sim(page, 'campProtection', {});
  expect(r).toEqual({
    markedTargetIgnored: true,
    campUntouchedOutsideRaid: true,
    campDamageAllowedInRaid: true
  });
  expect(errors).toEqual([]);
});

test('attack marks are red for walking, blue when a raft is needed, and gray when unreachable', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'markedAttackAccessColors', {})).toEqual({
    walking: { selected: true, markedOnTap: true, color: '#ff5c5c' },
    raft: { selected: true, markedOnTap: true, required: true, color: '#3498db' },
    blocked: { selected: false, markedOnTap: true, inactive: true, color: '#7f8c8d' }
  });
  expect(errors).toEqual([]);
});

test('player melee fighters take separate positions around an enemy', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'meleeSlots', {});
  expect(result.bothFought).toBe(true);
  expect(result.most).toBeLessThanOrEqual(4); // includes fighters briefly passing within range
  expect(result.minSpacing).toBeGreaterThan(16);
  expect(errors).toEqual([]);
});

test('enemy melee fighters take separate positions instead of shoving one another', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'enemyMeleeSlots', {});
  expect(result.hitHall).toBe(true);
  expect(result.minSpacing).toBeGreaterThan(18);
  expect(errors).toEqual([]);
});

test('both sides choose an open melee approach when the preferred attack tile is blocked', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    const { clearResources, tileCenter } = window.sim.helpers;
    clearResources();
    game.gameMode = 'battle';
    game.buildings = [];
    game.enemyTents = [];

    const hall = getGridPos(townHall.x, townHall.y);
    const target = { x: (hall.gx + 8) * TILE_SIZE + 15, y: hall.gy * TILE_SIZE + 15 };
    const radius = 30;
    const preferred = meleeApproachPoint(target, 0, 0, radius);
    const preferredGrid = getGridPos(preferred.x, preferred.y);
    boulders.push({ ...tileCenter(preferredGrid.gx, preferredGrid.gy), hp: 4 });
    resetTileIndex();

    const playerPoint = meleeApproachPoint(target, 0, 0, radius, false);
    const enemyPoint = meleeApproachPoint(target, 0, 0, radius, true);
    const playerGrid = getGridPos(playerPoint.x, playerPoint.y);
    const enemyGrid = getGridPos(enemyPoint.x, enemyPoint.y);
    const distance = point => Math.hypot(point.x - target.x, point.y - target.y);
    return {
      preferredBlocked: isTileBlockedForSettler(preferredGrid.gx, preferredGrid.gy),
      playerBlocked: isTileBlockedForSettler(playerGrid.gx, playerGrid.gy),
      enemyBlocked: isTileBlockedForEnemyStrict(enemyGrid.gx, enemyGrid.gy),
      playerDistance: distance(playerPoint),
      enemyDistance: distance(enemyPoint)
    };
  });
  expect(result.preferredBlocked).toBe(true);
  expect(result.playerBlocked).toBe(false);
  expect(result.enemyBlocked).toBe(false);
  expect(result.playerDistance).toBeCloseTo(30, 5);
  expect(result.enemyDistance).toBeCloseTo(30, 5);
  expect(errors).toEqual([]);
});

test('a player fighter does not steer away from allies while closing on an enemy', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(async () => {
    const { moveEntityTowards } = await import('/js/engine/movement/index.js');
    const { makeSettler, clearResources } = window.sim.helpers;
    clearResources();
    game.gameMode = 'battle';
    const start = { x: townHall.x + 180, y: townHall.y };
    const fighter = makeSettler(1, start.x, start.y, { role: 'soldier' });
    const ally = makeSettler(2, start.x, start.y + 20);
    const enemy = createConfiguredEnemy({ x: start.x + 140, y: start.y }, 'raider');
    settlers = [fighter, ally];
    enemies = [enemy];
    fighter.fightTarget = enemy;
    fighter.path = [{ x: start.x + 48, y: start.y }];
    fighter.pathTarget = { x: enemy.x, y: enemy.y };
    fighter.pathTimer = 10;
    game.pathTick++;
    moveEntityTowards(fighter, enemy.x, enemy.y, fighter.speed, false, 1 / 60);
    return { dx: fighter.x - start.x, dy: fighter.y - start.y, speed: fighter.speed * GAME_CONFIG.movementScale };
  });
  expect(result.dx).toBeCloseTo(result.speed, 2);
  expect(Math.abs(result.dy)).toBeLessThan(0.01);
  expect(errors).toEqual([]);
});

test('melee units break enemy buildings only inside their weapon reach', async ({ page }) => {
  const errors = await openGame(page);
  const r = await sim(page, 'enemyBuildingWeaponRange', {});
  expect(r).toEqual({ noHitOutOfRange: true, hitInRange: true, archerNoHitOutOfRange: true, archerHitInRange: true });
  expect(errors).toEqual([]);
});

test('enemies route around their own buildings when a target is close behind them', async ({ page }) => {
  const errors = await openGame(page);
  const r = await sim(page, 'enemyRoutesAroundOwnWall', {});
  expect(r).toEqual({ movedAroundWall: true, ownWallUntouched: true });
  expect(errors).toEqual([]);
});

test('enemy building attacks use the current weapon reach', async ({ page }) => {
  const errors = await openGame(page);
  const r = await sim(page, 'enemyBuildingWeaponReach', {});
  expect(r).toEqual({
    swordInRange: true,
    swordOutOfRange: false,
    fistInRange: true,
    fistOutOfRange: false,
    daggerInRange: true,
    daggerOutOfRange: false
  });
  expect(errors).toEqual([]);
});

test('both sides route around short building detours and breach long ones', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'settlerBreaksWallOnAttackPath', {});
  expect(result.shortDetour).toEqual({ playerBlocked: false, enemyBlocked: false, wallDamaged: false });
  expect(result.boundaryDetour).toEqual({ playerBlocked: false, enemyBlocked: false });
  expect(result.longDetour).toEqual({ playerBlocked: true, enemyBlocked: true, wallDamaged: true });
  expect(errors).toEqual([]);
});

test('enemies switch from a building to a reachable player target and never attack both', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'enemyDoesNotAttackWhileBreakingBuilding', {});
  expect(result.melee).toEqual({ wallDamaged: false, settlerUnhurt: false, shotFired: false });
  expect(result.ranged).toEqual({ wallDamaged: false, settlerUnhurt: true, shotFired: true });
  expect(result.siegeOnly).toEqual({ wallDamaged: true, settlerUnhurt: true, shotFired: false });
  expect(result.arrivedFighter).toEqual({ enemyHitBeforeWallBreak: true, noMoreWallDamageAfterContact: true });
  expect(errors).toEqual([]);
});

test('enemies swing while felling trees and leave them visible during the fall', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'enemyBreaksTreeWithAnimation', {});
  expect(result.treeFell).toBe(true);
  expect(result.fallAt).toBeGreaterThanOrEqual(0);
  expect(result.stumpAdded).toBe(true);
  expect(result.enemySwinging).toBe(true);
  expect(result.treeRemainsDuringFall).toBe(true);
  expect(errors).toEqual([]);
});

test('enemies break ore blocking their route and it respawns from the same deposit', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'enemyBreaksOreAndRespawns', {});
  const expected = {
    broken: true,
    sourceRetained: true,
    respawnLinked: true,
    regrown: true,
    pendingCleared: true
  };
  expect(result).toEqual({ iron: expected, coal: expected });
  expect(errors).toEqual([]);
});

test('ranged units of both sides use dagger damage when breaking structures', async ({ page }) => {
  const errors = await openGame(page);
  const r = await sim(page, 'rangedUnitsUseDaggersOnStructures', {});
  expect(r.playerResults).toEqual([
    { weapon: 'bow', damage: 15, arrows: 8, swingWeapon: 'dagger' },
    { weapon: 'crossbow', damage: 15, arrows: 8, swingWeapon: 'dagger' }
  ]);
  expect(r.orderedStructure).toEqual({ damage: 15, arrows: 0, swingWeapon: 'dagger' });
  expect(r.orderedOutOfRangeDamage).toBe(0);
  expect(r.enemyDamage).toEqual([
    { key: 'raider', damage: 20, weapon: 'sword' },
    { key: 'raider_fist', damage: 6, weapon: 'fist' },
    { key: 'raider_archer', damage: 15, weapon: 'dagger' }
  ]);
  expect(errors).toEqual([]);
});

test('ranged lead ignores stale movement when a target is standing still', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    const { prepareSettler } = await import('/js/domains/colony/settlers/settlers.behaviours.js');
    const { tickEnemy } = await import('/js/domains/conflict/waves/waves.behaviours.js');
    const { getProjectileAimPoint } = await import('/js/domains/conflict/combat/combat.rules.js');
    const shooter = { type: 'normal', weapon: 'bow', progression: { ranged: 10 }, x: 0, y: 0 };
    const settlerTarget = createSettler('normal', 9001, 100, 0);
    settlerTarget.moveVx = 2;
    settlerTarget.moveVy = 1;
    prepareSettler(settlerTarget, 1 / 60);
    const enemyTarget = { hp: 1, menuThreat: true, x: 100, y: 0, moveVx: 2, moveVy: 1 };
    tickEnemy(enemyTarget, 1 / 60);
    return {
      settlerAim: getProjectileAimPoint(shooter, settlerTarget, 5, 80),
      settlerPosition: { x: settlerTarget.x, y: settlerTarget.y },
      settlerVelocity: { x: settlerTarget.aimVx, y: settlerTarget.aimVy },
      enemyAim: getProjectileAimPoint(shooter, enemyTarget, 5, 80)
    };
  });
  expect(result.settlerAim).toEqual(result.settlerPosition);
  expect(result.settlerVelocity).toEqual({ x: 0, y: 0 });
  expect(result.enemyAim).toEqual({ x: 100, y: 0 });
  expect(errors).toEqual([]);
});

test('enemy movement prediction stays in projectile-step units', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(async () => {
    const { isTileBlockedForEnemyStrict, moveEntityTowards } = await import('/js/engine/movement/index.js');
    const hall = getGridPos(townHall.x, townHall.y);
    let lane = null;
    for (let gy = 2; gy < game.ROWS - 2 && !lane; gy++) {
      for (let gx = 2; gx < game.COLS - 7 && !lane; gx++) {
        if (Math.abs(gx - hall.gx) <= 3 && Math.abs(gy - hall.gy) <= 3) continue;
        if (Array.from({ length: 6 }, (_, i) => gx + i).every(x => !isTileBlockedForEnemyStrict(x, gy))) lane = { gx, gy };
      }
    }
    if (!lane) throw new Error('No clear lane to check enemy movement prediction');
    const enemy = createConfiguredEnemy({ x: lane.gx * TILE_SIZE + 15, y: lane.gy * TILE_SIZE + 15 }, 'raider_archer');
    const startX = enemy.x, startY = enemy.y;
    moveEntityTowards(enemy, startX + TILE_SIZE * 5, startY, enemy.speed, true, 1 / 60);
    return { dx: enemy.x - startX, aimVx: enemy.aimVx, aimVy: enemy.aimVy };
  });
  expect(result.dx).toBeGreaterThan(0);
  expect(result.aimVx).toBeCloseTo(result.dx);
  expect(result.aimVy).toBeCloseTo(0);
});

test('settlers route around a wall while an enemy is breaking through it', async ({ page }) => {
  const errors = await openGame(page);
  const r = await sim(page, 'holdsBehindBreachedWall', {});
  expect(r).toEqual({ movedAroundWall: true, enemyTouchesWall: true });
  expect(errors).toEqual([]);
});

test('enemy building strikes play the swing sound', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await sim(page, 'enemyBuildingBreakSound', {});
  expect(r).toEqual({ buildingDamaged: true, soundPlayed: true });
  expect(errors).toEqual([]);
});
