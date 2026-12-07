import { test, expect, openGame, sim } from './helpers.mjs';

test('a raft ordered for dismantling waits for its remote worker to return after dock removal', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'autonomousRaftCrossing', {});
  expect(result).toEqual({
    crossed: true,
    treeHarvested: true,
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
