// Soldiers and the enemy's way in (#155)
Object.assign(window.sim, (() => {
  const { start, run, helpers: { tileCenter, makeSettler, placeBuilding, clearResources } } = window.sim;
  const nearHall = (dx, dy) => { const g = getGridPos(townHall.x, townHall.y); return tileCenter(g.gx + dx, g.gy + dy); };
  const soldiers = n => Array.from({ length: n }, (_, i) => makeSettler(i + 1, townHall.x - 50 + (i % 4) * 25, townHall.y + 50 + Math.floor(i / 4) * 25,
    { weapon: 'sword', role: 'soldier', hp: 1e4, maxHp: 1e4 }));

  function setUp(seed) {
    start(seed);
    clearResources();
    invalidateAllPaths();
    defensePlan = null;
  }

  // Four swordsmen (less than two squads): a post each round the base
  function singles({ seed = 'soldiers-singles' } = {}) {
    setUp(seed);
    settlers = soldiers(4);
    const plan = getDefensePlan();
    return { posts: plan.posts.length, slots: settlers.map(s => plan.squadOf.get(s).slot) };
  }

  // An enemy just outside the base (no building near it), far from every post: someone goes for it
  function nearBase({ seed = 'soldiers-near-base' } = {}) {
    setUp(seed);
    settlers = soldiers(6);
    const plan = getDefensePlan();
    // the side of the base no post is on
    const far = [[0, 1], [1, 0], [0, -1], [-1, 0]].map(([dx, dy]) => ({ dx, dy, p: nearHall(dx * 6, dy * 6) }))
      .sort((a, b) => Math.min(...plan.posts.map(p => Math.hypot(p.x - b.p.x, p.y - b.p.y))) - Math.min(...plan.posts.map(p => Math.hypot(p.x - a.p.x, p.y - a.p.y))))[0];
    const en = createConfiguredEnemy(far.p, 'raider');
    en.fromWave = true; en.speed = 0; en.damage = 0; en.hp = en.maxHp = 1e4;
    enemies = [en];
    const farFromPosts = plan.posts.every(p => Math.hypot(p.x - en.x, p.y - en.y) > GAME_CONFIG.defense.engageTiles * TILE_SIZE);
    run(10, { each: () => { waveTimer = 50; } });
    return { farFromPosts, engaged: en.hp < en.maxHp };
  }

  function chaseLastWaveEnemy({ seed = 'soldiers-chase-last-wave-enemy' } = {}) {
    setUp(seed);
    game.wavePreparation = null;
    settlers = soldiers(3);
    const first = createConfiguredEnemy(nearHall(18, 12), 'raider');
    const second = createConfiguredEnemy(nearHall(18, 14), 'raider');
    for (const en of [first, second]) {
      en.fromWave = true;
      en.speed = 0;
      en.damage = 0;
      en.hp = en.maxHp = 60;
    }
    enemies = [first, second];
    const farFromPosts = [first, second].every(en => getDefensePlan().posts.every(post =>
      Math.hypot(en.x - post.x, en.y - post.y) > GAME_CONFIG.defense.engageTiles * TILE_SIZE
    ));
    run(2, { each: () => { waveTimer = 50; } });
    const heldWhileSeveral = settlers.every(s => !s.postTarget);
    enemies = [first];
    let chased = false;
    run(20, { each: () => {
      waveTimer = 50;
      if (settlers.some(s => s.postTarget === first)) chased = true;
    } });
    return { farFromPosts, heldWhileSeveral, chased, enemyDefeated: !enemies.includes(first) };
  }

  function staysPostedForUnreachableLastWaveEnemy({ seed = 'soldiers-unreachable-last-wave-enemy' } = {}) {
    setUp(seed);
    game.wavePreparation = null;
    settlers = soldiers(3);
    const point = nearHall(18, 12);
    const enemy = createConfiguredEnemy(point, 'raider');
    enemy.fromWave = true;
    enemy.speed = 0;
    enemy.damage = 0;
    enemies = [enemy];
    const tile = getGridPos(point.x, point.y);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx || dy) ruinWalls.push({ x: (tile.gx + dx) * TILE_SIZE + 15, y: (tile.gy + dy) * TILE_SIZE + 15 });
      }
    }
    resetTileIndex();
    const unreachable = getReachDistanceToResource(getSettlerReach(settlers[0]), enemy) === Infinity;
    run(2, { each: () => { waveTimer = 50; } });
    return {
      unreachable,
      stayedPosted: settlers.every(s => s.postTarget !== enemy && s.activity === 'holdPost')
    };
  }

  // A tower with no arrows of its own, an archer with a full quiver: it goes up ahead of the wave and
  // stays there when the enemy reaches the town hall
  function archerTower({ seed = 'soldiers-tower' } = {}) {
    setUp(seed);
    const tower = placeBuilding('watchtower', nearHall(4, 0).x, nearHall(4, 0).y);
    tower.arrows = 0;
    const archer = makeSettler(1, townHall.x - 40, townHall.y + 40, { weapon: 'bow', role: 'archer', quiver: true, arrows: 12 });
    settlers = [archer];
    run(6, { holdWaves: false, each: () => { waveTimer = Math.min(waveTimer, 8); if (waveTimer < 1) waveTimer = 8; } });
    const up = archer.towerAssignment === tower;
    const en = createConfiguredEnemy(nearHall(-2, 0), 'raider');
    en.fromWave = true; en.speed = 0; en.damage = 0; en.hp = en.maxHp = 1e4;
    enemies = [en];
    run(3, { each: () => { waveTimer = 50; } });
    return { up, stillUp: archer.towerAssignment === tower, shotAt: en.hp < en.maxHp };
  }

  // Six soldiers at their posts; the player points at an enemy far from all of them: three go
  function soldiersMarked({ seed = 'soldiers-marked' } = {}) {
    setUp(seed);
    settlers = soldiers(6);
    const en = createConfiguredEnemy(nearHall(-14, -10), 'raider');
    en.fromWave = true; en.speed = 0; en.damage = 0; en.hp = en.maxHp = 1e4;
    en.markedTarget = true;
    enemies = [en];
    run(2, { each: () => { waveTimer = 50; } });
    return { goingForIt: settlers.filter(s => s.postTarget === en).length };
  }

  // A ring of walls round the hall with its door on the far side: an enemy on the near side breaks the
  // wall in front of it; a ring of spikes with a gap on the far side: it walks over the spikes
  function wayIn({ seed = 'soldiers-way-in', ring = 'walls' } = {}) {
    setUp(seed);
    const g = getGridPos(townHall.x, townHall.y);
    for (let dx = -4; dx <= 4; dx++) {
      for (let dy = -4; dy <= 4; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== 4) continue;
        const p = tileCenter(g.gx + dx, g.gy + dy);
        if (ring === 'walls') placeBuilding(dx === -4 && dy === 0 ? 'door' : 'wall_stone', p.x, p.y);
        else if (!(dx === -4 && Math.abs(dy) <= 1)) placeBuilding('spikes', p.x, p.y);
      }
    }
    invalidateAllPaths();
    const start = tileCenter(g.gx + 9, g.gy);
    const path = findPathAStar(start.x, start.y, townHall.x, townHall.y, true).path;
    const tiles = getTileIndex();
    const crosses = kind => path.some(p => tiles[kind].has(`${p.x},${p.y}`));
    const door = buildings.find(b => b.type === 'door');
    return { throughWall: crosses('walls'), overSpikes: crosses('spikes'), viaDoor: !!door && path.some(p => p.x === door.x && p.y === door.y) };
  }

  // Two enemy tents, ahead of a wave (the soldiers on their posts): the player taps the far one; three of
  // the four soldiers leave their posts and destroy it, the near one is left (#203)
  function markedTent({ seed = 'soldiers-tent' } = {}) {
    setUp(seed);
    settlers = soldiers(4);
    const tentAt = (dx, dy) => { const p = nearHall(dx, dy); return { x: p.x, y: p.y, hp: 80, maxHp: 80, summonTimer: 0, summonsLeft: 0 }; };
    const near = tentAt(8, 0), far = tentAt(-12, 8);
    enemyTents = [near, far];
    buildMode = 'interact'; mouse.x = far.x + 3; mouse.y = far.y; handleCanvasClick();
    const marked = !!far.markedTarget;
    let going = 0;
    waveTimer = 5;
    run(25, { holdWaves: false, each: () => { waveTimer = 5; if (enemyTents.includes(far)) going = Math.max(going, settlers.filter(s => Math.hypot(s.x - far.x, s.y - far.y) < 60).length); } });
    return { marked, alert: isDefenseAlert(), going, farDestroyed: !enemyTents.includes(far), nearStands: near.hp === near.maxHp };
  }

  // Posts all round the base before the wave; once its enemies are on the map, all from the east, every
  // post moves to the east side (#202)
  function postsToThreat({ seed = 'soldiers-threat' } = {}) {
    setUp(seed);
    settlers = soldiers(4);
    const sides = () => getDefensePlan().posts.map(p => Math.sign(Math.round((p.x - townHall.x) / TILE_SIZE)));
    const before = sides();
    enemies = [-3, 0, 3].map(dy => { const en = createConfiguredEnemy(nearHall(16, dy), 'raider'); en.fromWave = true; return en; });
    const after = sides();
    return { westBefore: before.includes(-1), eastAfter: after.every(side => side === 1) };
  }

  function doNotChaseEnemyCamp({ seed = 'soldiers-no-camp-chase' } = {}) {
    setUp(seed);
    const soldier = makeSettler(1, townHall.x + 40, townHall.y, { weapon: 'sword', role: 'soldier', speed: 0 });
    settlers = [soldier];
    const camp = { x: townHall.x + 700, y: townHall.y, radius: 4 };
    game.enemyCamp = camp;
    buildings.push({ type: 'campfire', side: 'red', enemyCampStructure: true, x: camp.x, y: camp.y, hp: 100, maxHp: 100 });
    const campRaider = createConfiguredEnemy({ x: camp.x + 10, y: camp.y }, 'raider');
    const waveRaider = createConfiguredEnemy({ x: townHall.x + 700, y: townHall.y + 180 }, 'raider');
    waveRaider.fromWave = true;
    const baseRaider = createConfiguredEnemy({ x: townHall.x + 180, y: townHall.y }, 'raider');
    enemies = [campRaider, waveRaider, baseRaider];
    game.waveTimer = 5;
    const tick = createSettlerTick(1 / 60);
    fightEnemies(soldier, tick);
    const baseThreatChosen = soldier.fightTarget === baseRaider;
    enemies = [campRaider];
    soldier.fightTarget = null;
    const campIgnored = !fightEnemies(soldier, createSettlerTick(1 / 60));
    enemies = [waveRaider];
    soldier.fightTarget = null;
    game.wavePreparation = null;
    const waveThreatAllowed = fightEnemies(soldier, createSettlerTick(1 / 60)) && soldier.fightTarget === waveRaider;
    return { baseThreatChosen, campIgnored, waveThreatAllowed };
  }

  function clearWaveSpawnerWhenFewEnemies({ seed = 'clear-wave-spawner' } = {}) {
    setUp(seed);
    const tent = { x: townHall.x + 120, y: townHall.y, hp: 100, maxHp: 100, waveActive: true };
    const soldier = makeSettler(1, tent.x - 25, tent.y, { weapon: 'sword', role: 'soldier', speed: 0 });
    settlers = [soldier];
    enemies = Array.from({ length: 3 }, (_, i) => {
      const enemy = createConfiguredEnemy({ x: townHall.x + 500 + i * 30, y: townHall.y + 400 }, 'raider');
      enemy.fromWave = true;
      return enemy;
    });
    enemyTents = [tent];
    const tick = createSettlerTick(1 / 60);
    const waveAssaultEnabled = tick.tentAssault;
    clearEnemyTents(soldier, tick);
    const activeSpawnerDamaged = tent.hp < tent.maxHp;
    tent.waveActive = false;
    tent.hp = tent.maxHp;
    soldier.attackCooldown = 0;
    const inactiveSpawnerIgnored = !clearEnemyTents(soldier, createSettlerTick(1 / 60)) && tent.hp === tent.maxHp;
    return { waveAssaultEnabled, activeSpawnerDamaged, inactiveSpawnerIgnored };
  }

  function clearWaveStructuresAfterEnemiesGone({ seed = 'clear-wave-structures' } = {}) {
    setUp(seed);
    game.gameMode = 'endless';
    const soldier = makeSettler(1, townHall.x, townHall.y, { weapon: 'sword', role: 'soldier', speed: 0 });
    settlers = [soldier];
    enemyTents = [
      { x: soldier.x + 12, y: soldier.y, spawner: 'tent', hp: 30, maxHp: 30, waveActive: true, summonsLeft: 0 },
      { x: soldier.x - 12, y: soldier.y, spawner: 'grave', hp: 30, maxHp: 30, waveActive: true, summonsLeft: 0 },
      { x: soldier.x, y: soldier.y + 12, spawner: 'portal', hp: 30, maxHp: 30, waveActive: true, wavePortal: true, summonsLeft: 0 }
    ];
    run(8, { each: () => { waveTimer = 50; } });
    return { allDestroyed: enemyTents.length === 0 };
  }

  function battleTargetsEnemies({ seed = 'soldiers-battle-target' } = {}) {
    setUp(seed);
    game.gameMode = 'battle';
    const soldier = makeSettler(1, townHall.x, townHall.y, { weapon: 'sword', role: 'soldier', speed: 0 });
    const enemy = createConfiguredEnemy({ x: townHall.x + 450, y: townHall.y }, 'raider');
    settlers = [soldier];
    enemies = [enemy];
    const acted = fightEnemies(soldier, createSettlerTick(1 / 60));
    return {
      outsideBase: !isInsideBase(enemy),
      notWaveEnemy: !enemy.fromWave && !enemy.waveSummoned,
      acted,
      targetChosen: soldier.fightTarget === enemy
    };
  }

  function retaliationTargetStaysStable({ seed = 'soldier-retaliation-target' } = {}) {
    setUp(seed);
    game.gameMode = 'battle';
    const soldier = makeSettler(1, townHall.x, townHall.y + 250, { weapon: 'sword', role: 'soldier' });
    const first = createConfiguredEnemy({ x: townHall.x + 180, y: townHall.y + 250 }, 'raider_archer');
    const second = createConfiguredEnemy({ x: townHall.x - 180, y: townHall.y + 250 }, 'raider_archer');
    settlers = [soldier];
    enemies = [first, second];

    damageSettler(soldier, 1, first);
    const startsWithFirst = getRetaliationTarget(soldier) === first;
    strikeBack(soldier, createSettlerTick(1 / 60));
    game.pathTick += 30;
    damageSettler(soldier, 1, second);
    const ignoresOtherShot = getRetaliationTarget(soldier) === first;
    const beforeSecondStep = soldier.x;
    strikeBack(soldier, createSettlerTick(1 / 60));
    const keepsMovingTowardFirst = soldier.x > beforeSecondStep;
    game.pathTick += 61;
    damageSettler(soldier, 1, second);
    const switchesAfterLock = getRetaliationTarget(soldier) === second;
    const beforeSwitchStep = soldier.x;
    strikeBack(soldier, createSettlerTick(1 / 60));
    const movesTowardSecond = soldier.x < beforeSwitchStep;
    return { startsWithFirst, ignoresOtherShot, keepsMovingTowardFirst, switchesAfterLock, movesTowardSecond };
  }

  function picksNearestAfterRetaliationDies({ seed = 'soldier-retaliation-death' } = {}) {
    setUp(seed);
    game.gameMode = 'battle';
    const soldier = makeSettler(1, townHall.x, townHall.y + 250, { weapon: 'sword', role: 'soldier' });
    const first = createConfiguredEnemy({ x: townHall.x + 450, y: townHall.y + 250 }, 'raider_archer');
    const second = createConfiguredEnemy({ x: townHall.x - 250, y: townHall.y + 250 }, 'raider_archer');
    const nearest = createConfiguredEnemy({ x: townHall.x + 50, y: townHall.y + 350 }, 'raider_archer');
    settlers = [soldier];
    enemies = [first, second, nearest];

    damageSettler(soldier, 1, first);
    first.hp = 0;
    game.pathTick += 30;
    damageSettler(soldier, 1, second);
    const retaliationCleared = getRetaliationTarget(soldier) === null;
    enemies = [second, nearest];
    fightEnemies(soldier, createSettlerTick(1 / 60));
    return { retaliationCleared, nearestChosen: soldier.fightTarget === nearest };
  }

  return { soldiersPostsToThreat: postsToThreat, soldiersMarkedTent: markedTent, soldiersSingles: singles, soldiersNearBase: nearBase, soldiersChaseLastWaveEnemy: chaseLastWaveEnemy, soldiersStayPostedForUnreachableLastWaveEnemy: staysPostedForUnreachableLastWaveEnemy, soldiersTower: archerTower, soldiersMarked, soldiersWayIn: wayIn, soldiersDoNotChaseEnemyCamp: doNotChaseEnemyCamp, soldiersBattleTargetsEnemies: battleTargetsEnemies, soldiersRetaliationTargetStaysStable: retaliationTargetStaysStable, soldiersPicksNearestAfterRetaliationDies: picksNearestAfterRetaliationDies, soldiersClearWaveSpawner: clearWaveSpawnerWhenFewEnemies, clearWaveStructuresAfterEnemiesGone };
})());
