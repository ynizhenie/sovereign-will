import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

test('ruins spawn a dormant golem; collecting a cache wakes it to attack nearby units', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('ancient-golem-ruins');
    const golems = game.enemies.filter(enemy => enemy.ancientStoneGolem);
    const caches = game.loot.filter(item => item.ruinCache);
    const ruinIds = [...new Set(caches.map(cache => cache.ruinId))];
    const matched = ruinIds.every(id => golems.filter(golem => golem.ruinId === id).length === 1);
    const golem = golems.find(enemy => enemy.ruinId === caches[0]?.ruinId);
    const cache = caches.find(item => item.ruinId === golem?.ruinId);
    const settler = game.settlers[0];
    if (!golem || !cache || !settler) return { count: golems.length, ruinCount: ruinIds.length, matched };

    const original = { x: golem.x, y: golem.y, hp: settler.hp };
    settler.x = golem.x + 20;
    settler.y = golem.y;
    const canCollect = canSettlerHarvest(settler, cache, { resourceKind: new Map([[cache, 'loot']]) });
    tickEnemies(0.1);
    const dormant = { active: golem.golemActive, asleep: golem.asleep, moved: golem.x !== original.x || golem.y !== original.y,
      hurt: settler.hp < original.hp };
    const originalFillRect = ctx.fillRect;
    let dormantHealthBars = 0, activeHealthBars = 0;
    ctx.fillRect = function (...args) {
      if (this.fillStyle === '#e74c3c') {
        if (golem.golemActive) activeHealthBars++;
        else dormantHealthBars++;
      }
      return originalFillRect.apply(this, args);
    };
    try {
      drawEnemy(golem);
      game.waveNum = 20;
      finishHarvest(settler, cache, 'loot');
      drawEnemy(golem);
    } finally {
      ctx.fillRect = originalFillRect;
    }
    for (let i = 0; i < 20; i++) tickEnemies(0.1);
    golem.golemActive = false;
    golem.asleep = true;
    damageEnemy(golem, 1);
    return {
      count: golems.length,
      ruinCount: ruinIds.length,
      matched,
      canCollect,
      dormant,
      healthBars: { dormant: dormantHealthBars, active: activeHealthBars },
      activationWave: golem.golemActivationWave,
      level: golem.level,
      maxHp: golem.maxHp,
      awake: golem.golemActive && !golem.asleep,
      attacked: settler.hp < original.hp,
      attackWake: golem.golemActive && !golem.asleep
    };
  });

  expect(result.count).toBeGreaterThan(0);
  expect(result.count).toBe(result.ruinCount);
  expect(result.matched).toBe(true);
  expect(result.canCollect).toBe(true);
  expect(result.dormant).toEqual({ active: false, asleep: true, moved: false, hurt: false });
  expect(result.healthBars).toEqual({ dormant: 0, active: 1 });
  expect(result.activationWave).toBe(20);
  expect(result.level).toBe(2);
  expect(result.maxHp).toBe(385);
  expect(result.awake).toBe(true);
  expect(result.attacked).toBe(true);
  expect(result.attackWake).toBe(true);
  expect(errors).toEqual([]);
});

test('a ruin golem gets the current wave level once it activates', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('ancient-golem-wave-level');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    const baseMaxHp = golem.maxHp;
    game.waveNum = 20;
    damageEnemy(golem, 1);
    tickEnemies(0.1);
    const activated = { wave: golem.golemActivationWave, level: golem.level, maxHp: golem.maxHp };
    const worker = game.settlers[0];
    worker.x = golem.x + 10;
    worker.y = golem.y;
    golem.golemTarget = worker;
    golem.golemAttackCooldown = 0;
    tickEnemies(0.1);
    const strikeCooldown = golem.golemAttackCooldown;
    game.waveNum = 30;
    damageEnemy(golem, 1);
    tickEnemies(0.1);
    return {
      baseMaxHp,
      activated,
      strikeCooldown,
      expectedCooldown: GAME_CONFIG.ruins.golem.strikeCooldown /
        (1 + GAME_CONFIG.unitProgression.attackSpeedBonus[1]),
      laterLevel: golem.level,
      laterMaxHp: golem.maxHp,
      applied: golem.golemLevelApplied
    };
  });
  expect(result.activated).toEqual({ wave: 20, level: 2, maxHp: result.baseMaxHp + 25 });
  expect(result.strikeCooldown).toBeCloseTo(result.expectedCooldown, 5);
  expect(result.laterLevel).toBe(2);
  expect(result.laterMaxHp).toBe(result.activated.maxHp);
  expect(result.applied).toBe(true);
  expect(errors).toEqual([]);
});

test('stone golems do not speak on either side', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    const player = createSettler('big', 1, 300, 300, { ancientStoneGolem: true });
    const enemy = createConfiguredEnemy({ x: 340, y: 300 }, 'ancient_stone_golem', 'big');
    const playerSpoke = speak(player, 'humans', 'charge', true);
    const enemySpoke = speak(enemy, 'humans', 'charge', true);
    player.say = enemy.say = { text: '...', until: game.pathTick + 100 };
    const originalFillText = ctx.fillText;
    let speechBubbles = 0;
    ctx.fillText = function (...args) { speechBubbles++; return originalFillText.apply(this, args); };
    try {
      drawSpeech(ctx, player, player.y);
      drawSpeech(ctx, enemy, enemy.y);
    } finally {
      ctx.fillText = originalFillText;
    }
    return { playerSpoke, enemySpoke, playerHasSpeech: !!player.say, enemyHasSpeech: !!enemy.say, speechBubbles };
  });
  expect(result).toEqual({
    playerSpoke: false, enemySpoke: false, playerHasSpeech: true, enemyHasSpeech: true, speechBubbles: 0
  });
  expect(errors).toEqual([]);
});

test('workers do not taunt a dormant ruin golem', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    const worker = createSettler('normal', 9004, 300, 300);
    const dormantGolem = createConfiguredEnemy({ x: 340, y: 300 }, 'ancient_stone_golem', 'big');
    dormantGolem.ancientStoneGolem = true;
    dormantGolem.golemActive = false;
    return { taunted: tauntOnSight(worker, dormantGolem), said: !!worker.say };
  });
  expect(result).toEqual({ taunted: false, said: false });
  expect(errors).toEqual([]);
});

test('a ruin golem guards seven tiles and workers retaliate when it attacks', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('ancient-golem-guard-radius');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    const worker = createSettler('normal', 9001, 1500, 1500);
    game.settlers = [worker];
    game.enemies = [golem];
    golem.golemHome = { x: 1500, y: 1500 };
    golem.x = golem.golemHome.x;
    golem.y = golem.golemHome.y;
    golem.golemActive = true;
    golem.asleep = false;
    golem.golemTarget = null;
    golem.golemAggroTarget = null;
    golem.struckBy = null;
    golem.struckTick = -Infinity;

    worker.x = golem.golemHome.x + 6 * TILE_SIZE;
    worker.y = golem.golemHome.y;
    tickEnemies(1 / 60);
    const targetsAtSixTiles = golem.golemTarget === worker;

    golem.x = golem.golemHome.x;
    golem.golemTarget = null;
    worker.x = golem.golemHome.x + 8 * TILE_SIZE;
    tickEnemies(1 / 60);
    const targetsAtEightTiles = golem.golemTarget === worker;

    golem.golemTarget = null;
    golem.hp = golem.maxHp - 10;
    tickEnemies(1);
    const healedWithoutTargets = golem.hp > golem.maxHp - 10;
    const hpBeforeNearbyTarget = golem.hp = golem.maxHp - 10;
    worker.x = golem.golemHome.x + 6 * TILE_SIZE;
    tickEnemies(1);
    const healedWithNearbyTarget = golem.hp > hpBeforeNearbyTarget;

    golem.x = golem.golemHome.x;
    golem.golemTarget = null;
    worker.x = golem.x + 40;
    worker.y = golem.y;
    worker.path = [];
    worker.pathTarget = { x: golem.x + 100, y: golem.y };
    damageSettler(worker, 1, golem);
    tickSettlers(1 / 60);
    const didNotFightWhilePathWasClear = worker.fightTarget !== golem;

    worker.fightTarget = null;
    worker.path = [];
    worker.pathTarget = { x: golem.x - 100, y: golem.y };
    damageSettler(worker, 1, golem);
    tickSettlers(1 / 60);
    return {
      radius: GAME_CONFIG.ruins.golem.activationRadiusTiles,
      targetsAtSixTiles, targetsAtEightTiles,
      healedWithoutTargets, healedWithNearbyTarget,
      didNotFightWhilePathWasClear,
      retaliated: worker.fightTarget === golem
    };
  });
  expect(result).toEqual({
    radius: 7, targetsAtSixTiles: true, targetsAtEightTiles: false,
    healedWithoutTargets: true, healedWithNearbyTarget: false,
    didNotFightWhilePathWasClear: true, retaliated: true
  });
  expect(errors).toEqual([]);
});

test('a dead ruin golem leaves 3-5 stones but has no corpse or battle drop', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    window.sim.start('ancient-golem-stone-drop');
    const makeDeadGolem = () => {
      const golem = createConfiguredEnemy({ x: 600, y: 600 }, 'ancient_stone_golem', 'big');
      Object.assign(golem, { ancientStoneGolem: true, golemActive: true, hp: 0 });
      return golem;
    };

    game.gameMode = 'endless';
    game.plagueMode = false;
    game.loot = [];
    game.corpses = [];
    game.enemies = [makeDeadGolem()];
    removeDeadEnemies();
    const endless = {
      stones: game.loot.reduce((sum, pile) => sum + (pile.yield?.stone || 0), 0),
      drops: game.loot.length,
      corpses: game.corpses.length
    };

    game.gameMode = 'battle';
    game.loot = [];
    game.corpses = [];
    game.enemies = [makeDeadGolem()];
    removeDeadEnemies();
    const enemyBattle = { drops: game.loot.length, corpses: game.corpses.length };

    game.loot = [];
    game.corpses = [];
    const playerGolem = createSettler('big', 9003, 600, 600, { ancientStoneGolem: true });
    Object.assign(playerGolem, { ancientStoneGolem: true, golemActive: true, hp: 0 });
    game.settlers = [playerGolem];
    removeDeadSettlers();
    return { endless, enemyBattle, playerBattle: { drops: game.loot.length, corpses: game.corpses.length } };
  });
  expect(result.endless.stones).toBeGreaterThanOrEqual(3);
  expect(result.endless.stones).toBeLessThanOrEqual(5);
  expect(result.endless).toMatchObject({ drops: 1, corpses: 0 });
  expect(result.enemyBattle).toEqual({ drops: 0, corpses: 0 });
  expect(result.playerBattle).toEqual({ drops: 0, corpses: 0 });
  expect(errors).toEqual([]);
});

test('a ruin golem does not start combat music', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    window.sim.start('ancient-golem-music');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    game.gameMode = 'endless';
    game.plagueMode = false;
    game.wavePreparation = null;
    game.enemies = [golem];
    game.enemyTents = [];
    game.enemyTentBlueprints = [];
    golem.golemActive = false;
    musicPick.fighting = false;
    musicMix();
    const dormantFighting = musicPick.fighting;
    golem.golemActive = true;
    musicMix();
    const activeFighting = musicPick.fighting;
    return { dormantFighting, activeFighting };
  });
  expect(result).toEqual({ dormantFighting: false, activeFighting: false });
  expect(errors).toEqual([]);
});

test('workers skip resources in an active golem guard area unless they are marked', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    window.sim.start('ancient-golem-resource-avoidance');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    const worker = createSettler('normal', 9002, townHall.x, townHall.y);
    game.settlers = [worker];
    game.enemies = [golem];
    for (const list of ['trees', 'cacti', 'boulders', 'ruinWalls', 'grassList', 'berryBushes', 'sticks', 'pebbles',
      'logs', 'loot', 'ironOres', 'coalOres', 'naturalRocks', 'farmPlots', 'boars']) game[list] = [];
    golem.golemHome = { x: townHall.x, y: townHall.y };
    golem.x = townHall.x;
    golem.y = townHall.y;
    golem.golemActive = false;
    const resource = { x: townHall.x + 60, y: townHall.y, hp: 1, maxHp: 1, priority: 0 };
    game.sticks.push(resource);

    game.pathTick++;
    const availableWhileDormant = pickResourceToHarvest(worker, createSettlerTick(1 / 60)) === resource;
    golem.golemActive = true;
    worker.pickedRes = null;
    game.pathTick++;
    const availableAutomatically = pickResourceToHarvest(worker, createSettlerTick(1 / 60)) === resource;
    resource.priority = 1;
    game.pathTick += 10;
    const availableWhenMarked = pickResourceToHarvest(worker, createSettlerTick(1 / 60)) === resource;
    return { availableWhileDormant, availableAutomatically, availableWhenMarked };
  });
  expect(result).toEqual({ availableWhileDormant: true, availableAutomatically: false, availableWhenMarked: true });
  expect(errors).toEqual([]);
});

test('boars do not spawn inside generated ruins', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    window.sim.start('ancient-golem-boar-spawn');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem?.ruinBounds) throw new Error('No generated ruin bounds');
    const inside = point => point.x >= golem.ruinBounds.x0 && point.x < golem.ruinBounds.x1 &&
      point.y >= golem.ruinBounds.y0 && point.y < golem.ruinBounds.y1;
    const generatedInside = game.boars.some(inside);
    game.enemies = [];
    const forcedSpawn = spawnResource('boar', null, null, 180, () => golem.golemHome);
    return { generatedInside, forcedSpawn: !!forcedSpawn, spawnedInside: game.boars.some(inside) };
  });
  expect(result).toEqual({ generatedInside: false, forcedSpawn: false, spawnedInside: false });
  expect(errors).toEqual([]);
});
