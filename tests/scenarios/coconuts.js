// Coconut trees
Object.assign(window.sim, (() => {
  const { start, run, helpers: { tileCenter, makeSettler, clearResources } } = window.sim;

  function coconutHarvest({ seed = 'coconut-harvest' } = {}) {
    start(seed);
    clearResources();
    const fallChance = GAME_CONFIG.coconutTrees.fallChance;
    try {
      GAME_CONFIG.coconutTrees.fallChance = 1;
      const hall = getGridPos(townHall.x, townHall.y);
      const palm = {
        ...tileCenter(hall.gx + 4, hall.gy + 2),
        hp: 3, maxHp: 3, isGrowing: false, priority: 0, palm: true,
        coconutsReady: true, coconutGrowth: 1
      };
      trees.push(palm);
      resetTileIndex();
      invalidateAllPaths();
      mouse.x = palm.x;
      mouse.y = palm.y;
      buildMode = 'interact';
      handleCanvasClick();
      const marked = palm.markIntent === 'coconuts' && palm.priority === 1;
      const settler = makeSettler(1, palm.x + 30, palm.y);
      const spot = getResourceApproachPoint(settler, palm);
      if (!spot) throw new Error('No approach point for coconut tree');
      settler.x = spot.x;
      settler.y = spot.y;
      settlers = [settler];
      const tick = game.pathTick;
      pickFruitFrom(settler, palm, GAME_CONFIG.coconutTrees.pickSeconds);
      const carried = (settler.carrying?.items || [settler.carrying]).find(item => item?.type === 'coconuts')?.amount || 0;
      return {
        marked,
        carried,
        ready: palm.coconutsReady,
        damage: 100 - settler.hp,
        stunned: settler.stunnedUntil > tick,
        dropped: loot.some(pile => pile.coconut && pile.yield?.coconuts === 1)
      };
    } finally {
      GAME_CONFIG.coconutTrees.fallChance = fallChance;
    }
  }

  function markedPalmPriority({ seed = 'marked-palm-priority' } = {}) {
    start(seed);
    clearResources();
    const hall = getGridPos(townHall.x, townHall.y);
    const palm = {
      ...tileCenter(hall.gx + 4, hall.gy + 2),
      hp: 3, maxHp: 3, isGrowing: false, palm: true, priority: 1,
      coconutsReady: true, coconutGrowth: 1, markIntent: 'coconuts'
    };
    trees.push(palm);
    const stick = tileCenter(hall.gx + 1, hall.gy);
    const ordinary = addMapResource('stick', stick.x, stick.y);
    resetTileIndex();
    settlers = [
      makeSettler(1, townHall.x, townHall.y),
      makeSettler(2, townHall.x + 2, townHall.y)
    ];
    const [first, second] = settlers;
    const tick = createSettlerTick(1 / 60);
    const firstAssigned = harvestMarked(first, tick);
    const secondAssigned = harvestMarked(second, tick);
    return {
      firstAssignedPalm: firstAssigned && first.markTarget === palm,
      secondAssigned: secondAssigned || second.markTarget === palm,
      ordinaryNotAssigned: !tick.workerAssignments.has(ordinary),
      oneFruitAssignment: tick.fruitAssignments.has(palm) && tick.workerAssignments.get(palm) === 1
    };
  }

  function freeHandsKeepMarkedPalm({ seed = 'free-hands-keep-marked-palm' } = {}) {
    start(seed);
    clearResources();
    const hall = getGridPos(townHall.x, townHall.y);
    const palm = {
      ...tileCenter(hall.gx + 4, hall.gy + 2),
      hp: 3, maxHp: 3, isGrowing: false, palm: true, priority: 1,
      coconutsReady: true, coconutGrowth: 1, markIntent: 'coconuts'
    };
    trees.push(palm);
    resetTileIndex();
    const toolWorker = makeSettler(1, townHall.x, townHall.y, { tool: 'pickaxe' });
    const handWorker = makeSettler(2, townHall.x + 2, townHall.y);
    settlers = [toolWorker, handWorker];
    const firstTick = createSettlerTick(1 / 60);
    const toolFirst = harvestMarked(toolWorker, firstTick);
    const handFirst = harvestMarked(handWorker, firstTick);
    handWorker.activity = 'harvestMarked';
    game.pathTick++;
    const nextTick = createSettlerTick(1 / 60);
    const toolNext = harvestMarked(toolWorker, nextTick);
    const handNext = harvestMarked(handWorker, nextTick);
    return {
      handTakesFirst: !toolFirst && handFirst && handWorker.markTarget === palm,
      toolDoesNotStealNextTick: !toolNext,
      handKeepsPalmNextTick: handNext && handWorker.markTarget === palm
    };
  }

  function markedPalmInterruptsAutoWork({ seed = 'marked-palm-interrupts-auto-work' } = {}) {
    start(seed);
    clearResources();
    game.gameMode = 'endless';
    const hall = getGridPos(townHall.x, townHall.y);
    const palm = {
      ...tileCenter(hall.gx + 4, hall.gy + 2),
      hp: 3, maxHp: 3, isGrowing: false, palm: true, priority: 1,
      coconutsReady: true, coconutGrowth: 1, markIntent: 'coconuts'
    };
    trees.push(palm);
    const stick = tileCenter(hall.gx + 1, hall.gy);
    const ordinary = addMapResource('stick', stick.x, stick.y);
    resetTileIndex();
    settlers = [
      makeSettler(1, townHall.x, townHall.y, { lastBehaviour: patrol, activity: 'patrol', isIdle: true }),
      makeSettler(2, townHall.x + 2, townHall.y, { lastBehaviour: patrol, activity: 'patrol', isIdle: true })
    ];
    game.pathTick = 1000; // neither settler gets the normal whole-behaviour-list recheck this tick
    tickSettlers(1 / 60);
    return {
      firstWentForPalm: settlers[0].markTarget === palm,
      secondDidNotDuplicate: settlers[1].markTarget !== palm,
      automaticResourceDidNotWin: settlers.every(settler => settler.markTarget !== ordinary)
    };
  }

  function selectedCoconutOrder({ seed = 'selected-coconut-order' } = {}) {
    start(seed);
    clearResources();
    game.gameMode = 'endless';
    const hall = getGridPos(townHall.x, townHall.y);
    const palm = {
      ...tileCenter(hall.gx + 4, hall.gy + 2),
      hp: 3, maxHp: 3, isGrowing: false, palm: true, priority: 0,
      coconutsReady: true, coconutGrowth: 1
    };
    trees.push(palm);
    const stick = tileCenter(hall.gx + 1, hall.gy);
    addMapResource('stick', stick.x, stick.y);
    resetTileIndex();
    const settler = makeSettler(1, townHall.x, townHall.y);
    settlers = [settler];
    const accepted = orderSelectedResource(settler, palm);
    tickSettlers(1 / 60);
    return {
      accepted,
      orderKind: settler.order?.kind,
      activity: settler.activity
    };
  }

  function palmSaplingDrops({ seed = 'palm-sapling-drops' } = {}) {
    start(seed);
    clearResources();
    const config = GAME_CONFIG.coconutTrees;
    const old = { bonusChance: config.bonusChance, fellBonusChance: config.fellBonusChance };
    try {
      config.bonusChance = { coconutSaplings: 1 };
      config.fellBonusChance = { coconutSaplings: 1 };
      const worker = makeSettler(1, townHall.x, townHall.y);
      const palm = {
        x: townHall.x + 120, y: townHall.y + 90, hp: 3, maxHp: 3,
        isGrowing: false, palm: true, coconutsReady: true, coconutGrowth: 1
      };
      trees.push(palm);
      const spot = getResourceApproachPoint(worker, palm);
      if (!spot) throw new Error('No approach point for coconut tree');
      worker.x = spot.x;
      worker.y = spot.y;
      pickFruitFrom(worker, palm, config.pickSeconds);
      const picked = (worker.carrying?.items || [worker.carrying]).some(item => item?.type === 'coconutSaplings');
      worker.carrying = null;
      const felledPalm = { ...palm, hp: 3, fallen: false };
      trees.push(felledPalm);
      finishHarvest(worker, felledPalm, 'tree');
      const felled = (worker.carrying?.items || [worker.carrying]).some(item => item?.type === 'coconutSaplings');
      return { picked, felled };
    } finally {
      config.bonusChance = old.bonusChance;
      config.fellBonusChance = old.fellBonusChance;
    }
  }

  function palmZonePlanting({ seed = 'palm-zone-planting' } = {}) {
    start(seed);
    clearResources();
    const hall = getGridPos(townHall.x, townHall.y);
    const beach = tileCenter(hall.gx + 6, hall.gy);
    const desertNear = tileCenter(hall.gx + 7, hall.gy);
    const desertFar = tileCenter(hall.gx + 10, hall.gy);
    const grass = tileCenter(hall.gx + 8, hall.gy + 3);
    beachTiles.push(beach);
    desertTiles.push(desertNear, desertFar);
    resetTileIndex();
    toggleFarmZone(beach.x, beach.y, 'palm');
    toggleFarmZone(desertNear.x, desertNear.y, 'palm');
    toggleFarmZone(desertFar.x, desertFar.y, 'palm');
    toggleFarmZone(grass.x, grass.y, 'palm');
    stock.coconutSaplings = 2;
    settlers = [makeSettler(1, townHall.x, townHall.y, { tool: 'hoe' })];
    run(15, { each: () => { settlers.forEach(settler => { settler.hunger = 999; }); } });
    const palms = trees.filter(tree => tree.palm && tree.isGrowing);
    return {
      zones: farmZones.map(zone => zone.crop),
      plantedOnBeachAndNearDesert: palms.length === 2 && palms.some(palm => palm.x === beach.x) && palms.some(palm => palm.x === desertNear.x),
      saplingsLeft: stock.coconutSaplings
    };
  }

  return { coconutHarvest, markedPalmPriority, freeHandsKeepMarkedPalm, markedPalmInterruptsAutoWork, selectedCoconutOrder, palmSaplingDrops, palmZonePlanting };
})());
