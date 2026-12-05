// The demons (#43)
Object.assign(window.sim, (() => {
  const { start, run, helpers: { tileCenter, clearResources, placeBuilding } } = window.sim;
  const nearHall = (dx, dy) => { const g = getGridPos(townHall.x, townHall.y); return tileCenter(g.gx + dx, g.gy + dy); };
  const corpseAt = p => ({ ...p, radius: 11, side: 'enemy', kind: 'raider', age: 0, big: false, wormsTaken: false });

  function asDemons(seed) {
    sides.player.faction = 'demons';
    sides.player.color = '#e8572a';
    sides.enemy.color = '#e9c46a';
    start(seed);
  }

  function demonColony({ seed = 'demon-colony' } = {}) {
    asDemons(seed);
    const startUnits = settlers.map(s => s.type);
    const hire = [...document.querySelectorAll('#card-hall .tile')].map(b => b.id); // (the Hire tiles and the upgrade's, #261)
    const build = [...document.querySelectorAll('#build-actions button')].map(b => b.id);
    // an imp given a bow becomes a fire imp (#165)
    stock.wood = 100; stock.leather = 20; stock.herbs = 10;
    const imp = settlers[0];
    selectedSettler = imp;
    window.sim.helpers.placeWorkshop();
    craftWeapon('bow');
    run(20); // made at the workshop first (#211, #248), into the store
    giveStored('weapons', 'bow');
    run(20);
    return {
      startUnits, hire, tent: build.includes('btn-tent'), circle: build.includes('btn-sacrifice_circle'), portal: build.includes('btn-portal'),
      fireImp: { type: imp.type, weapon: imp.weapon, role: imp.role }
    };
  }

  // A wounded imp with a corpse nearby, no wave on: it eats it and is whole again
  function eatsCorpse({ seed = 'demon-eat' } = {}) {
    asDemons(seed);
    clearResources();
    const imp = createSettler('imp', 1, nearHall(3, 0).x, nearHall(3, 0).y, { hp: 30 });
    settlers = [imp];
    corpses = [corpseAt(nearHall(5, 2))];
    run(8);
    return { hp: imp.hp, maxHp: imp.maxHp, corpses: corpses.length };
  }

  // Two wounded demons; the player selects one more and taps the sacrificial circle: it walks into it and
  // dies, and the wounded are healed to full
  function sacrifice({ seed = 'demon-sacrifice' } = {}) {
    asDemons(seed);
    clearResources();
    invalidateAllPaths();
    const circle = placeBuilding('sacrifice_circle', nearHall(-4, 0).x, nearHall(-4, 0).y);
    const victim = createSettler('imp', 1, nearHall(2, 2).x, nearHall(2, 2).y);
    const a = createSettler('imp', 2, nearHall(3, 0).x, nearHall(3, 0).y, { hp: 20 });
    const b = createSettler('demon', 3, nearHall(0, 3).x, nearHall(0, 3).y, { hp: 50 });
    settlers = [victim, a, b];
    corpses = [];
    waveTimer = 999;
    selectedSettler = victim;
    // a tap on the circle opens its card (#211); its button sends the selected settler in
    buildMode = 'interact'; mouse.x = circle.x; mouse.y = circle.y; handleCanvasClick();
    const card = getOpenSheet() === 'building';
    sacrificeSelected(circle);
    const sent = card && victim.sacrificeAt === circle;
    // (healed checked as the victim dies: after it the two may take to sparring, which costs a little hp)
    let healed = false;
    run(10, { each: () => { if (!healed && !settlers.includes(victim)) healed = a.hp >= a.maxHp - 0.1 && b.hp >= b.maxHp - 0.1; } });
    return { sent, victimDead: !settlers.includes(victim), healed };
  }

  // A pair of portals: one by the town hall, one across the map; a worker sent to the far side steps
  // through instead of walking all the way
  function portals({ seed = 'demon-portals' } = {}) {
    asDemons(seed);
    clearResources();
    invalidateAllPaths();
    const g = getGridPos(townHall.x, townHall.y);
    const near = placeBuilding('portal', nearHall(2, 0).x, nearHall(2, 0).y);
    const farTile = tileCenter(COLS - BORDER_MARGIN - 3, g.gy);
    const far = placeBuilding('portal', farTile.x, farTile.y);
    invalidateAllPaths();
    const s = createSettler('imp', 1, nearHall(1, 1).x, nearHall(1, 1).y);
    settlers = [s];
    const target = tileCenter(COLS - BORDER_MARGIN - 2, g.gy + 3);
    let seconds = 0, arrived = false;
    for (let f = 0; f < 15 * 60 && !arrived; f++) {
      moveEntityTowards(s, target.x, target.y, s.speed, false, 1 / 60);
      if (Math.hypot(s.x - target.x, s.y - target.y) < 20) arrived = true;
      seconds += 1 / 60;
    }
    const walking = Math.hypot(target.x - nearHall(1, 1).x, target.y - nearHall(1, 1).y) / (s.speed * GAME_CONFIG.movementScale * 60);
    return { arrived, quicker: seconds < walking / 2, portals: [near.type, far.type] };
  }

  // The demons as the enemy: portals open away from the base and the wave comes out of them
  function demonWave({ seed = 'demon-wave' } = {}) {
    sides.enemy.faction = 'demons';
    start(seed);
    enemies = enemies.filter(en => !en.ancientStoneGolem); // (the ruins' golems, asleep in them: no part of a wave)
    waveNum = 11; startNextWave();
    const minDist = GAME_CONFIG.factions.demons.minPortalTiles * TILE_SIZE;
    const kinds = [...new Set(enemies.map(en => en.enemyKey))];
    return {
      portals: enemyTents.length, farFromBase: enemyTents.every(p => Math.hypot(p.x - townHall.x, p.y - townHall.y) >= minDist),
      byPortals: enemies.every(en => enemyTents.some(p => Math.hypot(p.x - en.x, p.y - en.y) < 2.5 * TILE_SIZE * Math.SQRT2)),
      demons: kinds.every(k => k.startsWith('demon')), enemies: enemies.length
    };
  }

  // A fire imp's arrow sets what it hits burning: the enemy keeps losing hp after the hit (#165)
  // the demons' archer is an imp with a bow, as the humans' (#249): its arrows hit, but set nothing burning
  function fireArrows({ seed = 'demon-fire' } = {}) {
    asDemons(seed);
    clearResources();
    const fireImp = Object.assign(createSettler('imp', 1, nearHall(2, 0).x, nearHall(2, 0).y), { weapon: 'bow', role: 'archer', quiver: true, arrows: 1 });
    settlers = [fireImp];
    const en = createConfiguredEnemy(nearHall(6, 0), 'raider');
    en.speed = 0; en.damage = 0; en.hp = en.maxHp = 1000;
    enemies = [en];
    run(3, { each: () => { waveTimer = 50; } });
    const burnt = en.burning !== undefined;
    const hpAfterHit = en.hp;
    run(2, { each: () => { waveTimer = 50; } });
    return { hit: en.hp < 1000, burnt, keptBurning: en.hp < hpAfterHit, arrowsLeft: fireImp.arrows, type: fireImp.type };
  }

  return { demonColony, eatsCorpse, sacrifice, portals, demonWave, fireArrows };
})());

// Demon enemies out of portals (#177): each starts on a free tile and gets going; there are only as many
// portals as there'd be tents
Object.assign(window.sim, (() => {
  const { start, run } = window.sim;
  function demonPortals({ seed = 'demon-portal-spawn' } = {}) {
    sides.enemy.faction = 'demons';
    start(seed);
    settlers = [settlers[0]];
    const counts = [];
    let onFreeTiles = true, allMoved = true;
    for (let wave = 0; wave < 5; wave++) {
      enemies = [];
      startNextWave();
      for (const en of enemies) {
        const g = getGridPos(en.x, en.y);
        if (isTileBlockedForEnemyStrict(g.gx, g.gy)) onFreeTiles = false;
        en.start = { x: en.x, y: en.y };
      }
      run(9, { each: () => { waveTimer = 50; } }); // (past the muster, #279)
      if (enemies.some(en => en.start && Math.hypot(en.x - en.start.x, en.y - en.start.y) < 20)) allMoved = false; // (the ones out at first)
      counts.push(enemyTents.length);
    }
    return { onFreeTiles, allMoved, portals: counts };
  }
  return { demonPortals };
})());

Object.assign(window.sim, (() => {
  const { start, helpers: { tileCenter, clearResources } } = window.sim;
  // A portal in a thicket with one free tile beside it: every enemy comes out onto a free tile
  function portalInThicket({ seed = 'portal-thicket' } = {}) {
    sides.enemy.faction = 'demons';
    start(seed);
    clearResources();
    const g = getGridPos(townHall.x, townHall.y);
    const p = tileCenter(g.gx + 10, g.gy);
    enemyTents = [{ ...p, hp: 60, maxHp: 60, portal: true }];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if ((dx || dy) && !(dx === -1 && dy === 0)) trees.push({ ...tileCenter(g.gx + 10 + dx, g.gy + dy), hp: 3, maxHp: 3, isGrowing: false, growProgress: 0, priority: 0 });
    }
    resetTileIndex();
    let blocked = 0;
    for (let i = 0; i < 30; i++) {
      const at = getWaveSpawnPos();
      const t = getGridPos(at.x, at.y);
      if (isTileBlockedForEnemyStrict(t.gx, t.gy)) blocked++;
    }
    return { blocked };
  }
  return { portalInThicket };
})());
