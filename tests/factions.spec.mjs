import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

test('Endless: pick your faction and the enemy\'s, each with a colour the other side can\'t have (#43)', async ({ page }) => {
  await openGame(page);
  await expect(page.locator('#faction-player [data-faction="humans"]')).toHaveClass(/active/);
  await expect(page.locator('#faction-player [data-faction="undead"]')).toBeEnabled();
  await expect(page.locator('#faction-player [data-faction="demons"]')).toBeEnabled();
  await expect(page.locator('#faction-player [data-faction="demons"]')).toHaveText('Демоны');
  // the enemy's colour can't be yours, and the other way round
  await expect(page.locator('#colors-player [data-color="#c0392b"]')).toBeDisabled();
  await expect(page.locator('#colors-enemy [data-color="#e9c46a"]')).toBeDisabled();
  await page.click('[data-color-pick="player"]'); // (the colour's circle: the others drop from it)
  await page.click('#colors-player [data-color="#3498db"]');
  await expect(page.locator('#colors-player')).toBeHidden(); // (put away once one's picked)
  await expect(page.locator('#colors-player [data-color="#3498db"]')).toHaveClass(/active/);
  await expect(page.locator('#colors-enemy [data-color="#3498db"]')).toBeDisabled();
  await expect(page.locator('#colors-enemy [data-color="#e9c46a"]')).toBeEnabled();
  // remembered on the device
  await page.reload();
  await page.evaluate(() => showMenuScreen('endless'));
  expect(await page.evaluate(() => sides.player.color)).toBe('#3498db');
});


test('switching to the undead: no other faction\'s items or tab left in the panel; the limit hint names a grave (#200)', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  await page.click('[data-arg="tab-farming"]'); // a humans' tab left open
  await page.evaluate(() => exitToMainMenu());
  await page.evaluate(() => showMenuScreen('endless'));
  await page.click('#faction-player [data-faction="undead"]');
  await page.click('#play-button');
  const r = await page.evaluate(() => ({
    tab: document.querySelector('.tab-pane.active').id,
    held: [...document.querySelectorAll('#resources-hud .res-line:has(#group-toolsHeld-txt) b')].map(b => b.id),
    canButtons: ['btn-wateringCan', 'btn-hoe', 'btn-medbag'].map(id => document.getElementById(id)?.hidden ?? 'none')
  }));
  expect(r.tab).toBe('tab-build');
  expect(r.held).toContain('held-tools-necro_staff-txt');
  expect(r.held.filter(id => /wateringCan|hoe|medbag/.test(id))).toEqual([]);
  expect(r.canButtons).toEqual(['none', 'none', 'none']); // not in the lists at all (#248)
  await page.evaluate(() => { stock.bones = 999; stock.rot = 999; settlers = settlers.concat(settlers, settlers); spawnSettler(getPlayerFaction().startUnits); });
  await expect(page.locator('#toast-notification')).toContainText('Могила');
});

// (after 0.1.15) a side's colours drop from its circle within a phone's screen: ten in a row, 372 px, went off its left edge
test('a side\'s colours fit on a phone\'s screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openGame(page);
  for (const side of ['player', 'enemy']) {
    await page.click(`[data-color-pick="${side}"]`);
    const box = await page.locator(`#colors-${side}`).boundingBox();
    expect(box && box.x).toBeGreaterThanOrEqual(0);
    expect(box && box.x + box.width).toBeLessThanOrEqual(360);
    await page.click(`[data-color-pick="${side}"]`);
  }
});

// (after 0.1.15) Endless's settlers at the start never share a name: the two were made in one push, the second's name picked
// with the first not yet among the settlers, and now and then it was the same
test('the settlers at the start of Endless have different names', async ({ page }) => {
  await openGame(page);
  const same = await page.evaluate(() => {
    let same = 0;
    for (let i = 0; i < 200; i++) {
      game.settlers = [];
      game.settlers.push(createSettler('normal', 101, 0, 0), createSettler('normal', 102, 0, 0)); // (as session.js does)
      if (game.settlers[0].name === game.settlers[1].name) same++;
    }
    return same;
  });
  expect(same).toBe(0);
});
