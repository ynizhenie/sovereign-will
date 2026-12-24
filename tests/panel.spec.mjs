import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

test('wood and stone always show; worms are raw food and get eaten when food runs out (#119)', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  expect(await page.locator('#resources-hud #resource-wood-txt').count()).toBe(1);
  expect(await page.locator('#resources-hud #resource-stone-txt').count()).toBe(1);
  const r = await page.evaluate(() => {
    window.sim.helpers.clearResources();
    game.enemies = [];
    stock.food = 1; stock.worms = 5;
    settlers.forEach(s => { s.carrying = null; s.x = townHall.x; s.y = townHall.y; s.hunger = 0.001; });
    update(1 / 60); // one meal each: 2 settlers, 1 food -> 1 worm (eaten at the town hall, #248)
    for (let f = 0; f < 900 && settlers.some(s => s.wantsMeal || s.eating); f++) { settlers.forEach(s => { s.hunger = 999; }); update(1 / 60); }
    return { food: stock.food, worms: stock.worms, rawGroup: GAME_CONFIG.resourceGroups.find(g => g.id === 'raw').members.includes('worms') };
  });
  expect(r).toEqual({ food: 0, worms: 4, rawGroup: true });
});

test('Tools and Weapons tiles count what settlers hold (#119)', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  await page.evaluate(() => {
    const { makeSettler } = window.sim.helpers;
    settlers = [
      makeSettler(1, 0, 0, { tool: 'axe', backpack: true }), makeSettler(2, 0, 0, { tool: 'axe' }),
      makeSettler(3, 0, 0, { tool: 'hoe', wateringCan: true }),
      makeSettler(4, 0, 0, { weapon: 'sword', role: 'soldier', armor: 'iron', shield: true }), makeSettler(5, 0, 0, { weapon: 'bow', role: 'archer' })
    ];
    updateUI();
  });
  await expect(page.locator('#group-toolsHeld-txt')).toHaveText('3'); // 2 axes and a hoe
  await expect(page.locator('#group-toolsHeld .res-line-label')).toHaveText('Инструменты');
  await expect(page.locator('#group-toolsHeld .res-line-total')).toHaveText('3');
  await expect(page.locator('#group-toolsHeld .res-chip:has(#group-toolsHeld-txt)')).toHaveCount(0);
  await expect(page.locator('#held-tools-axe-txt')).toHaveText('2');
  await expect(page.locator('#group-weaponsHeld-txt')).toHaveText('3'); // sword, bow and shield
  await expect(page.locator('#group-equipmentHeld-txt')).toHaveText('3'); // backpack, watering can and armour
  await expect(page.locator('#group-equipmentHeld .res-line-label')).toHaveText('Снаряжение');
  await expect(page.locator('#held-gear-backpack-txt')).toHaveText('1');
  await expect(page.locator('#held-gear-wateringCan-txt')).toHaveText('1');
  await expect(page.locator('#held-gear-helmet-txt')).toHaveText('0');
  await expect(page.locator('#held-gear-banner-txt')).toHaveText('0');
  await expect(page.locator('#held-weapons-fist-txt')).toHaveCount(0);
});

test('gear is made where it says; the selected settler has a delayed Take off menu (#119, #232, #248, #261)', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  // (each place headed by its building's name; the town hall is never "not built yet")
  const section = id => page.evaluate(id => { const heading = document.querySelector(`[data-item="gear:${id}"]`).parentElement.previousElementSibling; return [heading.querySelector('span')?.textContent.trim(), heading.classList.contains('not-built')]; }, id);
  expect(await section('backpack')).toEqual(['Ратуша', false]);
  for (const id of ['armor', 'shield', 'wateringCan']) expect((await section(id))[0]).toBe('Кузница');
  await expect(page.locator('#tab-craft .btn-disarm')).toHaveCount(0); // none in the sheets
  await page.evaluate(() => { const s = settlers[0]; Object.assign(s, { weapon: 'sword', role: 'soldier', tool: 'none', armor: 'iron', backpack: true }); selectedSettler = s; isPaused = true; updateUI(); });
  await expect(page.locator('#btn-give')).toHaveText('Выдать');
  await expect(page.locator('#btn-remove-equipment')).toHaveText('Снять');
  await expect(page.locator('#selected-gear')).toBeHidden();
  const colors = await page.evaluate(() => ({
    give: getComputedStyle(document.getElementById('btn-give')).backgroundImage,
    remove: getComputedStyle(document.getElementById('btn-remove-equipment')).backgroundImage
  }));
  expect(colors.give).not.toBe(colors.remove);
  await page.click('#btn-remove-equipment');
  const items = page.locator('#selected-gear .unit-gear-off-item');
  await expect(items).toHaveCount(3);
  const menuTop = await page.locator('#selected-gear').evaluate(el => el.getBoundingClientRect().top);
  const buttonsBottom = await page.locator('.sel-actions').evaluate(el => el.getBoundingClientRect().bottom);
  expect(menuTop).toBeGreaterThanOrEqual(buttonsBottom);
  await items.filter({ hasText: 'Броня' }).click();
  expect(await page.evaluate(() => settlers[0].targetEquipment)).toEqual({ gearOff: 'armor', keep: true });
  expect(await page.evaluate(() => settlers[0].armor)).toBe('iron'); // (the order is delayed)
  // a worker with nothing still has the same controls
  await page.evaluate(() => { const s = settlers[1]; Object.assign(s, { weapon: 'fist', tool: 'none' }); selectedSettler = s; updateUI(); });
  await expect(page.locator('#selected-gear')).toBeHidden();
  await expect(page.locator('#btn-give')).toBeVisible();
  await expect(page.locator('#btn-remove-equipment')).toBeVisible();
  await page.click('#btn-remove-equipment');
  await expect(page.locator('#selected-gear .give-empty')).toHaveText('Нечего снимать');
});

test('an item\'s card shows its cost against the stock, what\'s left after or what\'s short; pressing it short shows the card, no notice (#232)', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  // paused: nobody brings wood in between (it raced on CI: 11/5)
  await page.evaluate(() => { isPaused = true; stock.wood = 10; stock.stone = 2; window.sim.helpers.placeWorkshop(); });
  await page.click('[data-arg="tab-craft"]');
  const axe = page.locator('#btn-axe');
  await axe.hover();
  await expect(page.locator('#info-card')).toContainText('10/5');
  await expect(page.locator('#info-card')).toContainText('2/5');
  await expect(page.locator('#info-card .info-cost.short').first()).toBeVisible();
  await expect(page.locator('#info-card')).toContainText('Не хватает');
  await page.mouse.move(5, 5);
  await axe.click();
  await expect(page.locator('#info-card')).toContainText('Не хватает');
  await expect(page.locator('#toast-notification')).not.toContainText('Не хватает');
  await page.evaluate(() => { stock.stone = 50; });
  await page.mouse.move(5, 5);
  await axe.hover();
  await expect(page.locator('#info-card')).toContainText('Останется');
});
