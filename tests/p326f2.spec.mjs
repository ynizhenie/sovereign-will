import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

// The friend's #326 (27.10), battles: the other side's traps, the nearest target, platforms, the armour button; taking a crossbow apart

async function openBattle(page) {
  const errors = await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-battles');
  await page.click('#battle-play'); // (#417: Battles opens its settings first)
  await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    window.put = (kind, id, gx, gy) => {
      if (kind === 'b') { battle.category = 'buildings'; battle.building = id; } else { battle.category = 'units'; battle.preset = id; }
      battleTap(at(gx, gy).x, at(gx, gy).y);
    };
    window.fight = (seconds, each) => {
      startBattleFight();
      for (let f = 0; f < 60 * seconds && battle.phase === 'fight'; f++) { update(1 / 60); if (each && each(f)) break; }
    };
  });
  return errors;
}

test('the red side\'s iron traps catch the player\'s own, who walk onto them as the enemies do onto the player\'s (#326, 14)', async ({ page }) => {
  const errors = await openBattle(page);
  const r = await page.evaluate(() => {
    // red traps right in the way, the red one standing behind them
    for (let gx = 22; gx <= 25; gx++) for (let gy = 11; gy <= 13; gy++) put('b', 'iron_trap', gx, gy);
    put('u', 'humans:sword', 8, 12); put('u', 'humans:sword', 27, 12);
    let caught = false, redCaught = false;
    fight(25, () => { for (const e of enemies) { e.speed = 0; e.damage = 0; } if (settlers.some(s => s.trapped)) caught = true; if (enemies.some(e => e.trapped)) redCaught = true; return caught; });
    return { caught, redCaught };
  });
  expect(r).toEqual({ caught: true, redCaught: false });
  expect(errors).toEqual([]);
});

test('in a battle a unit goes for the nearest enemy (#326, 29)', async ({ page }) => {
  const errors = await openBattle(page);
  const r = await page.evaluate(() => {
    put('u', 'humans:sword', 10, 12);
    put('u', 'humans:sword', 23, 12); put('u', 'humans:sword', 30, 3); put('u', 'humans:sword', 30, 21);
    let start = null, d = null;
    fight(2, f => {
      const s = settlers[0], near = enemies.find(e => Math.abs(e.y - 12 * TILE_SIZE - 15) < 30);
      for (const e of enemies) { e.speed = 0; e.damage = 0; }
      if (!s || !near) return true;
      if (f === 0) start = Math.hypot(s.x - near.x, s.y - near.y);
      d = Math.hypot(s.x - near.x, s.y - near.y);
      return false;
    });
    return { closer: d < start - 30 };
  });
  expect(r.closer).toBe(true);
  expect(errors).toEqual([]);
});

test('enemy archers stop moving when they shoot, like the player archers', async ({ page }) => {
  const errors = await openBattle(page);
  const r = await page.evaluate(() => {
    const shotStep = preset => {
      battle.phase = 'setup';
      battle.lineup = [];
      resetBattleUnits();
      put('u', 'humans:sword', 10, 12);
      put('u', preset, 30, 12);
      const settler = settlers[0], enemy = enemies[0];
      settler.hp = 10000;
      startBattleFight();
      for (let frame = 0; frame < 60 * 30 && battle.phase === 'fight'; frame++) {
        settler.speed = 0;
        const before = { x: enemy.x, y: enemy.y };
        update(1 / 60);
        if (enemy.shotAt === game.pathTick) return Math.hypot(enemy.x - before.x, enemy.y - before.y);
      }
      return null;
    };
    return { bow: shotStep('humans:bow'), crossbow: shotStep('humans:crossbow') };
  });
  expect(r.bow).toBe(0);
  expect(r.crossbow).toBe(0);
  expect(errors).toEqual([]);
});

test('up its platform an archer shoots with its own bow, a third farther; never up the red side\'s; down when nothing\'s in reach (#326, 30-31)', async ({ page }) => {
  const errors = await openBattle(page);
  const r = await page.evaluate(() => {
    // its own platform, an enemy in reach
    put('b', 'watchtower', 14, 12); put('u', 'humans:bow', 11, 12); put('u', 'humans:sword', 22, 12);
    let shot = null;
    fight(15, () => { shot = projectiles.find(p => p.fromTower && !p.fromEnemy) || null; return !!shot; });
    const bow = getDefinition('weapons', 'bow').combat;
    const fromBow = !!shot && Math.abs(shot.damage - bow.damage) < 0.01 && Math.abs(shot.life - bow.projectileLife * 1.35) < 3; // (a tick or two flown)
    // only the red side's platform near it: not climbed
    battle.phase = 'setup'; battle.lineup = [];
    put('b', 'watchtower', 22, 12); put('u', 'humans:bow', 16, 12); put('u', 'humans:sword', 32, 3);
    let upRed = false;
    fight(6, () => { if (settlers.some(s => s.towerAssignment && s.towerAssignment.side === 'red')) upRed = true; return upRed; });
    // its own platform, the enemy far out of reach (up the red side's, far off): down after a while
    battle.phase = 'setup'; battle.lineup = [];
    put('b', 'watchtower', 3, 12); put('u', 'humans:bow', 4, 13); put('b', 'watchtower', 28, 12); put('u', 'humans:bow', 27, 13);
    let wasUp = false, cameDown = false;
    fight(20, () => { const s = settlers[0]; if (!s) return true; for (const e of enemies) e.speed = 0; if (s.towerAssignment) wasUp = true; else if (wasUp) cameDown = true; return cameDown; });
    return { fromBow, upRed, wasUp, cameDown };
  });
  expect(r).toEqual({ fromBow: true, upRed: false, wasUp: true, cameDown: true });
  expect(errors).toEqual([]);
});

test('a player archer approaches its platform from a straight side, not a diagonal corner', async ({ page }) => {
  await openBattle(page);
  const entry = await page.evaluate(() => {
    battle.lineup = [];
    put('b', 'watchtower', 14, 12);
    put('u', 'humans:bow', 10, 9);
    put('u', 'humans:sword', 22, 12);
    let offset = null;
    fight(1, () => {
      const archer = settlers.find(s => s.role === 'archer');
      if (!archer?.towerEntry) return false;
      const tower = getGridPos(archer.towerEntry.tower.x, archer.towerEntry.tower.y);
      const approach = getGridPos(archer.towerEntry.x, archer.towerEntry.y);
      offset = [approach.gx - tower.gx, approach.gy - tower.gy];
      return true;
    });
    return offset;
  });
  expect(entry).not.toBeNull();
  expect(Math.abs(entry[0]) + Math.abs(entry[1])).toBe(1);
});

test('a player archer reaches the entry tile before climbing when already close to the platform', async ({ page }) => {
  await openBattle(page);
  const approach = await page.evaluate(() => {
    battle.lineup = [];
    put('b', 'watchtower', 14, 12);
    put('u', 'humans:bow', 13, 12);
    put('u', 'humans:sword', 22, 12);
    const archer = settlers.find(s => s.role === 'archer');
    archer.y += 10;
    let result = null;
    fight(1, () => {
      if (!archer.towerAssignment || !archer.towerEntry) return false;
      result = {
        towerDistance: Math.hypot(archer.x - archer.towerAssignment.x, archer.y - archer.towerAssignment.y),
        entryDistance: Math.hypot(archer.x - archer.towerEntry.x, archer.y - archer.towerEntry.y)
      };
      return true;
    });
    return result;
  });
  expect(approach).not.toBeNull();
  expect(approach.towerDistance).toBeGreaterThan(20);
  expect(approach.entryDistance).toBeLessThan(10);
});

test('with no armour the armour track has None chosen (#326, 25)', async ({ page }) => {
  await openBattle(page);
  await page.evaluate(() => { battle.armor = false; renderBattlePanel(); });
  await expect(page.locator('[data-battle-armor="none"]')).toHaveClass(/\bon\b/);
  await expect(page.locator('[data-battle-armor="none"]')).toContainText(/None|Нет/);
});

test('a crossbow taken apart gives back what it cost to make (#326, 34)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    const cost = getDefinition('weapons', 'crossbow').cost;
    game.armory['weapons:crossbow'] = 1;
    const before = { ...stock };
    const done = takeApartStored('weapons', 'crossbow');
    const back = Object.fromEntries(Object.keys(cost).map(k => [k, stock[k] - (before[k] || 0)]));
    return { done, back, cost, armory: game.armory['weapons:crossbow'] || 0 };
  });
  expect(r.done).toBe(true);
  expect(r.back).toEqual(r.cost);
  expect(r.armory).toBe(0);
  expect(errors).toEqual([]);
});
