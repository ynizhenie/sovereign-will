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
  expect(result.first.hp).toBeGreaterThan(0);
  expect(result.first.maxHp).toBe(result.first.hp);
  expect(result.first.seaPath.length).toBeGreaterThan(0);
  const offers = result.first.offers;
  expect(offers).toHaveLength(6);
  expect(new Set(offers.map(offer => offer.id)).size).toBe(6);
  expect(offers.every(offer => ['katana', 'food', 'leather', 'iron', 'coal', 'ironOre', 'herbs', 'rawMeat', 'rawFish'].includes(offer.id))).toBe(true);
  expect(offers.every(offer => Object.keys(offer.cost).every(resource => resource === 'coins'))).toBe(true);
  const discounted = offers.filter(offer => offer.discountPercent);
  expect(discounted).toHaveLength(2);
  expect(discounted.every(offer => offer.discountPercent >= 10 && offer.discountPercent <= 30 &&
    offer.cost.coins < offer.originalCost.coins)).toBe(true);
  const baseCosts = {
    katana: { coins: 8 },
    food: { coins: 3 },
    leather: { coins: 5 },
    iron: { coins: 5 },
    coal: { coins: 3 },
    ironOre: { coins: 5 },
    herbs: { coins: 3 },
    rawMeat: { coins: 3 },
    rawFish: { coins: 3 }
  };
  const amountRanges = {
    food: [4, 6], leather: [3, 5], iron: [3, 4], coal: [4, 6],
    ironOre: [4, 5], herbs: [4, 6], rawMeat: [3, 4], rawFish: [3, 4]
  };
  for (const offer of offers) {
    expect(offer.originalCost || offer.cost).toEqual(baseCosts[offer.id]);
    if (offer.id !== 'katana') {
      expect(offer.amount).toBeGreaterThanOrEqual(amountRanges[offer.id][0]);
      expect(offer.amount).toBeLessThanOrEqual(amountRanges[offer.id][1]);
    }
  }
  const foodOffer = offers.find(offer => offer.goods === 'food');
  if (foodOffer) expect(foodOffer.remaining).toBe(foodOffer.amount + 1);
  expect(errors).toEqual([]);
});

test('opening trade from the bag pauses the world, trades deduct costs once, and closing resumes play', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderTradePausesAndPays', {});
  expect(result).toEqual({
    opened: true,
    bodyClickRejected: true,
    pausedWithoutMenu: true,
    discountShown: true,
    katanaBought: true,
    duplicateRejected: true,
    foodBought: true,
    sold: [true, true, true],
    displayedWoodStock: '30',
    katanaStock: 1,
    berries: 4,
    wood: 20.75,
    stone: 10,
    food: 19,
    foodMix: 19,
    coins: 16,
    displayedCoinsOnOpen: '30',
    displayedCoinsAfterTrades: '16',
    resumed: true
  });
  await expect(page.locator('#craft-purchased #btn-katana')).toBeEnabled();
  expect(errors).toEqual([]);
});

test('the trader panel fits every interface size on portrait, landscape, and desktop screens', async ({ page }) => {
  const errors = await openGame(page);
  await sim(page, 'traderRefusesTrade', {});
  const original = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, scale: uiScale() }));
  const sizes = [[390, 844], [844, 390], [1280, 800]];
  const scales = [0.85, 1, 1.15, 1.3, 1.45];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const scale of scales) {
      await page.evaluate(value => setUiScale(value), scale);
      const layout = await page.locator('.trader-panel').evaluate(async panel => {
        panel.scrollTop = panel.scrollHeight;
        await new Promise(resolve => requestAnimationFrame(resolve));
        const panelRect = panel.getBoundingClientRect();
        const buttons = panel.querySelectorAll('.trader-exchange');
        const lastButton = buttons[buttons.length - 1];
        const buttonRect = lastButton.getBoundingClientRect();
        return {
          panelFits: panelRect.left >= 0 && panelRect.top >= 0 &&
            panelRect.right <= innerWidth && panelRect.bottom <= innerHeight,
          lastButtonVisible: buttonRect.top >= 0 && buttonRect.bottom <= innerHeight
        };
      });
      expect(layout, `size ${width}x${height}, interface ${scale}`).toEqual({
        panelFits: true,
        lastButtonVisible: true
      });
    }
  }
  await page.setViewportSize({ width: original.width, height: original.height });
  await page.evaluate(scale => setUiScale(scale), original.scale);
  expect(errors).toEqual([]);
});

test('successful trader purchases and sales flash their buttons green', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderButtonFeedback', {});
  expect(result).toEqual({ purchaseFlashedGreen: true, saleFlashedGreen: true });
  expect(errors).toEqual([]);
});

test('frequent sales worsen that item rate for one following trader visit', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderSaleDemand', {});
  expect(result).toEqual({
    spawned: true,
    firstSalesSucceeded: true,
    penaltyQueued: true,
    opened: true,
    crossedOutAmount: '×10',
    surcharge: '×15 (+50%)',
    penaltySaleSucceeded: true,
    penaltySaleAmount: 15,
    penaltyDidNotRenew: true,
    followingVisitReverted: true
  });
  expect(errors).toEqual([]);
});

test('undead traders exchange bones and rot instead of food in both directions', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'undeadTraderExchanges', {});
  expect(result.generatedOffersValid).toBe(true);
  expect(result.generatedDiscounts).toBe(2);
  for (const [id, stock] of Object.entries(result.generatedUndeadStock)) {
    expect(stock.amount).toBe(id === 'bones' ? 50 : 25);
    expect(stock.remaining).toBeGreaterThanOrEqual(4);
    expect(stock.remaining).toBeLessThanOrEqual(6);
  }
  expect(result.foodPurchaseMissing).toBe(true);
  expect(result.rawFoodMissing).toBe(true);
  expect(result.foodSaleHidden).toBe(true);
  expect(result.saleIds).toEqual(['wood', 'stone', 'bones', 'rot']);
  expect(result.soldStock).toEqual({ bones: 10, rot: 5, coins: 12 });
  expect(result.boughtBones).toBe(true);
  expect(result.boughtRot).toBe(true);
  expect(result.foodPurchaseRejected).toBe(true);
  expect(result.foodSaleRejected).toBe(true);
  expect(result.boughtStock).toEqual({ bones: 60, rot: 30, coins: 10 });
  expect(errors).toEqual([]);
});

test('coins and undead souls appear in the expanded resource panel, not the top strip', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'currencyAndSoulsInExpandedPanel', {});
  expect(result.topStripIds).not.toContain('strip-coins');
  expect(result.topStripIds).not.toContain('strip-souls');
  expect(result.human).toMatchObject({
    populated: { coins: '17' },
    coinsAtZero: '0',
    coinsVisibleAtZero: true,
    coinsHiddenWhenTraderDisabled: true,
    coinsInTopCategory: true
  });
  expect(result.undead).toMatchObject({
    populated: { coins: '17', souls: '4' },
    undeadCategoryResources: ['resource-bones-txt', 'resource-rot-txt'],
    coinsAtZero: '0',
    coinsVisibleAtZero: true,
    coinsHiddenWhenTraderDisabled: true,
    soulsAtZero: '0',
    soulsVisibleAtZero: true,
    coinsInTopCategory: true,
    soulsInTopCategory: true
  });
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

test('the trader changes context-aware phrases on a slower cadence', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderSpeech', {});
  expect(result).toEqual({ waitedForCooldown: true, changedAfterCooldown: true });
  expect(errors).toEqual([]);
});

test('trader phrases only mention food and katana when offered, and undead goods when present', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(async () => {
    const [{ traderPhraseOptions }, { t }] = await Promise.all([
      import('/www/js/domains/colony/trader/index.js'),
      import('/www/js/engine/platform/index.js')
    ]);
    const options = (faction, offers) => traderPhraseOptions({ faction, offers });
    const includes = (phrases, category) => phrases.includes(t(`trader.phrase.${category}`).split('|')[0]);
    const undead = options('undead', [
      { id: 'bones', goods: 'resource', remaining: 5 },
      { id: 'rot', goods: 'resource', remaining: 5 }
    ]);
    const undeadWithoutBones = options('undead', [{ id: 'rot', goods: 'resource', remaining: 5 }]);
    const food = options('humans', [{ id: 'food', goods: 'food', remaining: 5 }]);
    const katana = options('humans', [{ id: 'katana', goods: 'weapon', remaining: 5 }]);
    const soldOutKatana = options('humans', [{ id: 'katana', goods: 'weapon', remaining: 0 }]);
    return {
      undead: {
        food: includes(undead, 'food'),
        katana: includes(undead, 'katana'),
        bones: includes(undead, 'bones'),
        rot: includes(undead, 'rot')
      },
      undeadWithoutBones: includes(undeadWithoutBones, 'bones'),
      food: { food: includes(food, 'food'), katana: includes(food, 'katana') },
      katana: { food: includes(katana, 'food'), katana: includes(katana, 'katana') },
      soldOutKatana: includes(soldOutKatana, 'katana')
    };
  });
  expect(result).toEqual({
    undead: { food: false, katana: false, bones: true, rot: true },
    undeadWithoutBones: false,
    food: { food: true, katana: false },
    katana: { food: false, katana: true },
    soldOutKatana: false
  });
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

test('the trader opens from its bag and the decline button sends it away', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderRefusesTrade', {});
  expect(result).toEqual({ bodyClickRejected: true, opened: true, paused: true });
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

test('a waiting trader turns toward the nearest living settler', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderFacesNearestSettler', {});
  expect(result).toEqual({ facedNearest: true });
  expect(errors).toEqual([]);
});

test('only enemy attacks damage the trader, and death drops a small part of his stock', async ({ page }) => {
  const errors = await openGame(page);
  const result = await sim(page, 'traderTakesEnemyDamage', {});
  expect(result.meleeDamage).toBeGreaterThan(0);
  expect(result.projectileDamage).toBe(7);
  expect(result.playerProjectileDamage).toBe(0);
  expect(result.deadDeparting).toBe(true);
  expect(result.boatMoved).toBe(true);
  expect(result.boatEscaped).toBe(true);
  expect(result.droppedIron).toBe(10);
  expect(errors).toEqual([]);
});
