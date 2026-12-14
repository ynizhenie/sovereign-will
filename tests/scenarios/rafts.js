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

  function nightRaftSetup(seed) {
    start(seed);
    game.gameMode = 'endless';
    setTerritoryEnabled(false);
    for (const list of [trees, cacti, boulders, ruinWalls, grassList, berryBushes, sticks, pebbles, logs, ironOres, coalOres,
      naturalRocks, waterTiles, farmPlots, desertTiles, beachTiles, boars]) list.length = 0;
    buildings = [];
    blueprints = [];
    rafts = [];
    settlers = [];
    game.craftOrders = [];
    townHall.x = tileCenter(5, 20).x;
    townHall.y = tileCenter(5, 20).y;
    waterTiles.push(tileCenter(11, 20));
    const dock = placeBuilding('dock', tileCenter(10, 20).x, tileCenter(10, 20).y);
    Object.assign(stock, { wood: 100, rope: 100, herbs: 100, torches: 100 });
    const c = GAME_CONFIG.daytime;
    game.dayTime = c.morning + c.day + c.evening + 2;
    game.waveTimer = 999;
    resetTileIndex();
    invalidateAllPaths();
    return dock;
  }

  function raftCraftedAtNight({ seed = 'raft-crafted-at-night' } = {}) {
    const dock = nightRaftSetup(seed);
    const worker = makeSettler(901, townHall.x + 45, townHall.y, { role: 'worker' });
    worker.asleep = true;
    settlers.push(worker);
    const queued = craftDockRaft(dock);
    const order = game.craftOrders.find(o => o.category === 'rafts' && o.id === 'raft');
    let assigned = false, wokeForOrder = false;
    run(30, { each: () => {
      if (order?.crafter === worker) { assigned = true; if (!worker.asleep) wokeForOrder = true; }
    } });
    setTerritoryEnabled(true);
    return {
      queued,
      assigned,
      wokeForOrder,
      raftCreated: game.rafts.some(raft => raft.dock === dock),
      orderCompleted: !!order && !game.craftOrders.includes(order),
      asleepAfterWork: worker.asleep
    };
  }

  function raftDismantledAtNight({ seed = 'raft-dismantled-at-night' } = {}) {
    const dock = nightRaftSetup(seed);
    const raft = createDockRaft(dock) && rafts[0];
    if (!raft) throw new Error('Failed to create a test raft');
    const worker = makeSettler(902, townHall.x + 45, townHall.y, { role: 'worker' });
    worker.asleep = true;
    settlers.push(worker);
    const queued = orderRaftDismantling();
    const order = game.craftOrders.find(o => o.category === 'rafts' && o.id === 'dismantle');
    const woodBefore = stock.wood, ropeBefore = stock.rope;
    let assigned = false, wokeForOrder = false;
    run(30, { each: () => {
      if (order?.crafter === worker) { assigned = true; if (!worker.asleep) wokeForOrder = true; }
    } });
    setTerritoryEnabled(true);
    return {
      queued,
      assigned,
      wokeForOrder,
      raftDismantled: !game.rafts.includes(raft),
      woodRefunded: stock.wood === woodBefore + GAME_CONFIG.buildings.dock.raft.demolishRefund.wood,
      ropeRefunded: stock.rope === ropeBefore + GAME_CONFIG.buildings.dock.raft.demolishRefund.rope,
      orderCompleted: !!order && !game.craftOrders.includes(order),
      asleepAfterWork: worker.asleep
    };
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

  async function raftWaterOrders({ seed = 'raft-water-orders' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    setTerritoryEnabled(false);
    for (const list of [trees, cacti, boulders, ruinWalls, grassList, berryBushes, sticks, pebbles, logs, ironOres, coalOres,
      naturalRocks, waterTiles, farmPlots, desertTiles, beachTiles, boars]) list.length = 0;
    buildings = [];
    blueprints = [];
    rafts = [];
    settlers = [];
    game.raftWrecks = [];
    townHall.x = tileCenter(5, 20).x;
    townHall.y = tileCenter(5, 20).y;
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 15; gx <= 18; gx++) waterTiles.push(tileCenter(gx, gy));
    }
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    createDockRaft(dock);
    const settler = makeSettler(705, ...Object.values(tileCenter(8, 20)));
    settlers.push(settler);
    game.selectedSettler = settler;
    game.selectedGroup = [];
    game.waveTimer = 999999;
    resetTileIndex();
    invalidateAllPaths();

    const { commandTap } = await import('/js/domains/conflict/combat/combat.orders.js');
    const { orderPossessed } = await import('/js/domains/colony/settlers/settlers.orders.js');
    const firstWaterTarget = tileCenter(17, 20);
    const availableRaft = rafts[0];
    rafts = [];
    commandTap([settler], firstWaterTarget.x, firstWaterTarget.y);
    const noRaftRejected = !settler.orderSpot && !settler.orderTarget;
    settler.isPossessed = true;
    orderPossessed(settler, firstWaterTarget.x, firstWaterTarget.y);
    const possessedNoRaftRejected = !settler.order && !settler.orderSpot;
    settler.isPossessed = false;
    rafts = [availableRaft];
    availableRaft.passenger = makeSettler(706, ...Object.values(tileCenter(12, 20)));
    commandTap([settler], firstWaterTarget.x, firstWaterTarget.y);
    const busyRaftRejected = !settler.orderSpot && !settler.orderTarget;
    availableRaft.passenger = null;
    commandTap([settler], firstWaterTarget.x, firstWaterTarget.y);
    run(18);
    const reachedFirstWaterTarget = settler.onRaft &&
      Math.hypot(rafts[0].x - firstWaterTarget.x, rafts[0].y - firstWaterTarget.y) < 20;

    settler.isPossessed = true;
    const secondWaterTarget = tileCenter(16, 10);
    orderPossessed(settler, secondWaterTarget.x, secondWaterTarget.y);
    run(18);
    const redirectedOnWater = settler.onRaft &&
      Math.hypot(rafts[0].x - secondWaterTarget.x, rafts[0].y - secondWaterTarget.y) < 20;

    const landTarget = tileCenter(8, 20);
    orderPossessed(settler, landTarget.x, landTarget.y);
    run(20);
    setTerritoryEnabled(true);
    return {
      reachedFirstWaterTarget,
      redirectedOnWater,
      disembarkedAndReachedLand: !settler.onRaft && !settler.raftTrip &&
        Math.hypot(settler.x - landTarget.x, settler.y - landTarget.y) < 40,
      noRaftRejected,
      possessedNoRaftRejected,
      busyRaftRejected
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

  async function markedOrderUnblocksWhenRaftArrives({ seed = 'marked-order-raft-unblock' } = {}) {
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
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    const settler = makeSettler(602, ...Object.values(tileCenter(8, 20)), { tool: 'axe' });
    const tree = { ...tileCenter(22, 20), hp: 3, maxHp: 3, isGrowing: false, priority: 0 };
    settlers.push(settler);
    trees.push(tree);
    resetTileIndex();
    invalidateAllPaths();
    waveTimer = 999;
    buildMode = 'interact';
    mouse.x = tree.x;
    mouse.y = tree.y;
    const { handleCanvasClick } = await import('/js/ui/map-input.js');
    handleCanvasClick();
    const markedByTap = tree.priority === 1;
    const blockedOnTap = tree.unreachableOrderBlocked === true && !tree.raftRequired;
    run(1);
    const blockedWithoutRaft = tree.unreachableOrderBlocked === true && settler.markTarget !== tree;

    createDockRaft(dock);
    resetTileIndex();
    invalidateAllPaths();
    handleCanvasClick();
    handleCanvasClick();
    const raftMarkedOnTap = tree.priority === 1 && tree.raftRequired === true && !tree.unreachableOrderBlocked;
    run(1);
    const { ctx } = await import('/js/engine/platform/index.js');
    const { drawPriorityMarks } = await import('/js/domains/economy/gathering/index.js');
    const strokeRect = ctx.strokeRect;
    let raftMarkColor = null, blockedMarkColor = null;
    ctx.strokeRect = function (x, y, width, height) {
      if (x === tree.x - 15 && y === tree.y - 15) raftMarkColor = this.strokeStyle;
      return strokeRect.call(this, x, y, width, height);
    };
    drawPriorityMarks();
    tree.nightOrderBlocked = true;
    ctx.strokeRect = function (x, y, width, height) {
      if (x === tree.x - 15 && y === tree.y - 15) blockedMarkColor = this.strokeStyle;
      return strokeRect.call(this, x, y, width, height);
    };
    drawPriorityMarks();
    ctx.strokeRect = strokeRect;
    delete tree.nightOrderBlocked;
    let orderReactivated = false, crossed = false, sawRaft = false, blueWhileOnRaft = false, blueAfterLanding = false;
    for (let frame = 0; frame < 60 * 45; frame++) {
      waveTimer = 999;
      update(1 / 60);
      orderReactivated ||= !tree.unreachableOrderBlocked && tree.priority > 0;
      crossed ||= settler.x > tileCenter(20, 20).x;
      if (settler.onRaft) {
        sawRaft = true;
        blueWhileOnRaft = tree.raftRequired === true && !tree.unreachableOrderBlocked;
      } else if (sawRaft && !blueAfterLanding) {
        blueAfterLanding = tree.raftRequired === true && !tree.unreachableOrderBlocked;
      }
      if (tree.fallen) break;
    }
    setTerritoryEnabled(true);
    return { markedByTap, blockedOnTap, blockedWithoutRaft, raftMarkedOnTap, orderReactivated, crossed, sawRaft, blueWhileOnRaft, blueAfterLanding, treeFelled: !!tree.fallen, raftMarkBlue: raftMarkColor === '#3498db', blockedMarkGray: blockedMarkColor === '#7f8c8d' };
  }

  function hungryWorkerFinishesMarkedTreeAcrossWater({ seed = 'hungry-marked-tree-raft' } = {}) {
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
      for (let gx = 15; gx <= 18; gx++) waterTiles.push(tileCenter(gx, gy));
    }
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    createDockRaft(dock);
    const settler = makeSettler(604, ...Object.values(tileCenter(8, 20)), { tool: 'axe' });
    const tree = { ...tileCenter(22, 20), hp: 3, maxHp: 3, isGrowing: false, priority: 1 };
    settlers.push(settler);
    trees.push(tree);
    stock.food = 10;
    Object.assign(settler, { wantsMeal: true, hunger: 999, activity: 'harvest', markTarget: tree, pickedRes: tree });
    resetTileIndex();
    invalidateAllPaths();

    let crossed = false, landed = false, boardedAgainBeforeFinish = false, mealStarted = false, mealStartedBeforeFinish = false;
    for (let frame = 0; frame < 60 * 50; frame++) {
      waveTimer = 999;
      update(1 / 60);
      crossed ||= settler.x > tileCenter(20, 20).x;
      if (settler.raftTrip?.stage === 'working' && crossed) landed = true;
      const taskFinished = !trees.includes(tree);
      if (landed && !taskFinished && settler.raftTrip?.stage === 'boarding') boardedAgainBeforeFinish = true;
      if (settler.activity === 'goEat') {
        mealStarted = true;
        if (!taskFinished) mealStartedBeforeFinish = true;
      }
      if (mealStarted && settler.eating) break;
    }
    setTerritoryEnabled(true);
    return {
      crossed,
      treeTaskFinished: !trees.includes(tree),
      boardedAgainBeforeFinish,
      mealStarted,
      mealStartedAfterTask: !mealStartedBeforeFinish
    };
  }

  function soldierWaitsForOccupiedRaftToHuntBoar({ seed = 'soldier-waits-occupied-raft' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    game.waveTimer = 999999;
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
      for (let gx = 15; gx <= 18; gx++) waterTiles.push(tileCenter(gx, gy));
    }
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    createDockRaft(dock);
    const raft = rafts[0];
    const hunter = makeSettler(605, ...Object.values(tileCenter(8, 20)), { weapon: 'sword', role: 'soldier' });
    const worker = makeSettler(606, ...Object.values(tileCenter(9, 20)));
    const boar = { ...tileCenter(22, 20), hp: 100, maxHp: 100, priority: 0, wanderTimer: 0, wanderInterval: 999, targetX: tileCenter(22, 20).x, targetY: tileCenter(22, 20).y };
    settlers.push(hunter, worker);
    boars.push(boar);
    hunter.huntingBoar = boar;
    hunter.hunger = 999;
    worker.hunger = 999;
    raft.passenger = worker;
    resetTileIndex();
    invalidateAllPaths();

    for (let frame = 0; frame < 60 * 3; frame++) {
      waveTimer = 999;
      update(1 / 60);
    }
    const waitedWhileOccupied = hunter.activity !== 'harvest' && !hunter.raftTrip;
    const keptTarget = hunter.huntingBoar === boar;
    raft.passenger = null;
    let resumedWithRaft = false;
    for (let frame = 0; frame < 60 * 30; frame++) {
      waveTimer = 999;
      update(1 / 60);
      if (hunter.raftTrip || boar.hp < boar.maxHp) resumedWithRaft = true;
      if (boar.isCarcass) break;
    }
    setTerritoryEnabled(true);
    return { waitedWhileOccupied, keptTarget, resumedWithRaft };
  }

  async function petRaftCrossing({ seed = 'pet-raft-crossing', type = 'dog', faction = 'humans' } = {}) {
    const [{ moveEntityTowards }, { tickPet }] = await Promise.all([
      import('/js/engine/movement/index.js'),
      import('/js/domains/colony/pets/pets.behaviours.js')
    ]);
    setSideFaction('player', faction);
    start(seed);
    game.gameMode = 'endless';
    isPaused = true;
    setTerritoryEnabled(false);
    for (const list of [trees, cacti, boulders, ruinWalls, grassList, berryBushes, sticks, pebbles, logs, ironOres, coalOres,
      naturalRocks, waterTiles, farmPlots, desertTiles, beachTiles, boars]) list.length = 0;
    game.buildings = [];
    blueprints = [];
    game.rafts = [];
    game.settlers = [];
    game.enemies = [];
    townHall.x = tileCenter(5, 20).x;
    townHall.y = tileCenter(5, 20).y;
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 15; gx <= 18; gx++) waterTiles.push(tileCenter(gx, gy));
    }
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    createDockRaft(dock);
    const raft = rafts[0];
    const soldier = makeSettler(701, ...Object.values(tileCenter(8, 20)), { weapon: 'sword', role: 'soldier' });
    const pet = makeSettler(702, ...Object.values(tileCenter(9, 20)), {
      type, role: 'pet', speed: 0.4, radius: type === 'dog' ? 9 : 10, petKeeperId: 701, petSleep: 20
    });
    const enemy = { ...tileCenter(9, 20), hp: 100, maxHp: 100, radius: 8, type: 'raider', speed: 0 };
    soldier.fightTarget = enemy;
    game.settlers.push(soldier, pet);
    game.enemies.push(enemy);
    resetTileIndex();
    invalidateAllPaths();
    const tick = { dt: 1 / 60, isWaveActive: false };
    const target = tileCenter(22, 20);
    moveEntityTowards(pet, target.x, target.y, pet.speed, false, tick.dt);
    const petDidNotTakeOwnRaft = !pet.raftTrip && !pet.onRaft && pet.x < tileCenter(15, 20).x;
    let waitedForPet = false, petStayedOnWait = false, petWasCarried = false, petWasLinked = false;
    let crossed = false;
    for (let frame = 0; frame < 60 * 90; frame++) {
      game.pathTick++;
      moveEntityTowards(soldier, target.x, target.y, soldier.speed, false, tick.dt);
      tickPet(pet, tick);
      const trip = soldier.raftTrip;
      petWasLinked ||= pet.raftCompanionId === soldier.id;
      if (trip?.stage === 'approach') {
        const soldierAtShore = Math.hypot(soldier.x - trip.originLand.x, soldier.y - trip.originLand.y) <= 8;
        const petAtShore = Math.hypot(pet.x - trip.originLand.x, pet.y - trip.originLand.y) <= 28;
        if (soldierAtShore && !petAtShore) {
          waitedForPet = true;
          petStayedOnWait ||= pet.activity === 'petRaftWait' && enemy.hp === enemy.maxHp;
        }
      }
      petWasCarried ||= soldier.onRaft && pet.onRaft && raft.passenger === soldier;
      crossed ||= soldier.x > tileCenter(18, 20).x && pet.x > tileCenter(18, 20).x;
      if (crossed && soldier.raftTrip?.stage === 'working') break;
    }
    setTerritoryEnabled(true);
    return {
      petDidNotTakeOwnRaft,
      waitedForPet,
      petStayedOnWait,
      petWasCarried,
      petWasLinked,
      crossed,
      petHasNoTrip: !pet.raftTrip,
      enemyUntouched: enemy.hp === enemy.maxHp
    };
  }

  async function ghostFollowsRaftRidingNecromancer({ seed = 'ghost-follows-necromancer-raft' } = {}) {
    const [{ moveEntityTowards }, { tickPet }] = await Promise.all([
      import('/js/engine/movement/index.js'),
      import('/js/domains/colony/pets/pets.behaviours.js')
    ]);
    setSideFaction('player', 'undead');
    start(seed);
    game.gameMode = 'endless';
    isPaused = true;
    setTerritoryEnabled(false);
    for (const list of [trees, cacti, boulders, ruinWalls, grassList, berryBushes, sticks, pebbles, logs, ironOres, coalOres,
      naturalRocks, waterTiles, farmPlots, desertTiles, beachTiles, boars]) list.length = 0;
    game.buildings = [];
    blueprints = [];
    game.rafts = [];
    game.settlers = [];
    game.enemies = [];
    townHall.x = tileCenter(5, 20).x;
    townHall.y = tileCenter(5, 20).y;
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 15; gx <= 18; gx++) waterTiles.push(tileCenter(gx, gy));
    }
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    createDockRaft(dock);
    const raft = rafts[0];
    const necromancer = makeSettler(711, ...Object.values(tileCenter(8, 20)), { tool: 'necro_staff' });
    const ghost = makeSettler(712, ...Object.values(tileCenter(9, 20)), { type: 'ghost', role: 'pet', ghostly: true, speed: 1.6 });
    game.settlers.push(necromancer, ghost);
    resetTileIndex();
    invalidateAllPaths();
    const tick = { dt: 1 / 60, isWaveActive: true };
    const target = tileCenter(22, 20);
    let ghostOverWater = false, necromancerCrossed = false;
    for (let frame = 0; frame < 60 * 60; frame++) {
      game.pathTick++;
      moveEntityTowards(necromancer, target.x, target.y, necromancer.speed, false, tick.dt);
      tickPet(ghost, tick);
      ghostOverWater ||= waterTiles.some(water => Math.hypot(ghost.x - water.x, ghost.y - water.y) < 18);
      necromancerCrossed ||= necromancer.x > tileCenter(18, 20).x;
      if (necromancerCrossed && ghost.x > tileCenter(18, 20).x) break;
    }
    setTerritoryEnabled(true);
    return {
      necromancerCrossed,
      ghostFollowedAcrossWater: ghostOverWater && ghost.x > tileCenter(18, 20).x,
      ghostNeverUsedRaft: !ghost.raftTrip && !ghost.onRaft && raft.passenger !== ghost
    };
  }

  async function raftWorkerDoesNotReboardOnSameIsland({ seed = 'raft-same-island-walk' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    setTerritoryEnabled(true);
    window.sim.helpers.clearResources();
    buildings = [];
    blueprints = [];
    rafts = [];
    settlers = [];
    townHall.x = tileCenter(5, 20).x;
    townHall.y = tileCenter(5, 20).y;
    waterTiles = [];
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 15; gx <= 18; gx++) waterTiles.push(tileCenter(gx, gy));
    }
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    createDockRaft(dock);
    const raft = rafts[0];
    raft.x = tileCenter(18, 20).x;
    raft.y = tileCenter(18, 20).y;
    const settler = makeSettler(607, ...Object.values(tileCenter(22, 20)));
    settlers.push(settler);
    const target = { ...tileCenter(50, 20), hp: 100, maxHp: 100, isGrowing: false };
    trees.push(target);
    settler.raftTrip = {
      raft, dock, stage: 'working', target,
      originWater: tileCenter(15, 20), originLand: tileCenter(14, 20), shore: tileCenter(19, 20)
    };
    resetTileIndex();
    invalidateAllPaths();
    const { getSettlerReach, getReachDistanceToResource, moveEntityTowards, setReachBounds } =
      await import('/js/engine/movement/index.js');
    const { getFrontierTiles } = await import('/js/domains/world/index.js');
    setReachBounds(() => ({ gx0: 0, gy0: 0, gx1: 30, gy1: 40 }));
    const targetOutsideColonyPath = getReachDistanceToResource(getSettlerReach(settler), target) === Infinity;
    moveEntityTowards(settler, target.x, target.y, settler.speed, false, 1 / 60);
    const didNotReboard = settler.raftTrip?.stage === 'working' && !settler.onRaft && raft.passenger !== settler;
    setReachBounds(() => getFrontierTiles());
    setTerritoryEnabled(true);
    return { targetOutsideColonyPath, didNotReboard };
  }

  async function nightSettlerReturnsFromIslandToSleep({ seed = 'raft-night-return' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    setTerritoryEnabled(false);
    window.sim.helpers.clearResources();
    game.enemyCamps = [];
    game.enemyCamp = null;
    game.enemies = [];
    buildings = [];
    blueprints = [];
    rafts = [];
    game.raftWrecks = [];
    settlers = [];
    townHall.x = tileCenter(8, 20).x;
    townHall.y = tileCenter(8, 20).y;
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 15; gx <= 18; gx++) waterTiles.push(tileCenter(gx, gy));
    }
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    createDockRaft(dock);
    const raft = rafts[0];
    raft.x = tileCenter(18, 20).x;
    raft.y = tileCenter(18, 20).y;
    const settler = makeSettler(901, ...Object.values(tileCenter(22, 20)));
    settler.asleep = true;
    settler.raftTrip = {
      raft, dock, stage: 'working', target: tileCenter(22, 20),
      originWater: tileCenter(15, 20), originLand: tileCenter(14, 20), shore: tileCenter(19, 20)
    };
    settlers.push(settler);
    game.dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 1;
    game.waveTimer = 999999;
    resetTileIndex();
    invalidateAllPaths();

    let returnStarted = false;
    run(30, { each: () => {
      returnStarted ||= settler.raftTrip?.returningHome === true && !settler.asleep;
    } });
    setTerritoryEnabled(true);
    return {
      returnStarted,
      returnedToHall: !settler.raftTrip && Math.hypot(settler.x - townHall.x, settler.y - townHall.y) < 150,
      sleptAtHall: settler.asleep && settler.sleepAt === townHall
    };
  }

  async function nightWorkerEscortNeedsTwoRafts({ seed = 'night-worker-escort-rafts' } = {}) {
    const check = (raftCount, suffix) => {
      start(`${seed}-${suffix}`);
      game.gameMode = 'endless';
      setTerritoryEnabled(false);
      window.sim.helpers.clearResources();
      game.enemyCamps = [];
      game.enemyCamp = null;
      game.enemies = [];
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
      for (let i = 0; i < raftCount; i++) createDockRaft(dock);
      const watch = makeSettler(801, ...Object.values(tileCenter(10, 19)), { weapon: 'sword', role: 'soldier' });
      const worker = makeSettler(802, ...Object.values(tileCenter(10, 20)), { tool: 'axe', role: 'worker' });
      const guard = makeSettler(803, ...Object.values(tileCenter(10, 21)), { weapon: 'sword', role: 'soldier' });
      settlers.push(watch, worker, guard);
      stock.torches = 0;
      const tree = { ...tileCenter(22, 20), hp: 1000, maxHp: 1000, isGrowing: false, priority: 1 };
      trees.push(tree);
      game.dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 1;
      game.waveTimer = 999999;
      resetTileIndex();
      invalidateAllPaths();
      let workerTripStarted = false, guardTripStarted = false;
      let workerBoarded = false, guardBoarded = false;
      let escortChanges = 0, wasEscorted = false;
      run(12, { each: () => {
        waveTimer = 999;
        const escorted = worker.escortId === guard.id && guard.escortingId === worker.id;
        if (escorted !== wasEscorted) escortChanges++;
        wasEscorted = escorted;
        if (worker.raftTrip) workerTripStarted = true;
        if (guard.raftTrip) guardTripStarted = true;
        if (worker.onRaft) workerBoarded = true;
        if (guard.onRaft) guardBoarded = true;
      } });
      return { workerTripStarted, guardTripStarted, workerBoarded, guardBoarded, escortChanges };
    };

    const oneRaft = check(1, 'one');
    const twoRafts = check(2, 'two');
    setTerritoryEnabled(true);
    return { oneRaft, twoRafts };
  }

  async function lostRaftLeavesGatherableWreck({ seed = 'lost-raft-wreck' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    setTerritoryEnabled(false);
    window.sim.helpers.clearResources();
    buildings = [];
    blueprints = [];
    rafts = [];
    game.raftWrecks = [];
    settlers = [];
    townHall.x = tileCenter(8, 20).x;
    townHall.y = tileCenter(8, 20).y;
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 15; gx <= 18; gx++) waterTiles.push(tileCenter(gx, gy));
    }
    const dock = placeBuilding('dock', ...Object.values(tileCenter(14, 20)));
    createDockRaft(dock);
    const raft = rafts[0];
    raft.x = tileCenter(18, 20).x;
    raft.y = tileCenter(18, 20).y;
    const passenger = makeSettler(902, ...Object.values(tileCenter(22, 20)));
    passenger.raftTrip = {
      raft, dock, stage: 'working', target: tileCenter(22, 20),
      originWater: tileCenter(15, 20), originLand: tileCenter(14, 20), shore: tileCenter(19, 20)
    };
    settlers.push(passenger);
    game.craftOrders = [{ category: 'rafts', id: 'dismantle', raft }];
    resetTileIndex();
    invalidateAllPaths();

    const { removeDeadSettlers } = await import('/js/domains/colony/settlers/index.js');
    const gathering = await import('/js/domains/economy/gathering/index.js');
    const gatheringBehaviours = await import('/js/domains/economy/gathering/gathering.behaviours.js');
    const { createSettlerTick } = await import('/js/domains/colony/settlers/settlers.behaviours.js');
    passenger.hp = 0;
    removeDeadSettlers();
    const wreck = game.raftWrecks[0];
    const wreckTile = wreck ? getGridPos(wreck.x, wreck.y) : null;
    const wreckIsPassable = !!wreckTile && !isTileBlockedForSettler(wreckTile.gx, wreckTile.gy);
    const raftRemoved = !rafts.includes(raft) && !game.craftOrders.some(order => order.raft === raft);
    createDockRaft(dock);
    const orphanedRaft = rafts[0];
    orphanedRaft.x = tileCenter(18, 20).x;
    orphanedRaft.y = tileCenter(18, 20).y;
    const vanishedPassenger = makeSettler(904, ...Object.values(tileCenter(22, 20)));
    orphanedRaft.currentPassengerId = vanishedPassenger.id;
    settlers.push(vanishedPassenger);
    settlers = [];
    removeDeadSettlers();
    const vanishedRaftRemoved = !rafts.includes(orphanedRaft);
    const autoGatherable = wreck && gathering.getWorkableResources().includes(wreck);
    const markable = wreck && gathering.getHarvestableResources().includes(wreck);
    if (wreck) gathering.setResourcePriority(wreck, 1);
    const unarmed = wreck && makeSettler(905, wreck.x, wreck.y);
    if (unarmed) {
      settlers = [unarmed];
    }
    const unarmedTick = unarmed && createSettlerTick(0);
    const unarmedRejected = !!unarmed && !gatheringBehaviours.canSettlerHarvest(unarmed, wreck, unarmedTick) &&
      gatheringBehaviours.pickResourceToHarvest(unarmed, unarmedTick, true) !== wreck;
    const worker = wreck && makeSettler(903, wreck.x, wreck.y);
    let axeOrderAccepted = false;
    if (worker) {
      worker.tool = 'axe';
      settlers = [worker];
      const markedTick = createSettlerTick(0);
      axeOrderAccepted = gatheringBehaviours.canSettlerHarvest(worker, wreck, markedTick) &&
        gatheringBehaviours.harvestMarked(worker, markedTick) && worker.markTarget === wreck;
      wreck.harvestProgress = 0;
      const tick = { dt: 1, resourceKind: new Map([[wreck, 'raft_wreck']]) };
      for (let i = 0; i < 5; i++) gathering.workResource(worker, wreck, tick);
    }
    const tookTime = !!wreck && game.raftWrecks.includes(wreck) && wreck.harvestProgress === 5;
    if (worker && wreck) gathering.workResource(worker, wreck, { dt: 1, resourceKind: new Map([[wreck, 'raft_wreck']]) });
    const harvested = !!wreck && !game.raftWrecks.includes(wreck) &&
      worker.carrying?.type === 'bundle' &&
      worker.carrying.items.some(item => item.type === 'wood' && item.amount === 2) &&
      worker.carrying.items.some(item => item.type === 'rope' && item.amount === 1);
    setTerritoryEnabled(true);
    return { raftRemoved, vanishedRaftRemoved, wreckIsPassable, autoGatherable, markable, unarmedRejected, axeOrderAccepted, tookTime, harvested };
  }

  async function fishingZoneByRaft({ shore = false, night = false, seed = 'fishing-zone-raft' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    setTerritoryEnabled(false);
    window.sim.helpers.clearResources();
    game.enemyCamps = [];
    game.enemyCamp = null;
    game.enemies = [];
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
    createDockRaft(dock);
    const raft = game.rafts[0];
    const spot = waterTiles.find(w => w.x === tileCenter(shore ? 18 : 17, 20).x && w.y === tileCenter(shore ? 18 : 17, 20).y);
    spot.fishCount = 1;
    resetTileIndex();
    invalidateAllPaths();
    const fisher = makeSettler(910, ...Object.values(tileCenter(8, 20)), { tool: 'rod' });
    fisher.bait = true;
    settlers.push(fisher);
    buildMode = 'interact';
    mouse.x = spot.x;
    mouse.y = spot.y;
    const { handleCanvasClick, setMode } = await import('/js/ui/map-input.js');
    handleCanvasClick();
    const waterClickDidNotMark = !spot.isFishing;
    const zoneToolAvailable = !!document.getElementById('btn-zone_fishing');
    setMode('zone_fishing');
    handleCanvasClick();
    const zoneMarked = spot.isFishing;
    setMode('interact');
    handleCanvasClick();
    const zoneRemainsAfterOrdinaryClick = spot.isFishing;
    setMode('zone_clear');
    handleCanvasClick();
    const zoneRemovedFromZonesTab = !spot.isFishing;
    setMode('zone_fishing');
    handleCanvasClick();

    let fished = false, fishedOnRaft = false, fisherWasFishingOnRaft = false, crossed = false;
    let nightfallSet = false, returnedToDock = false, fishedAfterNightfall = false;
    let nightTorchFree = false, nightEscortFree = false, nightReachFree = false;
    if (night) stock.torches = 0;
    waveTimer = 999999;
    for (let frame = 0; frame < 60 * 90 && !returnedToDock; frame++) {
      waveTimer = 999;
      const fishingAtNightfall = shore
        ? fisher.activity === 'fish' && fisher.working > 0
        : fisher.raftTrip?.stage === 'working';
      if (night && !nightfallSet && fishingAtNightfall) {
        game.dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 1;
        nightfallSet = true;
        nightTorchFree = !fisher.torchInHand;
        nightEscortFree = fisher.escortId == null && fisher.escortingId == null;
        nightReachFree = nightReach(fisher) === Infinity;
      }
      update(1 / 60);
      crossed ||= fisher.x > tileCenter(19, 20).x - 5;
      if (!fished && fisher.carrying?.type === 'rawFish') {
        fished = true;
        fishedAfterNightfall = nightfallSet;
        fishedOnRaft = fisher.onRaft;
        fisherWasFishingOnRaft = !!(fisher.onRaft && fisher.activity === 'fish' && fisher.working > 0);
      }
      returnedToDock = !!(fished && !fisher.raftTrip && !fisher.onRaft && !fisher.carrying &&
        Math.hypot(raft.x - dock.pierWater.x, raft.y - dock.pierWater.y) <= 8);
    }
    setTerritoryEnabled(true);
    const result = {
      waterClickDidNotMark, zoneToolAvailable, zoneMarked, zoneRemainsAfterOrdinaryClick, zoneRemovedFromZonesTab,
      fished, fishedOnRaft, fisherWasFishingOnRaft, nightfallSet, fishedAfterNightfall,
      returnedToDock, crossed
    };
    if (shore && night) Object.assign(result, { nightTorchFree, nightEscortFree, nightReachFree });
    return result;
  }

  async function markedResourceHarvestedFromRaft({ seed = 'raft-resource-work' } = {}) {
    start(seed);
    game.gameMode = 'endless';
    setTerritoryEnabled(false);
    window.sim.helpers.clearResources();
    game.enemyCamps = [];
    game.enemyCamp = null;
    game.enemies = [];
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
    createDockRaft(dock);
    for (const [gx, gy] of [[19, 19], [19, 21], [20, 20]]) {
      placeBuilding('wall_wood', ...Object.values(tileCenter(gx, gy)));
    }
    const worker = makeSettler(911, ...Object.values(tileCenter(8, 20)), { tool: 'axe' });
    settlers.push(worker);
    const target = { ...tileCenter(19, 20), hp: 1, maxHp: 1, isGrowing: false, priority: 1 };
    trees.push(target);
    resetTileIndex();
    invalidateAllPaths();
    let workedOnRaft = false;
    waveTimer = 999999;
    for (let frame = 0; frame < 60 * 45 && !target.fallen; frame++) {
      waveTimer = 999;
      update(1 / 60);
      if (target.hp < target.maxHp && worker.onRaft && worker.raftTrip?.stage === 'working') workedOnRaft = true;
    }
    setTerritoryEnabled(true);
    return { workedOnRaft, treeFelled: !!target.fallen };
  }

  return {
    autonomousRaftCrossing, dismantleRaftFromRemoteIsland, dockCardActions, fruitRaftCrossing,
    fishingZoneByRaft, markedResourceHarvestedFromRaft, raftCraftedAtNight, raftDismantledAtNight,
    hungryWorkerFinishesMarkedTreeAcrossWater, markedOrderUnblocksWhenRaftArrives,
    lostRaftLeavesGatherableWreck, nightSettlerReturnsFromIslandToSleep, nightWorkerEscortNeedsTwoRafts,
    possessedRaftCrossing, raftCraftOrder, raftWaterOrders, raftWorkerDoesNotReboardOnSameIsland,
    soldierWaitsForOccupiedRaftToHuntBoar, petRaftCrossing, ghostFollowsRaftRidingNecromancer
  };
})());
