import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

// The friend's #326, Battles part two: each side's buildings, portals and platforms; the battle's look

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
    window.ring = (gx, gy, door) => { for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (dx || dy) window.put('b', door && dx === -1 && dy === 0 ? 'door' : 'wall_stone', gx + dx, gy + dy); };
    window.fight = (seconds, each) => {
      startBattleFight();
      for (let f = 0; f < 60 * seconds && battle.phase === 'fight'; f++) { update(1 / 60); if (each && each(f)) break; }
    };
  });
  return errors;
}

test('the red side never breaks its own walls; the green breaks into them; the red goes out through its own door (#326)', async ({ page }) => {
  const errors = await openBattle(page);
  const r = await page.evaluate(() => {
    battle.lineup = [];
    ring(30, 12, false); put('u', 'humans:sword', 30, 12); put('u', 'humans:sword', 10, 12);
    enemies[0].damage = 0; // the test covers wall ownership and breaching, not a random duel
    fight(40);
    const walledIn = { walls: buildings.filter(b => b.type === 'wall_stone').length, winner: battle.winner, red: buildings.filter(b => b.type === 'wall_stone').every(b => b.side === 'red') };
    battle.phase = 'setup'; battle.lineup = [];
    ring(30, 12, true); put('u', 'humans:sword', 30, 12); put('u', 'humans:sword', 6, 12);
    let out = false;
    fight(20, () => (out = enemies[0] && enemies[0].x < 28 * TILE_SIZE));
    const door = buildings.find(b => b.type === 'door');
    return { walledIn, out, door: door && door.hp === door.maxHp, walls: buildings.filter(b => b.type === 'wall_stone').length };
  });
  expect(r.walledIn.red).toBe(true);
  expect(r.walledIn.walls).toBe(7); // (one broken, by the green)
  expect(r.walledIn.winner).toBe('green');
  expect(r).toMatchObject({ out: true, door: true, walls: 7 });
  expect(errors).toEqual([]);
});

test('green fighters breach separate red enclosures even after the first breach invalidates their paths', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    battle.lineup = [];
    for (const gy of [10, 26]) {
      ring(28, gy, false);
      put('u', 'humans:sword', 28, gy);
      put('u', 'humans:sword', 8, gy);
    }
    for (const enemy of enemies) {
      enemy.hp = enemy.maxHp = 100000;
      enemy.damage = 0;
    }
    fight(60);
    return [10, 26].map(gy => ({
      remainingWalls: buildings.filter(b => b.side === 'red' && b.type === 'wall_stone' &&
        Math.abs(Math.floor(b.x / TILE_SIZE) - 28) <= 1 && Math.abs(Math.floor(b.y / TILE_SIZE) - gy) <= 1).length
    }));
  });
  expect(result).toHaveLength(2);
  for (const enclosure of result) {
    expect(enclosure.remainingWalls).toBeLessThan(8);
  }
});

test('spikes: the other side\'s walked straight over, a side\'s own walked round (#326)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    const run = setup => {
      battle.phase = 'setup'; battle.lineup = []; setup();
      let onSpikes = 0;
      fight(20, () => { if (enemies[0] && enemies[0].spikeTile) onSpikes++; });
      return onSpikes;
    };
    const green = run(() => { for (let gy = 4; gy <= 20; gy++) put('b', 'spikes', 15, gy); put('u', 'humans:sword', 25, 12); put('u', 'humans:sword', 6, 12); });
    const red = run(() => { for (let gy = 9; gy <= 15; gy++) put('b', 'spikes', 22, gy); put('u', 'humans:sword', 25, 12); put('u', 'humans:sword', 6, 12); });
    return { green, red };
  });
  expect(r.green).toBeGreaterThan(0);
  expect(r.red).toBe(0);
});

test('all portals connect within their own side, not across the battle line', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    buildings.splice(0, buildings.length);
    const half = game.WORLD_WIDTH / 2;
    const y = Math.floor(game.ROWS / 2) * TILE_SIZE + 15;
    const at = (side, fraction) => {
      const x = side === 'green' ? half * fraction : half + half * fraction;
      return { x: Math.floor(x / TILE_SIZE) * TILE_SIZE + 15, y };
    };
    for (const side of ['green', 'red']) {
      for (const fraction of [0.08, 0.22, 0.52, 0.75]) {
        buildings.push({ type: 'portal', side, ...at(side, fraction) });
      }
    }
    const travel = (side, targetSide = side) => {
      const own = buildings.filter(portal => portal.side === side);
      const source = side === 'red' && targetSide === 'green' ? own.at(-1) : own[0];
      const entity = { x: source.x, y: source.y };
      const target = at(targetSide, 0.92);
      const result = takePortal(entity, target.x, target.y, side);
      return { steppedThrough: result === true, onSameSide: (entity.x < half) === (side === 'green') };
    };
    return {
      green: travel('green'),
      red: travel('red'),
      greenToRedTarget: travel('green', 'red'),
      redToGreenTarget: travel('red', 'green')
    };
  });
  expect(result).toEqual({
    green: { steppedThrough: true, onSameSide: true },
    red: { steppedThrough: true, onSameSide: true },
    greenToRedTarget: { steppedThrough: true, onSameSide: true },
    redToGreenTarget: { steppedThrough: true, onSameSide: true }
  });
});

test('a red archer goes up its side\'s platform and shoots from it; the red go through their own portals (#326)', async ({ page }) => {
  await openBattle(page);
  const r = await page.evaluate(() => {
    battle.lineup = [];
    put('b', 'watchtower', 28, 12); put('u', 'humans:bow', 30, 12); put('u', 'humans:sword', 8, 12);
    let up = false, shot = false;
    fight(15, () => {
      const en = enemies[0];
      up = up || (!!en && !!en.platform && Math.hypot(en.x - en.platform.x, en.y - en.platform.y) < 1);
      shot = shot || projectiles.some(p => p.fromEnemy && p.fromTower);
      return up && shot;
    });
    battle.phase = 'setup'; battle.lineup = [];
    put('b', 'portal', 33, 21); put('b', 'portal', 21, 12); put('u', 'humans:sword', 34, 21); put('u', 'humans:sword', 8, 12);
    let through = false;
    fight(5, () => (through = !!enemies[0] && Math.hypot(enemies[0].x - (21 * TILE_SIZE + 15), enemies[0].y - (12 * TILE_SIZE + 15)) < 50));
    return { up, shot, through };
  });
  expect(r).toEqual({ up: true, shot: true, through: true });
});

test('a red archer finds a reachable platform entrance when the nearest side is sealed', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    battle.lineup = [];
    put('b', 'watchtower', 28, 12);
    for (const [gx, gy] of [[27, 11], [28, 10], [29, 11]]) put('b', 'wall_stone', gx, gy);
    put('u', 'humans:bow', 28, 6);
    put('u', 'humans:sword', 18, 12);
    settlers[0].hp = settlers[0].maxHp = 1_000_000;
    let onPlatform = false, shot = false;
    fight(15, () => {
      const enemy = enemies[0];
      onPlatform ||= !!enemy?.platform && Math.hypot(enemy.x - enemy.platform.x, enemy.y - enemy.platform.y) < 1;
      shot ||= projectiles.some(projectile => projectile.fromEnemy && projectile.fromTower);
      return onPlatform && shot;
    });
    return { onPlatform, shot };
  });
  expect(result).toEqual({ onPlatform: true, shot: true });
});

test('archers on opposing platforms can hit each other', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    battle.lineup = [];
    put('b', 'watchtower', 14, 12);
    put('b', 'watchtower', 21, 12);
    put('u', 'humans:bow', 12, 12);
    put('u', 'humans:bow', 23, 12);
    for (const unit of [...settlers, ...enemies]) unit.hp = unit.maxHp = 100000;
    let playerWasOnPlatform = false, playerShot = false, enemyShot = false;
    fight(10, () => {
      playerWasOnPlatform = playerWasOnPlatform || !!settlers[0]?.towerAssignment;
      playerShot = playerShot || projectiles.some(projectile => projectile.fromTower && !projectile.fromEnemy);
      enemyShot = enemyShot || projectiles.some(projectile => projectile.fromTower && projectile.fromEnemy);
      return false;
    });
    const player = settlers[0], enemy = enemies[0];
    return {
      playerOnPlatform: !!player?.towerAssignment,
      playerWasOnPlatform,
      playerShot,
      enemyShot,
      enemyOnPlatform: !!enemy?.platform,
      playerHitEnemy: enemy?.hp < enemy?.maxHp,
      enemyHitPlayer: player?.hp < player?.maxHp,
    };
  });
  expect(result).toEqual({
    playerOnPlatform: true,
    playerWasOnPlatform: true,
    playerShot: true,
    enemyShot: true,
    enemyOnPlatform: true,
    playerHitEnemy: true,
    enemyHitPlayer: true
  });
});

test('crossbowmen on opposing platforms can hit each other', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    battle.lineup = [];
    put('b', 'watchtower', 14, 12);
    put('b', 'watchtower', 21, 12);
    put('u', 'humans:crossbow', 12, 12);
    put('u', 'humans:crossbow', 23, 12);
    for (const unit of [...settlers, ...enemies]) unit.hp = unit.maxHp = 100000;
    let playerShot = false, enemyShot = false;
    fight(10, () => {
      playerShot = playerShot || projectiles.some(projectile => projectile.fromTower && !projectile.fromEnemy);
      enemyShot = enemyShot || projectiles.some(projectile => projectile.fromTower && projectile.fromEnemy);
      return false;
    });
    const player = settlers[0], enemy = enemies[0];
    return {
      playerOnPlatform: !!player?.towerAssignment,
      enemyOnPlatform: !!enemy?.platform,
      playerShot,
      enemyShot,
      playerHitEnemy: enemy?.hp < enemy?.maxHp,
      enemyHitPlayer: player?.hp < player?.maxHp
    };
  });
  expect(result).toEqual({
    playerOnPlatform: true,
    enemyOnPlatform: true,
    playerShot: true,
    enemyShot: true,
    playerHitEnemy: true,
    enemyHitPlayer: true
  });
});

test('riflemen on opposing platforms fire bullets and keep their rifles in hand when aiming upward', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    battle.lineup = [];
    battle.rifleUnlocked = true;
    put('b', 'watchtower', 14, 12);
    put('b', 'watchtower', 21, 12);
    put('u', 'humans:rifle', 12, 12);
    put('u', 'humans:rifle', 23, 12);
    for (const unit of [...settlers, ...enemies]) unit.hp = unit.maxHp = 100000;
    let playerShot = false, enemyShot = false;
    fight(10, () => {
      playerShot = playerShot || projectiles.some(projectile => projectile.fromTower && !projectile.fromEnemy && projectile.bullet);
      enemyShot = enemyShot || projectiles.some(projectile => projectile.fromTower && projectile.fromEnemy && projectile.bullet);
      return false;
    });
    return {
      playerOnPlatform: !!settlers[0]?.towerAssignment,
      enemyOnPlatform: !!enemies[0]?.platform,
      playerShot,
      enemyShot,
      bothRiflesInHandWhenAimingUp: [settlers[0], enemies[0]].every(unit =>
        !heldBehind({ ...unit, facing: -Math.PI / 2 })),
      rifleSupportHandsClearTheBodyWhenAimingUp: [settlers[0], enemies[0]].every(unit => {
        const radius = unit.visualRadius || unit.radius;
        return bowDraw({ ...unit, facing: -Math.PI / 2 }).other.x > radius * 0.3;
      })
    };
  });
  expect(result).toEqual({
    playerOnPlatform: true,
    enemyOnPlatform: true,
    playerShot: true,
    enemyShot: true,
    bothRiflesInHandWhenAimingUp: true,
    rifleSupportHandsClearTheBodyWhenAimingUp: true
  });
});

test('a battle\'s settings: night and rain are only to look at; blight is unavailable; torches given lit in the dark (#326)', async ({ page }) => {
  const errors = await openBattle(page);
  await page.click('[data-dock="battle-settings"]');
  await page.click('[data-battle-look="time"][data-value="night"]');
  await page.click('[data-battle-look="weather"][data-value="rain"]');
  await expect(page.locator('[data-battle-look="blight"]')).toHaveCount(0);
  const r = await page.evaluate(() => {
    closeSheet();
    battle.lineup = []; battle.torch = true;
    put('u', 'humans:sword', 12, 12); put('u', 'humans:sword', 28, 12); put('u', 'humans:pet', 12, 14); put('b', 'torch', 20, 6);
    const t0 = dayTime;
    for (let f = 0; f < 60; f++) update(1 / 60);
    const dog = settlers.find(s => s.role === 'pet');
    return {
      dark: getDarkness() > 0.5, rain: getWeather().kind, still: dayTime === t0, night: isNight(),
      blighted: isBlighted(20 * TILE_SIZE + 15, 12 * TILE_SIZE + 15), torches: [settlers[0].torchInHand, !!enemies[0].torch, !!dog.torchInHand],
      post: buildings.find(b => b.type === 'torch').lit, asleep: settlers.some(s => s.asleep)
    };
  });
  expect(r).toEqual({ dark: true, rain: 'rain', still: true, night: false, blighted: false, torches: [true, true, false], post: true, asleep: false });
  // Endless after it: its own day and weather, nothing of the battle's
  expect(await page.evaluate(() => { leaveBattleMode(); showMenuScreen('home'); return 1; })).toBe(1);
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-endless');
  await page.click('#play-button');
  expect(await page.evaluate(() => [getWeather().kind, getDayPhase()])).toEqual(['clear', 'morning']);
  expect(errors).toEqual([]);
});

test('enemy hand torches line up with the holding hand and move aside during a swing', async ({ page }) => {
  await openBattle(page);
  const result = await page.evaluate(() => {
    const enemy = { enemyKey: 'raider', weapon: 'sword', facing: Math.PI, radius: 11, visualRadius: 11, torch: true };
    const originalMoveTo = ctx.moveTo, points = [];
    ctx.moveTo = function (x, y) { points.push([x, y]); return originalMoveTo.call(this, x, y); };
    try {
      drawHandTorch(enemy.facing, enemy.radius, enemy);
      drawSideTorch(enemy.facing, enemy.radius);
    }
    finally { ctx.moveTo = originalMoveTo; }
    enemy.swingT = 0.3;
    return {
      handMatchesFacing: points[0][1] > 0,
      fightingTorchStaysLow: points[1][1] > 0,
      movesAsideDuringSwing: torchAtSide(enemy, true, true)
    };
  });
  expect(result).toEqual({ handMatchesFacing: true, fightingTorchStaysLow: true, movesAsideDuringSwing: true });
});
