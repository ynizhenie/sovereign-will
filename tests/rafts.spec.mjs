import { test, expect, openGame, sim } from './helpers.mjs';

test('a raft ordered for dismantling waits for its remote worker to return after dock removal', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'autonomousRaftCrossing', {});
  expect(result).toEqual({
    crossed: true,
    treeFelled: true,
    settlerReturned: true,
    protectedRaft: true,
    dockRemoved: true,
    dismantleOrderAvailable: true,
    dismantleQueued: true,
    raftStayedWhileNeeded: true,
    returnTripStarted: true,
    raftDismantled: true,
    raftCount: 0
  });
  expect(errors).toEqual([]);
});

for (const kind of ['apple', 'coconut']) {
  for (const marked of [false, true]) {
    test(`a worker gathers ${marked ? 'marked' : 'automatic'} ${kind} fruit across water by raft`, async ({ page }) => {
      const errors = await openGame(page);
      const result = await sim(page, 'fruitRaftCrossing', { kind, marked });
      expect(result).toEqual({
        crossed: true,
        disembarkedThroughPalm: false,
        fruitPicked: true,
        settlerReturned: true,
        raftReturned: true
      });
      expect(errors).toEqual([]);
    });
  }
}

test('a marked order reactivates when a raft makes its resource reachable', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'markedOrderUnblocksWhenRaftArrives', {});
  expect(result).toEqual({
    markedByTap: true,
    blockedOnTap: true,
    blockedWithoutRaft: true,
    raftMarkedOnTap: true,
    orderReactivated: true,
    crossed: true,
    sawRaft: true,
    blueWhileOnRaft: true,
    blueAfterLanding: true,
    treeFelled: true,
    raftMarkBlue: true,
    blockedMarkGray: true
  });
  expect(errors).toEqual([]);
});

test('a hungry worker finishes a marked resource across water before eating', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'hungryWorkerFinishesMarkedTreeAcrossWater', {});
  expect(result).toEqual({
    crossed: true,
    treeTaskFinished: true,
    boardedAgainBeforeFinish: false,
    mealStarted: true,
    mealStartedAfterTask: true
  });
  expect(errors).toEqual([]);
});

test('a soldier waits for an occupied raft before hunting a remote boar', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'soldierWaitsForOccupiedRaftToHuntBoar', {});
  expect(result).toEqual({ waitedWhileOccupied: true, keptTarget: true, resumedWithRaft: true });
  expect(errors).toEqual([]);
});

for (const { type, faction } of [{ type: 'dog', faction: 'humans' }, { type: 'beast', faction: 'demons' }]) {
  test(`a ${type} waits for its keeper and crosses on the keeper's raft`, async ({ page }) => {
    const errors = await openGame(page);
    expect(await sim(page, 'petRaftCrossing', { type, faction })).toEqual({
      petDidNotTakeOwnRaft: true,
      waitedForPet: true,
      petStayedOnWait: true,
      petWasCarried: true,
      petWasLinked: true,
      crossed: true,
      petHasNoTrip: true,
      enemyUntouched: true
    });
    expect(errors).toEqual([]);
  });
}

test('a ghost follows a necromancer across water without using the raft', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'ghostFollowsRaftRidingNecromancer', {})).toEqual({
    necromancerCrossed: true,
    ghostFollowedAcrossWater: true,
    ghostNeverUsedRaft: true
  });
  expect(errors).toEqual([]);
});

test('a settler walks to a target on its current island instead of boarding the raft again', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'raftWorkerDoesNotReboardOnSameIsland', {})).toEqual({
    targetOutsideColonyPath: true,
    didNotReboard: true
  });
  expect(errors).toEqual([]);
});

test('only the town hall shows hiring; rafts are ordered from the Craft menu, not the dock card', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'dockCardActions', {});
  expect(result).toEqual({
    hallMenuVisible: true,
    hallShowsHire: true,
    wallHallMenuHidden: true,
    dockHallMenuHidden: true,
    dockCraftHidden: true,
    raftButton: true,
    raftCraftEnabled: true,
    raftOrderCount: 1
  });
  expect(errors).toEqual([]);
});

test('the raft craft button stays available when missing rope can be made from herbs', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'raftCraftOrder', {});
  expect(result).toEqual({
    queued: ['recipes:rope', 'rafts:raft'],
    raftCraftEnabled: true,
    dockHeadingLocalized: true,
    raftButtonAccepted: true,
    raftNotificationShown: true,
    raftOrderCount: 1
  });
  expect(errors).toEqual([]);
});

test('a raft craft order wakes one worker at night and lets them sleep after crafting', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'raftCraftedAtNight', {})).toEqual({
    queued: true,
    assigned: true,
    wokeForOrder: true,
    raftCreated: true,
    orderCompleted: true,
    asleepAfterWork: true
  });
  expect(errors).toEqual([]);
});

test('a raft dismantle order wakes one worker at night and lets them sleep after delivery', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'raftDismantledAtNight', {})).toEqual({
    queued: true,
    assigned: true,
    wokeForOrder: true,
    raftDismantled: true,
    woodRefunded: true,
    ropeRefunded: true,
    orderCompleted: true,
    asleepAfterWork: true
  });
  expect(errors).toEqual([]);
});

test('a possessed settler keeps control after crossing and can order a return crossing', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'possessedRaftCrossing', {});
  expect(result).toEqual({
    outboundReached: true,
    noForcedReturn: true,
    returnReached: true,
    raftReturnedAcrossWater: true,
    outboundOnRaft: true,
    outboundHeadingCorrect: true,
    returnOnRaft: true,
    returnHeadingCorrect: true,
    boardingAnimated: true,
    disembarkingAnimated: true,
    passengerStayedCentered: true
  });
  expect(errors).toEqual([]);
});

test('water orders require an available raft, and a possessed passenger can steer it', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'raftWaterOrders', {});
  expect(result).toEqual({
    reachedFirstWaterTarget: true,
    redirectedOnWater: true,
    disembarkedAndReachedLand: true,
    noRaftRejected: true,
    possessedNoRaftRejected: true,
    busyRaftRejected: true
  });
  expect(errors).toEqual([]);
});

test('a settler dismantles a remote raft at the shore and carries the refund to storage', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'dismantleRaftFromRemoteIsland', {});
  expect(result).toEqual({
    queued: true,
    dockDestroyed: true,
    dismantled: true,
    dismantledAtRaft: true,
    deliveredToWarehouse: true,
    woodRefunded: true,
    ropeRefunded: true
  });
  expect(errors).toEqual([]);
});

test('a settler returns to the town hall to sleep after working on a remote island at night', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'nightSettlerReturnsFromIslandToSleep', {});
  expect(result).toEqual({ returnStarted: true, returnedToHall: true, sleptAtHall: true });
  expect(errors).toEqual([]);
});

test('a worker needs a separate raft for their night escort to cross water', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'nightWorkerEscortNeedsTwoRafts', {})).toEqual({
    oneRaft: { workerTripStarted: false, guardTripStarted: false, workerBoarded: false, guardBoarded: false, escortChanges: 0 },
    twoRafts: { workerTripStarted: true, guardTripStarted: true, workerBoarded: true, guardBoarded: true, escortChanges: 1 }
  });
  expect(errors).toEqual([]);
});

test('a lost raft becomes a marked, harvestable wreck that needs an axe and leaves no transport behind', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'lostRaftLeavesGatherableWreck', {});
  expect(result).toEqual({
    raftRemoved: true,
    vanishedRaftRemoved: true,
    wreckIsPassable: true,
    autoGatherable: true,
    markable: true,
    unarmedRejected: true,
    axeOrderAccepted: true,
    tookTime: true,
    harvested: true
  });
  expect(errors).toEqual([]);
});

test('a fishing zone works from a raft when placed in open water', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'fishingZoneByRaft', { shore: false })).toEqual({
    waterClickDidNotMark: true,
    zoneToolAvailable: true,
    zoneMarked: true,
    zoneRemainsAfterOrdinaryClick: true,
    zoneRemovedFromZonesTab: true,
    fished: true,
    fishedOnRaft: true,
    fisherWasFishingOnRaft: true,
    nightfallSet: false,
    fishedAfterNightfall: false,
    returnedToDock: true,
    crossed: false
  });
  expect(errors).toEqual([]);
});

test('a fisher keeps fishing from a raft at an open-water zone after nightfall', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'fishingZoneByRaft', { shore: false, night: true })).toEqual({
    waterClickDidNotMark: true,
    zoneToolAvailable: true,
    zoneMarked: true,
    zoneRemainsAfterOrdinaryClick: true,
    zoneRemovedFromZonesTab: true,
    fished: true,
    fishedOnRaft: true,
    fisherWasFishingOnRaft: true,
    nightfallSet: true,
    fishedAfterNightfall: true,
    returnedToDock: true,
    crossed: false
  });
  expect(errors).toEqual([]);
});

test('a fisher disembarks on a remote shore to fish from land', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'fishingZoneByRaft', { shore: true })).toEqual({
    waterClickDidNotMark: true,
    zoneToolAvailable: true,
    zoneMarked: true,
    zoneRemainsAfterOrdinaryClick: true,
    zoneRemovedFromZonesTab: true,
    fished: true,
    fishedOnRaft: false,
    fisherWasFishingOnRaft: false,
    nightfallSet: false,
    fishedAfterNightfall: false,
    returnedToDock: true,
    crossed: true
  });
  expect(errors).toEqual([]);
});

test('a shore fisher works through the night without a torch or escort', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'fishingZoneByRaft', { shore: true, night: true })).toEqual({
    waterClickDidNotMark: true,
    zoneToolAvailable: true,
    zoneMarked: true,
    zoneRemainsAfterOrdinaryClick: true,
    zoneRemovedFromZonesTab: true,
    fished: true,
    fishedOnRaft: false,
    fisherWasFishingOnRaft: false,
    nightfallSet: true,
    fishedAfterNightfall: true,
    returnedToDock: true,
    crossed: true,
    nightTorchFree: true,
    nightEscortFree: true,
    nightReachFree: true
  });
  expect(errors).toEqual([]);
});

test('a fisher stops fishing when a wave is due', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    const { fish } = await import('/js/domains/economy/fishing/fishing.behaviours.js');
    window.sim.start('fisher-wave-warning');
    window.sim.helpers.clearResources();
    const grid = getGridPos(townHall.x, townHall.y);
    const fisherPosition = window.sim.helpers.tileCenter(grid.gx + 3, grid.gy);
    const fisher = window.sim.helpers.makeSettler(920, fisherPosition.x, fisherPosition.y, {
      role: 'worker', tool: 'rod', bait: true
    });
    const spot = { ...window.sim.helpers.tileCenter(grid.gx + 4, grid.gy), isFishing: true, fishCount: 5 };
    waterTiles.push(spot);
    invalidateAllPaths();
    game.settlers = [fisher];
    const tick = { dt: 1 / 60, isWaveActive: false, activeWaterSpots: [spot], assignedFishersCount: 0 };
    game.waveTimer = 999;
    const workedBeforeWave = fish(fisher, tick);
    spot.fishTimer = 0;
    delete spot.fishActiveTick;
    fisher.working = 0;
    game.waveTimer = GAME_CONFIG.daytime.wakeSeconds - 1;
    const worked = fish(fisher, tick);
    return { workedBeforeWave, worked, fishTimer: spot.fishTimer || 0, working: fisher.working || 0 };
  });
  expect(result).toEqual({ workedBeforeWave: true, worked: false, fishTimer: 0, working: 0 });
  expect(errors).toEqual([]);
});

test('a marked resource with no reachable landing can be harvested from a raft', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'markedResourceHarvestedFromRaft', {})).toEqual({
    workedOnRaft: true,
    treeFelled: true
  });
  expect(errors).toEqual([]);
});
