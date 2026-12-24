// Who a blow hits (#144)
Object.assign(window.sim, (() => {
  const { start, run, helpers: { makeSettler, clearResources, placeBuilding, tileCenter } } = window.sim;

  // Two enemies within reach of a swordsman: one blow at the first. Returns which of them got hurt.
  function oneBlow({ seed = 'one-blow', type = 'normal' } = {}) {
    start(seed);
    const hx = townHall.x + 120, hy = townHall.y;
    const s = makeSettler(1, hx, hy, { weapon: 'sword', role: 'soldier', type });
    settlers = [s];
    enemies = [createConfiguredEnemy({ x: hx + 25, y: hy }, 'raider'), createConfiguredEnemy({ x: hx, y: hy + 25 }, 'raider')];
    performAttack(s, enemies[0].x, enemies[0].y);
    return enemies.map(en => en.hp < en.maxHp);
  }

  async function markedAttackAccessColors({ seed = 'marked-attack-access-colors' } = {}) {
    const { takeMarkedTarget } = await import('/js/domains/conflict/combat/combat.behaviours.js');
    const { drawTargetMark } = await import('/js/domains/conflict/combat/combat.draw.js');
    const { ctx } = await import('/js/engine/platform/index.js');
    const { handleCanvasClick } = await import('/js/ui/map-input.js');
    const colorOf = target => {
      const stroke = ctx.stroke;
      let color = null;
      ctx.stroke = function () { color = this.strokeStyle; return stroke.call(this); };
      drawTargetMark(target);
      ctx.stroke = stroke;
      return color;
    };
    const choose = (soldier, target) => takeMarkedTarget(soldier, { markedAssignments: new Map() });

    start(seed);
    clearResources();
    game.gameMode = 'endless';
    setTerritoryEnabled(false);
    const soldier = makeSettler(9100, townHall.x + 120, townHall.y, { weapon: 'sword', role: 'soldier' });
    const walkingTarget = createConfiguredEnemy({ x: townHall.x + 300, y: townHall.y }, 'raider');
    settlers = [soldier];
    enemies = [walkingTarget];
    resetTileIndex();
    invalidateAllPaths();
    buildMode = 'interact';
    mouse.x = walkingTarget.x; mouse.y = walkingTarget.y;
    handleCanvasClick();
    const walkingMarkedOnTap = walkingTarget.markedTarget && !walkingTarget.unreachableOrderBlocked;
    const walkingSelected = choose(soldier, walkingTarget) === walkingTarget;
    const walkingColor = colorOf(walkingTarget);

    start(`${seed}-raft`);
    clearResources();
    game.gameMode = 'endless';
    setTerritoryEnabled(false);
    for (const list of [trees, cacti, boulders, ruinWalls, grassList, berryBushes, sticks, pebbles, logs, ironOres, coalOres,
      naturalRocks, waterTiles, farmPlots, desertTiles, beachTiles, boars]) list.length = 0;
    buildings = [];
    rafts = [];
    settlers = [];
    enemies = [];
    const tileCenter = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    townHall.x = tileCenter(5, 20).x;
    townHall.y = tileCenter(5, 20).y;
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 15; gx <= 18; gx++) waterTiles.push(tileCenter(gx, gy));
    }
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    createDockRaft(dock);
    const raftSoldier = makeSettler(9101, ...Object.values(tileCenter(8, 20)), { weapon: 'sword', role: 'soldier' });
    const raftTarget = createConfiguredEnemy(tileCenter(22, 20), 'raider');
    settlers = [raftSoldier];
    enemies = [raftTarget];
    resetTileIndex();
    invalidateAllPaths();
    buildMode = 'interact';
    mouse.x = raftTarget.x; mouse.y = raftTarget.y;
    handleCanvasClick();
    const raftMarkedOnTap = raftTarget.markedTarget && raftTarget.raftRequired && !raftTarget.unreachableOrderBlocked;
    const raftSelected = choose(raftSoldier, raftTarget) === raftTarget;
    const raftColor = colorOf(raftTarget);

    start(`${seed}-blocked`);
    clearResources();
    game.gameMode = 'endless';
    setTerritoryEnabled(false);
    const blockedSoldier = makeSettler(9102, townHall.x + 120, townHall.y, { weapon: 'sword', role: 'soldier' });
    const blockedAt = getGridPos(townHall.x + 360, townHall.y);
    const blockedTarget = createConfiguredEnemy({ x: blockedAt.gx * TILE_SIZE + 15, y: blockedAt.gy * TILE_SIZE + 15 }, 'raider');
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx || dy) ruinWalls.push({ x: (blockedAt.gx + dx) * TILE_SIZE + 15, y: (blockedAt.gy + dy) * TILE_SIZE + 15 });
      }
    }
    settlers = [blockedSoldier];
    enemies = [blockedTarget];
    resetTileIndex();
    invalidateAllPaths();
    buildMode = 'interact';
    mouse.x = blockedTarget.x; mouse.y = blockedTarget.y;
    handleCanvasClick();
    const blockedOnTap = blockedTarget.markedTarget && blockedTarget.unreachableOrderBlocked;
    const blockedSelected = choose(blockedSoldier, blockedTarget) === blockedTarget;
    const blockedColor = colorOf(blockedTarget);
    setTerritoryEnabled(true);
    return {
      walking: { selected: walkingSelected, markedOnTap: walkingMarkedOnTap, color: walkingColor },
      raft: { selected: raftSelected, markedOnTap: raftMarkedOnTap, required: raftTarget.raftRequired === true, color: raftColor },
      blocked: { selected: blockedSelected, markedOnTap: blockedOnTap, inactive: blockedTarget.unreachableOrderBlocked === true, color: blockedColor }
    };
  }

  // An enemy healer by a hurt raider, no settler near: it walks up and heals it (#203)
  function enemyHealer({ seed = 'enemy-healer' } = {}) {
    start(seed);
    clearResources();
    settlers = [];
    const g = getGridPos(townHall.x, townHall.y);
    const at = (dx, dy) => ({ x: (g.gx + dx) * TILE_SIZE + 15, y: (g.gy + dy) * TILE_SIZE + 15 });
    const hurt = createConfiguredEnemy(at(-12, -10), 'raider');
    hurt.hp = 20; hurt.speed = 0;
    const medic = createConfiguredEnemy(at(-9, -10), 'raider_medic');
    enemies = [hurt, medic];
    run(4);
    return { healed: hurt.hp > 40, holdsBag: getEnemyDef(medic).tool === 'medbag' };
  }

  function enemyHealerHerbs({ seed = 'enemy-healer-herbs' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    clearResources();
    settlers = [];
    const medic = createConfiguredEnemy({ x: townHall.x + 120, y: townHall.y }, 'raider_medic');
    const hurt = createConfiguredEnemy({ x: medic.x + 20, y: medic.y }, 'raider');
    hurt.hp = 1;
    enemies = [hurt, medic];
    game.enemyTents = [{ x: medic.x, y: medic.y, hp: 60, maxHp: 60, waveActive: true }];
    game.enemyHerbStock = 0;
    medic.herbs = 1;
    tickEnemy(medic, 1.3);
    const afterUse = { herbs: medic.herbs, hp: hurt.hp };
    game.enemyHerbStock = 5;
    tickEnemy(medic, 0.1);
    const afterRefill = { herbs: medic.herbs, stock: game.enemyHerbStock };
    tickEnemy(medic, 1.3);
    return { afterUse, afterRefill, healingResumed: hurt.hp > afterUse.hp };
  }

  // A worker carrying wood home is hit: it turns on the enemy rather than walk on (#208)
  function struckWhileCarrying({ seed = 'struck-carrying' } = {}) {
    start(seed);
    clearResources();
    const w = makeSettler(1, townHall.x + 220, townHall.y, { tool: 'axe' });
    w.carrying = { type: 'wood', amount: 3 };
    settlers = [w];
    const en = createConfiguredEnemy({ x: w.x + 18, y: w.y }, 'raider');
    en.speed = 0; en.damage = 0; en.hp = en.maxHp = 1e4;
    enemies = [en];
    damageSettler(w, 1, en);
    let turned = false;
    run(1, { each: () => { if (w.activity === 'strikeBack') turned = true; } });
    return { turned, hit: en.hp < en.maxHp };
  }

  // Six swordsmen on two raiders a few steps apart: no more than three on one of them at a time, so both get
  // fought (#208)
  function meleeSlots({ seed = 'melee-slots' } = {}) {
    start(seed);
    clearResources();
    settlers = Array.from({ length: 6 }, (_, i) => makeSettler(i + 1, townHall.x - 60 + i * 20, townHall.y + 120, { weapon: 'sword', role: 'soldier', hp: 1e4, maxHp: 1e4 }));
    // the second a little farther from the town hall: everyone's first pick is the nearer one
    const make = (dx, dy) => { const en = createConfiguredEnemy({ x: townHall.x + dx, y: townHall.y + dy }, 'raider'); en.speed = 0; en.damage = 0; en.hp = en.maxHp = 1e5; en.fromWave = true; return en; };
    enemies = [make(-50, 200), make(50, 260)];
    let most = 0;
    run(8, { each: () => { waveTimer = 50; for (const en of enemies) most = Math.max(most, settlers.filter(s => Math.hypot(s.x - en.x, s.y - en.y) < 45).length); } });
    let minSpacing = Infinity;
    for (const en of enemies) {
      const fighters = settlers.filter(s => s.fightTarget === en);
      for (let i = 0; i < fighters.length; i++) {
        for (let j = i + 1; j < fighters.length; j++) {
          minSpacing = Math.min(minSpacing, Math.hypot(fighters[i].x - fighters[j].x, fighters[i].y - fighters[j].y));
        }
      }
    }
    return { most, minSpacing, bothFought: enemies.every(en => en.hp < en.maxHp) };
  }

  // Melee enemies should take spaced positions around the town hall, not shove one another into a pile
  function enemyMeleeSlots({ seed = 'enemy-melee-slots' } = {}) {
    start(seed);
    clearResources();
    settlers = [];
    const hallHp = townHall.hp;
    townHall.hp = 1e5;
    enemies = [-40, 0, 40].map(dx => {
      const en = createConfiguredEnemy({ x: townHall.x + dx, y: townHall.y + 170 }, 'raider');
      Object.assign(en, { speed: 1.1, hp: 1e5, maxHp: 1e5, fromWave: true });
      return en;
    });
    run(8, { each: () => { waveTimer = 50; } });
    let minSpacing = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      for (let j = i + 1; j < enemies.length; j++) {
        minSpacing = Math.min(minSpacing, Math.hypot(enemies[i].x - enemies[j].x, enemies[i].y - enemies[j].y));
      }
    }
    const hitHall = townHall.hp < 1e5;
    townHall.hp = hallHp;
    return { minSpacing, hitHall };
  }

  function meleeApproachWeaponRange({ seed = 'melee-approach-weapon-range' } = {}) {
    start(seed);
    clearResources();
    game.gameMode = 'battle';
    game.wavePreparation = null;
    const hall = getGridPos(townHall.x, townHall.y);
    const center = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    const startPos = center(hall.gx + 6, hall.gy);
    const targetPos = center(hall.gx + 11, hall.gy);

    const playerFighter = makeSettler(9100, startPos.x, startPos.y, {
      type: 'big', weapon: 'spear', role: 'soldier', radius: 18, visualRadius: 18, speed: 1
    });
    const playerTarget = createConfiguredEnemy(targetPos, 'raider');
    playerTarget.fromWave = true;
    settlers = [playerFighter]; enemies = [playerTarget]; buildings = [];
    resetTileIndex(); invalidateAllPaths();
    engageEnemy(playerFighter, createSettlerTick(1 / 60), playerTarget, null, 1 / 60);
    const playerRadius = playerFighter.pathTarget &&
      Math.hypot(playerFighter.pathTarget.x - playerTarget.x, playerFighter.pathTarget.y - playerTarget.y);

    const enemyFighter = createConfiguredEnemy(startPos, 'brute');
    enemyFighter.fromWave = true;
    enemyFighter.speed = 1;
    const enemyTarget = makeSettler(9101, targetPos.x, targetPos.y, {
      weapon: 'sword', role: 'soldier', speed: 1
    });
    settlers = [enemyTarget]; enemies = [enemyFighter]; buildings = [];
    resetTileIndex(); invalidateAllPaths();
    tickEnemy(enemyFighter, 1 / 60);
    const enemyRadius = enemyFighter.pathTarget &&
      Math.hypot(enemyFighter.pathTarget.x - enemyTarget.x, enemyFighter.pathTarget.y - enemyTarget.y);
    return { playerRadius, enemyRadius };
  }

  function closestMeleeTargetAfterRangedHit({ seed = 'closest-melee-after-ranged-hit' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    game.wavePreparation = null;
    clearResources();
    const soldier = makeSettler(1, townHall.x, townHall.y, { weapon: 'sword', role: 'soldier' });
    const melee = createConfiguredEnemy({ x: soldier.x + 100, y: soldier.y }, 'raider');
    const archer = createConfiguredEnemy({ x: soldier.x + 170, y: soldier.y }, 'raider_archer');
    melee.fromWave = archer.fromWave = true;
    melee.speed = archer.speed = 0;
    melee.damage = archer.damage = 0;
    settlers = [soldier];
    enemies = [melee, archer];
    damageSettler(soldier, 1, archer);
    fightEnemies(soldier, createSettlerTick(1 / 60));
    return { closest: soldier.fightTarget === melee };
  }

  function campProtection({ seed = 'camp-protection' } = {}) {
    start(seed);
    clearResources();
    const s = makeSettler(1, townHall.x + 120, townHall.y, { weapon: 'sword', role: 'soldier' });
    settlers = [s];
    enemies = [];
    const campId = 1;
    game.raidCampId = campId;
    const fire = { type: 'campfire', side: 'red', enemyCampStructure: true, campId, x: s.x + 10, y: s.y, hp: 1000, maxHp: 1000 };
    const tent = { x: s.x + 1000, y: s.y, campStructure: true, campId, markedTarget: true, hp: 1000, maxHp: 1000 };
    buildings.push(fire);
    enemyTents = [tent];
    const tick = createSettlerTick(1 / 60);
    const markedTargetIgnored = !goForMarkedTent(s, tick);
    performAttack(s, fire.x, fire.y);
    const campUntouchedOutsideRaid = fire.hp === 1000 && tent.hp === 1000;
    game.raidActive = true;
    s.attackCooldown = 0;
    performAttack(s, fire.x, fire.y);
    return { markedTargetIgnored, campUntouchedOutsideRaid, campDamageAllowedInRaid: fire.hp < 1000 };
  }

  function enemyBuildingWeaponRange({ seed = 'building-weapon-range' } = {}) {
    start(seed);
    clearResources();
    const s = makeSettler(1, townHall.x + 120, townHall.y, { weapon: 'sword', role: 'soldier', speed: 0 });
    settlers = [s];
    const enemy = createConfiguredEnemy({ x: s.x + 400, y: s.y }, 'raider');
    enemy.hp = enemy.maxHp = 1e5;
    enemies = [enemy];
    const range = getWeaponStats(s, 'combat').range;
    const wall = { type: 'wall_wood', side: 'red', x: s.x + range + 5, y: s.y, hp: 1000, maxHp: 1000 };
    buildings.push(wall);
    s.path = [{ x: wall.x, y: wall.y }];
    s.isBlockedPath = true;
    engageEnemy(s, createSettlerTick(1 / 60), enemy, null, 1 / 60);
    const noHitOutOfRange = wall.hp === 1000;
    wall.x = s.x + range - 1;
    resetTileIndex();
    s.path = [{ x: wall.x, y: wall.y }];
    s.isBlockedPath = true;
    s.attackCooldown = 0;
    engageEnemy(s, createSettlerTick(1 / 60), enemy, null, 1 / 60);
    const hitInRange = wall.hp < 1000;

    const bareHands = makeSettler(4, townHall.x + 120, townHall.y + 360, {
      weapon: 'fist', role: 'soldier', speed: 0
    });
    const bareHandsEnemy = createConfiguredEnemy({ x: bareHands.x + 400, y: bareHands.y }, 'raider');
    const fistRange = getWeaponStats(bareHands, 'combat').range;
    const fistWall = { type: 'wall_wood', side: 'red', x: bareHands.x + fistRange + 1, y: bareHands.y, hp: 1000, maxHp: 1000 };
    game.settlers = [bareHands]; game.enemies = [bareHandsEnemy]; game.buildings = [fistWall];
    bareHands.path = [{ x: fistWall.x, y: fistWall.y }];
    bareHands.isBlockedPath = true;
    resetTileIndex();
    engageEnemy(bareHands, createSettlerTick(1 / 60), bareHandsEnemy, null, 1 / 60);
    const fistNoHitOutOfRange = fistWall.hp === 1000;
    fistWall.x = bareHands.x + fistRange - 1;
    resetTileIndex();
    bareHands.attackCooldown = 0;
    bareHands.path = [{ x: fistWall.x, y: fistWall.y }];
    bareHands.isBlockedPath = true;
    engageEnemy(bareHands, createSettlerTick(1 / 60), bareHandsEnemy, null, 1 / 60);
    const fistHitInRange = fistWall.hp < 1000;

    const archer = makeSettler(2, townHall.x + 120, townHall.y + 120, {
      weapon: 'bow', role: 'archer', quiver: true, arrows: 0, speed: 0
    });
    const archerEnemy = createConfiguredEnemy({ x: archer.x + 400, y: archer.y }, 'raider');
    archerEnemy.hp = archerEnemy.maxHp = 1e5;
    const daggerRange = GAME_CONFIG.weapons.bow.dagger.range;
    const archerWall = { type: 'wall_wood', side: 'red', x: archer.x + daggerRange + 5, y: archer.y, hp: 1000, maxHp: 1000 };
    game.settlers = [archer]; game.enemies = [archerEnemy]; game.buildings = [archerWall];
    archer.path = [{ x: archerWall.x, y: archerWall.y }];
    archer.isBlockedPath = true;
    resetTileIndex();
    engageEnemy(archer, createSettlerTick(1 / 60), archerEnemy, null, 1 / 60);
    const archerNoHitOutOfRange = archerWall.hp === 1000;
    archerWall.x = archer.x + daggerRange - 1;
    resetTileIndex();
    archer.path = [{ x: archerWall.x, y: archerWall.y }];
    archer.isBlockedPath = true;
    archer.attackCooldown = 0;
    engageEnemy(archer, createSettlerTick(1 / 60), archerEnemy, null, 1 / 60);
    const rifleDaggerRange = GAME_CONFIG.weapons.rifle.dagger.range;
    const rifleman = makeSettler(5, townHall.x + 120, townHall.y + 180, {
      weapon: 'rifle', role: 'archer', rifleAmmo: 30, speed: 0
    });
    const rifleEnemy = createConfiguredEnemy({ x: rifleman.x + 400, y: rifleman.y }, 'raider');
    const rifleWall = { type: 'wall_wood', side: 'red', x: rifleman.x + rifleDaggerRange + 1, y: rifleman.y, hp: 1000, maxHp: 1000 };
    game.settlers = [rifleman]; game.enemies = [rifleEnemy]; game.buildings = [rifleWall];
    rifleman.path = [{ x: rifleWall.x, y: rifleWall.y }];
    rifleman.isBlockedPath = true;
    resetTileIndex();
    engageEnemy(rifleman, createSettlerTick(1 / 60), rifleEnemy, null, 1 / 60);
    const rifleNoHitOutOfRange = rifleWall.hp === 1000;
    rifleWall.x = rifleman.x + rifleDaggerRange - 1;
    resetTileIndex();
    rifleman.attackCooldown = 0;
    rifleman.path = [{ x: rifleWall.x, y: rifleWall.y }];
    rifleman.isBlockedPath = true;
    engageEnemy(rifleman, createSettlerTick(1 / 60), rifleEnemy, null, 1 / 60);
    const rifleHitInRange = rifleWall.hp < 1000;
    const golem = makeSettler(3, townHall.x + 120, townHall.y + 240, {
      type: 'big', role: 'soldier', ancientStoneGolem: true, speed: 0
    });
    const golemEnemy = createConfiguredEnemy({ x: golem.x + 400, y: golem.y }, 'raider');
    const golemWall = { type: 'wall_wood', side: 'red', x: golem.x + 45, y: golem.y, hp: 1000, maxHp: 1000 };
    game.settlers = [golem]; game.enemies = [golemEnemy]; game.buildings = [golemWall];
    golem.path = [{ x: golemWall.x, y: golemWall.y }];
    golem.isBlockedPath = true;
    resetTileIndex();
    engageEnemy(golem, createSettlerTick(1 / 60), golemEnemy, null, 1 / 60);
    const golemNoHitOutOfRange = golemWall.hp === 1000;
    golemWall.x = golem.x + 43;
    resetTileIndex();
    golem.attackCooldown = 0;
    golem.path = [{ x: golemWall.x, y: golemWall.y }];
    golem.isBlockedPath = true;
    engageEnemy(golem, createSettlerTick(1 / 60), golemEnemy, null, 1 / 60);
    return {
      noHitOutOfRange, hitInRange, fistNoHitOutOfRange, fistHitInRange,
      archerNoHitOutOfRange, archerHitInRange: archerWall.hp < 1000,
      rifleNoHitOutOfRange, rifleHitInRange,
      golemNoHitOutOfRange, golemHitInRange: golemWall.hp < 1000
    };
  }

  function enemyBuildingWeaponReach({ seed = 'enemy-building-weapon-reach' } = {}) {
    const damageAt = (key, distance) => {
      start(`${seed}-${key}-${distance}`);
      clearResources();
      game.gameMode = 'endless';
      game.wavePreparation = false;
      const wall = {
        type: 'wall_wood', side: 'blue', x: townHall.x + 180, y: townHall.y,
        hp: 1000, maxHp: 1000
      };
      const enemy = createConfiguredEnemy({ x: wall.x + distance, y: wall.y }, key);
      enemy.speed = 0;
      if (key === 'raider_archer') {
        enemy.arrows = 0;
        game.enemyArrowStock = 0;
        game.enemyTents = [];
      }
      enemy.isBlockedPath = true;
      enemy.path = [{ x: wall.x, y: wall.y }];
      enemy.pathTarget = { x: wall.x, y: wall.y };
      game.buildings = [wall];
      game.enemies = [enemy];
      game.settlers = [];
      resetTileIndex();
      tickEnemy(enemy, 1 / 60);
      return wall.hp < wall.maxHp;
    };
    return {
      swordInRange: damageAt('raider', 41),
      swordOutOfRange: damageAt('raider', 43),
      fistInRange: damageAt('raider_fist', 27),
      fistOutOfRange: damageAt('raider_fist', 29),
      daggerInRange: damageAt('raider_archer', 29),
      daggerOutOfRange: damageAt('raider_archer', 31),
      bigInRange: damageAt('brute', 64),
      bigOutOfRange: damageAt('brute', 66),
      dogAtContact: damageAt('raider_dog', 20),
      beastAtContact: damageAt('demon_beast', 20)
    };
  }

  function enemyRuinGolemBreaksWall({ seed = 'enemy-ruin-golem-breaks-wall' } = {}) {
    start(seed);
    clearResources();
    game.gameMode = 'endless';
    const hall = getGridPos(townHall.x, townHall.y);
    const center = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    const wallPos = center(hall.gx + 9, hall.gy);
    const wall = { type: 'wall_wood', side: 'blue', ...wallPos, hp: 1000, maxHp: 1000 };
    const target = makeSettler(1, wall.x + 120, wall.y, { role: 'soldier', speed: 0 });
    const golem = createConfiguredEnemy({ x: wall.x - 43, y: wall.y }, 'ancient_stone_golem', 'big');
    Object.assign(golem, {
      golemActive: true, golemHome: { x: golem.x, y: golem.y },
      golemSpawn: { x: golem.x, y: golem.y }, golemLevelApplied: true,
      golemTarget: target, isBlockedPath: true, path: [{ x: wall.x, y: wall.y }]
    });
    game.buildings = [wall]; game.settlers = [target]; game.enemies = [golem];
    resetTileIndex();
    for (let i = 0; i < 2; i++) {
      game.pathTick++;
      tickEnemy(golem, 1 / 60);
    }
    return { wallDamaged: wall.hp < wall.maxHp };
  }

  function enemyRoutesAroundOwnWall({ seed = 'enemy-routes-around-own-wall' } = {}) {
    start(seed);
    clearResources();
    game.gameMode = 'battle';
    const x = Math.floor(game.COLS * 0.65) * TILE_SIZE + 15;
    const y = Math.floor(game.ROWS / 2) * TILE_SIZE + 15;
    const walls = Array.from({ length: 5 }, (_, i) => {
      const wall = createBuildingBlueprint('wall_wood', x, y + (i - 2) * TILE_SIZE);
      wall.side = 'red';
      delete wall.progress;
      delete wall.maxProgress;
      return wall;
    });
    const settler = makeSettler(1, x - 30, y, { weapon: 'sword', role: 'soldier', speed: 0 });
    const enemy = createConfiguredEnemy({ x: x + 30, y }, 'raider');
    game.buildings = walls;
    game.settlers = [settler];
    game.enemies = [enemy];
    resetTileIndex();
    const initial = { x: enemy.x, y: enemy.y };
    for (let i = 0; i < 180; i++) {
      game.pathTick++;
      tickEnemy(enemy, 1 / 60);
    }
    return {
      movedAroundWall: Math.hypot(enemy.x - initial.x, enemy.y - initial.y) > 30,
      ownWallUntouched: walls.every(wall => wall.hp === wall.maxHp)
    };
  }

  function enemyDoesNotAttackWhileBreakingBuilding({ seed = 'enemy-one-action' } = {}) {
    start(seed);
    clearResources();
    const hall = getGridPos(townHall.x, townHall.y);
    const x = (hall.gx + 8) * TILE_SIZE + 15, y = (hall.gy + 8) * TILE_SIZE + 15;
    const strike = (enemyKey, wallX, wallY, settlerX, settlerY) => {
      const settler = makeSettler(1, settlerX, settlerY, { hp: 1000, maxHp: 1000 });
      const enemy = createConfiguredEnemy({ x, y }, enemyKey);
      enemy.fromWave = true;
      enemy.isBlockedPath = true;
      const wall = createBuildingBlueprint('wall_wood', wallX, wallY);
      delete wall.progress; delete wall.maxProgress;
      game.buildings = [wall]; game.settlers = [settler]; game.enemies = [enemy]; game.projectiles = [];
      resetTileIndex();
      const hpBefore = wall.hp, settlerHpBefore = settler.hp;
      tickEnemy(enemy, 1 / 60);
      return {
        wallDamaged: wall.hp < hpBefore,
        settlerUnhurt: settler.hp === settlerHpBefore,
        shotFired: game.projectiles.length > 0
      };
    };
    const melee = strike('raider', x + 20, y, x + 30, y);
    const ranged = strike('raider_archer', x + 20, y + 20, x + 150, y);
    const siegeOnly = strike('raider', x + 20, y, x + 150, y);

    start(`${seed}-arrived-fighter`);
    clearResources();
    game.gameMode = 'battle';
    const battleHall = getGridPos(townHall.x, townHall.y);
    const wallPoint = { x: (battleHall.gx + 8) * TILE_SIZE + 15, y: (battleHall.gy + 8) * TILE_SIZE + 15 };
    const siegeWalls = Array.from({ length: 5 }, (_, i) => {
      const wall = createBuildingBlueprint('wall_wood', wallPoint.x, wallPoint.y + (i - 2) * TILE_SIZE);
      wall.side = 'blue'; delete wall.progress; delete wall.maxProgress;
      return wall;
    });
    const wall = siegeWalls[2];
    const settler = makeSettler(1, wall.x + 30, wall.y + 35, { weapon: 'sword', role: 'soldier' });
    const enemy = createConfiguredEnemy({ x: wall.x + 27, y: wall.y }, 'raider');
    enemy.fromWave = true;
    enemy.isBlockedPath = true;
    enemy.siegeTarget = wall;
    enemy.siegeTargetTick = game.pathTick;
    game.buildings = siegeWalls; game.settlers = [settler]; game.enemies = [enemy];
    resetTileIndex();
    let wallHpAtFirstHit = null;
    for (let i = 0; i < 120 && wallHpAtFirstHit === null; i++) {
      game.pathTick++;
      engageEnemy(settler, createSettlerTick(1 / 60), enemy, null, 1 / 60);
      tickEnemy(enemy, 1 / 60);
      if (enemy.hp < enemy.maxHp) wallHpAtFirstHit = wall.hp;
    }
    const enemyHitBeforeWallBreak = wallHpAtFirstHit !== null && wallHpAtFirstHit > 0;
    for (let i = 0; i < 30 && enemy.hp > 0; i++) {
      game.pathTick++;
      engageEnemy(settler, createSettlerTick(1 / 60), enemy, null, 1 / 60);
      tickEnemy(enemy, 1 / 60);
    }
    const noMoreWallDamageAfterContact = wall.hp === wallHpAtFirstHit;
    return { melee, ranged, siegeOnly, arrivedFighter: { enemyHitBeforeWallBreak, noMoreWallDamageAfterContact } };
  }

  async function settlerBreaksWallOnAttackPath({ seed = 'settler-breaks-wall-on-attack-path' } = {}) {
    start(seed);
    clearResources();
    const hall = getGridPos(townHall.x, townHall.y);
    const center = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    const startPos = center(hall.gx + 6, hall.gy), target = center(hall.gx + 11, hall.gy);
    const wallAt = center(hall.gx + 7, hall.gy);
    const makeWall = (point, side) => {
      const wall = createBuildingBlueprint('wall_wood', point.x, point.y);
      wall.side = side; delete wall.progress; delete wall.maxProgress;
      return wall;
    };
    const route = (walls, isEnemy) => {
      game.buildings = walls;
      resetTileIndex();
      return findPathAStar(startPos.x, startPos.y, target.x, target.y, isEnemy);
    };
    const attackWall = (walls, path, wall) => {
      const settler = makeSettler(1, startPos.x, startPos.y, { weapon: 'sword', role: 'soldier', speed: 0 });
      const enemy = createConfiguredEnemy(target, 'raider');
      enemy.fromWave = true;
      game.buildings = walls; game.settlers = [settler]; game.enemies = [enemy];
      resetTileIndex();
      settler.path = path.path;
      settler.pathTarget = target;
      settler.isBlockedPath = path.isBlockedPath;
      const hpBefore = wall.hp;
      engageEnemy(settler, createSettlerTick(1 / 60), enemy, enemy, 1 / 60);
      return { pathBlocked: path.isBlockedPath, damaged: wall.hp < hpBefore };
    };

    const shortPlayerWall = makeWall(wallAt, 'red'), shortEnemyWall = makeWall(wallAt, 'blue');
    const shortPlayerPath = route([shortPlayerWall], false), shortEnemyPath = route([shortEnemyWall], true);
    const shortDetour = attackWall([shortPlayerWall], shortPlayerPath, shortPlayerWall);

    const boundaryPlayerWalls = [], boundaryEnemyWalls = [];
    for (let dx = 0; dx < 3; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const point = center(hall.gx + 7 + dx, hall.gy + dy);
        boundaryPlayerWalls.push(makeWall(point, 'red'));
        boundaryEnemyWalls.push(makeWall(point, 'blue'));
      }
    }
    const boundaryPlayerPath = route(boundaryPlayerWalls, false), boundaryEnemyPath = route(boundaryEnemyWalls, true);

    const longPlayerWalls = [], longEnemyWalls = [];
    for (let dy = -6; dy <= 6; dy++) {
      const point = center(hall.gx + 7, hall.gy + dy);
      longPlayerWalls.push(makeWall(point, 'red'));
      longEnemyWalls.push(makeWall(point, 'blue'));
    }
    const longPlayerPath = route(longPlayerWalls, false), longEnemyPath = route(longEnemyWalls, true);
    const longDetour = attackWall(longPlayerWalls, longPlayerPath, longPlayerWalls.find(wall => wall.y === startPos.y));
    const longEnemyWall = longEnemyWalls.find(wall => wall.y === startPos.y);
    const longEnemy = createConfiguredEnemy(startPos, 'raider');
    const longEnemyTarget = makeSettler(7, target.x, target.y, { weapon: 'fist', role: 'soldier', speed: 0, hp: 100000, maxHp: 100000 });
    longEnemy.fromWave = true;
    longEnemy.speed = 0;
    longEnemy.path = longEnemyPath.path;
    longEnemy.pathTarget = target;
    longEnemy.isBlockedPath = longEnemyPath.isBlockedPath;
    game.gameMode = 'endless';
    game.buildings = longEnemyWalls; game.settlers = [longEnemyTarget]; game.enemies = [longEnemy];
    resetTileIndex();
    game.pathTick++;
    tickEnemy(longEnemy, 1 / 60);
    const longEnemyWallDamaged = longEnemyWall.hp < longEnemyWall.maxHp;

    const sealedTarget = center(hall.gx + 8, hall.gy);
    const sealedStart = center(hall.gx + 6, hall.gy);
    const sealedWalls = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (dx === 0 && dy === 0) continue;
      sealedWalls.push(makeWall(center(hall.gx + 8 + dx, hall.gy + dy), 'red'));
    }
    const sealedWall = sealedWalls.find(wall => wall.x === sealedTarget.x - TILE_SIZE && wall.y === sealedTarget.y);
    const sealedSettler = makeSettler(2, sealedStart.x, sealedStart.y, { weapon: 'sword', role: 'soldier', speed: 0 });
    const sealedEnemy = createConfiguredEnemy(sealedTarget, 'raider');
    game.gameMode = 'battle';
    game.buildings = sealedWalls; game.settlers = [sealedSettler]; game.enemies = [sealedEnemy];
    resetTileIndex();
    for (let i = 0; i < 3; i++) {
      game.pathTick++;
      sealedSettler.attackCooldown = 0;
      engageEnemy(sealedSettler, createSettlerTick(1 / 60), sealedEnemy, null, 1 / 60);
    }

    const sealedPetDamaged = async type => {
      const walls = sealedWalls.map(wall => ({ ...wall, hp: wall.maxHp }));
      const wall = walls.find(candidate => candidate.x === sealedTarget.x - TILE_SIZE && candidate.y === sealedTarget.y);
      const pet = makeSettler(3, sealedStart.x, sealedStart.y, { type, role: 'pet', speed: 1.5, petSleep: 0 });
      const enemy = createConfiguredEnemy(sealedTarget, 'raider');
      game.gameMode = 'battle';
      game.buildings = walls; game.settlers = [pet]; game.enemies = [enemy];
      resetTileIndex();
      const { tickPet } = await import('/js/domains/colony/pets/pets.behaviours.js');
      for (let i = 0; i < 80; i++) {
        game.pathTick++;
        pet.attackCooldown = 0;
        tickPet(pet, { dt: 1 / 60, isWaveActive: false });
      }
      return wall.hp < wall.maxHp;
    };

    const golemWalls = sealedWalls.map(wall => ({ ...wall, hp: wall.maxHp }));
    const golemWall = golemWalls.find(wall => wall.x === sealedTarget.x - TILE_SIZE && wall.y === sealedTarget.y);
    const golem = makeSettler(4, sealedStart.x, sealedStart.y, {
      type: 'big', role: 'soldier', speed: 0, ancientStoneGolem: true
    });
    const golemEnemy = createConfiguredEnemy(sealedTarget, 'raider');
    game.gameMode = 'battle';
    game.buildings = golemWalls; game.settlers = [golem]; game.enemies = [golemEnemy];
    resetTileIndex();
    for (let i = 0; i < 3; i++) {
      game.pathTick++;
      golem.attackCooldown = 0;
      engageEnemy(golem, createSettlerTick(1 / 60), golemEnemy, null, 1 / 60);
    }

    const enemyGolemWalls = sealedWalls.map(wall => ({ ...wall, hp: wall.maxHp }));
    const enemyGolemWall = enemyGolemWalls.find(wall => wall.x === sealedTarget.x - TILE_SIZE && wall.y === sealedTarget.y);
    const playerGolem = makeSettler(7, sealedStart.x, sealedStart.y, {
      type: 'big', role: 'soldier', ancientStoneGolem: true, golemActive: true, asleep: false
    });
    const enclosedEnemyGolem = createConfiguredEnemy(sealedTarget, 'ancient_stone_golem', 'big');
    Object.assign(enclosedEnemyGolem, { golemActive: true, asleep: false });
    game.gameMode = 'battle';
    game.buildings = enemyGolemWalls; game.settlers = [playerGolem]; game.enemies = [enclosedEnemyGolem];
    resetTileIndex();
    for (let i = 0; i < 180; i++) {
      game.pathTick++;
      playerGolem.attackCooldown = Math.max(0, playerGolem.attackCooldown - 1 / 60);
      fightEnemies(playerGolem, createSettlerTick(1 / 60));
    }
    const playerGolemTargetsEnclosedGolem = playerGolem.fightTarget === enclosedEnemyGolem;

    const bigWalls = sealedWalls.map(wall => ({ ...wall, hp: wall.maxHp }));
    const bigWall = bigWalls.find(wall => wall.x === sealedTarget.x - TILE_SIZE && wall.y === sealedTarget.y);
    const big = makeSettler(6, sealedStart.x, sealedStart.y, { type: 'big', weapon: 'sword', role: 'soldier', speed: 0 });
    const bigEnemy = createConfiguredEnemy(sealedTarget, 'raider');
    game.gameMode = 'battle';
    game.buildings = bigWalls; game.settlers = [big]; game.enemies = [bigEnemy];
    resetTileIndex();
    for (let i = 0; i < 3; i++) {
      game.pathTick++;
      big.attackCooldown = 0;
      engageEnemy(big, createSettlerTick(1 / 60), bigEnemy, null, 1 / 60);
    }

    const ownWall = makeWall(wallAt, 'blue');
    const ownSettler = makeSettler(5, startPos.x, startPos.y, { weapon: 'sword', role: 'soldier', speed: 2 });
    const ownEnemy = createConfiguredEnemy(target, 'raider');
    game.gameMode = 'battle';
    game.buildings = [ownWall]; game.settlers = [ownSettler]; game.enemies = [ownEnemy];
    resetTileIndex();
    for (let i = 0; i < 80; i++) {
      game.pathTick++;
      ownSettler.attackCooldown = 0;
      engageEnemy(ownSettler, createSettlerTick(1 / 60), ownEnemy, null, 1 / 60);
    }
    const ownWallBypass = Math.abs(ownSettler.y - startPos.y) > 2 && ownWall.hp === ownWall.maxHp;

    return {
      shortDetour: { playerBlocked: shortDetour.pathBlocked, enemyBlocked: shortEnemyPath.isBlockedPath, wallDamaged: shortDetour.damaged },
      boundaryDetour: { playerBlocked: boundaryPlayerPath.isBlockedPath, enemyBlocked: boundaryEnemyPath.isBlockedPath },
      longDetour: {
        playerBlocked: longDetour.pathBlocked, enemyBlocked: longEnemyPath.isBlockedPath,
        wallDamaged: longDetour.damaged, enemyWallDamaged: longEnemyWallDamaged
      },
      sealedFortDamaged: sealedWall.hp < sealedWall.maxHp,
      golemSealedFortDamaged: golemWall.hp < golemWall.maxHp,
      playerGolemTargetsEnclosedGolem,
      playerGolemBreachesFort: enemyGolemWall.hp < enemyGolemWall.maxHp,
      bigSealedFortDamaged: bigWall.hp < bigWall.maxHp,
      dogSealedFortDamaged: await sealedPetDamaged('dog'),
      beastSealedFortDamaged: await sealedPetDamaged('beast'),
      ownWallBypass
    };
  }

  function enemyBreaksTreeWithAnimation({ seed = 'enemy-breaks-tree' } = {}) {
    start(seed);
    clearResources();
    settlers = [];
    game.gameMode = 'endless';
    const enemy = createConfiguredEnemy({ x: townHall.x + 150, y: townHall.y }, 'raider');
    enemy.speed = 0;
    enemy.isBlockedPath = true;
    enemies = [enemy];
    const tree = { x: enemy.x, y: enemy.y, hp: 0.01, maxHp: 3, isGrowing: false };
    game.trees.push(tree);
    tickEnemy(enemy, 0.1);
    return {
      treeFell: tree.fallen === true,
      fallAt: tree.fallAt,
      stumpAdded: game.stumps.includes(tree.stump),
      enemySwinging: enemy.swingT > 0,
      treeRemainsDuringFall: game.trees.includes(tree)
    };
  }

  function enemyBreaksOreAndRespawns({ seed = 'enemy-breaks-ore' } = {}) {
    const breakOre = kind => {
      start(`${seed}-${kind}`);
      clearResources();
      settlers = [];
      game.gameMode = 'endless';
      const hall = getGridPos(townHall.x, townHall.y);
      const source = tileCenter(hall.gx + 8, hall.gy);
      const oreSpot = tileCenter(hall.gx + 9, hall.gy);
      const spawner = { ...source, oreSpawner: kind };
      const ore = { ...oreSpot, hp: 0.01, maxHp: 5, oreSpawnerX: source.x, oreSpawnerY: source.y };
      const ores = kind === 'iron' ? game.ironOres : game.coalOres;
      game.naturalRocks.push(spawner);
      ores.push(ore);
      const enemy = createConfiguredEnemy(oreSpot, 'raider');
      enemy.speed = 0;
      enemy.isBlockedPath = true;
      enemies = [enemy];
      resetTileIndex();

      tickEnemy(enemy, 0.1);
      const pending = game.pendingRespawns.find(item => item.type === `${kind}_ore`);
      const broken = !ores.includes(ore);
      const sourceRetained = game.naturalRocks.includes(spawner);
      const respawnLinked = pending?.oreSpawnerX === source.x && pending?.oreSpawnerY === source.y;
      enemies = [];
      if (pending) {
        pending.timer = 0;
        updatePendingRespawns(1 / 60);
      }
      const regrown = ores.find(item => item !== ore && item.oreSpawnerX === source.x && item.oreSpawnerY === source.y);
      return {
        broken,
        sourceRetained,
        respawnLinked,
        regrown: !!regrown,
        pendingCleared: !game.pendingRespawns.includes(pending)
      };
    };
    return { iron: breakOre('iron'), coal: breakOre('coal') };
  }

  function rangedUnitsUseDaggersOnStructures({ seed = 'ranged-structure-daggers' } = {}) {
    start(seed);
    clearResources();
    const rangedWeapons = ['bow', 'crossbow'];
    const playerResults = rangedWeapons.map((weapon, i) => {
      const s = makeSettler(i + 1, townHall.x + 120 + i * 120, townHall.y, {
        weapon, role: 'archer', quiver: true, arrows: 8, speed: 0
      });
      settlers = [s];
      const enemy = createConfiguredEnemy({ x: s.x + 400, y: s.y }, 'raider');
      enemy.fromWave = true;
      enemies = [enemy];
      const wall = { type: 'wall_wood', side: 'red', x: s.x + 20, y: s.y, hp: 100, maxHp: 100 };
      buildings.push(wall);
      s.path = [{ x: wall.x, y: wall.y }];
      s.isBlockedPath = true;
      engageEnemy(s, createSettlerTick(1 / 60), enemy, null, 1 / 60);
      return { weapon, damage: 100 - wall.hp, arrows: s.arrows, swingWeapon: s.swingWeapon };
    });

    start(`${seed}-ordered`);
    clearResources();
    game.gameMode = 'battle';
    game.raidActive = true;
    game.raidCampId = 1;
    const orderedArcher = makeSettler(1, townHall.x + 120, townHall.y, {
      weapon: 'crossbow', role: 'archer', quiver: true, arrows: 0, speed: 0
    });
    const orderedBuilding = {
      type: 'wall_wood', side: 'red', enemyCampStructure: true, campId: game.raidCampId,
      x: orderedArcher.x + 25, y: orderedArcher.y, hp: 100, maxHp: 100
    };
    settlers = [orderedArcher];
    buildings.push(orderedBuilding);
    orderedArcher.orderTarget = orderedBuilding;
    fightByOrders(orderedArcher, 1 / 60, false);
    const orderedStructure = { damage: 100 - orderedBuilding.hp, arrows: orderedArcher.arrows,
      swingWeapon: orderedArcher.swingWeapon };
    const orderedOutOfRangeBuilding = {
      type: 'wall_wood', side: 'red',
      x: orderedArcher.x + GAME_CONFIG.weapons.crossbow.dagger.range + 5,
      y: orderedArcher.y, hp: 100, maxHp: 100
    };
    game.buildings = [orderedOutOfRangeBuilding];
    orderedArcher.orderTarget = orderedOutOfRangeBuilding;
    orderedArcher.attackCooldown = 0;
    resetTileIndex();
    fightByOrders(orderedArcher, 1 / 60, false);
    const orderedOutOfRangeDamage = 100 - orderedOutOfRangeBuilding.hp;

    const enemyDamage = ['raider', 'raider_fist', 'raider_archer'].map((key, i) => {
      start(`${seed}-enemy-${i}`);
      clearResources();
      game.gameMode = 'endless';
      game.raidActive = false;
      const wall = { type: 'wall_wood', x: townHall.x + 180, y: townHall.y, hp: 1000, maxHp: 1000 };
      buildings.push(wall);
      const enemy = createConfiguredEnemy({ x: wall.x + 25, y: wall.y }, key);
      enemy.arrows = 0;
      enemy.speed = 0;
      enemy.isBlockedPath = true;
      enemies = [enemy];
      tickEnemy(enemy, 1 / 60);
      return { key, damage: 1000 - wall.hp, weapon: enemy.weapon };
    });
    return { playerResults, orderedStructure, orderedOutOfRangeDamage, enemyDamage };
  }

  function holdsBehindBreachedWall({ seed = 'holds-wall' } = {}) {
    start(seed);
    clearResources();
    const wall = { type: 'wall_wood', x: townHall.x + 180, y: townHall.y, hp: 1000, maxHp: 1000 };
    buildings.push(wall);
    resetTileIndex();
    const s = makeSettler(1, wall.x - 70, wall.y, { weapon: 'sword', role: 'soldier', speed: 1.2 });
    settlers = [s];
    const enemy = createConfiguredEnemy({ x: wall.x + 22, y: wall.y }, 'raider');
    enemy.fromWave = true;
    enemy.siegeTarget = wall;
    enemy.siegeTargetTick = pathTick;
    enemy.hp = enemy.maxHp = 1e5;
    enemies = [enemy];
    const before = { x: s.x, y: s.y };
    engageEnemy(s, createSettlerTick(1 / 60), enemy, null, 1 / 60);
    return {
      movedAroundWall: Math.hypot(s.x - before.x, s.y - before.y) > 0.01,
      enemyTouchesWall: collidesWithBoxList(enemy.x, enemy.y, enemy.radius + 2, [wall], 15)
    };
  }

  async function enemyBuildingBreakSound({ seed = 'enemy-building-break-sound' } = {}) {
    // (the sound woken first: while it's awaited the game runs on, and an enemy already there struck the
    // wall off the screen, its next blow not due by the tick below)
    const { audio, startAudio } = await import('/js/engine/platform/audio.js');
    startAudio();
    if (audio.ctx?.state === 'suspended') await audio.ctx.resume();
    start(seed);
    clearResources();
    const wall = { type: 'wall_wood', x: townHall.x + 180, y: townHall.y, hp: 1000, maxHp: 1000 };
    buildings.push(wall);
    const enemy = createConfiguredEnemy({ x: wall.x + 25, y: wall.y }, 'raider');
    enemy.speed = 0;
    enemy.isBlockedPath = true;
    enemies = [enemy];
    audio.soundOn = true;
    audio.last.swing = -Infinity;
    camera.x = wall.x; camera.y = wall.y; // (a sound off the screen isn't played)
    tickEnemy(enemy, 1 / 60);
    return { buildingDamaged: wall.hp < wall.maxHp, soundPlayed: Number.isFinite(audio.last.swing) };
  }

  return { struckWhileCarrying, meleeSlots, enemyMeleeSlots, meleeApproachWeaponRange, closestMeleeTargetAfterRangedHit, enemyHealer, enemyHealerHerbs, oneBlow, campProtection, enemyBuildingWeaponRange, enemyBuildingWeaponReach, enemyRuinGolemBreaksWall, enemyRoutesAroundOwnWall, enemyDoesNotAttackWhileBreakingBuilding, settlerBreaksWallOnAttackPath, enemyBreaksTreeWithAnimation, enemyBreaksOreAndRespawns, rangedUnitsUseDaggersOnStructures, holdsBehindBreachedWall, enemyBuildingBreakSound, markedAttackAccessColors };
})());
