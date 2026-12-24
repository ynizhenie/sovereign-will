import { test, expect } from './helpers.mjs';
import { openGame, sim } from './helpers.mjs';

test('the undead: zombies only to hire, the staff, no farming or food, blight; graves add 1 and make bones and rot (#164)', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'undeadColony');
  expect(r.startUnits).toEqual(['zombie', 'zombie', 'zombie']);
  expect(r.startStaffs).toBe(1); // a necromancer to start with (#253)
  expect(r.hire).toEqual(['btn-hire-zombie', 'btn-hire-big_zombie', 'btn-hire-ghost', 'btn-upgrade']); // (and their pet, #314)
  expect(r.tools).toContain('btn-necro_staff');
  expect(r.tools).not.toContain('btn-hoe');
  expect(r.tools).not.toContain('btn-medbag');
  expect(r.gear).not.toContain('btn-wateringCan');
  expect(r.build).not.toContain('btn-campfire');
  expect(r).toMatchObject({ farmingTab: false, zonesTab: true, blightTab: true, foodTile: false, food: 0, foodAfter: 0 });
  expect(r.maxPop).toBe(await page.evaluate(() => GAME_CONFIG.start.population) + 1);
  expect(r.bonesMade).toBe(2.5); // graveyard 0.25 a second, 10 s; a grave makes none by itself (#253)
  expect(r.rotMade).toBe(0.5);   // graveyard 0.05 a second
  expect(r).toMatchObject({ fromMeat: 3, fromBerries: 2 });
});

test('player and enemy ghosts pass through rocks and trees without being pushed out', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'undeadGhostFlight');
  expect(r).toEqual({
    stayedInRock: true,
    stayedAfterEjection: true,
    playerPath: { passedRock: true, passedTree: true, reachedTarget: true },
    enemyPath: { passedRock: true, passedTree: true, reachedTarget: true }
  });
});

test('undead workers gather boar skeletons into bones and deliver them; other factions leave them alone', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'boarSkeletonBones');
  expect(r.undead.gone).toBe(true);
  expect(r.undead.bonesDelivered).toBeGreaterThanOrEqual(3);
  expect(r.humanLeavesSkeleton).toBe(true);
});

test('undead boar butchering gives rot and skeleton gathering takes butchering time', async ({ page }) => {
  await openGame(page);
  const r = await sim(page, 'undeadBoarButchering');
  expect(r.butcher).toEqual({ carriedRot: 6, carriedRawMeat: 0, bonesDelivered: 0, rotDelivered: 6, skeletonCreated: true });
  expect(r.skeleton).toEqual({ remainsAfterHalf: true, gathered: true, carrying: 'bones' });
});

test('only the undead can mark a boar skeleton for harvesting', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  await page.waitForFunction(() => gameStarted === true && !game.loading);
  const result = await page.evaluate(async () => {
    const { sides } = await import('/js/domains/factions/index.js');
    const { getWorkableResources } = await import('/js/domains/economy/gathering/index.js');
    const { handleCanvasClick } = await import('/js/ui/map-input.js');
    const skeleton = {
      x: townHall.x + 150, y: townHall.y + 50, radius: 11,
      side: 'neutral', kind: 'boar', boarSkeleton: true, priority: 0
    };
    window.sim.helpers.clearResources();
    game.enemies = [];
    game.corpses = [skeleton];
    game.buildMode = 'interact';
    game.selectedSettler = null;
    game.selectedGroup = [];
    mouse.x = skeleton.x;
    mouse.y = skeleton.y;

    sides.player.faction = 'humans';
    handleCanvasClick();
    const humanCannotMark = skeleton.priority === 0;
    sides.player.faction = 'undead';
    handleCanvasClick();
    return {
      humanCannotMark,
      undeadMarked: skeleton.priority === 1,
      markedSkeletonWorkable: getWorkableResources().includes(skeleton)
    };
  });
  expect(result).toEqual({ humanCannotMark: true, undeadMarked: true, markedSkeletonWorkable: true });
});

