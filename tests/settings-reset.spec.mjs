import { test, expect } from './helpers.mjs';

test('reset menu clears only selected mode preferences and preserves user data', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const stored = {
      endlessChoices: { difficulty: 'hard' },
      plagueChoices: { groupCount: 5 },
      'battle-choices': { category: 'buildings' },
      'editor-choices': { category: 'terrain' },
      'generator-settings': { map: { ironSpawners: 12 } },
      'plague-map-generator': { lakes: { min: 4, max: 5 } },
      factions: {
        player: { faction: 'undead', color: '#123456' },
        enemy: { faction: 'demons', color: '#654321' },
        battle: { green: '#abcdef', red: '#fedcba' }
      },
      maps: { Keep: { name: 'Keep' } },
      saves: { run: { name: 'run' } },
      plagueSaves: { plague: { name: 'plague' } },
      'map-presets': { Custom: { value: 1 } },
      'plague-map-presets': { Custom: { value: 2 } }
    };
    for (const [name, value] of Object.entries(stored)) localStorage.setItem(`sovereign-will-${name}`, JSON.stringify(value));
    localStorage.setItem('sovereign-will-endlessMore', 'open');
    localStorage.setItem('sovereign-will-soundVolume', '0.25');
    showMenuScreen('settings');
  });
  await page.locator('#open-settings-reset').click();
  await page.locator('#reset-all-settings [data-reset-value="on"]').click();
  await expect(page.locator('[data-reset-toggle="settings"] [data-reset-value="on"]')).toHaveClass(/active/);
  await expect(page.locator('[data-reset-toggle="plague"] [data-reset-value="on"]')).toHaveClass(/active/);
  await page.locator('#reset-all-settings [data-reset-value="off"]').click();
  await expect(page.locator('#apply-settings-reset')).toBeDisabled();
  await page.locator('[data-reset-toggle="endless"] [data-reset-value="on"]').click();
  await expect(page.locator('#apply-settings-reset')).toBeEnabled();
  await page.locator('#apply-settings-reset').click();
  await expect(page.locator('#settings-reset-confirmation')).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sovereign-will-endlessChoices'))).not.toBeNull();
  const navigation = page.waitForNavigation();
  await page.locator('#confirm-settings-reset').click();
  await navigation;

  const stored = await page.evaluate(() => Object.fromEntries([
    'endlessChoices', 'endlessMore', 'plagueChoices', 'battle-choices', 'editor-choices',
    'generator-settings', 'plague-map-generator', 'healthBarStyle', 'factions', 'maps', 'saves', 'plagueSaves',
    'map-presets', 'plague-map-presets', 'soundVolume'
  ].map(name => [name, localStorage.getItem(`sovereign-will-${name}`)])));

  expect(stored.endlessChoices).toBeNull();
  expect(stored.endlessMore).toBeNull();
  expect(stored.healthBarStyle).toBeNull();
  expect(JSON.parse(stored.factions)).toEqual({
    player: { faction: 'humans', color: '#e9c46a' },
    enemy: { faction: 'humans', color: '#c0392b' },
    battle: { green: '#abcdef', red: '#fedcba' }
  });
  for (const name of ['plagueChoices', 'battle-choices', 'editor-choices', 'generator-settings', 'plague-map-generator',
    'maps', 'saves', 'plagueSaves', 'map-presets', 'plague-map-presets', 'soundVolume']) {
    expect(stored[name], `${name} should be preserved`).not.toBeNull();
  }
});

test('reset settings requires confirmation and leaves the active game untouched', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('sovereign-will-soundVolume', '0.25');
    showMenuScreen('settings');
    game.gameStarted = true;
    window.__resetPageMarker = 'still-running';
  });

  await page.locator('#open-settings-reset').click();
  await page.locator('[data-reset-toggle="settings"] [data-reset-value="on"]').click();
  await expect(page.locator('#apply-settings-reset')).toBeEnabled();
  await page.locator('#apply-settings-reset').click();
  await expect(page.locator('#settings-reset-confirmation')).toBeVisible();
  await page.locator('#cancel-settings-reset-confirm').click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sovereign-will-soundVolume'))).toBe('0.25');

  await page.locator('#apply-settings-reset').click();
  await page.locator('#confirm-settings-reset').click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sovereign-will-soundVolume'))).toBeNull();
  expect(await page.evaluate(() => [window.__resetPageMarker, game.gameStarted])).toEqual(['still-running', true]);
});

test('select all resets every preference group without deleting maps, saves, or presets', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const stored = {
      language: 'ru',
      autosave: 'off',
      uiScale: '1.45',
      gl: 'on',
      soundVolume: '0.2',
      musicOff: '["menu"]',
      fpsDetail: 'on',
      dev: 'on',
      worldSeed: 'custom-seed',
      'generator-settings': { map: { ironSpawners: 9 } },
      'editor-choices': { category: 'terrain', tool: 'water' },
      editorGenerate: false,
      'battle-choices': { category: 'buildings' },
      plagueChoices: { groupCount: 5 },
      'plague-map-generator': { lakes: { min: 4, max: 5 } },
      endlessChoices: { difficulty: 'hard' },
      endlessMore: 'open',
      healthBarStyle: 'faction',
      maps: { Keep: { name: 'Keep' } },
      saves: { Run: { name: 'Run' } },
      plagueSaves: { Plague: { name: 'Plague' } },
      'map-presets': { Custom: { value: 1 } },
      'plague-map-presets': { Custom: { value: 2 } }
    };
    for (const [name, value] of Object.entries(stored)) {
      localStorage.setItem(`sovereign-will-${name}`, typeof value === 'string' ? value : JSON.stringify(value));
    }
    localStorage.setItem('sovereign-will-factions', JSON.stringify({
      player: { faction: 'undead', color: '#123456' },
      enemy: { faction: 'demons', color: '#654321' },
      battle: { green: '#abcdef', red: '#fedcba' }
    }));
    showMenuScreen('settings');
  });

  await page.locator('#open-settings-reset').click();
  await page.locator('#reset-all-settings [data-reset-value="on"]').click();
  await expect(page.locator('[data-reset-toggle="endless"] [data-reset-value="on"]')).toHaveClass(/active/);
  await page.locator('#apply-settings-reset').click();
  await page.locator('#confirm-settings-reset').click();
  await page.waitForLoadState('load');

  const result = await page.evaluate(() => ({
    preferences: [
      'language', 'autosave', 'uiScale', 'gl', 'soundVolume', 'musicOff', 'fpsDetail', 'dev',
      'worldSeed', 'healthBarStyle', 'generator-settings', 'editor-choices', 'editorGenerate', 'battle-choices',
      'plagueChoices', 'plague-map-generator', 'endlessChoices', 'endlessMore'
    ].map(name => localStorage.getItem(`sovereign-will-${name}`)),
    userData: ['maps', 'saves', 'plagueSaves', 'map-presets', 'plague-map-presets']
      .map(name => localStorage.getItem(`sovereign-will-${name}`)),
    factions: JSON.parse(localStorage.getItem('sovereign-will-factions'))
  }));
  expect(result.preferences).toEqual(Array(18).fill(null));
  expect(result.userData.every(Boolean)).toBe(true);
  expect(result.factions).toEqual({
    player: { faction: 'humans', color: '#e9c46a' },
    enemy: { faction: 'humans', color: '#c0392b' },
    battle: { green: '#2ecc71', red: '#c0392b' }
  });
});
