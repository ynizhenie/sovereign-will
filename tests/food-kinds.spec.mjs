import { test, expect } from './helpers.mjs';
import { openGame, sim } from './helpers.mjs';

test('Food opens onto what it is made of; food without a kind tops up the scarcest; spending goes in order (#106, #169)', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    stock.food = 0; foodMix = {};
    addFood('berries', 4); addFood('cookedMeat', 3);
    stock.food += 7; syncFoodMix(); // loot: no kind
    const after = { total: stock.food, ...foodMix };
    stock.food -= 6; // hired / eaten: berries first, then apples...
    syncFoodMix();
    updateUI();
    return { after, spent: { ...foodMix }, shown: document.getElementById('food-kind-cookedMeat-txt').textContent };
  });
  // 7 pieces to the scarcest kinds in turn: apples, bread, cooked fish up to 2 each (cooked meat has 3), then one more
  expect(r.after).toMatchObject({ total: 14, berries: 4, cookedMeat: 3 });
  expect(Object.values(r.after).slice(1).reduce((a, b) => a + b, 0)).toBe(14);
  expect(r.spent.berries).toBe(0);
  expect(r.shown).toBe(String(r.spent.cookedMeat));
  await page.click('#resource-strip'); // all of the stock, dropped down from the strip: Food's line in sight (#248)
  await expect(page.locator('#resources-hud [id^="food-kind-"]')).toHaveCount(7); // includes coconuts
  await expect(page.locator('#food-kind-coconuts-txt')).toHaveCount(1);
  await expect(page.locator('#food-kind-cookedMeat-txt')).toBeVisible();
  await expect(page.locator('#group-food .res-line-name .ic')).toHaveCount(0);
  // (#279: a kind there's none of is hidden)
  await page.evaluate(() => { foodMix.berries = 0; updateUI(); });
  await expect(page.locator('#resources-hud .res-chip:has(#food-kind-berries-txt)')).toBeHidden();
});

test('demon food phrases do not assume a particular ingredient', async ({ page }) => {
  const errors = await openGame(page);
  const lines = await page.evaluate(() => {
    const all = {};
    for (const language of ['en', 'ru', 'uk']) {
      setLanguage(language);
      all[language] = ['cooked', 'ate'].map(event => t(`voice.demons.${event}`)).join('|');
    }
    setLanguage('ru');
    return all;
  });
  expect(JSON.stringify(lines)).not.toMatch(/meat|fish|rice|bread|berry|apple|мяс|рыб|рис|хлеб|ягод|яблок|м'яс|риб|хліб|ягід|яблук/i);
  expect(errors).toEqual([]);
});

test('rot from undead corpses counts as demon food and appears in the expanded Food category', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    sides.player.faction = 'demons';
    window.sim.start('demon-rot-food');
    rebuildConfigHud();
    stock.food = 0;
    stock.rot = 0;
    foodMix = {};
    addFood('rot', 6);
    const available = stockLeft('rot');
    const taken = takeFood('rot', 2);
    updateUI();
    return { available, taken, food: stock.food, rotFood: foodMix.rot, rotResource: stock.rot, isFood: isFoodKind('rot') };
  });
  expect(result).toEqual({ available: 6, taken: 2, food: 4, rotFood: 4, rotResource: 0, isFood: true });
  await page.click('#resource-strip');
  await expect(page.locator('#resources-hud [id^="food-kind-"]')).toHaveCount(8);
  await expect(page.locator('#food-kind-rot-txt')).toHaveText('4');
  await expect(page.locator('#group-food')).toContainText('Гниль');
});

test('rot remains a resource rather than food for the undead', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    sides.player.faction = 'undead';
    window.sim.start('undead-rot-resource');
    stock.food = 0;
    stock.rot = 6;
    foodMix = {};
    return { isFood: isFoodKind('rot'), available: stockLeft('rot') };
  });
  expect(result).toEqual({ isFood: false, available: 6 });
});

test('the watering can is made at the smithy (iron in it, #248), only for a farmer (#106)', async ({ page }) => {
  await openGame(page);
  await expect(page.locator('#craft-gear #btn-wateringCan')).toHaveCount(1);
  await expect(page.locator('#tab-farming #btn-wateringCan')).toHaveCount(0);
  const r = await page.evaluate(() => {
    const { makeSettler } = window.sim.helpers;
    window.sim.start('can-test');
    const worker = makeSettler(1, townHall.x + 50, townHall.y), farmer = makeSettler(2, townHall.x - 50, townHall.y, { tool: 'hoe' });
    settlers = [worker, farmer];
    stock.wood = stock.iron = 10;
    window.sim.helpers.placeBuilding('smithy', townHall.x + 90, townHall.y + 15 - (townHall.y % 30) + 60); // (iron in it, #211)
    orderGear('wateringCan'); // made at the smithy, into the store
    window.sim.run(30);
    giveStored('gear', 'wateringCan'); // then handed out (#248)
    window.sim.run(20);
    return { worker: !!worker.wateringCan, farmer: !!farmer.wateringCan, charges: GAME_CONFIG.gear.wateringCan.charges };
  });
  expect(r).toEqual({ worker: false, farmer: true, charges: 5 });
});
