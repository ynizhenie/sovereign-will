import { test, expect, openGame } from './helpers.mjs';

// Battles' sheets read at a glance: a choice of one on a track, add-ons as switches, the next unit's picture;
// the settings as named rows of tracks with no scrolling; each side's Clear in words; a notice never over Fight!
async function openBattle(page) {
  const errors = await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-battles');
  await page.click('#battle-play');
  return errors;
}

test('the units sheet: level, armour and helmet one of each on a track, the add-ons switches, the next unit drawn', async ({ page }) => {
  const errors = await openBattle(page);
  await page.click('[data-battle-category="units"]');
  await page.click('[data-battle-level="2"]');
  await page.click('[data-battle-armor="bone"]');
  await page.click('[data-battle-helmet="horned_helmet"]');
  await page.click('[data-battle-gear="shield"]');
  const r = await page.evaluate(() => {
    const on = sel => [...document.querySelectorAll(sel)].filter(b => b.classList.contains('on')).map(b => b.textContent.trim());
    const preview = document.getElementById('battle-preview');
    const pixels = preview.getContext('2d').getImageData(0, 0, preview.width, preview.height).data;
    let drawn = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) drawn++;
    const thumb = document.querySelector('[data-battle-armor="bone"]').parentElement.querySelector('.segment-thumb');
    const bone = document.querySelector('[data-battle-armor="bone"]');
    return {
      level: on('[data-battle-level]'), armour: on('[data-battle-armor]').length, helmet: on('[data-battle-helmet]').length,
      switches: [...document.querySelectorAll('.battle-toggle')].map(b => [b.dataset.battleGear, b.getAttribute('aria-checked')]),
      state: [battle.level, battle.armor, battle.helmet, battle.shield],
      drawn: drawn > 200, settlers: settlers.length,
      thumbUnder: Math.abs(thumb.getBoundingClientRect().left - bone.getBoundingClientRect().left) < 2
    };
  });
  expect(r).toEqual({ level: ['2'], armour: 1, helmet: 1,
    switches: [['shield', 'true'], ['big', 'false'], ['banner', 'false'], ['torch', 'false']],
    state: [2, 'bone', 'horned_helmet', true], drawn: true, settlers: 0, thumbUnder: true });
  await page.click('[data-battle-gear="shield"]');
  expect(await page.evaluate(() => battle.shield)).toBe(false);
  expect(errors).toEqual([]);
});

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`the battle settings fit without scrolling, each a named track (${viewport.width}x${viewport.height})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const errors = await openBattle(page);
    if (!(await page.locator('[data-sheet="battle-settings"]').isVisible())) await page.click('[data-dock="battle-settings"]');
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const frame = document.getElementById('sheet-frame');
      const rows = [...document.querySelectorAll('[data-sheet="battle-settings"] .battle-row:not([hidden])')];
      return { scrolls: frame.scrollHeight > frame.clientHeight + 1, named: rows.every(row => row.querySelector('.battle-row-name').textContent.trim() !== ''),
        tracks: document.querySelectorAll('[data-sheet="battle-settings"] .sheet-track').length };
    });
    expect(r).toEqual({ scrolls: false, named: true, tracks: 6 });
    expect(errors).toEqual([]);
  });
}

test('each side\'s Clear in words; the "place on both sides" notice comes up under Fight!, at any interface size', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await openBattle(page);
  await expect(page.locator('#battle-clear-green')).toHaveText('Очистить');
  for (const scale of [1, 1.45]) {
    await page.evaluate(s => document.documentElement.style.setProperty('--ui-scale', String(s)), scale);
    await page.click('#battle-fight');
    await page.waitForTimeout(350);
    const r = await page.evaluate(() => {
      const fight = document.getElementById('battle-fight').getBoundingClientRect(), toast = document.getElementById('toast-notification');
      return { shown: getComputedStyle(toast).opacity === '1', below: toast.getBoundingClientRect().top >= fight.bottom - 1 };
    });
    expect(r).toEqual({ shown: true, below: true });
  }
  expect(errors).toEqual([]);
});
