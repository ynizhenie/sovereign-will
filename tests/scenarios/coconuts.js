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

  return { coconutHarvest, palmSaplingDrops, palmZonePlanting };
})());
