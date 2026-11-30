import { test, expect } from './helpers.mjs';
import { iconText } from './helpers.mjs';

// These open the game themselves: helpers.openGame switches it to Russian for the other tests
async function openFresh(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  return errors;
}

test('the game starts in English (#41)', async ({ page }) => {
  const errors = await openFresh(page);
  await expect(page.locator('#play-button')).toHaveText('Play');
  await expect.poll(() => iconText(page, '#btn-hire-normal')).toEqual(['[[worker]] Worker 15[[food]]']);
  await expect.poll(() => iconText(page, '.tab-btn:first-child')).toEqual(['[[build]]Build']);
  await expect(page.locator('#language-options button.active')).toHaveText('English');
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
  expect(errors).toEqual([]);
});

test('blight and base-zone controls are translated in every language', async ({ page }) => {
  await openFresh(page);
  const labels = await page.evaluate(() => Object.fromEntries(Object.entries(LANGUAGES).map(([code, language]) => [
    code,
    {
      autoBlight: language.text['btn.autoBlight'],
      baseZone: language.text['btn.baseZone'],
      baseCategory: language.text['panel.base']
    }
  ])));
  expect(labels).toEqual({
    en: { autoBlight: '[[rot]] Spread blight', baseZone: '[[hall]] Base zone', baseCategory: 'Base' },
    ru: { autoBlight: '[[rot]] Распространять порчу', baseZone: '[[hall]] Зона базы', baseCategory: 'База' },
    uk: { autoBlight: '[[rot]] Поширювати псування', baseZone: '[[hall]] Зона бази', baseCategory: 'База' }
  });
});

test('picking Ukrainian in the menu switches every text, and is remembered (#41)', async ({ page }) => {
  await openFresh(page);
  await page.evaluate(() => enterMenuWorld('fishing')); // (the humans' HUD: the menu's scene may be the undead's, #417)
  await page.click('#open-settings');
  await page.click('[data-settings-group="general"]');
  await page.click('#language-current'); // (a drop-down)
  await page.click('#language-options button[data-language="uk"]');
  await page.click('#main-menu [data-screen="settings"] [data-back]');
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-endless'); await page.click('#start-new');
  await expect(page.locator('#play-button')).toHaveText('Грати');
  await expect.poll(() => iconText(page, '#btn-hire-normal')).toEqual(['[[worker]] Робітник 15[[food]]']);
  await expect.poll(() => iconText(page, '#btn-wall_wood')).toEqual(['[[wall_wood]] Дерев\'яна стіна 5[[wood]]']);
  await expect.poll(() => iconText(page, '.tab-btn:nth-child(2)')).toEqual(['[[path]]Зони']);
  await expect(page.locator('#seed-reroll')).toHaveAttribute('aria-label', 'Новий випадковий сід');
  await page.click('#play-button');
  await expect(page.locator('#group-materials')).toContainText('Матеріали');
  await page.evaluate(() => repairAllBuildings());
  await expect.poll(() => iconText(page, '#toast-notification')).toEqual(['[[ok]] Усе ціле']);
  // remembered on the device
  await page.reload();
  await expect(page.locator('#mode-endless')).toHaveText('Нескінченний');
  await page.click('#open-settings');
  await expect(page.locator('#language-options button.active')).toHaveText('Українська');
});

test('every language has every text and every name (#41)', async ({ page }) => {
  await openFresh(page);
  const gaps = await page.evaluate(() => {
    const missing = [];
    const en = LANGUAGES.en;
    for (const [code, language] of Object.entries(LANGUAGES)) {
      for (const key of Object.keys(en.text)) if (!(key in language.text)) missing.push(`${code} text ${key}`);
      for (const key of Object.keys(language.text)) if (!(key in en.text)) missing.push(`${code} extra text ${key}`);
      for (const [category, items] of Object.entries(GAME_CONFIG)) {
        if (!en.names[category]) continue;
        for (const item of Array.isArray(items) ? items : Object.values(items)) {
          const needsName = category !== 'resourceGroups' || item.members.length > 1;
          if (needsName && !(language.names[category] || {})[item.id]) missing.push(`${code} name ${category}.${item.id}`);
        }
      }
    }
    // and every text the page marks exists
    for (const el of document.querySelectorAll('[data-i18n], [data-i18n-title]')) {
      const key = el.dataset.i18n || el.dataset.i18nTitle;
      if (!(key in en.text)) missing.push(`page ${key}`);
    }
    return missing;
  });
  expect(gaps).toEqual([]);
});
