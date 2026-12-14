import { test, expect } from './helpers.mjs';
import { openGame, started } from './helpers.mjs';

test('Endless cards setting sits to the right of fog of war', async ({ page }) => {
  await openGame(page);
  const layout = await page.evaluate(() => {
    const fogCell = document.querySelector('#fog-options').parentElement;
    const cardsCell = document.querySelector('#cards-options').parentElement;
    const fogButton = document.querySelector('#fog-options button').getBoundingClientRect();
    const cardsButton = document.querySelector('#cards-options button').getBoundingClientRect();
    return {
      sameGrid: fogCell.parentElement === cardsCell.parentElement,
      cardsRight: cardsCell.getBoundingClientRect().left > fogCell.getBoundingClientRect().left,
      sameButtonHeight: fogButton.height === cardsButton.height
    };
  });
  expect(layout).toEqual({ sameGrid: true, cardsRight: true, sameButtonHeight: true });
});

test('Endless setup and map-generator choices survive reload', async ({ page }) => {
  await openGame(page);
  await page.locator('[data-difficulty="hard"]').click();
  await page.locator('[data-cards="on"]').click();
  await page.locator('[data-wave-interval="custom"]').click();
  await page.locator('#wave-custom').fill('7.5'); // (minutes)
  await page.locator('#wave-custom').dispatchEvent('change');
  await page.locator('[data-map-size="custom"]').click();
  await page.locator('#map-cols').fill('160');
  await page.locator('#map-cols').dispatchEvent('change');
  await page.locator('#map-rows').fill('176');
  await page.locator('#map-rows').dispatchEvent('change');
  await page.locator('#seed-input').fill('remember-this-seed');
  await page.locator('#endless-world-preview').click();
  const ironSpawners = page.locator('#generator-fields input[data-key="ironSpawners"].gen-value');
  await ironSpawners.fill('12');
  await ironSpawners.dispatchEvent('change');

  await page.reload();
  await page.evaluate(() => showMenuScreen('endless'));
  await expect(page.locator('[data-difficulty="hard"]')).toHaveClass(/active/);
  await expect(page.locator('[data-cards="on"]')).toHaveClass(/active/);
  await expect(page.locator('[data-wave-interval="custom"]')).toHaveClass(/active/);
  await expect(page.locator('#wave-custom')).toHaveValue('7.5');
  await expect(page.locator('[data-map-size="custom"]')).toHaveClass(/active/);
  await expect(page.locator('#map-cols')).toHaveValue('160');
  await expect(page.locator('#map-rows')).toHaveValue('176');
  await expect(page.locator('#seed-input')).toHaveValue('remember-this-seed');

  await page.locator('#endless-world-preview').click();
  await expect(page.locator('#generator-fields input[data-key="ironSpawners"].gen-value')).toHaveValue('12');
});

test('health bar colors can be switched between classic and faction colors and survive reload', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => showMenuScreen('settings'));
  const classic = page.locator('[data-health-bar-style="classic"]');
  const faction = page.locator('[data-health-bar-style="faction"]');
  await expect(classic).toHaveClass(/active/);
  expect(await page.evaluate(async () => {
    const { getHealthBarColor } = await import('/js/domains/factions/factions.rules.js');
    return getHealthBarColor('#123456', '#2ecc71');
  })).toBe('#2ecc71');

  await faction.click();
  await expect(faction).toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sovereign-will-healthBarStyle'))).toBe('faction');
  expect(await page.evaluate(async () => {
    const { getHealthBarColor } = await import('/js/domains/factions/factions.rules.js');
    return getHealthBarColor('#123456', '#2ecc71');
  })).toBe('#123456');

  await page.reload();
  await page.evaluate(() => showMenuScreen('settings'));
  await expect(page.locator('[data-health-bar-style="faction"]')).toHaveClass(/active/);
});

test('the Endless trader can be disabled and stays disabled after reload and game start', async ({ page }) => {
  await openGame(page);
  await expect(page.locator('[data-trader-enabled="true"]')).toHaveClass(/active/);
  await page.locator('[data-trader-enabled="false"]').click();
  await page.reload();
  await page.evaluate(() => showMenuScreen('endless'));
  await expect(page.locator('[data-trader-enabled="false"]')).toHaveClass(/active/);

  await page.locator('#play-button').click();
  await started(page);
  const result = await page.evaluate(() => {
    const saved = JSON.parse(JSON.stringify(serializeGame()));
    game.traderEnabled = true;
    loadGame(saved);
    game.nightId = 1;
    game.dayTime = 0;
    game.waveTimer = 600;
    tickTrader(1 / 60);
    return { enabled: game.traderEnabled, spawned: !!game.trader };
  });
  expect(result).toEqual({ enabled: false, spawned: false });
});

test('Endless weather can be disabled and stays off after reload, game start, and save loading', async ({ page }) => {
  await openGame(page);
  await expect(page.locator('[data-weather-enabled="true"]')).toHaveClass(/active/);
  await page.locator('[data-weather-enabled="false"]').click();
  await page.reload();
  await page.evaluate(() => showMenuScreen('endless'));
  await expect(page.locator('[data-weather-enabled="false"]')).toHaveClass(/active/);

  await page.locator('#play-button').click();
  await started(page);
  const result = await page.evaluate(() => {
    game.weather = { kind: 'storm', level: 1, left: 30, wind: 1, windTo: 1, windAngle: 0, flash: 1 };
    tickWeather(1 / 60);
    const saved = JSON.parse(JSON.stringify(serializeGame()));
    game.weatherEnabled = true;
    loadGame(saved);
    tickWeather(1 / 60);
    return { enabled: game.weatherEnabled, weather: game.weather, visibleWeather: getWeather().kind, rain: rainLevel() };
  });
  expect(result).toEqual({ enabled: false, weather: null, visibleWeather: 'clear', rain: 0 });
});

test('Endless day/night cycle duration is adjustable and survives reload', async ({ page }) => {
  await openGame(page);
  await page.locator('.endless-more').evaluate(el => { el.open = true; });
  expect(await page.evaluate(() => {
    const lastSetting = document.querySelector('.endless-more-grid').lastElementChild;
    return !!lastSetting.querySelector('[data-day-length]');
  })).toBe(true);
  await page.locator('[data-day-length="custom"]').click();
  await page.locator('#day-length-custom').fill('15');
  await page.locator('#day-length-custom').dispatchEvent('change');
  await expect(page.locator('[data-day-length="custom"]')).toHaveClass(/active/);

  await page.reload();
  await page.evaluate(() => showMenuScreen('endless'));
  await expect(page.locator('[data-day-length="custom"]')).toHaveClass(/active/);
  await expect(page.locator('#day-length-custom')).toHaveValue('15');
  await page.click('#play-button');
  const phases = await page.evaluate(() => {
    const morningLength = GAME_CONFIG.daytime.morning * game.daytimeScale;
    game.dayTime = morningLength - 1;
    const beforeDay = getDayPhase();
    game.dayTime = morningLength + 1;
    const afterDay = getDayPhase();
    game.dayTime = (GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day) * game.daytimeScale;
    return { scale: game.daytimeScale, beforeDay, afterDay };
  });
  expect(phases).toEqual({ scale: 2.5, beforeDay: 'morning', afterDay: 'day' });
  await expect.poll(() => page.locator('#day-hand').evaluate(el => el.style.transform)).toContain('rotate(390');
});

test('custom map locks camp and ruin counts to its markers', async ({ page }) => {
  await openGame(page);
  await page.locator('[data-enemy-camp-count="3"]').click();
  await page.locator('.ruin-count-option[data-ruin-count="5"]').click();
  await page.evaluate(() => {
    const map = { name: 'Marker counts', cols: 128, rows: 128, outposts: [[10, 10], [20, 20]], ruins: [[30, 30], [40, 40]] };
    localStorage.setItem('sovereign-will-maps', JSON.stringify({ [map.name]: map }));
  });
  await page.locator('[data-map-source="custom"]').click();

  await expect(page.locator('.camp-count-option.active')).toHaveAttribute('data-enemy-camp-count', '2');
  await expect(page.locator('.ruin-count-option.active')).toHaveAttribute('data-ruin-count', '2');
  const locked = await page.locator('.camp-count-option, .ruin-count-option').evaluateAll(options => options.every(option => option.disabled));
  expect(locked).toBe(true);
  const savedCounts = await page.evaluate(() => {
    const choices = loadData('endlessChoices', {});
    return [choices.enemyCampCount, choices.ruinCount];
  });
  expect(savedCounts).toEqual(['3', '5']);

  await page.locator('[data-map-source="random"]').click();
  await expect(page.locator('.camp-count-option.active')).toHaveAttribute('data-enemy-camp-count', '3');
  await expect(page.locator('.ruin-count-option.active')).toHaveAttribute('data-ruin-count', '5');
  const unlocked = await page.locator('.camp-count-option, .ruin-count-option').evaluateAll(options => options.every(option => !option.disabled));
  expect(unlocked).toBe(true);
});

test('battle settings survive reload', async ({ page }) => {
  await openGame(page);
  await page.locator('[data-screen="endless"] [data-back]').click();
  await page.locator('#mode-battles').click();
  await page.locator('#battle-play').click(); // (#417: Battles opens its settings first)
  await page.locator('[data-dock="battle-settings"]').click();
  await page.locator('[data-sheet="battle-settings"] [data-battle-field="savanna"]').click();
  await page.locator('[data-sheet="battle-settings"] [data-battle-look="time"][data-value="night"]').click();
  await page.locator('[data-sheet="battle-settings"] [data-battle-look="weather"][data-value="storm"]').click();
  await page.locator('[data-sheet="battle-settings"] [data-battle-difficulty="hard"]').click();
  await page.locator('[data-battle-category="buildings"]').click();
  await page.reload();

  await page.evaluate(() => showMenuScreen('endless'));
  await page.locator('[data-screen="endless"] [data-back]').click();
  await page.locator('#mode-battles').click();
  await page.locator('#battle-play').click(); // (#417: Battles opens its settings first)
  await expect(page.locator('#battle-panel')).toHaveAttribute('data-category', 'buildings');
  await page.locator('[data-dock="battle-settings"]').click();
  await expect(page.locator('[data-sheet="battle-settings"] [data-battle-field="savanna"]')).toHaveClass(/on/);
  await expect(page.locator('[data-sheet="battle-settings"] [data-battle-look="time"][data-value="night"]')).toHaveClass(/on/);
  await expect(page.locator('[data-sheet="battle-settings"] [data-battle-look="weather"][data-value="storm"]')).toHaveClass(/on/);
  await expect(page.locator('[data-sheet="battle-settings"] [data-battle-difficulty="hard"]')).toHaveClass(/on/);
  await expect(page.locator('#battle-music')).toHaveCount(0);
});

test('map-editor setup choices survive reload', async ({ page }) => {
  await openGame(page);
  await page.locator('[data-screen="endless"] [data-back]').click();
  await page.locator('[data-screen="modes"] [data-back]').click(); // (a mode's Back is to the modes)
  await page.locator('#mode-editor').click();
  await page.locator('[data-editor-size="custom"]').click();
  await page.locator('#editor-map-cols').fill('208');
  await page.locator('#editor-map-cols').dispatchEvent('change');
  await page.locator('#editor-map-rows').fill('224');
  await page.locator('#editor-map-rows').dispatchEvent('change');
  await expect(page.locator('#editor-faction')).toHaveCount(0);
  await page.reload();

  await page.evaluate(() => showMenuScreen('endless'));
  await page.locator('[data-screen="endless"] [data-back]').click();
  await page.locator('[data-screen="modes"] [data-back]').click(); // (a mode's Back is to the modes)
  await page.locator('#mode-editor').click();
  await expect(page.locator('[data-editor-size="custom"]')).toHaveClass(/active/);
  await expect(page.locator('#editor-map-cols')).toHaveValue('208');
  await expect(page.locator('#editor-map-rows')).toHaveValue('224');
  await expect(page.locator('#editor-faction')).toHaveCount(0);
});

// (after 0.1.15) a seed the game made itself before the short ones (lima-...), remembered from then, gives way to a short one;
// a seed typed by the player stays (above)
test('an old lima- seed remembered from before is replaced by a short one', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('sovereign-will-worldSeed', 'lima-mi3k2-1a2b3c-4d5e6f'); } catch (e) { /* none */ } });
  await openGame(page);
  await expect(page.locator('#seed-input')).toHaveValue(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
});

test('Settings stays hidden on the main menu and opens only as one menu', async ({ page }) => {
  await openGame(page);
  await expect(page.locator('[data-screen="settings"]')).toBeHidden();
  await page.evaluate(() => showMenuScreen('settings'));
  await expect(page.locator('[data-screen="settings"]')).toBeVisible();
  const titleAlign = await page.locator('[data-screen="settings"] > h1').evaluate(el => getComputedStyle(el).textAlign);
  expect(titleAlign).toBe('center');
  await expect(page.locator('[data-screen="settings"] > .settings-category')).toHaveCount(3);
  await page.evaluate(() => showMenuScreen('home'));
  await expect(page.locator('[data-screen="settings"]')).toBeHidden();
});

test('Settings uses the phone menu width and scroll limit like Endless', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openGame(page);
  await page.evaluate(() => showMenuScreen('settings'));
  const settings = await page.locator('[data-screen="settings"]').evaluate(el => {
    const rect = el.getBoundingClientRect();
    return { width: rect.width, maxHeight: getComputedStyle(el).maxHeight };
  });
  expect(settings.width).toBeLessThanOrEqual(420);
  expect(settings.maxHeight).not.toBe('none');
});

// (after 0.1.15) a new Interface size grows or shrinks the panels from the tap, not the whole menu: scaled, its dark edges
// over the screen went with it, and their edge showed for a moment as a frame (Lima)
test('a new interface size scales the menu\'s panels, not the whole menu', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => showMenuScreen('settings'));
  await page.waitForTimeout(500);
  const panelColor = await page.evaluate(() => {
    const panel = document.querySelector('[data-screen="settings"]');
    const glass = document.getElementById('menu-glass');
    return {
      panel: getComputedStyle(panel).backgroundColor,
      glass: getComputedStyle(glass).backgroundColor
    };
  });
  expect(panelColor.panel).toBe('rgba(0, 0, 0, 0)');
  expect(panelColor.glass).not.toBe(panelColor.panel);
  for (const scale of ['1.15', '1.3']) {
    await page.click(`[data-ui-scale="${scale}"]`);
    const r = await page.evaluate(() => ({
      menu: document.getElementById('main-menu').getAnimations().length,
      panels: [...document.getElementById('main-menu').children].filter(el => el.getAnimations().length).length,
      categories: document.querySelectorAll('[data-screen="settings"] > .settings-category').length
    }));
    expect(r.menu).toBe(0);
    expect(r.panels).toBeGreaterThanOrEqual(1);
    expect(r.categories).toBe(3);
    await page.waitForTimeout(400);
  }
});

test('the selected character card stays inside a phone at the largest interface size', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openGame(page);
  await page.evaluate(() => showMenuScreen('settings'));
  await page.click('[data-ui-scale="1.45"]');
  const bounds = await page.evaluate(() => {
    const card = document.getElementById('selected-bar');
    card.classList.add('has-settler');
    const { left, right } = card.getBoundingClientRect();
    return { left, right };
  });
  expect(bounds.left).toBeGreaterThanOrEqual(0);
  expect(bounds.right).toBeLessThanOrEqual(360);
});
