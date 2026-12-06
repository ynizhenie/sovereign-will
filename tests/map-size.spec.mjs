import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

test('small, large and custom maps generate and play a wave without errors, scaled to their area (#21)', async ({ page }) => {
  const errors = await openGame(page);
  const r = await page.evaluate(() => [[30, 30], [40, 40], [60, 60], [25, 50]].map(([cols, rows]) => {
    mapSettings = { cols, rows };
    window.sim.start(`size-${cols}x${rows}`);
    const hallOk = townHall.x === cols * TILE_SIZE / 2 && townHall.y === rows * TILE_SIZE / 2;
    const counts = { trees: trees.length, grass: grassList.length, iron: getOreSpawners('iron').length };
    // walk the whole map: every tile index lookup stays in range
    const reach = getSettlerReach({ x: townHall.x, y: townHall.y });
    waveNum = 3; startNextWave();
    window.sim.run(60, { holdWaves: false });
    render();
    return { cols, rows, hallOk, counts, reachSize: reach.length, enemiesSpawned: enemies.length > 0 || waveNum > 3 };
  }).concat((() => { mapSettings = { cols: 40, rows: 40 }; return []; })()));
  for (const m of r) {
    expect(m.hallOk).toBe(true);
    expect(m.reachSize).toBe(m.cols * m.rows);
    expect(m.counts.iron).toBeGreaterThan(0);
  }
  // counts grow with the area: the large map has clearly more trees than the small one
  expect(r[2].counts.trees).toBeGreaterThan(r[0].counts.trees * 2);
  expect(errors).toEqual([]);
});

test('the menu sets map size and a custom wave interval for the next game (#21)', async ({ page }) => {
  await openGame(page);
  await page.click('.map-option[data-map-size="custom"]');
  await page.fill('#map-cols', '96');
  await page.fill('#map-rows', '100');
  await page.locator('#map-rows').dispatchEvent('change');
  await page.locator('#map-cols').dispatchEvent('change');
  await page.click('.wave-option[data-wave-interval="custom"]');
  await page.fill('#wave-custom', '4'); // (minutes)
  await page.locator('#wave-custom').dispatchEvent('change');
  await page.click('#play-button');
  const r = await page.evaluate(() => ({ cols: COLS, rows: ROWS, width: WORLD_WIDTH, waveInterval, waveTimer }));
  expect(r).toMatchObject({ cols: 96, rows: 100, width: 96 * 30, waveInterval: 240 });
  expect(r.waveTimer).toBeGreaterThan(230); // counting down from 240 in real time
  // out-of-range input is clamped
  await page.evaluate(() => exitToMainMenu());
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-endless');
  await page.fill('#map-cols', '900');
  await page.locator('#map-cols').dispatchEvent('change');
  expect(await page.evaluate(() => mapSettings.cols)).toBe(512);
  // The map-size choices: 128, 192 (the one picked to start with), 256
  expect(await page.locator('.map-option').evaluateAll(b => b.map(o => o.dataset.mapSize))).toEqual(['128', '192', '256', 'custom']);
  expect(await page.locator('.map-option').evaluateAll(b => b.slice(0, 3).map(o => o.textContent.trim()))).toEqual(['128x128', '192x192', '256x256']);
  await page.click('.map-option[data-map-size="128"]');
  await page.click('#play-button');
  expect(await page.evaluate(() => [COLS, ROWS])).toEqual([128, 128]);
});

test('Endless camp count, fog and wave interval are independent and persist (#326)', async ({ page }) => {
  await openGame(page);
  await page.click('[data-enemy-camp-count="3"]');
  await page.click('[data-fog-enabled="false"]');
  await page.click('[data-wave-interval="240"]');
  const selected = () => page.evaluate(() => ({
    camps: document.querySelector('.camp-count-option.active')?.dataset.enemyCampCount,
    fog: document.querySelector('.fog-option.active')?.dataset.fogEnabled,
    interval: document.querySelector('[data-wave-interval].active')?.dataset.waveInterval,
    activeByGroup: ['.camp-count-option', '.fog-option', '[data-wave-interval]'].map(selector =>
      document.querySelectorAll(`${selector}.active`).length)
  }));
  expect(await selected()).toEqual({ camps: '3', fog: 'false', interval: '240', activeByGroup: [1, 1, 1] });

  await page.reload();
  await page.evaluate(() => showMenuScreen('endless'));
  expect(await selected()).toEqual({ camps: '3', fog: 'false', interval: '240', activeByGroup: [1, 1, 1] });
});
