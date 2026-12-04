import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

// The friend's #326 (27.10), 7: a Units tab with every settler and pet

test('the roster focuses units and offers single-tap removal; the selected card stays separate (#326, 27.10, 7)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  await page.evaluate(() => {
    isPaused = true;
    const { makeSettler } = window.sim.helpers;
    settlers = [
      makeSettler(1, townHall.x - 60, townHall.y, {
        tool: 'axe',
        activity: 'deliverCarrying',
        carrying: { type: 'bundle', items: [{ type: 'wood', amount: 3 }, { type: 'stone', amount: 2 }] }
      }),
      makeSettler(2, townHall.x + 300, townHall.y + 200, { weapon: 'sword', role: 'soldier' }),
      makeSettler(3, townHall.x + 60, townHall.y, { type: 'dog', role: 'pet' })
    ];
    putOnGear(settlers[1], 'shield');
    game.armory = { 'gear:helmet': 1 };
  });
  await page.click('#tab-btn-units');
  await expect(page.locator('#tab-units')).toBeVisible();
  const rows = page.locator('#tab-units .unit-tile');
  await expect(rows).toHaveCount(3);
  const r = await page.evaluate(() => ({
    order: [...document.querySelectorAll('#tab-units .unit-tile')].map(row => Number(row.dataset.unit)),
    states: [...document.querySelectorAll('#tab-units .unit-state')].map(e => e.textContent.length > 0),
    carriedState: (() => {
      const state = document.querySelector('#tab-units .unit-tile[data-unit="1"] .unit-state');
      return {
        text: state.textContent,
        activity: t('activity.deliverCarrying'),
        icons: [...state.querySelectorAll('.ic')].map(icon => icon.className),
        expectedIcons: ['ic ic-wood', 'ic ic-stone']
      };
    })(),
    duplicatedGear: document.querySelector('#tab-units .unit-tile[data-unit="2"] .tile-name').innerHTML.includes('ic-shield')
  }));
  expect(r.order).toEqual([2, 1, 3]); // (soldiers first, the pet last)
  expect(r.states).toEqual([true, true, true]);
  expect(r.carriedState.text).toMatch(/^Несёт:/);
  expect(r.carriedState.text).toContain(r.carriedState.activity);
  expect(r.carriedState.text).toContain('3');
  expect(r.carriedState.text).toContain('2');
  expect(r.carriedState.icons).toEqual(r.carriedState.expectedIcons);
  expect(r.carriedState.text.split(r.carriedState.activity).length - 1).toBe(1);
  expect(r.duplicatedGear).toBe(false);
  // a tap on the row focuses the unit without opening its card
  await page.click('#tab-units .unit-tile[data-unit="2"] .unit-main');
  const focused = await page.evaluate(() => ({ id: game.selectedSettler && game.selectedSettler.id, camera: Math.hypot(camera.x - settlers[1].x, camera.y - settlers[1].y) }));
  expect(focused.id).toBeNull();
  expect(focused.camera).toBeLessThan(40);
  const soldier = page.locator('#tab-units .unit-tile[data-unit="2"]');
  await soldier.locator('.unit-remove-btn').click();
  await expect(soldier.locator('.unit-gear-off-item')).toHaveCount(2);
  await soldier.locator('.unit-gear-off-item').filter({ hasText: 'Щит' }).click();
  await expect(page.locator('#selected-bar')).not.toHaveClass(/has-settler/);
  expect(await page.evaluate(() => ({
    selected: game.selectedSettler && game.selectedSettler.id,
    order: settlers[1].targetEquipment
  }))).toEqual({ selected: null, order: { gearOff: 'shield', keep: true } });
  await page.evaluate(() => {
    settlers[1].targetEquipment = null;
    game.selectedSettler = settlers[1];
    document.getElementById('selected-bar').classList.add('has-settler');
    updateUI();
  });
  await expect(page.locator('#selected-bar')).toHaveClass(/has-settler/);
  await expect(page.locator('#selected-gear')).toBeHidden();
  // open the card's Give list: the helmet goes to the selected unit
  await page.click('#btn-give');
  await page.click('#give-list [data-give="gear:helmet"]');
  expect(await page.evaluate(() => settlers[1].targetEquipment && settlers[1].targetEquipment.gear)).toBe('helmet');
  // the shield off, into the store
  await page.evaluate(() => { settlers[1].targetEquipment = null; updateUI(); });
  await page.click('#btn-remove-equipment');
  await page.locator('#selected-gear .unit-gear-off-item').filter({ hasText: 'Щит' }).click();
  expect(await page.evaluate(() => settlers[1].targetEquipment)).toEqual({ gearOff: 'shield', keep: true });
  // the pet cannot be given equipment
  await page.evaluate(() => {
    game.selectedSettler = settlers[2];
    document.getElementById('selected-bar').classList.add('has-settler');
    updateUI();
  });
  await expect(page.locator('#btn-give')).toBeVisible();
  await expect(page.locator('#btn-give')).toBeDisabled();
  await expect(page.locator('#btn-remove-equipment')).toBeVisible();
  expect(errors).toEqual([]);
});
