import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

test('desert ruins and their golems receive one of two matching desert styles', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    game.gameMode = 'endless';
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('ancient-golem-desert-ruins');
    for (const list of ['waterTiles', 'desertTiles', 'buildings', 'blueprints', 'enemyTents', 'ironOres', 'coalOres',
      'naturalRocks', 'editorOutposts', 'boars', 'loot', 'corpses', 'settlers', 'enemies', 'enemyCamps', 'ruinWalls']) {
      game[list] = [];
    }
    game.enemyCamp = null;
    const desertMarker = { x: 35 * TILE_SIZE + 15, y: 35 * TILE_SIZE + 15, ruinShape: 0 };
    const ordinaryMarker = { x: 96 * TILE_SIZE + 15, y: 96 * TILE_SIZE + 15, ruinShape: 0 };
    const edgeMarker = { x: 70 * TILE_SIZE + 15, y: 30 * TILE_SIZE + 15, ruinShape: 0 };
    game.desertRegion = null;
    for (const [marker, omitCenter] of [[desertMarker, false], [edgeMarker, true]]) {
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (omitCenter && dx === 0 && dy === 0) continue;
        game.desertTiles.push({
          x: marker.x + dx * TILE_SIZE,
          y: marker.y + dy * TILE_SIZE
        });
      }
    }
    resetTileIndex();
    const { placeRuinsAt } = await import('/js/domains/world/world.generator.js');
    placeRuinsAt([desertMarker, ordinaryMarker, edgeMarker]);
    const ruins = [desertMarker, ordinaryMarker, edgeMarker].map(marker => {
      const golem = game.enemies.find(enemy => enemy.ancientStoneGolem &&
        Math.hypot(enemy.golemHome.x - marker.x, enemy.golemHome.y - marker.y) < 20 * TILE_SIZE);
      if (!golem) throw new Error('Expected a golem at each test ruin');
      const walls = game.ruinWalls.filter(wall => wall.ruinId === golem.ruinId);
      return {
        golemDesertVariant: golem.golemDesertVariant ?? null,
        wallVariants: [...new Set(walls.map(wall => wall.ruinDesertVariant))],
        mossyWalls: walls.filter(wall => wall.ruinMossy).length
      };
    });
    return ruins;
  });
  expect([0, 1]).toContain(result[0].golemDesertVariant);
  expect(result[0].wallVariants).toEqual([result[0].golemDesertVariant]);
  expect(result[0].mossyWalls).toBe(0);
  expect(result[1].golemDesertVariant).toBeNull();
  expect(result[1].wallVariants).toEqual([null]);
  expect([0, 1]).toContain(result[2].golemDesertVariant);
  expect(result[2].wallVariants).toEqual([result[2].golemDesertVariant]);
  expect(result[2].mossyWalls).toBe(0);
  expect(errors).toEqual([]);
});

test('a water-forced starting ruin creates an irregular one-tile island in the configured biome', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    game.gameMode = 'endless';
    mapSettings = { cols: 80, rows: 80 };
    window.sim.start('ruin-sandy-island');
    game.gameMode = 'endless';
    game.ruinCount = 1;
    const { generateMapSteps } = await import('/js/domains/world/world.generator.js');
    const generation = generateMapSteps();
    for (let i = 0; i < 6; i++) generation.next();

    Object.assign(GAME_CONFIG.continent, { desert: 0, savanna: 0, forest: 1, mountains: 0 });
    GAME_CONFIG.continent.grow.forest.tree = 1;
    game.buildings = [];
    game.blueprints = [];
    game.enemyTents = [];
    game.enemyCamps = [];
    game.enemyCamp = null;
    game.ironOres = [];
    game.coalOres = [];
    game.naturalRocks = [];
    game.editorOutposts = [];
    game.boars = [];
    game.loot = [];
    game.corpses = [];
    game.enemies = [];
    game.settlers = [];
    game.trees = [];
    game.desertTiles = [];
    game.savannaTiles = [];
    game.beachTiles = [];
    game.waterTiles = [];
    for (let gy = 1; gy < game.ROWS - 1; gy++) for (let gx = 1; gx < game.COLS - 1; gx++) {
      const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
      if (!isWithinTownHallResourceBuffer(x, y)) {
        game.waterTiles.push({
          x, y, isFishing: false, fishTimer: 0,
          fishCount: GAME_CONFIG.fishing.fishCapacity, fishRegrowTimer: 0
        });
      }
    }
    resetTileIndex();
    generation.next();

    const wall = game.ruinWalls[0];
    if (!wall) throw new Error('Expected the starting ruin to spawn');
    const bounds = wall.ruinBounds;
    const ruinX0 = bounds.x0 / TILE_SIZE, ruinX1 = bounds.x1 / TILE_SIZE;
    const ruinY0 = bounds.y0 / TILE_SIZE, ruinY1 = bounds.y1 / TILE_SIZE;
    const waterInRuin = game.waterTiles.some(tile => {
      const { gx, gy } = getGridPos(tile.x, tile.y);
      return gx >= ruinX0 && gx < ruinX1 && gy >= ruinY0 && gy < ruinY1;
    });
    const fringe = new Set();
    for (let gx = ruinX0; gx < ruinX1; gx++) {
      fringe.add(`${gx},${ruinY0 - 1}`);
      fringe.add(`${gx},${ruinY1}`);
    }
    for (let gy = ruinY0; gy < ruinY1; gy++) {
      fringe.add(`${ruinX0 - 1},${gy}`);
      fringe.add(`${ruinX1},${gy}`);
    }
    const water = new Set(game.waterTiles.map(tile => {
      const { gx, gy } = getGridPos(tile.x, tile.y);
      return `${gx},${gy}`;
    }));
    const fringeLandCount = [...fringe].filter(key => !water.has(key)).length;
    const beachNearRuin = game.beachTiles.some(tile => {
      const { gx, gy } = getGridPos(tile.x, tile.y);
      return gx >= ruinX0 - 1 && gx <= ruinX1 && gy >= ruinY0 - 1 && gy <= ruinY1;
    });
    const desertOnIsland = game.desertTiles.some(tile => {
      const { gx, gy } = getGridPos(tile.x, tile.y);
      return gx >= ruinX0 - 1 && gx <= ruinX1 && gy >= ruinY0 - 1 && gy <= ruinY1;
    });
    const beachTiles = new Set(game.beachTiles.map(tile => {
      const { gx, gy } = getGridPos(tile.x, tile.y);
      return `${gx},${gy}`;
    }));
    const treesOnBeach = game.trees.filter(tree => {
      const { gx, gy } = getGridPos(tree.x, tree.y);
      return gx >= ruinX0 - 1 && gx <= ruinX1 && gy >= ruinY0 - 1 && gy <= ruinY1 &&
        beachTiles.has(`${gx},${gy}`) && !tree.palm;
    }).length;
    const savannaOnIsland = game.savannaTiles.some(tile => {
      const { gx, gy } = getGridPos(tile.x, tile.y);
      return gx >= ruinX0 - 1 && gx <= ruinX1 && gy >= ruinY0 - 1 && gy <= ruinY1;
    });
    return {
      waterInRuin, fringeLandCount, fringeCellCount: fringe.size, beachNearRuin,
      desertOnIsland, savannaOnIsland, treesOnBeach, golem: game.enemies.some(enemy => enemy.ruinId === wall.ruinId)
    };
  });
  expect(result.waterInRuin).toBe(false);
  expect(result.fringeLandCount).toBeGreaterThan(0);
  expect(result.fringeLandCount).toBeLessThan(result.fringeCellCount);
  expect(result.beachNearRuin).toBe(true);
  expect(result.desertOnIsland).toBe(false);
  expect(result.savannaOnIsland).toBe(false);
  expect(result.treesOnBeach).toBe(0);
  expect(result.golem).toBe(true);
  expect(errors).toEqual([]);
});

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
    const activationSpeech = golem.say?.text ?? null;
    const activationSpoken = !!golem.golemActivationSpoken;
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
      activationSpeech,
      activationSpoken,
      reactivationKeepsSpeech: golem.say?.text === activationSpeech,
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
  expect(result.activationSpeech).toBeTruthy();
  expect(result.activationSpoken).toBe(true);
  expect(result.reactivationKeepsSpeech).toBe(true);
  expect(result.level).toBe(2);
  expect(result.maxHp).toBe(425);
  expect(result.awake).toBe(true);
  expect(result.attacked).toBe(true);
  expect(result.attackWake).toBe(true);
  expect(errors).toEqual([]);
});

test('a dormant ruin golem still casts a shadow', async ({ page }) => {
  const errors = await openGame(page);
  const shadows = await page.evaluate(async () => {
    const { drawFigureShadows } = await import('/js/domains/colony/settlers/index.js');
    game.gameMode = 'endless';
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('dormant-golem-shadow');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    const sleepingSettler = createSettler('normal', 9005, golem.x + 30, golem.y);
    golem.asleep = true;
    sleepingSettler.asleep = true;
    const originalEllipse = Path2D.prototype.ellipse;
    let ellipses = 0;
    Path2D.prototype.ellipse = function (...args) {
      ellipses++;
      return originalEllipse.apply(this, args);
    };
    try {
      drawFigureShadows([golem, sleepingSettler], {
        x0: golem.x - 100, y0: golem.y - 100, x1: golem.x + 100, y1: golem.y + 100
      });
    } finally {
      Path2D.prototype.ellipse = originalEllipse;
    }
    return ellipses;
  });
  expect(shadows).toBe(1);
  expect(errors).toEqual([]);
});

test('opening a ruin cache takes time before the golem wakes', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    const { workResource } = await import('/js/domains/economy/gathering/gathering.behaviours.js');
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('ancient-golem-cache-open-time');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    const cache = game.loot.find(item => item.ruinCache && item.ruinId === golem?.ruinId);
    if (!golem || !cache) throw new Error('No matching ruin cache and golem');
    const worker = createSettler('normal', 9001, cache.x, cache.y);
    game.settlers = [worker];
    game.enemies = [golem];
    game.loot = [cache];
    Object.assign(cache, { yield: { stone: 1 }, items: [], harvestProgress: 0 });
    Object.assign(golem, { golemActive: false, asleep: true });
    const duration = GAME_CONFIG.ruins.loot.openSeconds;
    workResource(worker, cache, { dt: duration / 2, resourceKind: new Map([[cache, 'loot']]) });
    const halfway = {
      stillThere: game.loot.includes(cache),
      progress: cache.harvestProgress,
      hp: cache.hp,
      golemActive: golem.golemActive
    };
    workResource(worker, cache, { dt: duration / 2, resourceKind: new Map([[cache, 'loot']]) });
    const regularLoot = { x: cache.x, y: cache.y, yield: { stone: 1 } };
    worker.carrying = null;
    game.loot = [regularLoot];
    workResource(worker, regularLoot, { dt: 0.1, resourceKind: new Map([[regularLoot, 'loot']]) });
    return {
      halfway,
      removed: !game.loot.includes(cache),
      regularLootRemovedImmediately: !game.loot.includes(regularLoot),
      golemAwake: golem.golemActive && !golem.asleep,
      carriedStone: worker.carrying?.type === 'stone' ? worker.carrying.amount : 0
    };
  });
  expect(result.halfway).toEqual({ stillThere: true, progress: 1, hp: 0.5, golemActive: false });
  expect(result.removed).toBe(true);
  expect(result.regularLootRemovedImmediately).toBe(true);
  expect(result.golemAwake).toBe(true);
  expect(result.carriedStone).toBe(1);
  expect(errors).toEqual([]);
});

test('a ruin golem sometimes stuns the target for two seconds', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    const { drawMoraleMarks } = await import('/js/domains/conflict/morale/morale.draw.js');
    const { isStunned } = await import('/js/domains/conflict/morale/morale.rules.js');
    window.sim.start('ancient-golem-stun');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    const target = createSettler('normal', 9108, townHall.x + 6 * TILE_SIZE, townHall.y);
    game.settlers = [target];
    game.enemies = [golem];
    game.boars = [];
    golem.x = target.x - 20;
    golem.y = target.y;
    Object.assign(golem, {
      golemActive: true,
      asleep: false,
      golemLevelApplied: true,
      golemHome: { x: golem.x, y: golem.y },
      golemAttackCooldown: 0
    });

    game.worldSeed.setState(1);
    tickEnemies(0.01);
    const stunTicks = target.stunnedUntil - game.pathTick;
    const frozen = isStunned(target);
    const originalStroke = ctx.stroke;
    let stunMarks = 0;
    ctx.stroke = function (...args) {
      if (ctx.strokeStyle === '#858b90') stunMarks++;
      return originalStroke.apply(this, args);
    };
    try {
      drawMoraleMarks();
    } finally {
      ctx.stroke = originalStroke;
    }

    delete target.stunnedUntil;
    golem.golemAttackCooldown = 0;
    game.worldSeed.setState(0x80000000);
    tickEnemies(0.01);
    const noStunOnFailedRoll = target.stunnedUntil === undefined;
    return { stunTicks, frozen, stunMarks, noStunOnFailedRoll };
  });
  expect(result).toEqual({ stunTicks: 120, frozen: true, stunMarks: 1, noStunOnFailedRoll: true });
  expect(errors).toEqual([]);
});

test('speech bubbles are hidden while a unit is stunned by a golem or ghost', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    const { drawSpeech } = await import('/js/domains/colony/settlers/settlers.voices.js');
    window.sim.start('stunned-unit-no-speech');
    const unit = createSettler('normal', 9111, townHall.x + 120, townHall.y);
    unit.say = { text: 'Wait!', until: game.pathTick + 100 };
    const originalFillText = ctx.fillText;
    let textDraws = 0;
    ctx.fillText = function (...args) { textDraws++; return originalFillText.apply(this, args); };
    const countSpeech = () => {
      const before = textDraws;
      drawSpeech(ctx, unit, unit.y);
      return textDraws - before;
    };
    try {
      const visibleBeforeStun = countSpeech();
      unit.stunnedUntil = game.pathTick + 100;
      const hiddenByGolemStun = countSpeech();
      delete unit.stunnedUntil;
      unit.ghostStunnedUntil = game.pathTick + 100;
      const hiddenByGhostStun = countSpeech();
      delete unit.ghostStunnedUntil;
      const visibleAfterStun = countSpeech();
      return { visibleBeforeStun, hiddenByGolemStun, hiddenByGhostStun, visibleAfterStun };
    } finally {
      ctx.fillText = originalFillText;
    }
  });
  expect(result).toEqual({ visibleBeforeStun: 1, hiddenByGolemStun: 0, hiddenByGhostStun: 0, visibleAfterStun: 1 });
  expect(errors).toEqual([]);
});

test('stone golems do not bleed when hurt', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    const { bodyBloodAlpha, bleed } = await import('/js/domains/conflict/combat/combat.rules.js');
    window.sim.start('ancient-golem-no-blood');
    const playerGolem = createSettler('big', 9110, townHall.x + 120, townHall.y, { ancientStoneGolem: true });
    const attacker = createConfiguredEnemy({ x: playerGolem.x + 20, y: playerGolem.y }, 'raider');
    const enemyGolem = createConfiguredEnemy({ x: townHall.x + 180, y: townHall.y }, 'ancient_stone_golem', 'big');
    game.settlers = [playerGolem];
    game.enemies = [attacker, enemyGolem];
    game.bloodSplats = [];
    damageSettler(playerGolem, 10, attacker);
    bleed(enemyGolem, playerGolem);
    return {
      playerBloodAge: playerGolem.bloodAge,
      enemyBloodAge: enemyGolem.bloodAge,
      playerBloodAlpha: bodyBloodAlpha(playerGolem),
      enemyBloodAlpha: bodyBloodAlpha(enemyGolem),
      splats: game.bloodSplats.length
    };
  });
  expect(result).toEqual({
    playerBloodAge: undefined,
    enemyBloodAge: undefined,
    playerBloodAlpha: 0,
    enemyBloodAlpha: 0,
    splats: 0
  });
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

test('stone golems have no morale and cannot panic', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    window.sim.start('ancient-golem-no-morale');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    golem.morale = 0;
    golem.panic = true;
    damageEnemy(golem, 1);
    window.sim.run(0.1);
    return {
      hasMorale: Object.prototype.hasOwnProperty.call(golem, 'morale'),
      hasPanic: Object.prototype.hasOwnProperty.call(golem, 'panic')
    };
  });
  expect(result).toEqual({ hasMorale: false, hasPanic: false });
  expect(errors).toEqual([]);
});

test('a ruin golem outside the player territory can be marked for attack', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('ancient-golem-outside-territory');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    const worker = createSettler('normal', 9002, townHall.x, townHall.y);
    Object.assign(worker, { role: 'soldier', weapon: 'sword' });
    game.settlers = [worker];
    game.enemies = [golem];
    const { inTerritory } = await import('/js/domains/world/index.js');
    const { getReachDistanceToResource, getSettlerReach } = await import('/js/engine/movement/index.js');
    const candidates = [];
    for (let gy = 0; gy < game.ROWS; gy++) for (let gx = 0; gx < game.COLS; gx++) {
      const point = { x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 };
      if (!inTerritory(point.x, point.y)) candidates.push(point);
    }
    candidates.sort((a, b) => Math.hypot(a.x - townHall.x, a.y - townHall.y) -
      Math.hypot(b.x - townHall.x, b.y - townHall.y));
    const source = { ...worker, path: null, pathTarget: null, raftTrip: null, onRaft: false };
    const target = candidates.find(point => getReachDistanceToResource(getSettlerReach(source), point) !== Infinity);
    if (!target) throw new Error('No reachable tile outside player territory');
    golem.x = target.x;
    golem.y = target.y;
    if (inTerritory(golem.x, golem.y)) throw new Error('Expected the generated golem outside player territory');
    const { handleCanvasClick } = await import('/js/ui/map-input.js');
    game.selectedSettler = worker;
    game.buildMode = 'interact';
    mouse.x = golem.x;
    mouse.y = golem.y;
    handleCanvasClick();
    return {
      outside: !inTerritory(golem.x, golem.y),
      marked: !!golem.markedTarget,
      orderedToAttack: worker.orderTarget === golem,
      blocked: golem.unreachableOrderBlocked === true
    };
  });
  expect(result).toEqual({ outside: true, marked: true, orderedToAttack: true, blocked: false });
  expect(errors).toEqual([]);
});

test('selected settlers cannot be ordered through sealed ruin walls to a golem', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    window.sim.start('ancient-golem-ruin-wall-attack');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    const grid = getGridPos(townHall.x + 4 * TILE_SIZE, townHall.y);
    const centre = { x: grid.gx * TILE_SIZE + 15, y: grid.gy * TILE_SIZE + 15 };
    const walls = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (Math.abs(dx) === 1 || Math.abs(dy) === 1) {
        walls.push({ x: (grid.gx + dx) * TILE_SIZE + 15, y: (grid.gy + dy) * TILE_SIZE + 15 });
      }
    }
    const worker = createSettler('normal', 9003, centre.x - 3 * TILE_SIZE, centre.y);
    Object.assign(worker, { role: 'soldier', weapon: 'sword' });
    const nearbyWorker = createSettler('normal', 9006, centre.x + 5, centre.y);
    game.settlers = [worker, nearbyWorker];
    game.enemies = [golem];
    Object.assign(golem, { x: centre.x, y: centre.y, golemActive: true, asleep: false });
    game.ruinWalls = walls;
    resetTileIndex();
    const { commandTap } = await import('/js/domains/conflict/combat/combat.orders.js');
    commandTap([worker], golem.x, golem.y);
    const unreachableOrderIgnored = worker.orderTarget !== golem;
    const { hasMeleeReach } = await import('/js/domains/conflict/combat/combat.rules.js');
    const { inTerritory } = await import('/js/domains/world/index.js');
    game.buildMode = 'interact';
    game.selectedSettler = worker;
    mouse.x = golem.x;
    mouse.y = golem.y;
    const { handleCanvasClick } = await import('/js/ui/map-input.js');
    handleCanvasClick();
    const selectedClickMarkedUnavailable = worker.orderTarget !== golem && golem.markedTarget &&
      golem.unreachableOrderBlocked === true;
    golem.markedTarget = true;
    const hpBefore = golem.hp;
    const canHitThroughWall = hasMeleeReach(worker, golem);
    let maxStep = 0, crossedWall = false, previous = { x: worker.x, y: worker.y };
    window.sim.run(2, { each: () => {
      maxStep = Math.max(maxStep, Math.hypot(worker.x - previous.x, worker.y - previous.y));
      if (Math.abs(worker.x - centre.x) < TILE_SIZE && Math.abs(worker.y - centre.y) < TILE_SIZE) crossedWall = true;
      previous = { x: worker.x, y: worker.y };
    } });
    return {
      canHitThroughWall,
      damage: hpBefore - golem.hp,
      crossedWall,
      maxStep,
      targetInTerritory: inTerritory(golem.x, golem.y),
      unreachableOrderIgnored,
      selectedClickMarkedUnavailable,
      pursued: worker.fightTarget === golem || worker.postTarget === golem,
      marked: !!golem.markedTarget
    };
  });
  expect(result.canHitThroughWall).toBe(false);
  expect(result.damage).toBe(0);
  expect(result.crossedWall).toBe(false);
  expect(result.maxStep).toBeLessThan(20);
  expect(result.targetInTerritory).toBe(true);
  expect(result.unreachableOrderIgnored).toBe(true);
  expect(result.selectedClickMarkedUnavailable).toBe(true);
  expect(result.pursued).toBe(false);
  expect(result.marked).toBe(true);
  expect(errors).toEqual([]);
});

test('a possessed settler does not walk through sealed ruin walls to an unreachable golem', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    window.sim.start('possessed-golem-behind-walls');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    const grid = getGridPos(townHall.x + 4 * TILE_SIZE, townHall.y);
    const centre = { x: grid.gx * TILE_SIZE + 15, y: grid.gy * TILE_SIZE + 15 };
    const walls = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (Math.abs(dx) === 1 || Math.abs(dy) === 1) {
        walls.push({ x: (grid.gx + dx) * TILE_SIZE + 15, y: (grid.gy + dy) * TILE_SIZE + 15 });
      }
    }
    const worker = createSettler('normal', 9005, centre.x - 3 * TILE_SIZE, centre.y);
    Object.assign(worker, { role: 'soldier', weapon: 'sword', isPossessed: true });
    game.settlers = [worker];
    game.enemies = [golem];
    Object.assign(golem, { x: centre.x, y: centre.y, golemActive: true, asleep: false });
    game.ruinWalls = walls;
    resetTileIndex();
    game.buildMode = 'interact';
    mouse.x = golem.x;
    mouse.y = golem.y;
    const { handleCanvasClick } = await import('/js/ui/map-input.js');
    handleCanvasClick();
    const start = { x: worker.x, y: worker.y };
    window.sim.run(2);
    return {
      order: worker.order?.kind || null,
      moved: Math.hypot(worker.x - start.x, worker.y - start.y) > 0,
      crossedWall: worker.x >= centre.x - TILE_SIZE / 2
    };
  });
  expect(result).toEqual({ order: null, moved: false, crossedWall: false });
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

test('workers taunt a ruin golem only while it is attacking', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    const settlers = game.settlers;
    game.settlers = [];
    game.gameMode = 'menu';
    tickVoices(100);
    game.settlers = settlers;
    game.gameMode = 'endless';
    const worker = createSettler('normal', 9004, 300, 300);
    worker.enemyKey = 'demon_imp';
    const dormantGolem = createConfiguredEnemy({ x: 340, y: 300 }, 'ancient_stone_golem', 'big');
    dormantGolem.ancientStoneGolem = true;
    dormantGolem.golemActive = false;
    const dormantTaunted = tauntOnSight(worker, dormantGolem);
    dormantGolem.golemActive = true;
    const idleTaunted = tauntOnSight(worker, dormantGolem);
    const idleSaid = !!worker.say;
    dormantGolem.attackTarget = worker;
    const attackingTaunted = tauntOnSight(worker, dormantGolem);
    return { dormantTaunted, idleTaunted, idleSaid, attackingTaunted, attackSaid: !!worker.say };
  });
  expect(result).toEqual({
    dormantTaunted: false, idleTaunted: false, idleSaid: false,
    attackingTaunted: true, attackSaid: true
  });
  expect(errors).toEqual([]);
});

test('a marked spearman holds position against an active ruin golem', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    const spearman = createSettler('normal', 91001, 900, 900);
    spearman.weapon = 'spear';
    spearman.role = 'soldier';
    spearman.hp = spearman.maxHp = 100000;
    const golem = createConfiguredEnemy({ x: 1050, y: 900 }, 'ancient_stone_golem', 'big');
    golem.ancientStoneGolem = true;
    golem.golemActive = true;
    golem.golemHome = { x: golem.x, y: golem.y };
    golem.golemAggroTarget = spearman;
    golem.golemTarget = spearman;
    golem.golemAttackCooldown = 0;
    golem.hp = golem.maxHp = 100000;
    golem.markedTarget = true;
    game.settlers = [spearman];
    game.enemies = [golem];
    let startX = spearman.x;
    let maxBacktrack = 0;
    for (let frame = 0; frame < 300; frame++) {
      tickEnemies(1 / 60);
      const tick = createSettlerTick(1 / 60);
      engageEnemy(spearman, tick, golem, null, 1 / 60);
      maxBacktrack = Math.max(maxBacktrack, Math.abs(spearman.x - startX));
    }
    return {
      moved: Math.hypot(spearman.x - startX, spearman.y - 900),
      maxBacktrack,
      distance: Math.hypot(spearman.x - golem.x, spearman.y - golem.y)
    };
  });
  expect(result.maxBacktrack).toBeLessThan(120);
  expect(result.distance).toBeGreaterThan(20);
  expect(errors).toEqual([]);
});

test('a player stone golem does not shelter from enemies in Endless', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    const golem = createSettler('big', 91002, 700, 700, { ancientStoneGolem: true });
    Object.assign(golem, {
      ancientStoneGolem: true,
      golemActive: true,
      role: 'soldier',
      weapon: 'fist',
      tool: 'none',
      hp: 100000,
      maxHp: 100000
    });
    const enemy = createConfiguredEnemy({ x: 760, y: 700 }, 'raider');
    game.gameMode = 'endless';
    game.settlers = [golem];
    game.enemies = [enemy];
    const tick = createSettlerTick(1 / 60);
    tick.defendersCount = 1;
    engageEnemy(golem, tick, enemy, null, 1 / 60);
    return {
      sheltering: golem.shelteringFromEnemy === enemy,
      movedTowardEnemy: golem.x < 700 || golem.moveVx !== 0 || golem.moveVy !== 0
    };
  });
  expect(result.sheltering).toBe(false);
  expect(errors).toEqual([]);
});

test('stone golem strike poses reset on both sides', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    const playerGolem = createSettler('big', 91003, 700, 700, { ancientStoneGolem: true });
    const enemyGolem = createConfiguredEnemy({ x: 760, y: 700 }, 'ancient_stone_golem', 'big');
    for (const golem of [playerGolem, enemyGolem]) {
      golem.ancientStoneGolem = true;
      golem.golemActive = true;
      startSwing(golem, 0.1);
      tickAnimation(golem, 0.2);
    }
    game.pathTick += 20;
    tickAnimation(playerGolem, 1 / 60);
    tickAnimation(enemyGolem, 1 / 60);
    return [
      ancientStoneGolemStrikePose(playerGolem),
      ancientStoneGolemStrikePose(enemyGolem)
    ].map(pose => pose === null);
  });
  expect(result).toEqual([true, true]);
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

test('an active ruin golem returns to its spawn when it has no target', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('ancient-golem-idle-position');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem?.golemSpawn) throw new Error('No ruin golem spawn position');
    game.enemies = [golem];
    game.settlers = [];
    const spawn = { ...golem.golemSpawn };
    Object.assign(golem, {
      golemActive: true, asleep: false, golemHome: { x: spawn.x + 5 * TILE_SIZE, y: spawn.y },
      x: spawn.x + TILE_SIZE, y: spawn.y, golemTarget: null, golemAggroTarget: null,
      struckBy: null, struckTick: -Infinity, path: null, pathTarget: null
    });
    tickEnemies(1 / 60);
    return { spawn, target: golem.pathTarget };
  });
  expect(result.target).toEqual(result.spawn);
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

test('workers can collect marked corpse loot in an active golem guard area', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    const { createSettlerTick } = await import('/js/domains/colony/settlers/settlers.behaviours.js');
    const { pickResourceToHarvest } = await import('/js/domains/economy/gathering/gathering.behaviours.js');
    window.sim.start('ancient-golem-marked-corpse-loot');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    const worker = createSettler('normal', 9003, townHall.x, townHall.y);
    game.settlers = [worker];
    game.enemies = [golem];
    for (const list of ['trees', 'cacti', 'boulders', 'ruinWalls', 'grassList', 'berryBushes', 'sticks', 'pebbles',
      'logs', 'ironOres', 'coalOres', 'naturalRocks', 'farmPlots', 'boars']) game[list] = [];
    golem.golemHome = { x: townHall.x, y: townHall.y };
    golem.x = townHall.x;
    golem.y = townHall.y;
    golem.golemActive = true;
    const pile = { x: townHall.x + 60, y: townHall.y, hp: 1, maxHp: 1, yield: { herbs: 1 }, items: [], corpseDropAge: 0, priority: 0 };
    game.loot = [pile];

    game.pathTick++;
    const availableAutomatically = pickResourceToHarvest(worker, createSettlerTick(1 / 60)) === pile;
    pile.priority = 1;
    worker.pickedRes = null;
    worker.markTarget = null;
    game.pathTick += 10;
    const availableWhenMarked = pickResourceToHarvest(worker, createSettlerTick(1 / 60)) === pile;
    return { availableAutomatically, availableWhenMarked };
  });
  expect(result).toEqual({ availableAutomatically: false, availableWhenMarked: true });
  expect(errors).toEqual([]);
});

test('workers build near enemies, including active golems', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    window.sim.start('ancient-golem-building');
    const golem = game.enemies.find(enemy => enemy.ancientStoneGolem);
    if (!golem) throw new Error('No generated ruin golem');
    const worker = window.sim.helpers.makeSettler(9004, townHall.x, townHall.y, { role: 'worker' });
    game.settlers = [worker];
    golem.x = worker.x + 100;
    golem.y = worker.y;
    game.enemies = [golem];
    const blueprint = createBuildingBlueprint('wall_wood', worker.x + 150, worker.y);
    blueprint.needs = {};
    game.blueprints = [blueprint];

    game.enemies = [{ x: worker.x + 100, y: worker.y, hp: 100 }];
    game.pathTick++;
    const buildsNearEnemy = build(worker, createSettlerTick(1 / 60));
    game.enemies = [golem];
    golem.golemActive = false;
    game.pathTick++;
    const buildsNearDormant = build(worker, createSettlerTick(1 / 60));
    golem.golemActive = true;
    game.pathTick++;
    const buildsNearActive = build(worker, createSettlerTick(1 / 60));
    return { buildsNearEnemy, buildsNearDormant, buildsNearActive };
  });
  expect(result).toEqual({ buildsNearEnemy: true, buildsNearDormant: true, buildsNearActive: true });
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
