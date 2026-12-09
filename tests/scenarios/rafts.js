Object.assign(window.sim, (() => {
  const { start, run, helpers: { makeSettler, placeBuilding } } = window.sim;
  const tileCenter = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
  const openCraftTab = () => {
    document.querySelector('[data-action="switchTab"][data-arg="tab-craft"]')?.click();
    updateUI();
  };

  function dockCardActions({ seed = 'dock-card-test' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    setTerritoryEnabled(false);
    for (const list of [trees, cacti, boulders, ruinWalls, grassList, berryBushes, sticks, pebbles, logs, ironOres, coalOres,
      naturalRocks, waterTiles, farmPlots, desertTiles, beachTiles, boars]) list.length = 0;
    buildings = [];
    blueprints = [];
    rafts = [];
    settlers = [];
    townHall.x = tileCenter(5, 20).x;
    townHall.y = tileCenter(5, 20).y;
    waterTiles.push(tileCenter(13, 20));
    const wall = placeBuilding('wall_wood', ...Object.values(tileCenter(10, 20)));
    const dock = placeBuilding('dock', ...Object.values(tileCenter(12, 20)));
    stock.wood = 100;
    stock.rope = 100;

    buildMode = 'interact';
    mouse.x = townHall.x;
    mouse.y = townHall.y;
    handleCanvasClick();
    updateUI();
    const hallMenu = document.getElementById('card-hall');
    const hallMenuVisible = getComputedStyle(hallMenu).display !== 'none';
    const hallShowsHire = hallMenuVisible && document.querySelectorAll('#hall-hire .tile').length > 0;
    openBuildingCard(wall);
    const wallHallMenuHidden = getComputedStyle(hallMenu).display === 'none';
    openBuildingCard(dock);
    const buttons = [...document.querySelectorAll('#card-actions button')];
    const dockCraftHidden = !buttons.some(button => button.textContent.toLowerCase().includes('плот'));
    const dockHallMenuHidden = getComputedStyle(hallMenu).display === 'none';
    openCraftTab();
    run(1);
    const raftButton = document.getElementById('btn-raft');
    const raftCraftEnabled = !!raftButton && !raftButton.classList.contains('cant-afford') &&
      !raftButton.querySelector('.cost-part.short');
    if (raftButton) raftButton.click();

    setTerritoryEnabled(true);
    return { hallMenuVisible, hallShowsHire, wallHallMenuHidden, dockHallMenuHidden, dockCraftHidden, raftButton: !!raftButton, raftCraftEnabled, raftOrderCount: getDockRaftOrderCount(dock) };
  }

  function raftCraftOrder({ seed = 'raft-craft-order' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    game.armory = {};
    setTerritoryEnabled(false);
    for (const list of [trees, cacti, boulders, ruinWalls, grassList, berryBushes, sticks, pebbles, logs, ironOres, coalOres,
      naturalRocks, waterTiles, farmPlots, desertTiles, beachTiles, boars]) list.length = 0;
    buildings = [];
    blueprints = [];
    rafts = [];
    settlers = [];
    townHall.x = tileCenter(5, 20).x;
    townHall.y = tileCenter(5, 20).y;
    waterTiles.push(tileCenter(11, 20));
    const dock = placeBuilding('dock', ...Object.values(tileCenter(10, 20)));
    game.craftOrders = [];
    resetTileIndex();
    invalidateAllPaths();
    stock.wood = 4;
    stock.rope = 0;
    stock.herbs = 2;
    openCraftTab();
    run(1);
    const raftButton = document.getElementById('btn-raft');
    const raftCraftEnabled = !!raftButton && !raftButton.classList.contains('cant-afford') &&
      !raftButton.querySelector('.cost-part.short');
    const dockHeading = document.querySelector('#craft-supplies .craft-place[data-place="dock"] .panel-heading span')?.textContent;
    const dockHeadingLocalized = dockHeading === GAME_CONFIG.buildings.dock.label;
    if (raftButton) {
      raftButton.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      raftButton.click();
    }
    const raftButtonAccepted = !!raftButton && raftButton.classList.contains('btn-ok');
    const toast = document.getElementById('toast-notification');
    const raftNotificationShown = !!toast && toast.classList.contains('ok') && !!toast.textContent.trim();
    const queued = game.craftOrders.map(order => `${order.category}:${order.id}`);
    setTerritoryEnabled(true);
    return { queued, raftCraftEnabled, dockHeadingLocalized, raftButtonAccepted, raftNotificationShown, raftOrderCount: getDockRaftOrderCount(dock) };
  }

  function dismantleRaftFromRemoteIsland({ seed = 'raft-dismantle-remote' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    game.waveTimer = 999999;
    game.armory = {};
    setTerritoryEnabled(false);
    for (const list of [trees, cacti, boulders, ruinWalls, grassList, berryBushes, sticks, pebbles, logs, ironOres, coalOres,
      naturalRocks, waterTiles, farmPlots, desertTiles, beachTiles, boars]) list.length = 0;
    buildings = [];
    blueprints = [];
    rafts = [];
    settlers = [];
    townHall.x = tileCenter(8, 20).x;
    townHall.y = tileCenter(8, 20).y;
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 15; gx <= 18; gx++) waterTiles.push(tileCenter(gx, gy));
    }
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    const raft = createDockRaft(dock) && rafts[0];
    if (!raft) throw new Error('Failed to create a test raft');
    raft.x = tileCenter(18, 20).x;
    raft.y = tileCenter(18, 20).y;
    removeBuilding(dock);
    const warehouse = placeBuilding('warehouse', ...Object.values(tileCenter(25, 20)));
    const settler = makeSettler(801, ...Object.values(tileCenter(22, 20)), { tool: 'none' });
    settlers.push(settler);
    settler.targetEquipment = null;
    settler.carrying = null;
    game.armory = {};
    game.craftOrders = [];
    resetTileIndex();
    invalidateAllPaths();
    game.enemies.length = 0;
    openCraftTab();
    const dismantleButton = document.querySelector('[data-item="rafts:raft"] .row-apart');
    const woodBefore = stock.wood, ropeBefore = stock.rope;
    if (dismantleButton) dismantleButton.click();
    const queued = game.craftOrders.some(order => order.id === 'dismantle' && order.raft === raft);
    let dismantledAtRaft = false, carryingRefund = false;
    loot.length = 0;
    for (let frame = 0; frame < 60 * 45; frame++) {
      waveTimer = 999;
      update(1 / 60);
      if (!carryingRefund && !rafts.includes(raft) && settler.carrying?.forCraftDelivery) {
        carryingRefund = true;
        dismantledAtRaft = Math.hypot(settler.x - raft.x, settler.y - raft.y) < 70;
      }
      if (carryingRefund && !settler.carrying) break;
    }
    setTerritoryEnabled(true);
    return {
      queued,
      dockDestroyed: !buildings.includes(dock),
      dismantled: !rafts.includes(raft),
      dismantledAtRaft,
      deliveredToWarehouse: Math.hypot(settler.x - warehouse.x, settler.y - warehouse.y) <= 120 &&
        warehouse.store?.wood === 2 && warehouse.store?.rope === 1,
      woodRefunded: stock.wood === woodBefore + 2,
      ropeRefunded: stock.rope === ropeBefore + 1
    };
  }

  function possessedRaftCrossing({ seed = 'possessed-raft-crossing' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    setTerritoryEnabled(false);
    for (const list of [trees, cacti, boulders, ruinWalls, grassList, berryBushes, sticks, pebbles, logs, ironOres, coalOres,
      naturalRocks, waterTiles, farmPlots, desertTiles, beachTiles, boars]) list.length = 0;
    buildings = [];
    blueprints = [];
    rafts = [];
    settlers = [];
    townHall.x = tileCenter(5, 20).x;
    townHall.y = tileCenter(5, 20).y;
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 15; gx <= 18; gx++) waterTiles.push(tileCenter(gx, gy));
    }
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    createDockRaft(dock);
    const home = tileCenter(8, 20);
    const far = tileCenter(22, 20);
    const settler = makeSettler(701, home.x, home.y, { isPossessed: true });
    settlers.push(settler);

    let boardingAnimated = false, disembarkingAnimated = false, passengerStayedCentered = true;
    let previousTransition = null;
    const observeTransitions = () => {
      const trip = settler.raftTrip;
      if (!trip || !['boarding', 'disembarking'].includes(trip.stage)) {
        previousTransition = null;
        return;
      }
      if (previousTransition && previousTransition.stage === trip.stage &&
          Math.hypot(settler.x - previousTransition.x, settler.y - previousTransition.y) > 0.2) {
        if (trip.stage === 'boarding' && !settler.onRaft) boardingAnimated = true;
        if (trip.stage === 'disembarking' && !settler.onRaft) disembarkingAnimated = true;
      }
      previousTransition = { stage: trip.stage, x: settler.x, y: settler.y };
      if (settler.onRaft && Math.hypot(settler.x - rafts[0].x, settler.y - rafts[0].y) > 0.2) {
        passengerStayedCentered = false;
      }
    };

    orderPossessed(settler, far.x, far.y);
    let outboundOnRaft = false, outboundHeadingCorrect = false;
    run(25, { each: () => {
      observeTransitions();
      if (settler.onRaft) {
        outboundOnRaft = true;
        const angleDelta = Math.atan2(Math.sin(settler.facing - rafts[0].angle), Math.cos(settler.facing - rafts[0].angle));
        if (Math.abs(rafts[0].angle) < 0.35 && Math.abs(angleDelta) < 0.1) outboundHeadingCorrect = true;
      }
    } });
    const outbound = {
      reached: settler.x > tileCenter(20, 20).x,
      settledAtFarShore: settler.x > tileCenter(20, 20).x,
      tripCleared: !settler.raftTrip,
      raftAtFarShore: raft => Math.abs(raft.x - tileCenter(18, 20).x) < 20
    };
    const raftAtFarShore = outbound.raftAtFarShore(rafts[0]);

    orderPossessed(settler, home.x, home.y);
    let returnOnRaft = false, returnHeadingCorrect = false;
    run(25, { each: () => {
      observeTransitions();
      if (settler.onRaft) {
        returnOnRaft = true;
        const angleDelta = Math.atan2(Math.sin(settler.facing - rafts[0].angle), Math.cos(settler.facing - rafts[0].angle));
        if (Math.abs(Math.abs(rafts[0].angle) - Math.PI) < 0.35 && Math.abs(angleDelta) < 0.1) returnHeadingCorrect = true;
      }
    } });
    setTerritoryEnabled(true);
    return {
      outboundReached: outbound.reached,
      noForcedReturn: outbound.tripCleared && raftAtFarShore && outbound.settledAtFarShore,
      returnReached: settler.x < tileCenter(10, 20).x,
      raftReturnedAcrossWater: Math.abs(rafts[0].x - tileCenter(15, 20).x) < 20,
      outboundOnRaft,
      outboundHeadingCorrect,
      returnOnRaft,
      returnHeadingCorrect,
      boardingAnimated,
      disembarkingAnimated,
      passengerStayedCentered
    };
  }

  function autonomousRaftCrossing({ seed = 'raft-crossing' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    setTerritoryEnabled(false);
    for (const list of [trees, cacti, boulders, ruinWalls, grassList, berryBushes, sticks, pebbles, logs, ironOres, coalOres,
      naturalRocks, waterTiles, farmPlots, desertTiles, beachTiles, boars]) list.length = 0;
    loot.length = 0;
    buildings = [];
    blueprints = [];
    rafts = [];
    settlers = [];
    townHall.x = tileCenter(5, 20).x;
    townHall.y = tileCenter(5, 20).y;
    waterTiles = [];
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 15; gx <= 18; gx++) waterTiles.push({ ...tileCenter(gx, gy), isFishing: false });
    }
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    stock.wood = 100;
    stock.rope = 100;
    createDockRaft(dock);
    const raft = rafts[0];
    const settler = makeSettler(501, ...Object.values(tileCenter(8, 20)), { tool: 'axe' });
    settlers.push(settler);
    const tree = { ...tileCenter(22, 20), hp: 3, maxHp: 3, isGrowing: false, priority: 0 };
    trees.push(tree);
    resetTileIndex();
    invalidateAllPaths();
    let crossed = false;
    let protectedRaft = false, dismantleOrderAvailable = false, dismantleQueued = false;
    let dockRemoved = false, raftStayedWhileNeeded = false;
    let returnTripStarted = false, checkedProtection = false;
    run(150, { each: () => {
      if (settler.x > tileCenter(20, 20).x) crossed = true;
      if (!checkedProtection && settler.raftTrip && settler.raftTrip.stage === 'working') {
        checkedProtection = true;
        protectedRaft = getDismantleableRaftCount() === 0;
        removeBuilding(dock);
        dockRemoved = !buildings.includes(dock) && !raft.dock && !settler.raftTrip.dock;
        dismantleOrderAvailable = getRaftDismantleOrderableCount() === 1;
        dismantleQueued = orderRaftDismantling();
        raftStayedWhileNeeded = rafts.includes(raft) && isRaftNeededForSettlerReturn(raft);
      }
      if (settler.raftTrip && settler.raftTrip.raft === raft &&
          settler.raftTrip.stage !== 'working' && !settler.raftTrip.dock) returnTripStarted = true;
    } });
    setTerritoryEnabled(true);
    return {
      crossed,
      treeFelled: !!tree.fallen,
      settlerReturned: Math.hypot(settler.x - townHall.x, settler.y - townHall.y) < 150,
      protectedRaft,
      dockRemoved,
      dismantleOrderAvailable,
      dismantleQueued,
      raftStayedWhileNeeded,
      returnTripStarted,
      raftDismantled: !rafts.includes(raft),
      raftCount: rafts.length
    };
  }

  function fruitRaftCrossing({ seed = 'fruit-raft-crossing', kind = 'apple', marked = false } = {}) {
    start(seed);
    game.gameMode = 'endless';
    setTerritoryEnabled(false);
    for (const list of [trees, cacti, boulders, ruinWalls, grassList, berryBushes, sticks, pebbles, logs, ironOres, coalOres,
      naturalRocks, waterTiles, farmPlots, desertTiles, beachTiles, boars]) list.length = 0;
    buildings = [];
    blueprints = [];
    rafts = [];
    settlers = [];
    townHall.x = tileCenter(5, 20).x;
    townHall.y = tileCenter(5, 20).y;
    waterTiles = [];
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 15; gx <= 18; gx++) waterTiles.push({ ...tileCenter(gx, gy), isFishing: false });
    }
    loot.length = 0;
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    createDockRaft(dock);
    const settler = makeSettler(601, ...Object.values(tileCenter(8, 20)));
    settlers.push(settler);
    const shorePalm = { ...tileCenter(19, 20), hp: 3, maxHp: 3, isGrowing: false, priority: 0, palm: true, coconutsReady: false };
    trees.push(shorePalm);
    const tree = {
      ...tileCenter(22, 20), hp: 3, maxHp: 3, isGrowing: false, priority: marked ? 1 : 0,
      ...(kind === 'apple' ? { apple: true, applesReady: true } : { palm: true, coconutsReady: true }),
      ...(marked ? { markIntent: kind === 'apple' ? 'apples' : 'coconuts' } : {})
    };
    trees.push(tree);
    resetTileIndex();
    invalidateAllPaths();
    let crossed = false;
    let disembarkedThroughPalm = false;
    let fruitPicked = false;
    for (let frame = 0; frame < 60 * 45; frame++) {
      waveTimer = 999;
      update(1 / 60);
      if (settler.x > tileCenter(20, 20).x) crossed = true;
      if (settler.raftTrip?.stage === 'disembarking' &&
          Math.floor(settler.x / TILE_SIZE) === 19 && Math.floor(settler.y / TILE_SIZE) === 20) {
        disembarkedThroughPalm = true;
      }
      fruitPicked ||= kind === 'apple' ? !tree.applesReady : !tree.coconutsReady;
      if (fruitPicked && !settler.carrying && !settler.raftTrip &&
          Math.hypot(settler.x - townHall.x, settler.y - townHall.y) < 150) break;
    }
    setTerritoryEnabled(true);
    return {
      crossed,
      disembarkedThroughPalm,
      fruitPicked,
      settlerReturned: Math.hypot(settler.x - townHall.x, settler.y - townHall.y) < 150,
      raftReturned: !!rafts[0] && !rafts[0].passenger && rafts[0].dock === dock &&
        Math.hypot(rafts[0].x - dock.pierWater.x, rafts[0].y - dock.pierWater.y) < TILE_SIZE
    };
  }

  return { autonomousRaftCrossing, dismantleRaftFromRemoteIsland, dockCardActions, fruitRaftCrossing, possessedRaftCrossing, raftCraftOrder };
})());
