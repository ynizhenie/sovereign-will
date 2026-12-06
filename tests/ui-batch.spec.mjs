import { test, expect } from './helpers.mjs';
import { openGame, iconText } from './helpers.mjs';

test('the camera zooms closer on a big map and goes up to the map edge; no zoom buttons (#182)', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    setZoom(1000);
    const cssScale = getViewScale() / screenPixelRatio;
    camera.x = -500; camera.y = WORLD_HEIGHT + 500; clampCamera();
    return { atLeast: camera.zoom >= MAX_ZOOM, cssScale, edge: [camera.x, camera.y], world: WORLD_HEIGHT };
  });
  expect(r.atLeast).toBe(true);
  expect(r.cssScale).toBeGreaterThanOrEqual(2.99);
  expect(r.edge).toEqual([0, r.world]);
  await expect(page.locator('#zoom-controls')).toHaveCount(0);
  await expect(page.locator('#pause-menu #hud-seed')).not.toHaveText('-'); // the seed, in the pause menu now
});

test('the Building tab is in sections, and the other tabs have headings (#181)', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const headings = await page.$$eval('#build-actions .panel-heading', els => els.map(e => e.textContent));
  expect(headings).toEqual(['Оборона', 'Поселение', 'Хозяйство']);
  const sections = await page.$$eval('#build-actions .panel-section', els => els.map(s => s.querySelectorAll('button').length));
  expect(sections.every(n => n > 0)).toBe(true);
  // workshops and homes are grouped before the economy section
  const where = await page.evaluate(() => {
    const sectionOf = id => [...document.querySelectorAll('#build-actions .panel-section')].findIndex(s => s.querySelector(`[data-id="${id}"], [data-mode="${id}"]`) || [...s.querySelectorAll('button')].some(b => b.textContent.includes(GAME_CONFIG.buildings[id].label)));
    return {
      wall: sectionOf('wall_wood'),
      workshop: sectionOf('workshop'),
      smithy: sectionOf('smithy'),
      tent: sectionOf('tent'),
      settlementOrder: [...document.querySelectorAll('#build-actions .panel-section')[1].querySelectorAll('button[id^="btn-"]')]
        .map(button => button.id.slice(4)),
      campfire: sectionOf('campfire'),
      smelter: sectionOf('smelter'),
      warehouse: sectionOf('warehouse'),
      dummy: sectionOf('dummy'),
      torch: sectionOf('torch'),
      portal: sectionOf('portal'),
      sacrificeCircle: sectionOf('sacrifice_circle')
    };
  });
  expect(where).toEqual({ wall: 0, workshop: 1, smithy: 1, tent: 1, settlementOrder: ['tent', 'workshop', 'smithy', 'campfire', 'smelter'], campfire: 1, smelter: 1, warehouse: 2, dummy: 2, torch: 2, portal: -1, sacrificeCircle: -1 });
  expect(await page.locator('#craft-tools .panel-heading').count()).toBeGreaterThan(0);
  expect(await page.locator('#craft-weapons .panel-heading').count()).toBeGreaterThan(0);
});

test('demon buildings appear in the settlement category in order', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const groups = await page.evaluate(async () => {
    const { sides } = await import('/js/domains/factions/index.js');
    const { renderBuildTab } = await import('/js/domains/economy/building/index.js');
    sides.player.faction = 'demons';
    document.getElementById('build-actions').replaceChildren();
    renderBuildTab();
    return [...document.querySelectorAll('#build-actions .panel-section')].map(section => ({
      heading: section.querySelector('.panel-heading')?.textContent,
      buildings: [...section.querySelectorAll('button[id^="btn-"]')].map(button => button.id.slice(4))
    }));
  });
  expect(groups.map(group => group.heading)).toEqual(['Оборона', 'Поселение', 'Хозяйство']);
  const sectionOf = id => groups.findIndex(group => group.buildings.includes(id));
  expect({
    workshop: sectionOf('workshop'),
    smithy: sectionOf('smithy'),
    den: sectionOf('demon_den'),
    settlementOrder: groups[1].buildings,
    campfire: sectionOf('campfire'),
    smelter: sectionOf('smelter'),
    circle: sectionOf('sacrifice_circle'),
    portal: sectionOf('portal'),
    dummy: sectionOf('dummy'),
    torch: sectionOf('torch')
  }).toEqual({ workshop: 1, smithy: 1, den: 1, settlementOrder: ['demon_den', 'workshop', 'smithy', 'campfire', 'smelter'], campfire: 1, smelter: 1, circle: 2, portal: 2, dummy: 2, torch: 2 });
});

test('the selected settler shows what it is doing, when it eats, and what it carries (#180)', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  await page.evaluate(() => {
    isPaused = true; // no tick in between: by the hall, it would hand the wood in at once
    const s = settlers[0];
    s.carrying = { type: 'wood', amount: 3 };
    s.activity = 'deliverCarrying';
    s.hunger = 12.2;
    selectedSettler = s;
    updateUI();
  });
  const info = await iconText(page, '#selected-info');
  expect(info[0]).toContain('13');
  expect(info[0]).toContain('3[[wood]]');
  expect(info[0]).not.toContain('activity.');
  // every behaviour has its text
  const missing = await page.evaluate(() => SETTLER_BEHAVIOURS
    .map(behaviour => behaviour.name === 'followSelectedResource' ? 'followCommand' : behaviour.name)
    .filter(name => t(`activity.${name}`) === `activity.${name}`));
  expect(missing).toEqual([]);
});

test('maps are faction-independent, the editor shows every faction building, and Endless keeps the chosen faction', async ({ page }) => {
  await openGame(page);
  const r = await page.evaluate(async () => {
    localStorage.removeItem('sovereign-will-maps');
    showMenuScreen('editor');
    await startEditor({ cols: 30, rows: 30, generate: false });
    sides.player.faction = 'humans';
    document.querySelector('.top-editor').click();
    const hallFactionButtons = document.querySelectorAll('#editor-hall-faction [data-hall-faction]').length;
    const hallFactionPickerVisible = !!document.getElementById('editor-hall-faction').getClientRects().length;
    document.querySelector('#editor-hall-faction [data-hall-faction="demons"]').click();
    const previewFaction = getTownHallFaction().id;
    const playerFactionAfterPreviewChange = getPlayerFaction().id;
    editor.category = 'buildings';
    renderEditorPanel();
    const tools = [...document.querySelectorAll('#editor-tools [data-tool]')].map(b => b.dataset.tool);
    const buildingSections = [...document.querySelectorAll('#editor-tools .panel-heading')].map(h => h.textContent);
    const settlementTools = [...document.querySelectorAll('#editor-tools > .panel-section')]
      .find(group => group.querySelector('.panel-heading')?.textContent === 'Поселение')
      .querySelectorAll('[data-tool]');
    const settlementOrder = [...settlementTools].map(button => button.dataset.tool);
    const hasHealth = !!document.querySelector('#editor-tools .tile-cost');
    const buildingLayout = {
      display: getComputedStyle(document.getElementById('editor-tools')).display,
      allGroupsFramed: [...document.getElementById('editor-tools').children].every(group =>
        group.classList.contains('sheet-group') && group.classList.contains('panel-section') &&
        !!group.querySelector(':scope > .panel-heading') && group.querySelectorAll(':scope > .tile-grid > .tile').length > 0)
    };
    document.getElementById('editor-name').value = 'Кладбище';
    saveEditorMap();
    leaveEditor();
    const saved = loadSavedMaps()['Кладбище'];
    sides.player.faction = 'humans';
    showMenuScreen('endless');
    setMapSource('custom');
    const played = sides.player.faction;
    setSideFaction('player', 'undead');
    const selected = sides.player.faction;
    const humansDisabled = document.querySelector('#faction-player [data-faction="humans"]').disabled;
    setMapSource('random');
    return {
      buildings: ['town_hall', 'outpost', 'tent', 'grave', 'demon_den'].every(id => tools.includes(id)),
      sections: buildingSections,
      settlementOrder,
      buildingLayout,
      editorFactionChoice: !!document.querySelector('#editor-faction'),
      hallFactionButtons,
      hallFactionPickerVisible,
      hallFactionAffectsOnlyPreview: previewFaction === 'demons' && playerFactionAfterPreviewChange === 'humans',
      hasHealth,
      savedHasFaction: Object.prototype.hasOwnProperty.call(saved, 'faction'),
      savedHasHallFaction: Object.prototype.hasOwnProperty.call(saved, 'hallFaction'),
      played,
      selected,
      humansDisabled
    };
  });
  expect(r).toEqual({
    buildings: true,
    sections: ['Важные объекты', 'Оборона', 'Поселение', 'Хозяйство'],
    settlementOrder: ['tent', 'demon_den', 'grave', 'workshop', 'smithy', 'campfire', 'smelter'],
    buildingLayout: expect.objectContaining({
      display: 'flex',
      allGroupsFramed: true
    }),
    editorFactionChoice: false,
    hallFactionButtons: 3,
    hallFactionPickerVisible: true,
    hallFactionAffectsOnlyPreview: true,
    hasHealth: false,
    savedHasFaction: false,
    savedHasHallFaction: false,
    played: 'humans',
    selected: 'undead',
    humansDisabled: false
  });
});
