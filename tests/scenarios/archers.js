// Archers (#173)
Object.assign(window.sim, (() => {
  const { start, run, helpers: { tileCenter, makeSettler, placeBuilding, clearResources } } = window.sim;
  const nearHall = (dx, dy) => { const g = getGridPos(townHall.x, townHall.y); return tileCenter(g.gx + dx, g.gy + dy); };

  // An archer hunting a boar behind a row of boulders: every arrow it lets go has a clear line
  function huntClearShots({ seed = 'archer-hunt' } = {}) {
    start(seed);
    clearResources();
    const b = nearHall(8, 0);
    boars.push({ ...b, hp: 999, maxHp: 999, priority: 0, wanderTimer: 99, wanderInterval: 99, targetX: b.x, targetY: b.y });
    for (let dy = -2; dy <= 2; dy++) boulders.push({ ...nearHall(6, dy), hp: 4, maxHp: 4, priority: 0 });
    invalidateAllPaths();
    const archer = makeSettler(1, nearHall(3, 0).x, nearHall(3, 0).y, { weapon: 'bow', role: 'soldier', quiver: true, arrows: 30 });
    settlers = [archer];
    // every arrow the archer lets go (a new projectile of its), and whether it had a clear line to the boar
    let shots = 0, blind = 0;
    const seen = new Set();
    run(8, { each: () => {
      for (const p of projectiles) {
        if (p.owner !== archer || seen.has(p)) continue;
        seen.add(p); shots++;
        if (!hasLineOfFire(archer.x, archer.y, b.x, b.y)) blind++;
      }
      const boar = boars[0]; if (boar) { boar.fleeTimer = 0; boar.x = b.x; boar.y = b.y; }
    } });
    return { shots: shots > 0, blind };
  }

  // A tower walled in on three sides; the archer comes from a walled side: it goes round and climbs
  function climbWalledTower({ seed = 'archer-climb' } = {}) {
    start(seed);
    clearResources();
    const t = nearHall(5, 0);
    const tower = placeBuilding('watchtower', t.x, t.y);
    for (const [dx, dy] of [[1, 0], [0, 1], [0, -1], [1, 1], [1, -1]]) placeBuilding('wall_stone', nearHall(5 + dx, dy).x, nearHall(5 + dx, dy).y);
    invalidateAllPaths();
    const archer = makeSettler(1, nearHall(7, 0).x, nearHall(7, 2).y, { weapon: 'bow', role: 'archer', quiver: true, arrows: 12 });
    settlers = [archer];
    let up = false;
    run(12, { holdWaves: false, each: () => { if (waveTimer > 8 || waveTimer < 1) waveTimer = 8; if (archer.towerAssignment === tower && archer.x === tower.x && archer.y === tower.y) up = true; } });
    return { up };
  }

  // A tower walled right round: without an adjacent exit the guard stays on the platform.
  function climbDownInPocket({ seed = 'archer-down' } = {}) {
    start(seed);
    clearResources();
    // walls right round the tower, and a ring further out shutting the space between off from the hall
    const t = nearHall(8, 0);
    const tower = placeBuilding('watchtower', t.x, t.y);
    for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
      const ring = Math.max(Math.abs(dx), Math.abs(dy));
      if (ring === 1 || ring === 5) placeBuilding('wall_stone', nearHall(8 + dx, dy).x, nearHall(8 + dx, dy).y);
    }
    invalidateAllPaths();
    const archer = makeSettler(1, t.x, t.y, { weapon: 'bow', role: 'archer', quiver: true, arrows: 12 });
    settlers = [archer];
    tower.guards = [archer]; archer.towerAssignment = tower;
    releaseTowerGuard(archer);
    return { onTower: archer.x === tower.x && archer.y === tower.y, assignmentRetained: archer.towerAssignment === tower };
  }

  // Both sides must use an orthogonal, walkable tile to climb; reachable diagonal tiles are not entrances.
  function blockedTowerApproach({ seed = 'blocked-tower-approach' } = {}) {
    start(seed);
    clearResources();
    const t = nearHall(8, 0);
    const tower = placeBuilding('watchtower', t.x, t.y);
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      placeBuilding('wall_stone', nearHall(8 + dx, dy).x, nearHall(8 + dx, dy).y);
    }
    invalidateAllPaths();
    const playerArcher = makeSettler(1, nearHall(9, -1).x, nearHall(9, -1).y, { weapon: 'bow', role: 'archer', quiver: true, arrows: 12 });
    settlers = [playerArcher];
    tower.guards = [playerArcher]; playerArcher.towerAssignment = tower;
    updateTowerGuard(playerArcher, tower, 1 / 60);
    const playerStayedOffPlatform = playerArcher.x !== tower.x || playerArcher.y !== tower.y;
    const playerUnassigned = !playerArcher.towerAssignment;

    start(`${seed}-enemy`);
    clearResources();
    game.gameMode = 'battle';
    const enemyTower = placeBuilding('watchtower', t.x, t.y);
    enemyTower.side = 'red';
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      placeBuilding('wall_stone', nearHall(8 + dx, dy).x, nearHall(8 + dx, dy).y);
    }
    invalidateAllPaths();
    const enemy = createConfiguredEnemy(nearHall(9, -1), 'raider_archer');
    enemy.speed = 0;
    enemies = [enemy];
    settlers = [makeSettler(2, nearHall(-5, 0).x, nearHall(-5, 0).y, { weapon: 'fist', role: 'worker' })];
    tickEnemy(enemy, 1 / 60);
    return {
      playerStayedOffPlatform,
      playerUnassigned,
      enemyStayedOffPlatform: enemy.x !== enemyTower.x || enemy.y !== enemyTower.y,
      enemyPlatformUnassigned: !enemy.platform
    };
  }

  function projectilesDisappearBeyondMap({ seed = 'projectiles-at-map-edge' } = {}) {
    start(seed);
    game.projectiles = [
      { x: 1, y: townHall.y, vx: -5, vy: 0, life: 100, damage: 0, fromEnemy: false },
      { x: game.WORLD_WIDTH - 1, y: townHall.y, vx: 5, vy: 0, life: 100, damage: 0, fromEnemy: true },
      { x: townHall.x, y: 1, vx: 0, vy: -5, life: 100, damage: 0, fromEnemy: false },
      { x: townHall.x, y: game.WORLD_HEIGHT - 1, vx: 0, vy: 5, life: 100, damage: 0, fromEnemy: true }
    ];
    tickProjectiles(1 / 60);
    return { allGone: game.projectiles.length === 0, noArrowsDropped: game.stuckArrows.length === 0 };
  }

  return { huntClearShots, climbWalledTower, climbDownInPocket, blockedTowerApproach, projectilesDisappearBeyondMap };
})());
