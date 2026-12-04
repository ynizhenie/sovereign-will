import { test, expect } from './helpers.mjs';
import { openGame, sim } from './helpers.mjs';

// The friend's #298, part 2: saving, a night raid, armour in Battles

test('a game saves even with a loop through the fallen (it silently didn\'t); on a raid\'s way it saves, in the camp it says it can\'t (#298, 13)', async ({ page }) => {
  const errors = await openGame(page);
  await sim(page, 'campOpens', { soldiers: 2 });
  const r = await page.evaluate(async () => {
    localStorage.clear();
    // a fallen settler and a fallen enemy remembering each other, one alive remembering the enemy
    const dead = window.sim.helpers.makeSettler(900, 0, 0, {}), foe = createConfiguredEnemy({ x: 0, y: 0 }, 'raider');
    dead.lastHitBy = foe; foe.attackTarget = dead; settlers[0].lastHitBy = foe;
    await saveCurrentGame();
    const looped = !!loadSaves()[`world:${worldSeed.value}`];
    localStorage.clear();
    // on its way to the camp
    Object.assign(stock, { wood: 100, leather: 100, rope: 100, herbs: 100 });
    startRaid(settlers.filter(s => s.role === 'soldier'));
    for (let f = 0; f < 30; f++) update(1 / 60);
    setPaused(true); const shownMarching = !document.getElementById('save-game-button').hidden; setPaused(false);
    await saveCurrentGame();
    const marching = !!loadSaves()[`world:${worldSeed.value}`];
    const raiderSaved = JSON.stringify(await saveDataOf(loadSaves()[`world:${worldSeed.value}`])).includes('"raider":true');
    for (let f = 0; f < 3600 && !document.querySelector('#raid-bar [data-raid-act="attack"]:not([disabled])'); f++) update(1 / 60);
    enterCamp();
    localStorage.clear();
    await saveCurrentGame();
    const inCamp = !!loadSaves()[`world:${worldSeed.value}`];
    const said = document.getElementById('save-game-button').textContent;
    return { looped, shownMarching, marching, raiderSaved, inCamp, said };
  });
  expect(r.looped).toBe(true);
  expect(r.shownMarching).toBe(true);
  expect(r.marching).toBe(true);
  expect(r.raiderSaved).toBe(false);
  expect(r.inCamp).toBe(false);
  expect(r.said).toContain('лагере');
  expect(errors).toEqual([]);
});

test('at night the asleep can be picked for a raid: they wake and go (#298, 12)', async ({ page }) => {
  const errors = await openGame(page);
  await sim(page, 'campOpens', { soldiers: 2 });
  const r = await page.evaluate(() => {
    const sleeper = settlers.find(s => s.role === 'soldier');
    sleeper.asleep = true;
    openRaidPicker();
    const listed = !!document.querySelector(`#raid-picker .raid-unit[data-unit="${sleeper.id}"]`);
    const buildCamp = document.querySelector('#raid-picker [data-raid="build-camp"]');
    buildCamp.checked = false;
    buildCamp.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#raid-picker [data-raid="go"]').click();
    return { listed, going: raid.raiders.includes(sleeper), awake: !sleeper.asleep };
  });
  expect(r).toEqual({ listed: true, going: true, awake: true });
  expect(errors).toEqual([]);
});

test('a raid can begin without building a staging camp', async ({ page }) => {
  const errors = await openGame(page);
  const r = await page.evaluate(() => {
    game.mapSettings = { cols: 128, rows: 128 };
    GAME_CONFIG.continent.shape = 'star';
    window.sim.start('PL4J-D9BT');
    createEnemyCamp();
    settlers.length = 0;
    settlers.push(...Array.from({ length: 3 }, (_, i) =>
      window.sim.helpers.makeSettler(500 + i, townHall.x - 40 + i * 20, townHall.y + 60,
        { weapon: 'iron_sword', role: 'soldier' })));
    openRaidPicker();
    document.querySelector('#raid-picker [data-raid="all"]').click();
    const buildCamp = document.querySelector('#raid-picker [data-raid="build-camp"]');
    buildCamp.checked = false;
    buildCamp.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#raid-picker [data-raid="go"]').click();
    const button = () => document.querySelector('#raid-bar [data-raid-act="attack"]');
    for (let frame = 0; frame < 3600 && (!button() || button().disabled); frame++) update(1 / 60);
    const attackReady = !!button() && !button().disabled;
    if (attackReady) raidAction('attack');
    return {
      attackReady,
      fighting: raid.phase === 'fight',
      staged: raid.raiders.filter(settler =>
        Math.hypot(settler.x - settler.raidSpot.x, settler.y - settler.raidSpot.y) < 12).length,
      partySize: raid.raiders.length,
      builtShelter: !!raid.stagingShelter
    };
  });
  expect(r).toEqual({ attackReady: true, fighting: true, staged: 3, partySize: 3, builtShelter: false });
  expect(errors).toEqual([]);
});

test('Battles: the armour is a choice of one on a track: none, leather, bone or iron', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-battles');
  await page.click('#battle-play');
  await page.click('[data-battle-category="units"]');
  const pick = kind => page.click(`[data-battle-armor="${kind}"]`);
  const chosen = () => page.$$eval('[data-battle-armor].on', bs => bs.map(b => b.dataset.battleArmor));
  await pick('leather');
  expect(await chosen()).toEqual(['leather']);
  const r = await page.evaluate(() => {
    const at = gx => ({ x: gx * TILE_SIZE + 15, y: 8 * TILE_SIZE + 15 });
    battle.preset = 'humans:sword'; battleTap(at(8).x, at(8).y);
    battle.category = 'units'; battle.preset = 'humans:sword'; battleTap(at(30).x, at(30).y);
    return { mine: settlers[0].armor, theirs: enemies[0].armor };
  });
  await pick('bone');
  expect(await chosen()).toEqual(['bone']);
  await pick('iron');
  expect(await page.evaluate(() => battle.armor)).toBe('iron');
  await pick('none');
  expect(await chosen()).toEqual(['none']);
  expect(await page.evaluate(() => battle.armor)).toBe(false);
  expect(r).toEqual({ mine: 'leather', theirs: 'leather' });
  expect(errors).toEqual([]);
});
