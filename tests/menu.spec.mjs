import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

test('the button next to the seed puts in a new random seed, which the game then uses (#39)', async ({ page }) => {
  const errors = await openGame(page);
  const input = page.locator('#seed-input');
  const before = await input.inputValue();
  await page.click('#seed-reroll');
  const after = await input.inputValue();
  expect(after).not.toBe(before);
  expect(after).not.toBe('');
  await page.click('#play-button');
  expect(await page.evaluate(() => worldSeed.value)).toBe(after);
  expect(errors).toEqual([]);
});

test('focusing the seed selects it but does not copy it to the clipboard', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => {
    window.seedClipboardWrites = 0;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => { window.seedClipboardWrites++; return Promise.resolve(); } }
    });
  });
  await page.locator('#seed-input').click();
  const result = await page.evaluate(() => ({
    copied: window.seedClipboardWrites,
    selection: document.getElementById('seed-input').selectionEnd - document.getElementById('seed-input').selectionStart
  }));
  expect(result.copied).toBe(0);
  expect(result.selection).toBeGreaterThan(0);
});

test('tapping the seed label does not focus the seed input in Endless or the editor', async ({ page }) => {
  await openGame(page);
  for (const screen of ['endless', 'editor']) {
    await page.evaluate(name => showMenuScreen(name), screen);
    await page.locator('#seed-label').click();
    expect(await page.locator('#seed-input').evaluate(input => input === document.activeElement)).toBe(false);
  }
});

test('the seed copy button copies the current seed', async ({ page }) => {
  await openGame(page);
  const seed = await page.locator('#seed-input').inputValue();
  await page.evaluate(() => {
    window.seedClipboardValue = null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: value => { window.seedClipboardValue = value; return Promise.resolve(); } }
    });
  });
  await page.click('#seed-copy');
  await expect.poll(() => page.evaluate(() => window.seedClipboardValue)).toBe(seed);
  await expect(page.locator('#toast-notification')).toContainText(seed);
  expect(await page.evaluate(() => {
    const toast = document.getElementById('toast-notification');
    toast.style.pointerEvents = 'auto';
    const rect = toast.getBoundingClientRect();
    return document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) === toast;
  })).toBe(true);
});
