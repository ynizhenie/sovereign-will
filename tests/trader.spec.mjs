import { test, expect, openGame, sim } from './helpers.mjs';

test('a neutral trader can walk through a player door', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderPassesPlayerDoor', {});
  expect(result).toEqual({ passedDoor: true });
  expect(errors).toEqual([]);
});

test('a merchant arrives by a seeded sea route with a consistent color, look, and stock', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderArrivalIsSeeded', {});
  expect(result.spawned).toBe(true);
  expect(result.sameSeed).toBe(true);
  expect(result.first.status).toBe('arriving');
  expect(result.first.freeColor).toBe(true);
  expect(result.first.sameFaction).toBe(true);
  expect(result.first.seaPath.length).toBeGreaterThan(0);
  expect(result.first.offers.map(offer => offer.id)).toEqual(['katana', 'food', 'leather', 'iron', 'coal']);
  expect(errors).toEqual([]);
});

test('opening trade pauses the world, trades deduct costs once, and closing resumes play', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderTradePausesAndPays', {});
  expect(result).toEqual({
    opened: true,
    pausedWithoutMenu: true,
    katanaBought: true,
    duplicateRejected: true,
    foodBought: true,
    katanaStock: 1,
    berries: 4,
    wood: 18,
    stone: 18,
    resumed: true
  });
  await expect(page.locator('#craft-purchased #btn-katana')).toBeEnabled();
  expect(errors).toEqual([]);
});

test('the trader stays for two minutes, leaves 30 seconds before a wave, and turns back before arrival', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderLeavesForWaves', {});
  expect(result).toEqual({
    staysForTwoMinutes: true,
    leavesAfterVisit: true,
    leavesBeforeWave: true,
    turnsBackBeforeWave: true
  });
  expect(errors).toEqual([]);
});

test('the trader skips day one, arrives only in the morning, respects waves, and returns once each day', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderSchedule', {});
  expect(result).toEqual({
    skipsFirstDay: true,
    waitsUntilMorning: true,
    waitsForWave: true,
    arrivesAfterWave: true,
    firstVisitNightId: 1,
    noDuplicateVisit: true,
    returnsNextMorning: true
  });
  expect(errors).toEqual([]);
});

test('the trader cycles through distinct sales phrases while waiting', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderSpeech', {});
  expect(result).toEqual({ firstIndex: 0, nextIndex: 1, distinct: true });
  expect(errors).toEqual([]);
});

test('the purchased katana is separate from craftable weapons and keeps the usual armory actions', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'purchasedKatanaRules', {});
  expect(result).toEqual({
    craftRejected: true,
    directCraftRejected: true,
    hiddenWithoutPurchases: true,
    shownAfterPurchase: true,
    hiddenAfterLastItemRemoved: true,
    given: true,
    assigned: true,
    dismantled: true,
    woodRefunded: 8,
    ironRefunded: 5
  });
  await expect(page.locator('#craft-weapons #btn-katana')).toHaveCount(0);
  await expect(page.locator('#craft-purchased #btn-katana')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('a trader gets off the boat, reaches the town hall, and sets down the pack nearby', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderReachesTownHall', {});
  expect(result).toEqual({ spawned: true, reachedHall: true, waiting: true, packPlaced: true });
  expect(errors).toEqual([]);
});

test('the decline button sends the trader away and resumes the game', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderRefusesTrade', {});
  expect(result).toEqual({ opened: true, paused: true });
  await page.locator('#trader-modal [data-trader-leave]').click();
  await expect(page.locator('#trader-modal')).toBeHidden();
  const after = await page.evaluate(() => ({
    paused: game.isPaused,
    status: game.trader.status,
    packTaken: game.trader.packSpot === null
  }));
  expect(after).toEqual({ paused: false, status: 'walkingToShore', packTaken: true });
  expect(errors).toEqual([]);
});
