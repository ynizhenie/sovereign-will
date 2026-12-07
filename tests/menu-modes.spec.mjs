import { test, expect } from './helpers.mjs';

async function openFresh(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  return errors;
}

test('mode information buttons use a pointer cursor', async ({ page }) => {
  await openFresh(page);
  await page.evaluate(() => showMenuScreen('endless'));
  const cursors = await page.locator('[data-mode-info]').evaluateAll(elements =>
    elements.map(el => getComputedStyle(el).cursor));
  expect(cursors).toContain('pointer');
});

test('the editor menu is named Map Editor and Create is immediately below the title', async ({ page }) => {
  await openFresh(page);
  await page.evaluate(() => showMenuScreen('editor'));
  await expect(page.locator('[data-screen="editor"] > h1')).toHaveText(/Редактор карт|Map Editor|Редактор карт/);
  const order = await page.locator('[data-screen="editor"]').evaluate(el =>
    [...el.children].findIndex(node => node.id === 'editor-new'));
  expect(order).toBe(3);
});

test('all secondary menus use the same phone-sized frame', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFresh(page);
  const screens = ['modes', 'endless', 'plague', 'battle', 'editor', 'settings', 'saves', 'maps', 'music', 'generator'];
  const sizes = [];
  for (const name of screens) {
    await page.evaluate(name => showMenuScreen(name), name);
    const size = await page.locator(`[data-screen="${name}"]`).evaluate(el => {
      const rect = el.getBoundingClientRect();
      return { width: rect.width, maxHeight: getComputedStyle(el).maxHeight };
    });
    sizes.push(size);
  }
  expect(sizes.every(s => s.width <= 421)).toBe(true);
  expect(sizes.every(s => s.maxHeight !== 'none')).toBe(true);
  expect(new Set(sizes.map(s => s.width.toFixed(1))).size).toBeLessThanOrEqual(2);
});

test('Endless, Plague and Battle use one identical Play button', async ({ page }) => {
  await openFresh(page);
  const sizes = [];
  for (const [modeButton, playSelector] of [
    ['#mode-endless', '#play-button'],
    ['#mode-plague', '#plague-play'],
    ['#mode-battles', '#battle-play']
  ]) {
    await page.evaluate(() => showMenuScreen('modes'));
    await page.click(modeButton);
    const result = await page.locator(playSelector).evaluate(el => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return { width: rect.width, height: rect.height, background: style.backgroundImage,
        border: style.borderWidth, shadow: style.boxShadow, className: el.className };
    });
    sizes.push(result);
  }
  expect(sizes).toHaveLength(3);
  for (let i = 1; i < sizes.length; i++) {
    expect(sizes[i].width).toBeCloseTo(sizes[0].width, 0);
    expect(sizes[i].height).toBeCloseTo(sizes[0].height, 0);
    expect(sizes[i].background).toBe(sizes[0].background);
    expect(sizes[i].border).toBe(sizes[0].border);
    expect(sizes[i].shadow).toBe(sizes[0].shadow);
  }
  expect(sizes.every(s => s.className.includes('mode-play-button'))).toBe(true);
});

test('the main menu shows the modes; Endless and Settings open their screens and come back (#39)', async ({ page }) => {
  const errors = await openFresh(page);
  const home = page.locator('[data-screen="home"]');
  await expect(home).toBeVisible();
  await expect(page.locator('#mode-battles')).toBeEnabled(); // #38
  await expect(page.locator('#mode-editor')).toBeEnabled(); // #37
  await expect(page.locator('#exit-app')).toBeHidden(); // a browser tab can't close itself
  await expect(page.locator('#screen-orientation-setting')).toBeHidden(); // native-only setting
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-endless');
  await expect(page.locator('#play-button')).toBeVisible();
  await expect(home).toBeHidden();
  await page.click('[data-screen="endless"] [data-back]');
  await page.click('[data-screen="modes"] [data-back]'); // (and the modes' Back to the first screen)
  await page.click('#open-settings');
  // (Settings: one page, the groups' sections one under another)
  await expect(page.locator('#language-options')).toBeVisible();
  await expect(page.locator('.settings-category[data-category="graphics"] #fps-options')).toBeAttached();
  expect(errors).toEqual([]);
});

test('secondary menus on phones cannot be dragged sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openFresh(page);
  for (const name of ['modes', 'endless', 'plague', 'settings', 'generator']) {
    await page.evaluate(screen => showMenuScreen(screen), name);
    const overflow = await page.evaluate(screen => {
      const root = document.getElementById('main-menu');
      const panel = document.querySelector(`#main-menu .main-menu-content[data-screen="${screen}"]`);
      return {
        root: getComputedStyle(root).overflowX,
        panel: getComputedStyle(panel).overflowX,
        rootTouchAction: getComputedStyle(root).touchAction,
        panelTouchAction: getComputedStyle(panel).touchAction
      };
    }, name);
    expect(overflow.root).toBe('hidden');
    expect(overflow.panel).toBe('hidden');
    expect(overflow.rootTouchAction).toBe('pan-y');
    expect(overflow.panelTouchAction).toBe('pan-y');
  }

});

test('screen orientation can be selected and remembered in the native app settings', async ({ page }) => {
  await page.addInitScript(() => {
    window.__orientationCalls = [];
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        App: {},
      },
      registerPlugin: () => ({
        setOrientation: ({ orientation }) => {
          window.__orientationCalls.push(orientation);
          return Promise.resolve();
        }
      })
    };
  });
  await openFresh(page);
  await page.click('#open-settings');
  await expect(page.locator('#screen-orientation-setting')).toBeVisible();
  await expect(page.locator('[data-screen-orientation="portrait"]')).toHaveClass(/active/);
  await page.waitForFunction(() => {
    const thumb = document.querySelector('#screen-orientation-options .segment-thumb');
    return thumb && thumb.style.left !== '';
  });
  const portraitThumbLeft = await page.locator('#screen-orientation-options .segment-thumb').evaluate(thumb => thumb.style.left);

  await page.click('[data-screen-orientation="landscape"]');
  await expect(page.locator('[data-screen-orientation="landscape"]')).toHaveClass(/active/);
  await page.waitForFunction(previous => {
    const thumb = document.querySelector('#screen-orientation-options .segment-thumb');
    return thumb && thumb.style.left !== previous;
  }, portraitThumbLeft);
  await page.waitForFunction(() => window.__orientationCalls.includes('landscape'));
  expect(await page.evaluate(() => localStorage.getItem('sovereign-will-screenOrientation'))).toBe('landscape');

  await page.reload();
  await page.click('#open-settings');
  await expect(page.locator('[data-screen-orientation="landscape"]')).toHaveClass(/active/);
  await page.waitForFunction(() => window.__orientationCalls.length === 1 && window.__orientationCalls[0] === 'landscape');
});

test('each mode title opens an information screen that returns to its menu', async ({ page }) => {
  await openFresh(page);
  for (const [modeButton, screen, mode] of [
    ['#mode-endless', 'endless', 'endless'],
    ['#mode-plague', 'plague', 'plague'],
    ['#mode-battles', 'battle', 'battle'],
    ['#mode-editor', 'editor', 'editor']
  ]) {
    await page.evaluate(() => showMenuScreen('home'));
    if (modeButton !== '#mode-editor') await page.click('#open-modes');
    await page.click(modeButton);
    const info = page.locator(`[data-screen="${screen}"] [data-mode-info="${mode}"]`);
    await expect(info).toBeVisible();
    await expect(info.locator('.ic-info')).toBeVisible();
    await info.click();
    await expect(page.locator('[data-screen="mode-info"]')).toBeVisible();
    await expect(page.locator('#mode-description-title')).not.toBeEmpty();
    await expect(page.locator('#mode-description-text')).not.toBeEmpty();
    await page.click('#mode-info-back');
    await expect(page.locator('[data-screen="mode-info"]')).toBeHidden();
    await expect(page.locator(`[data-screen="${screen}"]`)).toBeVisible();
    await page.click(`[data-screen="${screen}"] [data-back]`);
  }
});

test('shadows can be disabled in settings and the choice is remembered', async ({ page }) => {
  const errors = await openFresh(page);
  await page.click('#open-settings');
  await expect(page.locator('[data-shadows="on"]')).toHaveClass(/active/);
  await page.click('[data-shadows="off"]');
  await expect(page.locator('[data-shadows="off"]')).toHaveClass(/active/);
  expect(await page.evaluate(() => areShadowsEnabled())).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem('sovereign-will-shadows'))).toBe('off');

  const shadowCalls = await page.evaluate(() => {
    let fills = 0;
    const fill = ctx.fill;
    ctx.fill = function (...args) { fills++; return fill.apply(this, args); };
    try {
      const path = new Path2D(); path.rect(0, 0, 10, 10);
      drawShadowPath(ctx, path, 1);
      castShadow(ctx, 10, 10, 5, 3);
    } finally { ctx.fill = fill; }
    return fills;
  });
  expect(shadowCalls).toBe(0);

  await page.reload();
  await page.click('#open-settings');
  await expect(page.locator('[data-shadows="off"]')).toHaveClass(/active/);
  expect(await page.evaluate(() => areShadowsEnabled())).toBe(false);
  await page.click('[data-shadows="on"]');
  expect(await page.evaluate(() => areShadowsEnabled())).toBe(true);
  expect(errors).toEqual([]);
});

test('autosaving can be disabled in General settings and the choice is remembered', async ({ page }) => {
  const errors = await openFresh(page);
  await page.click('#open-settings');
  await expect(page.locator('[data-autosave="on"]')).toHaveClass(/active/);
  await page.click('[data-autosave="off"]');
  await expect(page.locator('[data-autosave="off"]')).toHaveClass(/active/);
  expect(await page.evaluate(() => localStorage.getItem('sovereign-will-autosave'))).toBe('off');

  await page.reload();
  await page.click('#open-settings');
  await expect(page.locator('[data-autosave="off"]')).toHaveClass(/active/);
  await page.click('[data-autosave="on"]');
  expect(await page.evaluate(() => localStorage.getItem('sovereign-will-autosave'))).toBe('on');
  expect(errors).toEqual([]);
});

test('two difficulties: on Hard enemies are as strong as the player\'s own units (#39, #255)', async ({ page }) => {
  await openFresh(page);
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-endless');
  expect(await page.locator('#difficulty-options .difficulty-option').count()).toBe(2); // (the Plague has its own)
  const r = await page.evaluate(() => ['normal', 'hard'].map(level => {
    document.querySelector(`#difficulty-options .difficulty-option[data-difficulty="${level}"]`).click();
    document.getElementById('seed-input').value = 'difficulty-test';
    applySeedFromUI(); resetGame();
    waveNum = 1; startNextWave();
    const enemy = enemies.find(en => !en.ancientStoneGolem) || enemyRafts[0].units[0]; // (no camp on the map: the wave comes by raft; a ruin's golem is no part of it)
    return { enemies: waveSize, key: enemy.enemyKey, maxHp: enemy.maxHp, damage: enemy.hitDamage, speed: enemy.speed, stats: enemyStats(enemy.enemyKey) };
  }));
  expect(r[0].maxHp).toBe(75);
  expect(r[0].stats.hp).toBe(75);
  // On Normal and Hard, a first-wave enemy uses the same battle preset and damage; only HP changes.
  expect(r[1].key).toBe(r[0].key);
  expect(r[1].maxHp).toBe(100);
  expect(r[1].stats.hp).toBe(100);
  expect(r[1].damage).toBe(r[0].damage);
  expect(r[1].speed).toBe(r[0].speed);
  expect(r[1].enemies).toBe(r[0].enemies);
});

test('the game runs at the same speed whatever the frame rate (#39)', async ({ page }) => {
  await openFresh(page);
  // drive the real loop with fake frame times: 20 s of play at 30 fps and at 144 fps (60 s drew the world 10000 times and took
  // most of the test timeout on a slow runner)
  // the steps counted by the game's own tick counter (the world behind the menu runs every step)
  const ticks = await page.evaluate(() => [30, 144].map(fps => {
    const nowDescriptor = Object.getOwnPropertyDescriptor(performance, 'now');
    const oldRaf = window.requestAnimationFrame, oldRate = loop.frameRate;
    Object.defineProperty(performance, 'now', { configurable: true, value: () => 0 });
    window.requestAnimationFrame = () => 0;
    try {
      const before = pathTick, start = 1000;
      loop.frameRate = 0.001; // (simulation-speed check: don't draw thousands of frames on the synthetic clock)
      loop.lastTime = start; loop.stepTime = 0;
      for (let i = 1; i <= 20 * fps; i++) gameLoop(start + i * 1000 / fps);
      return pathTick - before;
    } finally {
      loop.frameRate = oldRate; window.requestAnimationFrame = oldRaf;
      if (nowDescriptor) Object.defineProperty(performance, 'now', nowDescriptor); else delete performance.now;
    }
  }));
  expect(ticks[0]).toBeGreaterThanOrEqual(1195);
  expect(ticks[0]).toBeLessThanOrEqual(1205);
  expect(ticks[1]).toBeGreaterThanOrEqual(1195);
  expect(ticks[1]).toBeLessThanOrEqual(1205);
});

test('the frame-rate setting is remembered (#39)', async ({ page }) => {
  await openFresh(page);
  await page.click('#open-settings');
  await page.click('.fps-option[data-fps="30"]');
  await page.reload();
  await page.click('#open-settings');
  await expect(page.locator('.fps-option[data-fps].active')).toHaveAttribute('data-fps', '30');
});

test('30 FPS caps animation rate temporarily and remembers the chosen animation setting (#39)', async ({ page }) => {
  await openFresh(page);
  await page.click('#open-settings');
  await page.click('.fps-option[data-animation-fps="60"]');
  await page.click('.fps-option[data-fps="30"]');

  await expect(page.locator('.fps-option[data-animation-fps="30"]')).toHaveClass(/active/);
  await expect(page.locator('.fps-option[data-animation-fps="60"]')).toBeDisabled();
  await page.evaluate(() => document.querySelector('.fps-option[data-animation-fps="60"]').click());
  expect(await page.evaluate(() => localStorage.getItem('sovereign-will-animationFps'))).toBe('60');

  await page.click('.fps-option[data-fps="60"]');
  await expect(page.locator('.fps-option[data-animation-fps="60"]')).toBeEnabled();
  await expect(page.locator('.fps-option[data-animation-fps="60"]')).toHaveClass(/active/);

  await page.click('.fps-option[data-animation-fps="30"]');
  await page.reload();
  await page.click('#open-settings');
  await expect(page.locator('.fps-option[data-animation-fps].active')).toHaveAttribute('data-animation-fps', '30');
});

test('the first screen has Play, the map editor and the settings; Play opens the modes, and a mode\'s Back comes back to them', async ({ page }) => {
  await openFresh(page);
  await page.evaluate(() => showMenuScreen('home'));
  await expect(page.locator('[data-screen="home"] .menu-button:visible')).toHaveCount(3);
  await page.click('#open-modes');
  await expect(page.locator('[data-screen="modes"]')).toBeVisible();
  await page.click('#mode-plague');
  await page.click('[data-screen="plague"] [data-back]');
  await expect(page.locator('[data-screen="modes"]')).toBeVisible();
  await page.click('[data-screen="modes"] [data-back]');
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
});

test('Settings are one page of groups; an On / Off setting is a switch the chosen half of which flips it; the music player is in Sound\'s', async ({ page }) => {
  await openFresh(page);
  await page.evaluate(() => showMenuScreen('settings'));
  await expect(page.locator('.settings-category[data-category="graphics"]')).toBeAttached();
  const background = await page.locator('[data-screen="settings"]').evaluate(el => ({
    panel: getComputedStyle(el).backgroundColor,
    shadow: getComputedStyle(el).boxShadow,
    glass: document.getElementById('menu-glass').classList.contains('on')
  }));
  expect(background).toEqual({ panel: 'rgba(0, 0, 0, 0)', shadow: 'none', glass: true });
  const on = () => page.evaluate(() => areShadowsEnabled());
  expect(await on()).toBe(true);
  await page.click('[data-shadows="on"]'); // (the chosen half: flipped off)
  expect(await on()).toBe(false);
  await page.click('[data-shadows="off"]'); // (again the chosen half: back on)
  expect(await on()).toBe(true);
  await page.click('#open-music-player'); // (Advanced: the music player's own screen)
  await expect(page.locator('#music-player .music-row').first()).toBeVisible();
  await page.click('#music-back'); // (back to Settings)
  await expect(page.locator('[data-screen="settings"]')).toBeVisible();
  await page.click('[data-screen="settings"] [data-back]');
  await expect(page.locator('[data-screen="settings"]')).toBeHidden();
});

test('WebGL is in Graphics settings; the performance monitor remains developer-only', async ({ page }) => {
  await openFresh(page);
  await page.evaluate(() => showMenuScreen('settings'));
  await expect(page.locator('#open-hidden-settings')).toHaveCount(0);
  await expect(page.locator('[data-screen="settings-advanced"]')).toHaveCount(0);
  await expect(page.locator('.settings-category[data-category="graphics"] [data-gl="on"]')).toBeVisible();
  await expect(page.locator('[data-perf-monitor="on"]')).toBeHidden();

  await page.goto('/?dev');
  await page.evaluate(() => showMenuScreen('settings'));
  await expect(page.locator('[data-perf-monitor="on"]')).toBeVisible();
});

test('Esc goes back in the menu a screen at a time to the first one, where it does nothing', async ({ page }) => {
  await openFresh(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.click('#open-settings');
  await expect(page.locator('[data-screen="settings"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
  await page.click('#open-modes');
  await page.click('#mode-plague');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-screen="modes"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
});
