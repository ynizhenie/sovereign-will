import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

test('menu startup prepares audio and finishes its intro without resetting the home screen', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/');
  await page.waitForFunction(() => window.__bridged === true);
  await page.waitForFunction(() => !!menuWorld.scene);
  await page.waitForTimeout(1000);

  const state = await page.evaluate(() => ({
    audioCreated: !!audio.ctx,
    intro: document.getElementById('main-menu').classList.contains('intro'),
    screen: document.getElementById('main-menu').dataset.menuScreen,
    homeVisible: !document.querySelector('[data-screen="home"]').hidden,
    homeAnimation: getComputedStyle(document.querySelector('[data-screen="home"]')).animationName,
    titleDisplay: getComputedStyle(document.querySelector('#menu-title span')).display
  }));
  expect(state).toEqual({ audioCreated: true, intro: false, screen: 'home', homeVisible: true, homeAnimation: 'none', titleDisplay: 'block' }); // (inline-block, made block as the title's a flex box)

  await page.mouse.click(5, 5);
  await page.waitForFunction(() => audio.ctx.state === 'running' && audio.layers.menu.step > 0);
  expect(errors).toEqual([]);
});

test('menu defaults to its separate theme; hidden scenes use theirs or fall back to it', async ({ page }) => {
  const errors = await openGame(page);
  const result = await page.evaluate(() => {
    const trackIds = Object.values(MENU_SCENE_MUSIC);
    trackIds.forEach(id => setTrackOn(id, true));
    setTrackOn('menu', true);
    audio.musicOn = true;
    musicPreview.id = '';
    document.body.classList.remove('menu-ui-hidden');
    const visibleDefault = Object.keys(musicMix())[0];
    document.body.classList.add('menu-ui-hidden');
    const sceneTracks = MENU_SCENES.map(scene => {
      enterMenuWorld(scene);
      return Object.keys(musicMix())[0];
    });
    enterMenuWorld('hunt');
    setTrackOn(MENU_SCENE_MUSIC.hunt, false);
    const sceneFallback = Object.keys(musicMix())[0];
    trackIds.forEach(id => setTrackOn(id, false));
    const allScenesOffFallback = Object.keys(musicMix())[0];
    setTrackOn('menu', false);
    const allOff = musicMix();
    trackIds.forEach(id => setTrackOn(id, true));
    setTrackOn('menu', true);
    document.body.classList.remove('menu-ui-hidden');
    const groups = musicCatalog();
    return {
      scenes: MENU_SCENES,
      trackScenes: Object.keys(MENU_SCENE_MUSIC),
      trackIds,
      baseCatalogIds: groups.find(group => group.id === 'menu').tracks.map(track => track.id),
      sceneCatalogIds: groups.find(group => group.id === 'menu-scenes').tracks.map(track => track.id),
      visibleDefault,
      sceneTracks,
      expectedTracks: MENU_SCENES.map(scene => MENU_SCENE_MUSIC[scene]),
      sceneFallback,
      allScenesOffFallback,
      allOff
    };
  });
  expect(result.trackScenes).toEqual(result.scenes);
  expect(result.baseCatalogIds).toEqual(['menu']);
  expect(result.sceneCatalogIds).toEqual(result.trackIds);
  expect(result.visibleDefault).toBe('menu');
  expect(result.sceneTracks).toEqual(result.expectedTracks);
  expect(result.sceneFallback).toBe('menu');
  expect(result.allScenesOffFallback).toBe('menu');
  expect(result.allOff).toEqual({});
  expect(errors).toEqual([]);
});

test('sound starts with the first tap; menu music in the menu, the ambient in Endless, battle music while a wave is on (#174)', async ({ page }) => {
  const errors = await openGame(page);
  await page.mouse.click(5, 5); // the first gesture
  await page.waitForTimeout(400);
  const menu = await page.evaluate(() => {
    return { state: audio.ctx && audio.ctx.state, mix: musicMix(), steps: audio.layers.menu.step };
  });
  expect(menu.state).toBe('running');
  expect(menu.mix).toEqual({ menu: 1 });
  expect(menu.steps).toBeGreaterThan(0); // notes are being played

  await page.click('#play-button');
  // the ambient: one of the colony faction's; a wave: one of the attacking faction's battle tracks until the
  // last enemy and enemy tent are gone, then another ambient (#198)
  const r = await page.evaluate(() => {
    const own = GAME_CONFIG.factions[sides.player.faction].music, theirs = GAME_CONFIG.factions[sides.enemy.faction].music;
    enemies = []; enemyTents = []; enemyTentBlueprints = [];
    const calm = musicMix();
    waveNum = 3; startNextWave();
    const during = musicMix();
    enemies = [];
    const tentsLeft = enemyTents.length + enemyTentBlueprints.length > 0 ? musicMix() : during;
    enemyTents = []; enemyTentBlueprints = [];
    const after = musicMix();
    const one = (mix, list) => Object.keys(mix).length === 1 && list.includes(Object.keys(mix)[0]) && Object.values(mix)[0] === 1;
    return { calm: one(calm, own.ambient), during: one(during, theirs.battle), tentsLeft: JSON.stringify(tentsLeft) === JSON.stringify(during),
      after: one(after, own.ambient), another: Object.keys(after)[0] !== Object.keys(calm)[0], layers: Object.keys(audio.layers).length };
  });
  expect(r).toEqual({ calm: true, during: true, tentsLeft: true, after: true, another: true, layers: 87 }); // (the menu's old theme and seven scene themes, every faction's day and night tracks, and the Battles' own fourteen)
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test('passive enemy-camp defenders and structures do not trigger battle music', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    const own = GAME_CONFIG.factions[sides.player.faction].music;
    const enemy = GAME_CONFIG.factions[sides.enemy.faction].music;
    enemies = [{ campGuard: true, hp: 100 }];
    enemyTents = [{ campStructure: true, hp: 100 }];
    enemyTentBlueprints = [];
    const camp = musicMix();
    game.raidCampId = 1;
    game.raidActive = true;
    enemies = [{ campGuard: true, campId: 1, hp: 100 }];
    const raid = musicMix();
    game.raidActive = false;
    enemies = [createConfiguredEnemy({ x: townHall.x + 300, y: townHall.y }, GAME_CONFIG.factions[sides.enemy.faction].enemies[0])];
    const battle = musicMix();
    return {
      campIsAmbient: Object.keys(camp).length === 1 && own.ambient.includes(Object.keys(camp)[0]),
      raidIsBattle: Object.keys(raid).length === 1 && enemy.battle.includes(Object.keys(raid)[0]),
      waveIsBattle: Object.keys(battle).length === 1 && enemy.battle.includes(Object.keys(battle)[0])
    };
  });
  expect(r).toEqual({ campIsAmbient: true, raidIsBattle: true, waveIsBattle: true });
  expect(errors).toEqual([]);
});

test('wave enemies that spawn during preparation do not trigger battle music before the wave starts', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    const own = GAME_CONFIG.factions[sides.player.faction].music;
    const enemy = GAME_CONFIG.factions[sides.enemy.faction].music;
    const waveEnemy = createConfiguredEnemy({ x: townHall.x + 300, y: townHall.y }, GAME_CONFIG.factions[sides.enemy.faction].enemies[0]);
    waveEnemy.fromWave = true;
    waveEnemy.prepWave = game.waveNum;
    game.wavePreparation = { wave: game.waveNum, stage: 'gather' };
    enemies = [waveEnemy];
    enemyTents = [{ hp: 100, waveActive: true }];
    enemyTentBlueprints = [{ hp: 100, waveActive: true }];
    musicPick.fighting = false;
    const preparation = musicMix();
    delete waveEnemy.prepWave;
    game.wavePreparation = null;
    const wave = musicMix();
    return {
      preparationIsAmbient: Object.keys(preparation).length === 1 && own.ambient.includes(Object.keys(preparation)[0]),
      waveIsBattle: Object.keys(wave).length === 1 && enemy.battle.includes(Object.keys(wave)[0])
    };
  });
  expect(r).toEqual({ preparationIsAmbient: true, waveIsBattle: true });
  expect(errors).toEqual([]);
});

test('sounds play where things happen on screen, not far off it, and not too often; off in the Settings (#174)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    const here = { x: camera.x, y: camera.y }, far = { x: camera.x + 1e5, y: camera.y };
    const played = name => audio.last[name];
    playSound('chop', here); const first = played('chop');
    playSound('chop', here); const throttled = played('chop') === first;
    playSound('mine', far); const offScreen = played('mine') === undefined;
    setSoundOn(false); playSound('hire'); const silent = played('hire') === undefined;
    setSoundOn(true);
    return { first: first !== undefined, throttled, offScreen, silent };
  });
  expect(r).toEqual({ first: true, throttled: true, offScreen: true, silent: true });

  // the Settings remember it
  await page.evaluate(() => { document.getElementById('main-menu').style.display = ''; showMenuScreen('settings'); setSettingsDrawer('sound'); });
  // (how loud: a slider each, 0-100; 0 is off)
  await page.locator('#music-volume').fill('0');
  await page.locator('#sound-volume').fill('0');
  expect(await page.evaluate(() => [loadSetting('music', 'on'), loadSetting('sound', 'on'), JSON.stringify(musicMix())])).toEqual(['off', 'off', '{}']);
  await page.locator('#music-volume').fill('40');
  await page.locator('#sound-volume').fill('100');
  expect(await page.evaluate(() => [audio.musicOn, audio.musicVolume, loadSetting('musicVolume', ''), audio.soundOn])).toEqual([true, 0.4, '0.4', true]);
  await expect(page.locator('#music-volume-value')).toHaveValue('40');
  await page.locator('#music-volume-value').fill('0');
  await expect(page.locator('#music-volume')).toHaveValue('0');
  expect(await page.evaluate(() => audio.musicOn)).toBe(false);
  await page.locator('#sound-volume-value').fill('35');
  await expect(page.locator('#sound-volume')).toHaveValue('35');
  expect(await page.evaluate(() => audio.soundVolume)).toBe(0.35);
  expect(errors).toEqual([]);
});

test('work sounds recover from a stale timer and do not save it across reloads', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    const worker = settlers[0];
    worker.lastWorkSound = performance.now() / 1000 + 60;
    audio.last.mine = -1;
    playWorkSound(worker, 'mine');
    const savedWorker = serializeGame().world.settlers.find(s => s.id === worker.id);
    return { played: audio.last.mine !== -1, timerSaved: 'lastWorkSound' in savedWorker };
  });
  expect(result).toEqual({ played: true, timerSaved: false });
  expect(errors).toEqual([]);
});

test('menu scene sounds are quieter while the menu is visible and full volume when it is hidden', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.waitForFunction(() => window.__bridged === true && !!menuWorld.scene);
  await page.evaluate(() => enterMenuWorld('hunt'));
  await page.mouse.click(5, 5);
  await page.waitForFunction(() => audio.ctx?.state === 'running');
  const volume = name => page.evaluate(name => {
    const ctx = audio.ctx, original = ctx.createGain, created = [];
    ctx.createGain = function () { const gain = original.call(ctx); created.push(gain); return gain; };
    try {
      playSound(name, { x: camera.x, y: camera.y });
      return created[0]?.gain.value;
    } finally { ctx.createGain = original; }
  }, name);
  const visible = await volume('chop');
  await page.click('#menu-hide');
  await page.waitForFunction(() => document.body.classList.contains('menu-ui-hidden'));
  const hidden = await volume('mine');
  await page.click('#menu-show');
  expect(visible).toBeCloseTo(await page.evaluate(() => SOUND.menuVisibleShare));
  expect(hidden).toBeCloseTo(1);
  expect(errors).toEqual([]);
});

test('volume number fields and percent signs stay inside the controls on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openGame(page);
  await page.evaluate(() => showMenuScreen('settings'));
  const fits = await page.evaluate(() => [...document.querySelectorAll('.volume-row')].map(row => {
    const rowBox = row.getBoundingClientRect();
    const volume = row.querySelector('.volume');
    const volumeBox = volume.getBoundingClientRect();
    const numberBox = volume.querySelector('.volume-value').getBoundingClientRect();
    const unitBox = volume.querySelector('.volume-unit').getBoundingClientRect();
    return numberBox.right <= volumeBox.right + 1 && unitBox.right <= volumeBox.right + 1 &&
      volumeBox.right <= rowBox.right + 1 && rowBox.right <= innerWidth + 1;
  }));
  expect(fits).toEqual([true, true]);
});

test('every faction has five ambients and five battle tracks of its own, and as many for the night, and each plays, phrase after phrase (#198, #252)', async ({ page }) => {
  const errors = await openGame(page);
  await page.mouse.click(5, 5); // the first gesture: the audio starts
  await page.waitForTimeout(200);
  const r = await page.evaluate(() => {
    const out = {};
    for (const faction of Object.values(GAME_CONFIG.factions).filter(f => f.ready)) {
      const m = faction.music, tracks = [...m.ambient, ...m.battle, ...m.nightAmbient, ...m.nightBattle];
      out[faction.id] = { ambient: m.ambient.length, battle: m.battle.length, nightAmbient: m.nightAmbient.length, nightBattle: m.nightBattle.length,
        own: tracks.every(id => id.startsWith(faction.id + '_') && GAME_CONFIG.music[id]) && new Set(tracks).size === 20 };
      // two bars of each, scheduled into a silent node
      const sink = audio.ctx.createGain(); sink.gain.value = 0; sink.connect(audio.ctx.destination);
      for (const id of tracks) for (let step = 0; step < 32 * 8; step++) playTrack(GAME_CONFIG.music[id], sink, audio.ctx.currentTime + 0.1, step, 0.5);
    }
    // the undead attack: their battle music
    sides.enemy.faction = 'undead';
    musicPick.fighting = false;
    gameStarted = true; gameMode = 'endless'; enemies = [createConfiguredEnemy({ x: 100, y: 100 }, 'undead_zombie')];
    out.undeadWave = Object.keys(musicMix())[0].startsWith('undead_');
    enemies = []; sides.enemy.faction = 'humans'; gameStarted = false;
    return out;
  });
  expect(r).toEqual({
    humans: { ambient: 5, battle: 5, nightAmbient: 5, nightBattle: 5, own: true }, demons: { ambient: 5, battle: 5, nightAmbient: 5, nightBattle: 5, own: true },
    undead: { ambient: 5, battle: 5, nightAmbient: 5, nightBattle: 5, own: true },
    undeadWave: true
  });
  expect(errors).toEqual([]);
});

test('the colony\'s work and life have their sounds: eating, building falling, catching fire, raising the dead... (#198)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    camera.x = townHall.x; camera.y = townHall.y;
    const played = name => audio.last[name] !== undefined;
    // every new sound plays without an error
    const fresh = ['eat', 'sizzle', 'dig', 'splash', 'drip', 'catch', 'heal', 'raise', 'collapse', 'smelt', 'tentUp', 'ignite'];
    const known = fresh.every(name => typeof SOUNDS[name] === 'function');
    // and the game makes them as things happen
    const s = settlers[0];
    stock.food = 10; eatMeal(s);
    const wall = window.sim.helpers.placeBuilding('wall_wood', townHall.x + 60, townHall.y + 60); removeBuilding(wall);
    setBurning(s);
    const corpse = { x: townHall.x + 40, y: townHall.y - 40, radius: 11, side: 'enemy', kind: 'raider', age: 0, big: false, wormsTaken: false };
    corpses = [corpse]; raiseTemporaryZombie(corpse);
    return { known, eat: played('eat'), collapse: played('collapse'), ignite: played('ignite'), raise: played('raise') };
  });
  expect(r).toEqual({ known: true, eat: true, collapse: true, ignite: true, raise: true });
  expect(errors).toEqual([]);
});
