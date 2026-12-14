import { test, expect } from './helpers.mjs';

// The world behind the main menu (#193): a little Endless run by the game's own code
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.addInitScript(() => { try { localStorage.setItem('sovereign-will-language', 'ru'); } catch (e) { /* none */ } });
});

// page coordinates of a world point, as the menu shows it
// the game opening over: the curtain lifted
const opened = page => page.waitForFunction(() => document.getElementById('main-menu').classList.contains('lifted'));

const toPage = (page, p) => page.evaluate(({ x, y }) => {
  const rect = canvas.getBoundingClientRect(), k = getViewScale() / screenPixelRatio;
  return { x: rect.left + rect.width / 2 + (x - camera.x) * k, y: rect.top + rect.height / 2 + (y - camera.y) * k };
}, p);

test('behind the menu the hunt scene has a random-faction spearman and visible boars; no waves (#193)', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await opened(page);
  await page.evaluate(() => enterMenuWorld('hunt')); // (the boar hunt: one scene of the menu's, #256)
  const r = await page.evaluate(() => {
    const rect = canvas.getBoundingClientRect(), k = getViewScale() / screenPixelRatio;
    const character = settlers.find(s => s.role === 'soldier');
    const pet = settlers.find(s => s.role === 'pet');
    const visibleBoars = boars.every(boar => {
      const x = rect.left + rect.width / 2 + (boar.x - camera.x) * k;
      const y = rect.top + rect.height / 2 + (boar.y - camera.y) * k;
      return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    });
    return {
      mode: gameMode, started: gameStarted, cls: document.body.classList.contains('menu-world'),
      faction: menuWorld.faction, character: [character.type, character.weapon, character.role],
      expectedType: GAME_CONFIG.factions[menuWorld.faction].startUnits,
      petType: pet?.type || null, petNearCharacter: !pet || Math.hypot(pet.x - character.x, pet.y - character.y) < 20 * TILE_SIZE,
      buildings: buildings.length, boars: boars.length, visibleBoars,
      panelHidden: getComputedStyle(document.getElementById('bottom-panel')).display === 'none'
    };
  });
  expect(['humans', 'demons', 'undead']).toContain(r.faction);
  expect(r.character).toEqual([r.expectedType, 'spear', 'soldier']);
  expect(r.petType === null || (r.faction === 'humans' && r.petType === 'dog') ||
    (r.faction === 'demons' && r.petType === 'beast')).toBe(true);
  expect(r.petNearCharacter).toBe(true);
  expect(r).toMatchObject({ mode: 'menu', started: false, cls: true, buildings: 0, boars: 3, visibleBoars: true, panelHidden: true });
  // as the game loop runs it, for a while: no wave, no enemies
  const after = await page.evaluate(() => { for (let f = 0; f < 60 * 120; f++) stepGame(1 / 60); return { waveNum, enemies: enemies.length, mode: gameMode }; });
  expect(after).toEqual({ waveNum: 1, enemies: 0, mode: 'menu' });
  expect(errors).toEqual([]);
});

test('the hunter faction and matching pet are randomized, and menu boars stay inside the map while fleeing', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const result = await page.evaluate(async () => {
    const { makeBoarFlee, tickBoarRespawn, tickBoars } = await import('/js/domains/economy/hunting/hunting.rules.js');
    const originalRandom = Math.random;
    const samples = [];
    try {
      for (const roll of [0.1, 0.4, 0.8]) {
        Math.random = () => roll;
        game.gameMode = 'endless';
        enterMenuWorld('hunt');
        const character = settlers.find(s => s.role === 'soldier');
        const pet = settlers.find(s => s.role === 'pet');
        samples.push({ faction: menuWorld.faction, character: character.type, pet: pet?.type || null });
      }

      Math.random = originalRandom;
      game.gameMode = 'endless';
      enterMenuWorld('hunt');
      const boar = game.boars[0];
      boar.x = BORDER_MARGIN * TILE_SIZE + 1;
      boar.y = BORDER_MARGIN * TILE_SIZE + 1;
      makeBoarFlee(boar, boar.x + 100, boar.y);
      const fledFromThreat = !!boar.fleeTimer && boar.sprinting;
      const targetInsideMap = boar.targetX >= (BORDER_MARGIN + 1) * TILE_SIZE &&
        boar.targetY >= (BORDER_MARGIN + 1) * TILE_SIZE &&
        boar.targetX <= game.WORLD_WIDTH - (BORDER_MARGIN + 1) * TILE_SIZE &&
        boar.targetY <= game.WORLD_HEIGHT - (BORDER_MARGIN + 1) * TILE_SIZE;
      boar.fleeTimer = 1;
      boar.sprinting = true;
      boar.hideTarget = null;
      boar.targetX = (BORDER_MARGIN + 1) * TILE_SIZE;
      boar.targetY = (BORDER_MARGIN + 1) * TILE_SIZE;
      boar.x = (BORDER_MARGIN + 1) * TILE_SIZE + 1;
      boar.y = (BORDER_MARGIN + 1) * TILE_SIZE + 1;
      tickBoars(1 / 60);
      const stayedInsideMap = boar.x >= (BORDER_MARGIN + 1) * TILE_SIZE &&
        boar.y >= (BORDER_MARGIN + 1) * TILE_SIZE &&
        boar.x <= game.WORLD_WIDTH - (BORDER_MARGIN + 1) * TILE_SIZE &&
        boar.y <= game.WORLD_HEIGHT - (BORDER_MARGIN + 1) * TILE_SIZE;
      boars.length = 0;
      game.boarRespawnTimer = 0;
      for (let attempt = 0; attempt < 5 && !boars.length; attempt++) tickBoarRespawn(6);
      const respawned = boars[0];
      const rect = canvas.getBoundingClientRect(), k = getViewScale() / screenPixelRatio;
      const x = respawned && rect.left + rect.width / 2 + (respawned.x - camera.x) * k;
      const y = respawned && rect.top + rect.height / 2 + (respawned.y - camera.y) * k;
      return {
        samples,
        fledFromThreat,
        targetInsideMap,
        stayedInsideMap,
        respawnedOnScreen: !!respawned && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
      };
    } finally {
      Math.random = originalRandom;
    }
  });
  expect(result.samples).toEqual([
    { faction: 'humans', character: 'normal', pet: 'dog' },
    { faction: 'demons', character: 'imp', pet: 'beast' },
    { faction: 'undead', character: 'zombie', pet: null }
  ]);
  expect(result.fledFromThreat).toBe(true);
  expect(result.targetInsideMap).toBe(true);
  expect(result.stayedInsideMap).toBe(true);
  expect(result.respawnedOnScreen).toBe(true);
});

test('editing a menu field does not regenerate the menu world during viewport resizing', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  await page.evaluate(() => {
    showMenuScreen('endless');
    enterMenuWorld('hunt');
    window.menuWorldSettler = settlers[0];
    document.getElementById('seed-input').focus();
  });
  await page.setViewportSize({ width: 900, height: 500 });
  await page.waitForTimeout(120);
  expect(await page.evaluate(() => settlers[0] === window.menuWorldSettler)).toBe(true);

  await page.locator('#seed-input').blur();
  await page.waitForTimeout(650);
  expect(await page.evaluate(() => settlers[0] === window.menuWorldSettler)).toBe(false);
});

test('the Endless world preview updates when the selected map size changes', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  await page.evaluate(() => {
    setMapSource('random');
    showMenuScreen('endless');
  });
  const preview = page.locator('#endless-world-preview');
  await page.locator('#main-menu [data-screen="endless"] [data-map-size="128"]').click();
  await expect(preview).toHaveAttribute('data-cols', '128');
  await expect(preview).toHaveAttribute('data-rows', '128');

  await page.locator('#main-menu [data-screen="endless"] [data-map-size="custom"]').click();
  await page.locator('#map-cols').fill('240');
  await page.locator('#map-cols').dispatchEvent('change');
  await page.locator('#map-rows').fill('224');
  await page.locator('#map-rows').dispatchEvent('change');
  await expect(preview).toHaveAttribute('data-cols', '240');
  await expect(preview).toHaveAttribute('data-rows', '224');
});

test('the Endless world preview shows desert mountains as sandstone', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  await page.click('#open-modes');
  await page.click('#mode-endless');
  const sandstonePixels = await page.evaluate(async () => {
    const { renderWorldPreviews } = await import('/js/modes/menu/menu.preview.js');
    renderWorldPreviews('DESERT-MOUNTAIN-PREVIEW', undefined, {
      desert: 1, mountains: 0.2, savanna: 0, forest: 0, lakes: 0
    });
    const canvas = document.querySelector('#endless-world-preview');
    const data = canvas.getContext('2d').getImageData(0, 0, 192, 192).data;
    let count = 0;
    for (let pixel = 0; pixel < data.length; pixel += 4) {
      const shade = data[pixel] / 179;
      if (Math.abs(data[pixel + 1] - 141 * shade) <= 2 &&
          Math.abs(data[pixel + 2] - 90 * shade) <= 2) count++;
    }
    return { kind: canvas.dataset.previewKind, sandstonePixels: count };
  });
  expect(sandstonePixels.kind).toBe('generated-world');
  expect(sandstonePixels.sandstonePixels).toBeGreaterThan(0);
});

test('a new world releases the previous terrain chunks before the next render', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const chunks = await page.evaluate(async () => {
    const { chunkPictures } = await import('/js/domains/world/world.draw.js');
    const before = chunkPictures('grass').size;
    newWorldEpoch();
    return { before, after: chunkPictures('grass').size };
  });
  expect(chunks.before).toBeGreaterThan(0);
  expect(chunks.after).toBe(0);
});

test('the demon menu group has at most three medics and two archers', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  const group = await page.evaluate(() => {
    enterMenuWorld('demon');
    const demon = settlers.find(settler => settler.type === 'demon');
    setUnitExperience(demon, getUnitExperienceForLevel(3, 'melee'), 'melee');
    const originalRandom = Math.random;
    Math.random = () => 0.999;
    try {
      enemies = [];
      Object.assign(menuWorld.demonFight, { next: 0, gap: 6, awaitingMeal: false });
      tickMenuScene(1 / 60);
      return {
        count: enemies.length,
        medics: enemies.filter(enemy => enemy.enemyKey === 'raider_medic_club').length,
        archers: enemies.filter(enemy => enemy.enemyKey === 'raider_archer').length
      };
    } finally {
      Math.random = originalRandom;
    }
  });
  expect(group).toEqual({ count: 9, medics: 3, archers: 2 });
});

test('a tapped boar is marked and hunted, butchered and carried to the warehouse; tapping the hunter does not change him (#193)', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  await page.evaluate(() => enterMenuWorld('hunt')); // (the boar hunt: one scene of the menu's, #256)
  // the world stands still for the tap, and the boar tapped is one the menu's panel doesn't cover (the
  // world is a little different each time: a boar under the buttons took the tap); none free: one is put
  // where the menu shows the world
  const boar = await page.evaluate(() => {
    isPaused = true;
    const rect = canvas.getBoundingClientRect(), k = getViewScale() / screenPixelRatio;
    const onPage = p => ({ x: rect.left + rect.width / 2 + (p.x - camera.x) * k, y: rect.top + rect.height / 2 + (p.y - camera.y) * k });
    const open = p => { const q = onPage(p); const el = document.elementFromPoint(q.x, q.y); return !!el && el.id === 'main-menu'; };
    let i = boars.findIndex(b => !b.isCarcass && open(b));
    if (i < 0) {
      i = 0;
      for (let dx = -300; dx <= 300 && !open(boars[0]); dx += 30) for (let dy = -200; dy <= 200 && !open(boars[0]); dy += 30) Object.assign(boars[0], { x: camera.x + dx, y: camera.y + dy });
    }
    return { i, x: boars[i].x, y: boars[i].y };
  });
  await page.mouse.click(...Object.values(await toPage(page, boar)));
  const marked = await page.evaluate(() => { isPaused = false; return boars.findIndex(b => b.priority > 0); });
  expect(marked).toBe(boar.i);
  const currentBoar = await page.evaluate(i => {
    isPaused = true;
    const b = boars[i];
    return { x: b.x, y: b.y };
  }, boar.i);
  await page.mouse.click(...Object.values(await toPage(page, currentBoar)));
  expect(await page.evaluate(() => boars.some(b => b.priority > 0))).toBe(false);
  const unmarkedBoar = await page.evaluate(i => ({ x: boars[i].x, y: boars[i].y }), boar.i);
  await page.mouse.click(...Object.values(await toPage(page, unmarkedBoar)));
  expect(await page.evaluate(() => boars.findIndex(b => b.priority > 0))).toBe(boar.i);
  await page.evaluate(() => { isPaused = false; });
  const hunt = await page.evaluate(i => {
    const target = boars[i];
    // Keep the menu boar from hiding in random tall grass when no hunting pet spawned in this scene.
    grassList.length = 0;
    const yieldKey = menuWorld.faction === 'undead' ? 'rot' : 'rawMeat';
    let butchered = false;
    for (let f = 0; f < 60 * 90 && (stock[yieldKey] || 0) === 0; f++) {
      update(1 / 60);
      if (target.isCarcass && target.butcher > 0) butchered = true;
    }
    return { butchered, meat: stock[yieldKey] || 0, gone: !boars.includes(target) };
  }, boar.i);
  expect(hunt.butchered).toBe(true);
  expect(hunt.gone).toBe(true);
  expect(hunt.meat).toBeGreaterThan(0);

  // the world stands still for the tap: otherwise the soldier walks on between reading where he is and the click
  // (#326: the hall's in the middle, under the menu's panel: the soldier put where the menu shows the world)
  const soldier = await page.evaluate(() => {
    isPaused = true;
    const s = settlers[0], rect = canvas.getBoundingClientRect(), k = getViewScale() / screenPixelRatio;
    const open = () => { const el = document.elementFromPoint(rect.left + rect.width / 2 + (s.x - camera.x) * k, rect.top + rect.height / 2 + (s.y - camera.y) * k); return !!el && el.id === 'main-menu'; };
    for (let dx = -300; dx <= 300 && !open(); dx += 30) for (let dy = -200; dy <= 200 && !open(); dy += 30) Object.assign(s, { x: camera.x + dx, y: camera.y + dy });
    return { x: s.x, y: s.y, type: s.type, faction: menuWorld.faction };
  });
  await page.mouse.click(...Object.values(await toPage(page, soldier)));
  const after = await page.evaluate(() => ({ type: settlers[0].type, weapon: settlers[0].weapon, faction: menuWorld.faction, sides: sides.player.faction }));
  expect(after.type).toBe(soldier.type);
  expect(after.weapon).toBe('spear');
  expect(after.faction).toBe(soldier.faction);
  expect(after.sides).toBe('humans'); // the player's own choice for Endless stays
});

test('playing leaves the menu world for a real game, and the menu brings it back (#193)', async ({ page }) => {
  await page.goto('/');
  await opened(page);
  await page.evaluate(() => enterMenuWorld('hunt')); // (the boar hunt: one scene of the menu's, #256)
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-endless');
  await page.click('#play-button');
  const game = await page.evaluate(() => ({ mode: gameMode, started: gameStarted, cls: document.body.classList.contains('menu-world'), settlers: settlers.length, waveTimer: Number.isFinite(waveTimer), torches: stock.torches }));
  expect(game).toEqual({ mode: 'endless', started: true, cls: false, settlers: 2, waveTimer: true, torches: 3 });
  await expect(page.locator('#dock')).toBeVisible();
  await page.click('#resource-strip');
  await expect(page.locator('body')).toHaveClass(/resources-open/);
  await page.evaluate(() => exitToMainMenu());
  await expect(page.locator('body')).not.toHaveClass(/resources-open/);
  await page.waitForTimeout(300);
  // (a scene again, one at random, #256)
  expect(await page.evaluate(() => [gameMode, MENU_SCENES.includes(menuWorld.scene), settlers.length > 0, document.body.classList.contains('menu-world')])).toEqual(['menu', true, true, true]);
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-endless');
  await page.click('#play-button');
  await page.waitForFunction(() => gameMode === 'endless' && gameStarted);
  await expect(page.locator('body')).not.toHaveClass(/resources-open/);
});
