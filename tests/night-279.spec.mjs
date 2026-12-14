import { test, expect } from './helpers.mjs';
import { openGame, sim } from './helpers.mjs';

// The friend's batch of fixes (#279), part A2: the night and the AI
test('a corpse by the tent is taken away before sleeping there; asleep, the hurt mend (#279, 8, 31)', async ({ page }) => {
  await openGame(page);
  expect(await sim(page, 'corpseBySleep', {})).toEqual({ carried: true, nearTent: 0, asleep: true, mended: true });
});

test('a torch post at night with the workers asleep: a soldier builds it (#279, 9)', async ({ page }) => {
  await openGame(page);
  expect(await sim(page, 'soldierTorch', {})).toEqual({ workerAsleep: true, soldierBuilt: true, torchUp: true });
});

test('ordered to build at night: up for it, drowsy, grumbling, then back to sleep (#279, 14)', async ({ page }) => {
  await openGame(page);
  expect(await sim(page, 'nightOrder', {})).toEqual({ sleptFirst: true, drowsy: true, said: true, built: true, backToSleep: true });
});

test('a night builder stays at the blueprint while another settler brings its remaining materials', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'nightBuildWaitsForMaterials', {})).toEqual({ waitedAtBuild: true, built: true });
  expect(errors).toEqual([]);
});

test('a night builder without a torch gets an escort and completes a distant blueprint', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'nightBuildEscortedWithoutTorch', {})).toEqual({
    outsideTorchRange: true,
    assignedAtStart: true,
    escorted: true,
    keptClear: true,
    stable: true,
    built: true
  });
  expect(errors).toEqual([]);
});

test('a night builder sleeps with its materials when no torch or escort is available', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'nightBuildSleepsWithoutTorchOrEscort', {})).toEqual({
    outsideTorchRange: true,
    asleep: true,
    keptMaterials: true,
    blueprintStillWaiting: true
  });
  expect(errors).toEqual([]);
});

test('a raft fisher keeps fishing while another available worker wakes for a night build', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'nightBuilderSkipsRaftFisher', {})).toEqual({
    fisherStayedFishing: true,
    builderWoke: true,
    builderAssigned: true,
    fisherNotAssigned: true
  });
  expect(errors).toEqual([]);
});

test('a worker goes back to sleep when its night order is removed', async ({ page }) => {
  await openGame(page);
  expect(await sim(page, 'nightCancelledOrderSleeps', {})).toEqual({
    wokeForOrder: true,
    sleptAfterOrderRemoved: true
  });
});

test('an undead worker sleeps again after finishing and delivering a night gathering order', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'nightGatheringOrderSleepsAfterDelivery', {})).toEqual({
    wokeForOrder: true,
    carriedLoad: true,
    stickGathered: true,
    delivered: true,
    asleepAfterDelivery: true
  });
  expect(errors).toEqual([]);
});

test('a worker and its escort go back to sleep when a night order is removed', async ({ page }) => {
  await openGame(page);
  expect(await sim(page, 'nightEscortedOrderSleeps', {})).toEqual({
    removed: { assignedEscort: true, slept: true, escortReleased: true },
    inactive: { assignedEscort: true, slept: true, escortReleased: true }
  });
});

test('night work slows actions but not movement; dark travel slows its torch or escort pair and edge patrol', async ({ page }) => {
  await openGame(page);
  expect(await sim(page, 'nightMovementPace', {})).toEqual({
    movementUnchanged: true,
    torchTravelSlowed: true,
    escortPairTravelSlowed: true,
    escortSpeedMatchesWorker: true,
    patrolSlowerAtNight: true
  });
});

test('a worker without a torch is escorted by an off-watch soldier; the pair is released on a wave', async ({ page }) => {
  await openGame(page);
  expect(await sim(page, 'nightEscort', {})).toEqual({
    pickedOffWatchGuard: true,
    rejectsFighterAsTarget: true,
    assigned: true,
    escortWoke: true,
    escortedCanReach: true,
    fighterStillLimited: true,
    saidOnStart: true,
    releasedBoth: true,
    reachRestrictedAgain: true
  });
});

test('a wave alert does not make an unassigned worker summon an escort every tick', async ({ page }) => {
  await openGame(page);
  expect(await sim(page, 'nightWaveAlertDoesNotAssignUnneededEscort', {})).toEqual({
    availableGuard: true,
    assigned: false,
    noEscortAssigned: true,
    guardDidNotSpeak: true
  });
});

test('a global night mark recalls a distant on-watch soldier for escort', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'nightMarkedOrderWakesSleepingEscort', {})).toEqual({
    escortAssigned: true,
    escortWasOnWatch: true,
    markedWithoutSelection: true,
    guardStartedOutsideEscortRange: true,
    guardAwake: true,
    guardActivity: 'escortSettler',
    workerWorking: true,
    escortStayedAssigned: true,
    guardDidNotHunt: true,
    notBlocked: true
  });
  expect(errors).toEqual([]);
});

test('multiple marked night resources do not overbook one escort or switch worker targets', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'nightMultipleMarksReserveOneEscort', {})).toEqual({
    assignedTargets: 1,
    distinctTargets: 1,
    blockedMarks: 2,
    stable: true,
    oneEscort: true
  });
  expect(errors).toEqual([]);
});

test('a selected worker keeps a personal night gathering order and gets an escort outside torch range', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'nightSelectedResourceOrder', {})).toEqual({
    accepted: true,
    outsideTorchRange: true,
    escortAssigned: true,
    escortWasOnWatch: true,
    escortAwake: true,
    worked: true,
    stayedPersonal: true
  });
  expect(errors).toEqual([]);
});

test('a selected worker follows a personal night movement order with an escort', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'nightSelectedMoveOrder', {})).toEqual({
    accepted: true,
    outsideTorchRange: true,
    escortAssigned: true,
    escortWasOnWatch: true,
    escortAwake: true,
    movedTowardOrder: true
  });
  expect(errors).toEqual([]);
});

test('a marked boar wakes an available soldier to hunt outside torch range', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'nightMarkedBoarWakesSoldierOutsideTorchRange', {})).toEqual({
    outsideTorchRange: true,
    hunterWoke: true,
    boarMarkedAvailable: true,
    boarHurt: true,
    watcherDidNotHunt: true
  });
  expect(errors).toEqual([]);
});

test('a worker returns its borrowed torch to its source after finishing the night order', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'nightTorchReturnsWhenOrderEnds', {})).toEqual({
    keptForOrder: true,
    returnedToStock: true,
    returnedToSource: true,
    asleepAfterReturn: true
  });
  expect(errors).toEqual([]);
});

test('a sleeping worker wakes to craft a torch at night', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'sleepingWorkerCraftsTorchAtNight', {})).toEqual({
    assigned: true,
    wokeToCraft: true,
    crafted: true,
    asleepAfterCraft: true
  });
  expect(errors).toEqual([]);
});

test('an undead worker wakes to craft an unassigned recipe at night', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'undeadWorkerCraftsUnassignedRecipeAtNight', {})).toEqual({
    assigned: true,
    wokeToCraft: true,
    crafted: true,
    asleepAfterCraft: true
  });
  expect(errors).toEqual([]);
});

test('a blocked night order does not repeatedly wake its sleeping worker', async ({ page }) => {
  const errors = await openGame(page);
  expect(await sim(page, 'nightBlockedMarkDoesNotKeepWaking', {})).toEqual({
    blocked: true,
    asleep: true,
    treeUntouched: true,
    wakesAfterSleep: 0
  });
  expect(errors).toEqual([]);
});

test('a marked job without torch or escort turns gray, stays inactive until dawn, and can be tapped away', async ({ page }) => {
  await openGame(page);
  expect(await sim(page, 'nightBlockedMark', {})).toEqual({
    blocked: true,
    grayFrame: true,
    inactiveForWorker: true,
    removedByTap: true,
    disappearedOnNextDraw: true,
    unreachableRemovedByTap: true,
    clearedAtDawn: true
  });
});

test('awake at night, hungry half as fast (#279, 16)', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'nightHunger', {});
  expect(r.ratio).toBeCloseTo(0.5, 1);
});

test('an enemy tent left at night: the soldiers go and break it (#279, 17)', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'nightTent', {});
  expect(r.tentsLeft).toBe(0);
});

test('a medic hurt with no one else to heal heals itself (#279, 21)', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'medicSelf', {});
  expect(r.hp).toBeGreaterThan(40);
});

test('at night a soldier on watch cooks at the fire (#279, 15)', async ({ page }) => {
  await openGame(page);
  expect((await sim(page, 'nightCook', {})).food).toBeGreaterThan(0);
});
