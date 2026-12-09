import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

test('inactive enemy camp guards do not stop shelter healing, and demons heal at their den', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    const { makeSettler, placeBuilding } = window.sim.helpers;
    game.gameMode = 'endless';
    game.plagueMode = false;
    game.raidActive = false;
    buildings = [];
    settlers = [];
    enemies = [{ x: townHall.x + 3000, y: townHall.y, hp: 100, maxHp: 100, campGuard: true }];

    const tent = placeBuilding('tent', townHall.x + 60, townHall.y);
    const human = makeSettler(1, tent.x + 10, tent.y, { hp: 50 });
    settlers = [human];
    const humanBefore = human.hp;
    healAtTent(human, createSettlerTick(1));
    const humanHealing = human.hp - humanBefore;

    sides.player.faction = 'undead';
    game.buildings = [];
    const grave = placeBuilding('grave', townHall.x + 60, townHall.y);
    const zombie = makeSettler(2, grave.x + 10, grave.y, { type: 'zombie', hp: 50 });
    game.settlers = [zombie];
    const zombieBefore = zombie.hp;
    healAtTent(zombie, createSettlerTick(1));
    const undeadHealing = zombie.hp - zombieBefore;

    sides.player.faction = 'demons';
    game.buildings = [];
    game.enemies = [];
    const den = placeBuilding('demon_den', townHall.x + 60, townHall.y);
    const demon = makeSettler(3, den.x + 10, den.y, { type: 'imp', hp: 50 });
    game.settlers = [demon];
    const demonBefore = demon.hp;
    healAtTent(demon, createSettlerTick(1));
    const demonHealing = demon.hp - demonBefore;

    return { humanHealing, undeadHealing, demonHealing };
  });
  expect(result).toEqual({ humanHealing: 20, undeadHealing: 20, demonHealing: 20 });
});

test('human and demon enemies heal at their own outposts; undead enemies fight on', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    const healAtOutpost = (key, structure) => {
      const enemy = createConfiguredEnemy({ x: townHall.x + 200, y: townHall.y }, key);
      enemy.hp = enemy.maxHp * 0.4;
      enemy.panic = true;
      game.enemies = [enemy];
      game.enemyTents = [{ x: enemy.x, y: enemy.y, ...structure }];
      const before = enemy.hp;
      const acted = enemyPanic(enemy, 1);
      return { acted, healed: enemy.hp - before };
    };

    game.gameMode = 'endless';
    const human = healAtOutpost('raider', { spawner: 'tent' });
    const demon = healAtOutpost('demon_imp', { portal: true });
    const undead = healAtOutpost('undead_zombie', { spawner: 'grave' });
    return { human, demon, undead };
  });
  expect(result).toEqual({
    human: { acted: true, healed: 10 },
    demon: { acted: true, healed: 10 },
    undead: { acted: false, healed: 0 }
  });
});
