// Regression tests: the real game in Chromium, driven through tests/sim.js on fixed seeds.
// Thresholds come from measurements after the pathfinding fixes (#1, #2); a failure here usually means
// enemies or settlers got stuck again, or a change made the simulation much slower.
import { test, expect } from './helpers.mjs';
import { openGame, sim, iconText } from './helpers.mjs';

// Rock-heavy seeds: large natural rock masses with narrow corridors
const ROCK_SEEDS = ['maze-283', 'maze-137', 'maze-69'];

test('menu loads and a game runs without errors', async ({ page }) => {
  const errors = await openGame(page);
  await expect(page.locator('#play-button')).toBeVisible();
  await expect(page.locator('#build-actions button')).toHaveCount(19); // includes the dock
  await expect(page.locator('#farming-actions button')).toHaveCount(0); // crops are planted only in zones (#279)
  // what's made, a tile each (#261): tools, weapons (and arrows), gear; the weapons by hand, at a workshop,
  // at a smithy
  await expect(page.locator('#craft-tools .tile')).toHaveCount(7); // (#279: no rope)
  await expect(page.locator('#craft-weapons .tile')).toHaveCount(8);
  await expect(page.locator('#craft-purchased .tile')).toHaveCount(1);
  await expect(page.locator('#craft-purchased #btn-katana')).toBeDisabled();
  await expect(page.locator('#craft-purchased #btn-katana')).toHaveClass(/purchased-unavailable/);
  await expect(page.locator('#craft-gear .tile')).toHaveCount(8); // (the whistle and the banner, #248; leather armour, #298; the flute gone, #326; a helmet, #326 27.10)
  await expect(page.locator('#craft-weapons .panel-heading')).toHaveCount(3);

  await page.fill('#seed-input', 'smoke-test');
  await page.click('#play-button');
  await expect(page.locator('#main-menu')).toBeHidden();
  // two minutes of game time, including the first wave
  await page.evaluate(() => window.sim.run(120, { holdWaves: false }));
  expect(errors).toEqual([]);
});

test('pause opens a menu with Continue and Main menu (#19)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  await expect(page.locator('#pause-menu')).toBeHidden();

  await page.click('#btn-pause-toggle');
  await expect(page.locator('#pause-menu')).toBeVisible();
  expect(await page.evaluate(() => isPaused)).toBe(true);
  await page.click('#resume-button');
  await expect(page.locator('#pause-menu')).toBeHidden();
  expect(await page.evaluate(() => isPaused)).toBe(false);

  await page.keyboard.press('Space');
  await expect(page.locator('#pause-menu')).toBeVisible();
  await page.click('#exit-to-menu-button');
  await expect(page.locator('#pause-menu')).toBeHidden();
  await expect(page.locator('#main-menu')).toBeVisible();
  expect(await page.evaluate(() => gameStarted)).toBe(false);

  // Space in the main menu doesn't pause a game that isn't running; a new game starts unpaused
  await page.keyboard.press('Space');
  await expect(page.locator('#pause-menu')).toBeHidden();
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-endless');
  await page.click('#play-button');
  await expect(page.locator('#main-menu')).toBeHidden();
  expect(await page.evaluate(() => [gameStarted, isPaused])).toEqual([true, false]);
  expect(errors).toEqual([]);
});

test('the home and pause menus fit their last button in short landscape', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 300 });
  await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  const homeExit = await page.evaluate(() => {
    const menu = document.getElementById('main-menu');
    const exit = document.getElementById('exit-app');
    exit.hidden = false;
    return {
      scrollLocked: getComputedStyle(menu).overflowY === 'hidden' && getComputedStyle(menu).touchAction === 'none',
      visible: exit.getBoundingClientRect().bottom <= innerHeight,
    };
  });
  expect(homeExit).toEqual({ scrollLocked: true, visible: true });

  await page.evaluate(() => showMenuScreen('endless'));
  await page.click('#play-button');
  await page.click('#btn-pause-toggle');
  const pauseExit = await page.evaluate(() => {
    const panel = document.querySelector('#pause-menu .main-menu-content');
    const exit = document.getElementById('exit-to-menu-button');
    panel.scrollTop = panel.scrollHeight;
    return {
      scrollable: panel.scrollHeight > panel.clientHeight,
      visible: exit.getBoundingClientRect().bottom <= innerHeight
    };
  });
  expect(pauseExit).toEqual({ scrollable: false, visible: true });
});

test('home and pause menus fit at the largest interface size on short screens', async ({ page }) => {
  const errors = await openGame(page);

  for (const [width, height] of [[844, 390], [640, 360], [568, 320], [844, 300]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => { setUiScale(1.45); showMenuScreen('home'); });
    const home = await page.evaluate(() => {
      const menu = document.getElementById('main-menu');
      const title = document.getElementById('menu-title').getBoundingClientRect();
      const homePanel = menu.querySelector('.main-menu-content[data-screen="home"]');
      const panel = homePanel.getBoundingClientRect();
      const fits = rect => rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
      const expectedWidth = Math.min(420 * 1.45, innerWidth * 0.94);
      const buttons = [...homePanel.querySelectorAll('.menu-button')].filter(button => !button.hidden);
      const buttonRects = buttons.map(button => button.getBoundingClientRect());
      return {
        locked: getComputedStyle(menu).overflowY === 'hidden' && getComputedStyle(menu).touchAction === 'none',
        titleFits: fits(title),
        panelFits: fits(panel),
        widthFits: panel.width <= expectedWidth + 1,
        buttonsFit: buttonRects.every(fits),
        buttonsVertical: getComputedStyle(homePanel).display === 'flex' &&
          getComputedStyle(homePanel).flexDirection === 'column' &&
          buttonRects.every((rect, index) => index === 0 || rect.top >= buttonRects[index - 1].bottom)
      };
    });
    expect(home, `home layout at ${width}x${height}`).toEqual({
      locked: true,
      titleFits: true,
      panelFits: true,
      widthFits: true,
      buttonsFit: true,
      buttonsVertical: true
    });
  }

  await page.evaluate(() => showMenuScreen('modes'));
  const transition = await page.evaluate(() => ({
    homeHidden: document.querySelector('#main-menu .main-menu-content[data-screen="home"]').hidden,
    homeDisplay: getComputedStyle(document.querySelector('#main-menu .main-menu-content[data-screen="home"]')).display,
    modesVisible: !document.querySelector('#main-menu .main-menu-content[data-screen="modes"]').hidden
  }));
  expect(transition).toEqual({ homeHidden: true, homeDisplay: 'none', modesVisible: true });

  await page.setViewportSize({ width: 390, height: 600 });
  await page.evaluate(() => { setUiScale(1.45); showMenuScreen('endless'); });
  await page.click('#play-button');
  await page.click('#btn-pause-toggle');

  for (const [width, height] of [[390, 600], [695, 602], [844, 390], [568, 320], [844, 300]]) {
    await page.setViewportSize({ width, height });
    const layout = await page.evaluate(() => {
      setUiScale(1.45);
      const panel = document.querySelector('#pause-menu .main-menu-content');
      const compact = innerWidth > innerHeight && innerHeight <= 520;
      if (compact) panel.scrollTop = 0;
      else panel.scrollTop = panel.scrollHeight;
      const rect = panel.getBoundingClientRect();
      const exit = document.getElementById('exit-to-menu-button').getBoundingClientRect();
      const expectedWidth = Math.min(420 * 1.45, innerWidth * 0.94);
      const buttons = [...panel.querySelectorAll('.menu-button')].map(button => {
        const bounds = button.getBoundingClientRect();
        const label = document.createRange();
        label.selectNodeContents(button);
        const text = label.getBoundingClientRect();
        return {
          visible: bounds.top >= rect.top && bounds.bottom <= rect.bottom &&
            (!compact || (bounds.top >= 0 && bounds.bottom <= innerHeight)),
          textFits: text.left >= bounds.left && text.right <= bounds.right &&
            text.top >= bounds.top && text.bottom <= bounds.bottom
        };
      });
      return {
        fits: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
        widthFits: !compact || rect.width <= expectedWidth + 1,
        buttonsVisible: compact ? buttons.every(button => button.visible && button.textFits) :
          exit.top >= rect.top && exit.bottom <= rect.bottom,
        scrollable: panel.scrollHeight > panel.clientHeight,
        compact
      };
    });
    expect(layout.fits, `pause panel at ${width}x${height}`).toBe(true);
    expect(layout.widthFits, `pause width at ${width}x${height}`).toBe(true);
    expect(layout.buttonsVisible, `pause buttons at ${width}x${height}`).toBe(true);
    expect(layout.scrollable, `pause overflow at ${width}x${height}`).toBe(!layout.compact);
  }
  expect(errors).toEqual([]);
});

test('the defeat screen restart button works with the camera moved and zoomed (#47, #191)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  // lose the game with the camera away from the centre and zoomed in, as after possessing a settler
  await page.evaluate(() => {
    settlers = [];
    camera.zoom = 2; camera.x = 300; camera.y = 900; clampCamera();
  });
  await page.click('#defeat-restart');
  expect(await page.evaluate(() => settlers.length)).toBe(2);
  await expect(page.locator('#defeat-overlay')).toBeHidden();
  expect(errors).toEqual([]);
});

test('hire, upgrade and craft buttons show their cost from the config (#45)', async ({ page }) => {
  await openGame(page);
  // (a tile, #261)
  const tile = id => iconText(page, `#${id}`);
  await expect.poll(() => tile('btn-hire-normal')).toEqual(['[[worker]] Рабочий 15[[food]]']);
  await expect.poll(() => tile('btn-hire-big')).toEqual(['[[giant]] Богатырь 30[[food]] 15[[wood]]']);
  await expect.poll(() => tile('btn-upgrade')).toEqual(['[[giant]] Улучшить: Богатырь 15[[food]] 15[[wood]]']);
  // (a lock on what's made at a workshop or a smithy not built yet, #326 27.10, 20)
  await expect.poll(() => tile('btn-arrows')).toEqual(['[[arrows]] Стрелы 3[[wood]] 1[[stone]] [[to]] 6[[lock]]']);
  await expect.poll(() => tile('btn-armor')).toEqual(['[[armor]] Броня 8[[iron]][[lock]]']);
  // change a price in the config and the button follows
  await page.evaluate(() => {
    GAME_CONFIG.settlerTypes.normal.hireCost = { food: 20, wood: 2 };
    rebuildConfigHud();
  });
  await expect.poll(() => tile('btn-hire-normal')).toEqual(['[[worker]] Рабочий 20[[food]] 2[[wood]]']);
});

for (const seed of ROCK_SEEDS) {
  test(`every enemy reaches an open town hall on ${seed}`, async ({ page }) => {
    await openGame(page);
    const r = await sim(page, 'assault', { seed });
    expect(r.reached).toBe(r.total);
  });

  test(`no enemy gets stuck outside a walled town hall on ${seed}`, async ({ page }) => {
    await openGame(page);
    const r = await sim(page, 'assault', { seed, ring: 3 });
    expect(r.stuck).toBe(0);
    expect(r.reached + r.atWall).toBe(r.total);
  });
}

test('clicking an enemy with the Point tool marks and unmarks it (#35)', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const at = await page.evaluate(async () => {
    // the panel below the map settles first (the fonts in, a frame or two fitted), so the canvas doesn't
    // move between working out where the enemy is on the page and the click
    await document.fonts.ready;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const e = createNormalEnemy({ x: townHall.x + 150, y: townHall.y + 90 }, 'raider');
    e.speed = 0;
    enemies = [e];
    isPaused = true;
    camera.zoom = Math.max(1, COLS / 40); camera.x = townHall.x; camera.y = townHall.y; clampCamera(); // (as close as a default map's, #299)
    // world -> canvas pixels -> page coordinates
    const rect = canvas.getBoundingClientRect();
    const toPage = rect.width / canvas.width;
    return {
      x: rect.left + (canvas.width / 2 + (e.x - camera.x) * getViewScale()) * toPage,
      y: rect.top + (canvas.height / 2 + (e.y - camera.y) * getViewScale()) * toPage
    };
  });
  await page.mouse.click(at.x, at.y);
  expect(await page.evaluate(() => enemies[0].markedTarget)).toBe(true);
  await page.mouse.click(at.x, at.y);
  expect(await page.evaluate(() => enemies[0].markedTarget)).toBe(false);
});

test('the Zones tab: the farm only by its zones (no crops placed one by one), relief zones and soldiers\' posts (#64, #279)', async ({ page }) => {
  await openGame(page);
  await expect(page.locator('#build-actions #btn-dung_heap')).toHaveCount(1);
  await expect(page.locator('#farming-actions #btn-dung_heap')).toHaveCount(0);
  await expect(page.locator('#btn-wheat')).toHaveCount(0);
  await expect(page.locator('#btn-sapling')).toHaveCount(0);
  for (const id of ['zone_wheat', 'zone_rice', 'zone_sapling', 'zone_apple', 'zone_palm', 'zone_relief', 'zone_post', 'zone_clear']) await expect(page.locator(`#btn-${id}`)).toHaveCount(1);
});

test('soldiers push through to enemy tents past summoned raiders; workers keep working (#65)', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'tentAssault', {});
  expect(r.summoned).toBeGreaterThan(0);
  expect(r.destroyedAt).not.toBeNull();
  expect(r.fellBack).toBe(0);
  expect(r.workersAtTent).toBe(0);
});

