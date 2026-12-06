import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

// What a thing in a sheet is and does (#213): a card with its name, a line about it and its numbers

test('pointing at a button in a sheet shows what it is: its name, a line about it and its numbers', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  await page.click('[data-arg="tab-craft"]');
  await page.hover('#btn-spear');
  const card = page.locator('#info-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Копье');
  await expect(card).toContainText('Бьёт сильнее');
  await expect(card).toContainText('Урон: 25');
  await page.hover('#btn-raft');
  await expect(card).toContainText('Плот');
  await expect(card).toContainText('Небольшое судно для переправы жителей');
  await expect(card.locator('.info-costs .info-cost', { has: page.locator('.ic-wood') })).toHaveText(/\/4$/);
  await expect(card.locator('.info-costs .info-cost', { has: page.locator('.ic-rope') })).toHaveText(/\/2$/);
  await page.hover('#btn-armor');
  await expect(card).toContainText('Здоровье: +50');
  await expect(card).toContainText('Урон по носящему: −35%');
  await page.click('[data-arg="tab-build"]');
  await page.hover('#btn-watchtower');
  await expect(card).toContainText('Лучников: 1');
  await page.mouse.move(5, 5);
  await expect(card).toBeHidden();
});

test('every button with a card has a line about it, in every language', async ({ page }) => {
  await openGame(page);
  const missing = await page.evaluate(() => {
    const out = [];
    for (const language of ['en', 'ru', 'uk']) {
      setLanguage(language);
      for (const category of ['settlerTypes', 'tools', 'weapons', 'gear', 'buildings', 'recipes']) {
        for (const item of Object.values(GAME_CONFIG[category])) if (!item.desc) out.push(`${language} ${category}:${item.id}`);
      }
      if (!itemInfoHtml('rafts:raft').includes(t('dock.raftDesc'))) out.push(`${language} rafts:raft`);
    }
    setLanguage('ru');
    return out;
  });
  expect(missing).toEqual([]);
});

test('item cards count craftable materials toward the displayed cost', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    Object.assign(stock, { wood: 10, stone: 5, herbs: 2, rope: 0 });
    const platform = itemInfoHtml('buildings:watchtower');
    Object.assign(stock, { wood: 1, herbs: 2, rope: 0 });
    const torchRecipe = itemInfoHtml('recipes:torch');
    return {
      platformHasShortage: platform.includes('class="info-cost short"'),
      platformShowsCraftableRope: platform.includes('2/2') && platform.includes('Недостающие материалы будут изготовлены'),
      recipeHasShortage: torchRecipe.includes('class="info-cost short"'),
      recipeShowsCraftableRope: torchRecipe.includes('2/1') && torchRecipe.includes('Недостающие материалы будут изготовлены')
    };
  });
  expect(result).toEqual({
    platformHasShortage: false,
    platformShowsCraftableRope: true,
    recipeHasShortage: false,
    recipeShowsCraftableRope: true
  });
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });
  test('the first tap on a button shows its card and doesn\'t press it; a second tap presses it (the friend\'s playtest), a tile too (#261)', async ({ page }) => {
    await openGame(page);
    await page.click('#play-button');
    await page.evaluate(() => { stock.food = 100; updateUI(); openHallCard(); }); // hiring is at the town hall (#211)
    const settlers0 = await page.evaluate(() => settlers.length);
    // a tile (#261): the first tap its card, the second hires
    await page.tap('#hall-hire #btn-hire-normal');
    await expect(page.locator('#info-card')).toContainText('Рабочий');
    expect(await page.evaluate(() => settlers.length)).toBe(settlers0);
    await page.tap('#hall-hire #btn-hire-normal');
    expect(await page.evaluate(() => settlers.length)).toBe(settlers0 + 1);
    await page.tap('#hall-hire #btn-hire-normal'); // and again
    expect(await page.evaluate(() => settlers.length)).toBe(settlers0 + 2);
    // another button: its card first
    await page.tap('[data-arg="tab-build"]');
    await page.tap('#btn-wall_wood');
    await expect(page.locator('#info-card')).toContainText('Деревянная стена');
    expect(await page.evaluate(() => buildMode)).toBe('interact');
    await page.tap('#btn-wall_wood');
    expect(await page.evaluate(() => buildMode)).toBe('wall_wood');
    await page.tap('[data-arg="tab-craft"]');
    const raftOrders = await page.evaluate(() => game.craftOrders.length);
    await page.tap('#btn-raft');
    await expect(page.locator('#info-card')).toContainText('Небольшое судно для переправы жителей');
    expect(await page.evaluate(() => game.craftOrders.length)).toBe(raftOrders);
  });
});
