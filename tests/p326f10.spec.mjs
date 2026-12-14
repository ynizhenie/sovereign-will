import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

// The friend's #326 (27.10), 16: in battles the enemies fought better than the player's own with the same units

async function openBattle(page) {
  const errors = await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-battles');
  await page.click('#battle-play'); // (#417: Battles opens its settings first)
  await page.evaluate(() => {
    const at = (gx, gy) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    window.put = (id, gx, gy) => { battle.category = 'units'; battle.preset = id; battleTap(at(gx, gy).x, at(gx, gy).y); };
  });
  return errors;
}

test('a settler with a sword strikes from as far past the bodies as an enemy with one; an enemy no faster for stepping out of reach and back (#326, 27.10, 16)', async ({ page }) => {
  const errors = await openBattle(page);
  const r = await page.evaluate(() => {
    put('humans:sword', 18, 12); put('humans:sword', 22, 12);
    startBattleFight();
    const s = settlers[0], en = enemies[0];
    const sx = s.x, sy = s.y;
    const place = d => { s.x = sx; s.y = sy; en.x = sx + d; en.y = sy; };
    // 30 px apart (past its old 22, within the enemy's 33): the settler, standing, hits the held enemy
    s.speed = 0; en.trapped = true; en.hp = en.maxHp = 1e6;
    let settlerHits = 0;
    for (let f = 0; f < 60; f++) { place(30); const hp = en.hp; update(1 / 60); if (en.hp < hp) settlerHits++; }
    // the enemy, jostled in and out of its reach every other step for two seconds: no more blows than its cooldown allows
    en.trapped = false; en.speed = 0; s.isPossessed = true; s.attackCooldown = 999; s.hp = s.maxHp = 1e6;
    const reach = (s.visualRadius || s.radius) + en.radius + getEnemyDef(en).reach;
    let hits = 0;
    for (let f = 0; f < 120; f++) { const hp = s.hp; place(f % 2 ? reach + 3 : reach - 3); update(1 / 60); if (s.hp < hp) hits++; }
    const most = Math.ceil(2 / GAME_CONFIG.weapons.sword.combat.cooldown) + 1;
    return { settlerHits, hits, most };
  });
  expect(r.settlerHits).toBeGreaterThan(0);
  expect(r.hits).toBeGreaterThan(0);
  expect(r.hits).toBeLessThanOrEqual(r.most);
  expect(errors).toEqual([]);
});

test('enemy spearmen keep their reach instead of crowding and pushing player fighters', async ({ page }) => {
  const errors = await openBattle(page);
  const result = await page.evaluate(() => {
    put('humans:sword', 18, 12);
    put('humans:spear', 22, 12);
    startBattleFight();
    const player = settlers[0], enemy = enemies[0];
    player.isPossessed = true;
    player.speed = 0;
    player.hp = player.maxHp = 1000000;
    enemy.hp = enemy.maxHp = 1000000;
    const bodyDistance = player.visualRadius + enemy.radius;
    let distance = Infinity;
    const hp = player.hp;
    for (let frame = 0; frame < 180; frame++) {
      update(1 / 60);
      distance = Math.min(distance, Math.hypot(enemy.x - player.x, enemy.y - player.y));
    }
    return { bodyDistance, distance, wasHit: player.hp < hp, weapon: getEnemyDef(enemy).weapon };
  });
  expect(result.weapon).toBe('spear');
  expect(result.distance).toBeGreaterThan(result.bodyDistance + 15);
  expect(result.wasHit).toBe(true);
  expect(errors).toEqual([]);
});

test('short-range enemies and enemy pets can strike big player units', async ({ page }) => {
  const errors = await openBattle(page);
  const result = await page.evaluate(() => {
    const matchups = [
      ['humans:fist', 'fist fighter'],
      ['humans:pet', 'dog'],
      ['demons:pet', 'hellhound']
    ];
    return matchups.map(([preset, name]) => {
      battle.lineup = [];
      battle.phase = 'setup';
      put('humans:big_sword', 18, 12);
      put(preset, 22, 12);
      startBattleFight();
      const big = settlers[0], enemy = enemies[0];
      big.speed = 0;
      big.hp = big.maxHp = 1000000;
      enemy.hp = enemy.maxHp = 1000000;
      const initialHp = big.hp;
      for (let frame = 0; frame < 900; frame++) update(1 / 60);
      const hit = big.hp < initialHp;
      battle.phase = 'setup';
      return { name, hit, enemyKey: enemy.enemyKey, enemyType: enemy.type };
    });
  });
  expect(result.map(({ hit }) => hit)).toEqual([true, true, true]);
  expect(result.map(({ enemyKey }) => enemyKey)).toEqual(['raider_fist', 'raider_dog', 'demon_beast']);
  expect(errors).toEqual([]);
});

test('enemy archers can hit a fighter with their dagger at dagger range', async ({ page }) => {
  const errors = await openBattle(page);
  const result = await page.evaluate(() => {
    put('humans:sword', 18, 12);
    put('humans:bow', 22, 12);
    startBattleFight();
    const player = settlers[0], enemy = enemies[0];
    enemy.arrows = 0;
    enemy.daggerTarget = player;
    game.enemyArrowStock = 0;
    game.enemyTents = [];
    enemy.x = player.x + 35;
    enemy.y = player.y;
    player.hp = player.maxHp = 1000000;
    enemy.hp = enemy.maxHp = 1000000;
    const definition = getEnemyDef(enemy);
    const oldReach = player.visualRadius + enemy.radius + GAME_CONFIG.enemies[definition.quiver.melee].reach;
    let daggerStrikeDistance = 0;
    for (let frame = 0; frame < 600; frame++) {
      update(1 / 60);
      if (enemy.swingWeapon === 'dagger') {
        daggerStrikeDistance = Math.max(daggerStrikeDistance, Math.hypot(enemy.x - player.x, enemy.y - player.y));
      }
    }
    return { oldReach, daggerStrikeDistance, playerWasHit: player.hp < player.maxHp, weapon: enemy.weapon };
  });
  expect(result.weapon).toBe('dagger');
  expect(result.playerWasHit).toBe(true);
  expect(result.daggerStrikeDistance).toBeGreaterThan(result.oldReach);
  expect(errors).toEqual([]);
});

test('a fist fighter stays clear of collision separation while fighting a spearman', async ({ page }) => {
  const errors = await openBattle(page);
  const result = await page.evaluate(() => {
    put('humans:sword', 18, 12);
    put('humans:spear', 22, 12);
    startBattleFight();
    const player = settlers[0], enemy = enemies[0];
    player.weapon = 'fist';
    player.attackCooldown = 0;
    player.hp = player.maxHp = 1000000;
    enemy.hp = enemy.maxHp = 1000000;
    const bodyDistance = player.visualRadius + enemy.radius;
    let minDistance = Infinity;
    let playerHit = false, enemyHit = false;
    for (let frame = 0; frame < 600; frame++) {
      const playerHp = player.hp, enemyHp = enemy.hp;
      update(1 / 60);
      minDistance = Math.min(minDistance, Math.hypot(enemy.x - player.x, enemy.y - player.y));
      playerHit ||= enemy.hp < enemyHp;
      enemyHit ||= player.hp < playerHp;
    }
    return { bodyDistance, minDistance, playerHit, enemyHit };
  });
  expect(result.minDistance).toBeGreaterThan(result.bodyDistance + 5);
  expect(result.playerHit).toBe(true);
  expect(result.enemyHit).toBe(true);
  expect(errors).toEqual([]);
});

test('a player spearman holds its ground when a short-range enemy closes in', async ({ page }) => {
  const errors = await openBattle(page);
  const result = await page.evaluate(() => {
    put('humans:spear', 18, 12);
    put('humans:sword', 22, 12);
    startBattleFight();
    const player = settlers[0], enemy = enemies[0];
    player.hp = player.maxHp = 1000000;
    enemy.hp = enemy.maxHp = 1000000;
    const bodyDistance = player.visualRadius + enemy.radius;
    let minDistance = Infinity;
    let playerHit = false, enemyHit = false;
    for (let frame = 0; frame < 600; frame++) {
      const playerHp = player.hp, enemyHp = enemy.hp;
      update(1 / 60);
      minDistance = Math.min(minDistance, Math.hypot(enemy.x - player.x, enemy.y - player.y));
      playerHit ||= enemy.hp < enemyHp;
      enemyHit ||= player.hp < playerHp;
    }
    return { bodyDistance, minDistance, playerHit, enemyHit };
  });
  expect(result.minDistance).toBeGreaterThan(result.bodyDistance + 5);
  expect(result.playerHit).toBe(true);
  expect(result.enemyHit).toBe(true);
  expect(errors).toEqual([]);
});

test('an archer using its dagger does not push a spearman out of reach', async ({ page }) => {
  const errors = await openBattle(page);
  const result = await page.evaluate(() => {
    put('humans:sword', 18, 12);
    put('humans:spear', 22, 12);
    startBattleFight();
    const player = settlers[0], enemy = enemies[0];
    player.weapon = 'bow';
    player.role = 'archer';
    player.quiver = true;
    player.arrows = 99;
    player.hp = player.maxHp = 1000000;
    enemy.hp = enemy.maxHp = 1000000;
    const bodyDistance = player.visualRadius + enemy.radius;
    let minDistance = Infinity;
    let playerHit = false, enemyHit = false, daggerDrawn = false;
    for (let frame = 0; frame < 900; frame++) {
      const playerHp = player.hp, enemyHp = enemy.hp;
      update(1 / 60);
      minDistance = Math.min(minDistance, Math.hypot(enemy.x - player.x, enemy.y - player.y));
      playerHit ||= enemy.hp < enemyHp;
      enemyHit ||= player.hp < playerHp;
      daggerDrawn ||= player.swingWeapon === 'dagger';
    }
    return { bodyDistance, minDistance, playerHit, enemyHit, daggerDrawn };
  });
  expect(result.minDistance).toBeGreaterThan(result.bodyDistance + 5);
  expect(result.playerHit).toBe(true);
  expect(result.enemyHit).toBe(true);
  expect(result.daggerDrawn).toBe(true);
  expect(errors).toEqual([]);
});

test('six swordsmen against six on Normal (the red side weaker): the player\'s win; the undead on the green side don\'t panic (#326, 27.10, 16)', async ({ page }) => {
  const errors = await openBattle(page);
  const r = await page.evaluate(() => {
    const fight = id => {
      battle.lineup = []; battle.phase = 'setup';
      for (let i = 0; i < 6; i++) { put(id, 14 - (i % 2) * 2, 8 + i * 2); put(id, 25 + (i % 2) * 2, 8 + i * 2); }
      game.worldSeed = createWorldSeed('p326f10-battle-balance');
      startBattleFight();
      let panicked = false;
      for (let f = 0; f < 60 * 90 && battle.phase === 'fight'; f++) { update(1 / 60); if (settlers.some(s => s.panic)) panicked = true; }
      const winner = battle.winner;
      battle.phase = 'setup';
      return { winner, panicked };
    };
    setBattleDifficulty('normal');
    return { humans: fight('humans:sword'), undead: fight('undead:sword') };
  });
  expect(r.humans.winner).toBe('green');
  expect(r.undead.panicked).toBe(false);
  expect(errors).toEqual([]);
});
