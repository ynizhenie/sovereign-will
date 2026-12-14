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

test('game menus and scrollable sheets hide system scrollbars', async ({ page }) => {
  const errors = await openBattle(page);
  const r = await page.evaluate(() => {
    const selectors = ['#main-menu', '#sheet-frame', '.main-menu-content[data-screen="endless"]',
      '.main-menu-content[data-screen="settings"]', '.selected-unit-content'];
    return selectors.map(selector => {
      const el = document.querySelector(selector);
      return el ? getComputedStyle(el).scrollbarWidth : null;
    });
  });
  expect(r.every(value => value === null || value === 'none')).toBe(true);
  expect(errors).toEqual([]);
});

test('the units sheet: level, armour and helmet one of each on a track, the add-ons switches, the next unit drawn', async ({ page }) => {
  const errors = await openBattle(page);
  await page.click('[data-battle-category="units"]');
  await page.click('[data-battle-level="2"]');
  await page.click('[data-battle-armor="bone"]');
  await page.click('[data-battle-helmet="horned_helmet"]');
  await page.click('[data-battle-gear="shield"]');
  await page.waitForTimeout(500); // (the green thumb slides to the choice)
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

test('a katana uses a curved blade, distinct from a regular sword', async ({ page }) => {
  const errors = await openBattle(page);
  const curves = await page.evaluate(() => {
    let sword = 0, katana = 0;
    const quadraticCurveTo = ctx.quadraticCurveTo;
    ctx.quadraticCurveTo = function (...args) {
      katana++;
      return quadraticCurveTo.apply(this, args);
    };
    try {
      drawHeldWeapon('sword');
      sword = katana;
      katana = 0;
      drawHeldWeapon('katana');
    } finally {
      ctx.quadraticCurveTo = quadraticCurveTo;
    }
    return { sword, katana };
  });
  expect(curves.katana).toBeGreaterThan(curves.sword);
  expect(errors).toEqual([]);
});

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`the battle settings keep the Endless sheet width and height (${viewport.width}x${viewport.height})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const errors = await openBattle(page);
    if (!(await page.locator('[data-sheet="battle-settings"]').isVisible())) await page.click('[data-dock="battle-settings"]');
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const frame = document.getElementById('sheet-frame');
      const rows = [...document.querySelectorAll('[data-sheet="battle-settings"] .battle-row:not([hidden])')];
      const rect = frame.getBoundingClientRect();
      return { width: rect.width, height: rect.height, viewportHeight: innerHeight,
        named: rows.every(row => row.querySelector('.battle-row-name').textContent.trim() !== ''),
        tracks: document.querySelectorAll('[data-sheet="battle-settings"] .sheet-track').length };
    });
    expect(r.width).toBeLessThanOrEqual(760);
    expect(r.height).toBeLessThanOrEqual(r.viewportHeight * 0.3 + 1);
    expect(r.named).toBe(true);
    expect(r.tracks).toBe(7);
    expect(errors).toEqual([]);
  });
}

test('custom battlefield dimensions are centered', async ({ page }) => {
  const errors = await openBattle(page);
  await page.click('[data-dock="battle-settings"]');
  await page.click('[data-sheet="battle-settings"] [data-battle-size="custom"]');
  const centers = await page.locator('.battle-size-ingame:not([hidden])').evaluate(row => {
    const rowRect = row.getBoundingClientRect();
    const fieldsRect = row.querySelector('.battle-size-fields').getBoundingClientRect();
    return { row: rowRect.left + rowRect.width / 2, fields: fieldsRect.left + fieldsRect.width / 2 };
  });
  expect(Math.abs(centers.row - centers.fields)).toBeLessThan(1);
  expect(errors).toEqual([]);
});

test('each side\'s Clear up in the top bar, apart from Fight!; the "place on both sides" notice comes up under Fight!, at any interface size', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await openBattle(page);
  await expect(page.locator('.top-battle #battle-clear-green')).toBeVisible();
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

test('a side\'s new colour is on its units and buildings at once, not each at its next pose (Lima, 30.11)', async ({ page }) => {
  const errors = await openBattle(page);
  const r = await page.evaluate(() => {
    const put = (id, gx, gy) => { battle.category = 'units'; battle.preset = id; battleTap(gx * TILE_SIZE + 15, gy * TILE_SIZE + 15); };
    put('humans:sword', 6, 8); put('humans:bow', 6, 10); put('undead:spear', 30, 8);
    isPaused = true;
    for (let i = 0; i < 3; i++) render(); // (every picture painted, then held: no poses go by while paused)
    const before = unitPictureTotals.painted;
    render();
    const idle = unitPictureTotals.painted - before;
    const swatch = [...document.querySelectorAll('#battle-colors-green .color-swatch')].find(s => !s.disabled && !s.classList.contains('active'));
    swatch.click();
    const from = unitPictureTotals.painted;
    render();
    return { idle, repainted: unitPictureTotals.painted - from, colour: sides.battle.green === swatch.dataset.color };
  });
  expect(r).toEqual({ idle: 0, repainted: 3, colour: true });
  expect(errors).toEqual([]);
});
