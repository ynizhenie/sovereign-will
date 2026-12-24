import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

// The friend's #314: each faction's pet, letting a settler go, who's turned big first

const start = async (page, faction) => {
  const errors = await openGame(page);
  await page.evaluate(f => { setSideFaction('player', f); mapSettings = { cols: 40, rows: 40 }; window.sim.start('pets-' + f); stock.food = 200; stock.stone = 50; stock.bones = 50; stock.rot = 50; buildings.push({ type: f === 'undead' ? 'grave' : 'tent', x: townHall.x - 120, y: townHall.y + 90, hp: 100, maxHp: 100 }); }, faction);
  return errors;
};

test('a hired unit appears on a reserved cell beside the Town Hall (#326)', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(() => {
    for (const resource of Object.keys(stock)) stock[resource] = 1000;
    const before = settlers.length;
    spawnSettler('normal');
    const hired = settlers.at(-1);
    return {
      added: settlers.length === before + 1,
      insideBuffer: isWithinTownHallBuffer(hired.x, hired.y),
      buildAllowed: isBuildLocationAllowed(hired.x, hired.y),
      outsideHall: Math.hypot(hired.x - townHall.x, hired.y - townHall.y) >= townHall.radius + 15
    };
  });
  expect(result).toEqual({ added: true, insideBuffer: true, buildAllowed: false, outsideHall: true });
  expect(errors).toEqual([]);
});

test('a dog is hired at the hall, keeps by a soldier, bites an enemy near, flushes a boar from the grass, gets hungry and is fed (#314)', async ({ page }) => {
  const errors = await start(page, 'humans');
  const r = await page.evaluate(() => {
    const units = getPlayerFaction().units;
    spawnSettler('dog');
    const dog = settlers.find(s => s.type === 'dog');
    dog.id = 7; dog.petSleep = 0; // (its place by its keeper goes by its id)
    // clear ground off to one side, and a soldier there (held where it is): the dog goes to it
    const spot = { x: townHall.x + 210, y: townHall.y };
    for (const list of ['trees', 'boulders', 'grassList', 'berryBushes', 'sticks', 'pebbles', 'naturalRocks', 'waterTiles', 'cacti']) game[list] = game[list].filter(o => Math.hypot(o.x - spot.x, o.y - spot.y) > 170);
    const soldier = settlers.find(s => s.type === 'normal');
    Object.assign(soldier, { weapon: 'sword', role: 'soldier', x: spot.x, y: spot.y, isPossessed: true });
    window.sim.run(4);
    const byKeeper = Math.hypot(dog.x - soldier.x, dog.y - soldier.y);
    // an enemy near: bitten
    const en = createNormalEnemy({ x: spot.x + 30, y: spot.y + 70 }, 'raider'); en.speed = 0; en.damage = 0; enemies = [en];
    const hp = en.hp;
    window.sim.run(3);
    const bitten = hp - en.hp;
    enemies = [];
    // a boar hidden in the grass near: flushed out
    const grass = addMapResource('grass', spot.x + 15, spot.y - 75);
    const boar = { x: grass.x, y: grass.y, hp: 30, maxHp: 30, priority: 0, hidden: true, hideTarget: grass, hideTimer: 99, wanderTimer: 0, wanderInterval: 4, targetX: grass.x, targetY: grass.y };
    boars = [boar];
    for (let f = 0; f < 600 && boar.hidden; f++) update(1 / 60);
    const flushed = !boar.hidden;
    soldier.isPossessed = false;
    // hungry: a settler brings it food from the stock
    dog.petHunger = 1; const meat = (stock.rawMeat = 5);
    for (let f = 0; f < 60 * 30 && dog.petHunger >= 1; f++) update(1 / 60);
    return { units, byKeeper, bitten, flushed, fed: dog.petHunger < 1, meatUsed: meat - stock.rawMeat, role: dog.role, look: dog.look };
  });
  expect(r.units).toContain('dog');
  expect(r.byKeeper).toBeLessThan(80);
  expect(r.bitten).toBeGreaterThan(0);
  expect(r.flushed).toBe(true);
  expect(r.fed).toBe(true);
  expect(r.meatUsed).toBe(1);
  expect(r.role).toBe('pet');
  expect(typeof r.look.female).toBe('boolean');
  expect(errors).toEqual([]);
});

for (const { faction, petType } of [{ faction: 'humans', petType: 'dog' }, { faction: 'demons', petType: 'beast' }]) {
  test(`a soldier feeds its assigned ${petType}`, async ({ page }) => {
    const errors = await start(page, faction);
    const result = await page.evaluate(async type => {
      const { feedPet } = await import('/js/domains/colony/pets/pets.behaviours.js');
      window.sim.helpers.clearResources();
      const fighterType = type === 'beast' ? 'demon' : 'normal';
      const keeper = createSettler(fighterType, 950, townHall.x, townHall.y);
      const otherSoldier = createSettler(fighterType, 951, townHall.x + 30, townHall.y);
      const pet = createSettler(type, 952, townHall.x + 10, townHall.y);
      Object.assign(keeper, { role: 'soldier', weapon: 'sword' });
      Object.assign(otherSoldier, { role: 'soldier', weapon: 'sword' });
      Object.assign(pet, { petKeeperId: keeper.id, petHunger: 1.1, petHungry: true });
      game.settlers = [keeper, otherSoldier, pet];
      stock.rawMeat = 10;
      const tick = { dt: 1 / 60, isWaveActive: false };
      const wrongKeeperStartedFeeding = feedPet(otherSoldier, tick);
      for (let frame = 0; frame < 5 && pet.petHunger >= 1; frame++) {
        game.pathTick++;
        feedPet(keeper, tick);
      }
      return {
        wrongKeeperStartedFeeding,
        fed: pet.petHunger < 1,
        meatUsed: 10 - stock.rawMeat
      };
    }, petType);
    expect(result).toEqual({ wrongKeeperStartedFeeding: false, fed: true, meatUsed: 1 });
    expect(errors).toEqual([]);
  });
}

for (const { faction, type } of [{ faction: 'humans', type: 'dog' }, { faction: 'demons', type: 'beast' }]) {
  test(`a ${type} stays awake and flushes its keeper's hunted boar`, async ({ page }) => {
    const errors = await start(page, faction);
    const result = await page.evaluate(async petType => {
      const { huntBoar } = await import('/js/domains/economy/hunting/hunting.behaviours.js');
      const { tickPet } = await import('/js/domains/colony/pets/pets.behaviours.js');
      window.sim.helpers.clearResources();
      game.enemies = [];
      game.fogEnabled = false;
      const spot = { x: townHall.x + 180, y: townHall.y };
      spawnSettler(petType);
      const pet = settlers.find(s => s.type === petType);
      let soldier = settlers.find(s => s.type === 'normal' || s.type === 'demon');
      if (!soldier) {
        spawnSettler('demon');
        soldier = settlers.find(s => s.type === 'demon');
      }
      Object.assign(soldier, { role: 'soldier', weapon: 'sword', x: spot.x, y: spot.y });
      Object.assign(pet, { x: spot.x, y: spot.y, petSleep: 20, petHunger: 0 });
      game.settlers = [soldier, pet];

      const nearGrass = addMapResource('grass', spot.x + 20, spot.y - 20);
      const targetGrass = addMapResource('grass', spot.x + 120, spot.y - 20);
      const decoy = { x: nearGrass.x, y: nearGrass.y, hp: 30, maxHp: 30, hidden: true, hideTarget: nearGrass, hideTimer: 99, wanderTimer: 0, wanderInterval: 4, targetX: nearGrass.x, targetY: nearGrass.y };
      const target = { x: targetGrass.x, y: targetGrass.y, hp: 30, maxHp: 30, hidden: true, hideTarget: targetGrass, hideTimer: 99, wanderTimer: 0, wanderInterval: 4, targetX: targetGrass.x, targetY: targetGrass.y };
      game.boars = [decoy, target];

      const tick = { dt: 1 / 60, isWaveActive: false };
      huntBoar(soldier, target, tick);
      const waiting = { x: soldier.x, y: soldier.y };
      let decoyHiddenWhenTargetFlushed = false;
      for (let frame = 0; frame < 60 * 15 && target.hidden; frame++) {
        game.pathTick++;
        huntBoar(soldier, target, tick);
        tickPet(pet, tick);
        if (!target.hidden) decoyHiddenWhenTargetFlushed = decoy.hidden;
      }
      const hunterWaited = Math.hypot(soldier.x - waiting.x, soldier.y - waiting.y) < 1;
      const petWoke = pet.petSleep === 0;
      soldier.lastX = soldier.x;
      soldier.lastY = soldier.y;
      tickAnimation(soldier, 1 / 60);
      const flushTargetCleared = soldier.petFlushTarget === undefined;
      const soldierSaidFlush = !!soldier.say && (t(`voice.pet.${petType}.flush`).split('|').includes(soldier.say.text));
      const distanceBeforeChasing = Math.hypot(target.x - soldier.x, target.y - soldier.y);
      huntBoar(soldier, target, tick);
      const distanceAfterChasing = Math.hypot(target.x - soldier.x, target.y - soldier.y);
      return {
        targetFlushed: !target.hidden,
        decoyHiddenWhenTargetFlushed,
        hunterWaited,
        petWoke,
        flushTargetCleared,
        soldierSaidFlush,
        chasedSameTarget: distanceAfterChasing < distanceBeforeChasing
      };
    }, type);
    expect(result).toEqual({
      targetFlushed: true,
      decoyHiddenWhenTargetFlushed: true,
      hunterWaited: true,
      petWoke: true,
      flushTargetCleared: true,
      soldierSaidFlush: true,
      chasedSameTarget: true
    });
    expect(errors).toEqual([]);
  });
}

for (const { faction, type } of [{ faction: 'humans', type: 'dog' }, { faction: 'demons', type: 'beast' }]) {
  test(`a ${type} flushes its keeper's hidden boar despite hunger or cooldown`, async ({ page }) => {
    const errors = await start(page, faction);
    const result = await page.evaluate(async petType => {
      const { huntBoar } = await import('/js/domains/economy/hunting/hunting.behaviours.js');
      const { tickPet } = await import('/js/domains/colony/pets/pets.behaviours.js');
      window.sim.helpers.clearResources();
      game.enemies = [];
      game.fogEnabled = false;
      const hunter = createSettler(petType === 'beast' ? 'demon' : 'normal', 900, townHall.x, townHall.y);
      Object.assign(hunter, { role: 'soldier', weapon: 'sword', x: townHall.x + 180, y: townHall.y });
      const pet = createSettler(petType, 901, hunter.x, hunter.y);
      Object.assign(pet, { x: hunter.x + 30, y: hunter.y, petHunger: 1.1, petHungry: true, flushAfter: game.pathTick + 600 });
      game.settlers = [hunter, pet];
      const grass = addMapResource('grass', hunter.x + 10, hunter.y);
      const boar = { x: hunter.x + 5, y: hunter.y, hp: 100, maxHp: 100, hidden: true, hideTarget: grass };
      game.boars = [boar];
      const tick = { dt: 1 / 60, isWaveActive: false };
      huntBoar(hunter, boar, tick);
      const waitsForFlush = hunter.huntingBoar === boar && boar.hidden;
      for (let frame = 0; frame < 180 && boar.hidden; frame++) {
        game.pathTick++;
        tickPet(pet, tick);
      }
      const petFlushed = !boar.hidden && !boar.hideTarget;
      return { waitsForFlush, petFlushed };
    }, type);
    expect(result).toEqual({ waitsForFlush: true, petFlushed: true });
    expect(errors).toEqual([]);
  });
}

test('a soldier stops looking at a hunting target when it is given another target', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(() => {
    const soldier = settlers.find(s => s.type === 'normal');
    const boar = { x: soldier.x - 100, y: soldier.y, hp: 100, maxHp: 100, hidden: false };
    const enemy = { x: soldier.x + 100, y: soldier.y, hp: 100, hpMax: 100 };
    game.boars = [boar];
    game.enemies = [enemy];
    soldier.huntingBoar = boar;
    soldier.orderTarget = enemy;
    soldier.lastX = soldier.x - 5;
    soldier.lastY = soldier.y;
    soldier.facing = Math.PI;
    tickAnimation(soldier, 1 / 60);
    const facingError = Math.atan2(Math.sin(soldier.facing), Math.cos(soldier.facing));
    return { facingRight: Math.abs(facingError) < 0.1, huntingTargetKept: soldier.huntingBoar === boar };
  });
  expect(result).toEqual({ facingRight: true, huntingTargetKept: true });
  expect(errors).toEqual([]);
});

for (const { faction, type } of [{ faction: 'humans', type: 'dog' }, { faction: 'demons', type: 'beast' }]) {
  test(`the menu hunt keeps its ${type} able to flush a boar`, async ({ page }) => {
    const errors = await start(page, faction);
    const result = await page.evaluate(async petType => {
      const { tickPet } = await import('/js/domains/colony/pets/pets.behaviours.js');
      window.sim.helpers.clearResources();
      game.enemies = [];
      game.gameMode = 'menu';
      game.menuScene = 'hunt';
      const hunter = createSettler(petType === 'beast' ? 'demon' : 'normal', 900, townHall.x, townHall.y);
      Object.assign(hunter, { role: 'soldier', weapon: 'sword', x: townHall.x + 180, y: townHall.y });
      const pet = createSettler(petType, 901, hunter.x, hunter.y);
      Object.assign(pet, { x: hunter.x + 25, y: hunter.y, petSleep: 0 });
      game.settlers = [hunter, pet];
      tickPet(pet, { dt: GAME_CONFIG.pets.hungerSeconds + 1, isWaveActive: false });
      const hungry = pet.petHungry;
      const grass = addMapResource('grass', hunter.x + 10, hunter.y);
      const boar = { x: pet.x, y: pet.y, hp: 100, maxHp: 100, hidden: true, hideTarget: grass };
      hunter.huntingBoar = boar;
      game.boars = [boar];
      for (let frame = 0; frame < 180 && boar.hidden; frame++) {
        game.pathTick++;
        tickPet(pet, { dt: 1 / 60, isWaveActive: false });
      }
      return { hungry, flushed: !boar.hidden };
    }, type);
    expect(result).toEqual({ hungry: false, flushed: true });
    expect(errors).toEqual([]);
  });
}

test('a dog waits for the keeper target to hide before flushing it', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(async () => {
    const { huntBoar } = await import('/js/domains/economy/hunting/hunting.behaviours.js');
    const { tickPet } = await import('/js/domains/colony/pets/pets.behaviours.js');
    window.sim.helpers.clearResources();
    game.enemies = [];
    game.fogEnabled = false;
    const hunter = createSettler('normal', 900, townHall.x + 180, townHall.y);
    Object.assign(hunter, { role: 'soldier', weapon: 'sword' });
    spawnSettler('dog');
    const dog = settlers.find(s => s.type === 'dog');
    Object.assign(dog, { x: hunter.x + 30, y: hunter.y, petSleep: 0 });
    const target = { x: hunter.x + 100, y: hunter.y, hp: 100, maxHp: 100, hidden: false };
    const decoyGrass = addMapResource('grass', hunter.x + 40, hunter.y);
    const decoy = { x: decoyGrass.x, y: decoyGrass.y, hp: 100, maxHp: 100,
      hidden: true, hideTarget: decoyGrass, hideTimer: 99 };
    game.settlers = [hunter, dog];
    game.boars = [target, decoy];
    hunter.huntingBoar = target;
    tickPet(dog, { dt: 1 / 60, isWaveActive: false });
    const beforeHidden = decoy.hidden;
    target.hidden = true;
    target.hideTarget = addMapResource('grass', target.x, target.y);
    for (let frame = 0; frame < 240 && target.hidden; frame++) {
      game.pathTick++;
      tickPet(dog, { dt: 1 / 60, isWaveActive: false });
    }
    tickAnimation(hunter, 1 / 60);
    const facingAtBoar = hunter.petFlushTarget === undefined &&
      Math.abs(hunter.facing - Math.atan2(target.y - hunter.y, target.x - hunter.x)) < 0.1;
    return { beforeHidden, flushedAfterHidden: !target.hidden, keptDecoyHidden: decoy.hidden, facingAtBoar };
  });
  expect(result).toEqual({ beforeHidden: true, flushedAfterHidden: true, keptDecoyHidden: true, facingAtBoar: true });
  expect(errors).toEqual([]);
});

test('a boar regenerates after 30 seconds without damage and stops at full health', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(async () => {
    const { tickBoars, woundBoar } = await import('/js/domains/economy/hunting/hunting.rules.js');
    window.sim.helpers.clearResources();
    game.enemies = [];
    game.settlers = [];
    game.fogEnabled = false;
    const boar = {
      x: townHall.x + 180, y: townHall.y, hp: 20, maxHp: 30,
      wanderTimer: 0, wanderInterval: 1000, targetX: townHall.x + 180, targetY: townHall.y
    };
    game.boars = [boar];

    woundBoar(boar, 5, null, boar.x + 100, boar.y);
    tickBoars(25);
    const waitedAfterFirstHit = boar.hp === 15;
    woundBoar(boar, 2, null, boar.x + 100, boar.y);
    tickBoars(29);
    const delayResetBySecondHit = boar.hp === 13;
    tickBoars(1);
    const noHealingBeforeDelayPassed = boar.hp === 13;
    tickBoars(5);
    const healingStarted = boar.hp === 18;
    tickBoars(100);
    return { waitedAfterFirstHit, delayResetBySecondHit, noHealingBeforeDelayPassed, healingStarted, fullHealth: boar.hp === boar.maxHp };
  });
  expect(result).toEqual({
    waitedAfterFirstHit: true,
    delayResetBySecondHit: true,
    noHealingBeforeDelayPassed: true,
    healingStarted: true,
    fullHealth: true
  });
  expect(errors).toEqual([]);
});

for (const { faction, type } of [{ faction: 'humans', type: 'dog' }, { faction: 'demons', type: 'beast' }]) {
  test(`a ${type} follows its keeper until he speaks about the hidden boar`, async ({ page }) => {
    const errors = await start(page, faction);
    const result = await page.evaluate(async petType => {
      const { tickPet } = await import('/js/domains/colony/pets/pets.behaviours.js');
      window.sim.helpers.clearResources();
      game.enemies = [];
      game.fogEnabled = false;
      const hunterType = petType === 'beast' ? 'demon' : 'normal';
      const hunter = createSettler(hunterType, 900, townHall.x + 180, townHall.y);
      Object.assign(hunter, { role: 'soldier' });
      const pet = createSettler(petType, 901, hunter.x + 450, hunter.y);
      Object.assign(pet, { x: hunter.x + 450, y: hunter.y, petSleep: 0, petHunger: 0, petHungry: false });
      const grass = addMapResource('grass', hunter.x + 240, hunter.y);
      const boar = { x: hunter.x + 150, y: hunter.y, hp: 100, maxHp: 100, hidden: false, hideTarget: grass };
      game.settlers = [hunter, pet];
      game.boars = [boar];
      hunter.huntingBoar = boar;
      const tick = { dt: 1 / 60, isWaveActive: false };

      tickPet(pet, tick);
      const followedWhileBoarRan = pet.activity === 'petFollow';
      boar.hidden = true;
      game.pathTick = 100;
      tickPet(pet, tick);
      const followedBeforePhrase = pet.activity === 'petFollow';
      game.pathTick = boar.petSpeakAt;
      tickPet(pet, tick);
      return {
        followedWhileBoarRan,
        followedBeforePhrase,
        spoke: hunter.say?.text === boar.petSpeakText,
        waitingForFlush: pet.activity === 'petFlush'
      };
    }, type);
    expect(result).toEqual({
      followedWhileBoarRan: true,
      followedBeforePhrase: true,
      spoke: true,
      waitingForFlush: true
    });
    expect(errors).toEqual([]);
  });
}

for (const { faction, type } of [{ faction: 'humans', type: 'dog' }, { faction: 'demons', type: 'beast' }]) {
  test(`a hunter with a ${type} chases a fleeing boar near grass, but waits when it is farther away`, async ({ page }) => {
    const errors = await start(page, faction);
    const result = await page.evaluate(async petType => {
      const { huntBoar } = await import('/js/domains/economy/hunting/hunting.behaviours.js');
      window.sim.helpers.clearResources();
      game.enemies = [];
      game.fogEnabled = false;
      const run = (withPet, distanceToGrass, petType) => {
        const hunterType = petType === 'beast' ? 'demon' : 'normal';
        const hunter = createSettler(hunterType, 900, townHall.x + 30, townHall.y);
        Object.assign(hunter, { role: 'soldier', weapon: 'sword', attackCooldown: 0 });
        const pet = createSettler(petType, 901, hunter.x + 20, hunter.y);
        const grass = addMapResource('grass', hunter.x + 60 + distanceToGrass, hunter.y);
        const boar = { x: hunter.x + 60, y: hunter.y, hp: 100, maxHp: 100,
          hidden: false, hideTarget: grass, fleeTimer: 0, sprinting: true };
        game.settlers = withPet ? [hunter, pet] : [hunter];
        game.boars = [boar];
        hunter.huntingBoar = boar;
        const startX = hunter.x;
        huntBoar(hunter, boar, { dt: 1 / 60, isWaveActive: false });
        return {
          moved: hunter.x > startX,
          stopped: hunter.moveVx === 0 && hunter.moveVy === 0,
          facingBoar: Math.abs(hunter.facing - Math.atan2(boar.y - hunter.y, boar.x - hunter.x)) < 0.1
        };
      };
      return {
        petNearGrass: run(true, 60, petType),
        petFarFromGrass: run(true, 120, petType),
        noPetNearGrass: run(false, 60, petType)
      };
    }, type);
    expect(result).toEqual({
      petNearGrass: { moved: true, stopped: false, facingBoar: true },
      petFarFromGrass: { moved: false, stopped: true, facingBoar: true },
      noPetNearGrass: { moved: false, stopped: true, facingBoar: true }
    });
    expect(errors).toEqual([]);
  });
}

test('a soldier drops its hidden boar target when no dog or hellhound follows', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(async () => {
    const { huntBoar } = await import('/js/domains/economy/hunting/hunting.behaviours.js');
    window.sim.helpers.clearResources();
    game.enemies = [];
    game.fogEnabled = false;
    const soldier = settlers.find(s => s.type === 'normal');
    Object.assign(soldier, { role: 'soldier', weapon: 'sword', attackCooldown: 0 });
    const grass = addMapResource('grass', soldier.x + 20, soldier.y);
    const boar = {
      x: soldier.x + 5, y: soldier.y, hp: 100, maxHp: 100,
      hidden: true, hideTarget: grass, hideTimer: 99
    };
    game.settlers = [soldier];
    game.boars = [boar];
    soldier.markTarget = boar;
    const hp = boar.hp;
    huntBoar(soldier, boar, { dt: 1 / 60, isWaveActive: false });
    return { attacked: boar.hp < hp, targetCleared: soldier.huntingBoar === null && soldier.markTarget === null };
  });
  expect(result).toEqual({ attacked: false, targetCleared: true });
  expect(errors).toEqual([]);
});

test('a soldier drops its hidden boar target when its dog is committed to another raft', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(async () => {
    const { huntBoar } = await import('/js/domains/economy/hunting/hunting.behaviours.js');
    window.sim.helpers.clearResources();
    game.enemies = [];
    game.fogEnabled = false;
    const hunter = settlers.find(s => s.type === 'normal');
    Object.assign(hunter, { role: 'soldier', weapon: 'sword', attackCooldown: 0, x: townHall.x + 180, y: townHall.y });
    spawnSettler('dog');
    const dog = settlers.find(s => s.type === 'dog');
    const keeper = {
      id: 999999, role: 'soldier', weapon: 'sword', hp: 100,
      x: hunter.x + 1000, y: hunter.y, raftTrip: { stage: 'approach' }, onRaft: false
    };
    Object.assign(dog, { x: hunter.x + 50, y: hunter.y, petHunger: 0, petHungry: false, petSleep: 0, flushAfter: 0, raftCompanionId: keeper.id });
    game.settlers = [hunter, dog, keeper];
    const grass = addMapResource('grass', hunter.x + 10, hunter.y);
    const boar = { x: hunter.x + 5, y: hunter.y, hp: 100, maxHp: 100, hidden: true, hideTarget: grass };
    game.boars = [boar];
    hunter.markTarget = boar;
    const hp = boar.hp;
    huntBoar(hunter, boar, { dt: 1 / 60, isWaveActive: false });
    return { attacked: boar.hp < hp, targetCleared: hunter.huntingBoar === null && hunter.markTarget === null };
  });
  expect(result).toEqual({ attacked: false, targetCleared: true });
  expect(errors).toEqual([]);
});

test('a soldier drops its hidden boar target when no pet is assigned to him', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(async () => {
    const { huntBoar } = await import('/js/domains/economy/hunting/hunting.behaviours.js');
    window.sim.helpers.clearResources();
    game.enemies = [];
    game.fogEnabled = false;
    const hunter = settlers.find(s => s.type === 'normal');
    Object.assign(hunter, { role: 'soldier', weapon: 'sword', attackCooldown: 0, x: townHall.x + 180, y: townHall.y });
    spawnSettler('dog');
    const dog = settlers.find(s => s.type === 'dog');
    Object.assign(dog, { x: hunter.x + 700, y: hunter.y, petHunger: 0, petHungry: false, petSleep: 0, flushAfter: 0 });
    game.settlers = [hunter, dog];
    const grass = addMapResource('grass', hunter.x + 10, hunter.y);
    const boar = { x: hunter.x + 5, y: hunter.y, hp: 100, maxHp: 100, hidden: true, hideTarget: grass };
    game.boars = [boar];
    hunter.markTarget = boar;
    const hp = boar.hp;
    huntBoar(hunter, boar, { dt: 1 / 60, isWaveActive: false });
    return { attacked: boar.hp < hp, targetCleared: hunter.huntingBoar === null && hunter.markTarget === null };
  });
  expect(result).toEqual({ attacked: false, targetCleared: true });
  expect(errors).toEqual([]);
});

test('a dog without allied soldiers advances toward an enemy instead of wandering off', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(() => {
    ruinWalls.length = 0; invalidateAllPaths(); // (the start ruin stood between them on this small map)
    spawnSettler('dog');
    const dog = settlers.find(s => s.type === 'dog');
    Object.assign(dog, { x: townHall.x + 180, y: townHall.y, petSleep: 0 });
    game.settlers = [dog];
    const foe = createNormalEnemy({ x: dog.x + 300, y: dog.y }, 'raider');
    foe.speed = 0;
    game.enemies = [foe];
    const before = Math.hypot(foe.x - dog.x, foe.y - dog.y);
    window.sim.run(1);
    return { closer: Math.hypot(foe.x - dog.x, foe.y - dog.y) < before, activity: dog.activity };
  });
  expect(result).toEqual({ closer: true, activity: 'petFight' });
  expect(errors).toEqual([]);
});

test('a dog alerts its keeper when attacked and joins the fight after the keeper (#314)', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(() => {
    spawnSettler('dog');
    const dog = settlers.find(s => s.type === 'dog');
    const keeper = settlers.find(s => s.type === 'normal');
    Object.assign(dog, { x: townHall.x + 180, y: townHall.y, speed: 0, petSleep: 0 });
    Object.assign(keeper, { x: dog.x + 10, y: dog.y, role: 'soldier', weapon: 'sword', speed: 0, attackCooldown: 0 });
    game.settlers = [dog, keeper];
    window.sim.run(1 / 60); // the dog records its nearby keeper, even though it comes first in the list

    const foe = createNormalEnemy({ x: dog.x + 20, y: dog.y }, 'raider');
    Object.assign(foe, { speed: 0, damage: 0, fromWave: true });
    game.enemies = [foe];
    damageSettler(dog, 1, foe);
    const alerted = keeper.petAttackTarget === foe;
    window.sim.run(1 / 60);
    return {
      alerted,
      keeperTargeted: keeper.fightTarget === foe,
      dogJoined: dog.activity === 'petFight',
      enemyDamaged: foe.hp < foe.maxHp
    };
  });
  expect(result).toEqual({ alerted: true, keeperTargeted: true, dogJoined: true, enemyDamaged: true });
  expect(errors).toEqual([]);
});

test('a dog ignores wave enemies during preparation and attacks once the wave starts', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(() => {
    spawnSettler('dog');
    const dog = settlers.find(s => s.type === 'dog');
    Object.assign(dog, { x: townHall.x + 180, y: townHall.y, petSleep: 0, speed: 0 });
    settlers = [dog];
    const foe = createNormalEnemy({ x: dog.x + 20, y: dog.y }, 'raider');
    foe.speed = 0;
    foe.fromWave = true;
    foe.prepWave = game.waveNum;
    enemies = [foe];
    game.wavePreparation = { wave: game.waveNum, stage: 'gather' };
    const hpBefore = foe.hp;
    window.sim.run(1);
    const ignoredDuringPreparation = foe.hp === hpBefore && dog.activity !== 'petFight';
    game.wavePreparation = null;
    delete foe.prepWave;
    window.sim.run(1);
    return { ignoredDuringPreparation, attackedAfterStart: foe.hp < hpBefore };
  });
  expect(result).toEqual({ ignoredDuringPreparation: true, attackedAfterStart: true });
  expect(errors).toEqual([]);
});

test('a player dog bite timestamp is not refreshed during its attack cooldown', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(() => {
    spawnSettler('dog');
    const dog = settlers.find(s => s.type === 'dog');
    const foe = createNormalEnemy({ x: dog.x + 20, y: dog.y }, 'raider');
    foe.speed = 0;
    game.enemies = [foe];
    window.sim.run(1 / 60);
    const struckAt = dog.struckAt;
    const swinging = dog.swingT > 0;
    window.sim.run(1 / 60);
    return { struck: struckAt !== undefined, swinging, heldDuringCooldown: dog.struckAt === struckAt };
  });
  expect(result).toEqual({ struck: true, swinging: true, heldDuringCooldown: true });
  expect(errors).toEqual([]);
});

test('a dog sleeps with no enemy about and wakes for a wave; nothing is handed to a pet; it doesn\'t talk (#314)', async ({ page }) => {
  const errors = await start(page, 'humans');
  const r = await page.evaluate(() => {
    spawnSettler('dog');
    const dog = settlers.find(s => s.type === 'dog');
    dog.petSleep = 30; window.sim.run(1);
    const slept = dog.petSleep > 0 && dog.activity === 'petSleep';
    enemies = [createNormalEnemy({ x: dog.x + 80, y: dog.y }, 'raider')];
    window.sim.run(0.5);
    const woke = !(dog.petSleep > 0);
    enemies = [];
    // a sword ordered with the dog selected goes to someone else; nothing ordered sticks to it
    selectedSettler = dog; game.armory['weapons:sword'] = 1; craftWeapon('sword');
    const notToDog = !dog.targetEquipment && dog.weapon === 'fist';
    return { slept, woke, notToDog, says: says(dog, 'hired', true) };
  });
  expect(r).toEqual({ slept: true, woke: true, notToDog: true, says: false });
  expect(errors).toEqual([]);
});

test('an injured dog sleeps by its tent and heals only outside a wave', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(async () => {
    const { baseRadiusToward } = await import('/js/domains/conflict/combat/combat.rules.js');
    window.sim.helpers.clearResources();
    spawnSettler('dog');
    const dog = settlers.find(s => s.type === 'dog');
    const tent = buildings.find(b => b.type === 'tent');
    Object.assign(dog, { x: tent.x - 52, y: tent.y, hp: 20, petSleep: 0 });
    game.settlers = [dog];
    game.enemies = [];
    const foe = createNormalEnemy({ x: dog.x + 20, y: dog.y }, 'raider');
    Object.assign(foe, { speed: 0, damage: 0, fromWave: true });
    game.enemies = [foe];
    window.sim.run(0.5);
    const didNotHealDuringWave = dog.hp === 20;
    game.enemies = [];
    let sleptByTent = false;
    for (let frame = 0; frame < 60 * 20 && dog.hp < dog.maxHp; frame++) {
      update(1 / 60);
      if (dog.activity === 'petSleep' && dog.petHealHome === tent) sleptByTent = true;
    }
    const distance = Math.hypot(dog.x - townHall.x, dog.y - townHall.y);
    return {
      didNotHealDuringWave,
      healed: dog.hp === dog.maxHp,
      sleptByTent,
      nearTent: Math.hypot(dog.x - tent.x, dog.y - tent.y) < 60,
      insideBase: distance <= baseRadiusToward(Math.atan2(dog.y - townHall.y, dog.x - townHall.x))
    };
  });
  expect(result).toEqual({ didNotHealDuringWave: true, healed: true, sleptByTent: true, nearTent: true, insideBase: true });
  expect(errors).toEqual([]);
});

test('an injured hellhound sleeps by its den to heal', async ({ page }) => {
  const errors = await start(page, 'demons');
  const result = await page.evaluate(() => {
    spawnSettler('beast');
    const beast = settlers.find(s => s.type === 'beast');
    const den = { type: 'demon_den', x: townHall.x - 120, y: townHall.y + 90, hp: 120, maxHp: 120 };
    buildings.push(den);
    Object.assign(beast, { x: den.x - 52, y: den.y, hp: 20, petSleep: 0 });
    game.settlers = [beast];
    game.enemies = [];
    let sleptByDen = false;
    for (let frame = 0; frame < 60 * 20 && beast.hp < beast.maxHp; frame++) {
      update(1 / 60);
      if (beast.activity === 'petSleep' && beast.petHealHome === den) sleptByDen = true;
    }
    return {
      healed: beast.hp === beast.maxHp,
      sleptByDen,
      nearDen: Math.hypot(beast.x - den.x, beast.y - den.y) < 60
    };
  });
  expect(result).toEqual({ healed: true, sleptByDen: true, nearDen: true });
  expect(errors).toEqual([]);
});

test('an injured dog uses the Town Hall when it has no tent', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(() => {
    game.buildings = game.buildings.filter(b => b.type !== 'tent');
    spawnSettler('dog');
    const dog = settlers.find(s => s.type === 'dog');
    Object.assign(dog, { x: townHall.x + townHall.radius + 40, y: townHall.y, hp: 20, petSleep: 0 });
    game.settlers = [dog];
    game.enemies = [];
    let sleptByHall = false;
    for (let frame = 0; frame < 60 * 20 && dog.hp < dog.maxHp; frame++) {
      update(1 / 60);
      if (dog.activity === 'petSleep' && dog.petHealHome === townHall) sleptByHall = true;
    }
    return {
      healed: dog.hp === dog.maxHp,
      sleptByHall,
      nearHall: Math.hypot(dog.x - townHall.x, dog.y - townHall.y) < 100
    };
  });
  expect(result).toEqual({ healed: true, sleptByHall: true, nearHall: true });
  expect(errors).toEqual([]);
});

test('enemy pets do not speak', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(() => {
    const pets = ['raider_dog', 'demon_beast', 'undead_ghost'].map(key =>
      createConfiguredEnemy({ x: townHall.x + 200, y: townHall.y }, key));
    return pets.map(pet => speak(pet, 'humans', 'taunt', true) || !!pet.say);
  });
  expect(result).toEqual([false, false, false]);
  expect(errors).toEqual([]);
});

test('a hellhound eats a corpse by itself when hungry (#314)', async ({ page }) => {
  const errors = await start(page, 'demons');
  const r = await page.evaluate(() => {
    spawnSettler('beast');
    const beast = settlers.find(s => s.type === 'beast');
    window.sim.helpers.clearResources();
    game.enemies = [];
    game.settlers = [beast]; // A worker could gather food and feed it before it reaches the corpse.
    beast.petHunger = 1;
    // (the corpse lies away from the hall, on the beast's side of it: where the beast comes out depends on which cell by the
    // hall is free at that moment, and 70 px to its right was sometimes inside the hall, where it can't get)
    const away = Math.atan2(beast.y - townHall.y, beast.x - townHall.x);
    const corpse = { x: beast.x + Math.cos(away) * 70, y: beast.y + Math.sin(away) * 70, age: 0, kind: 'raider', side: 'enemy' };
    corpses = [corpse];
    for (let f = 0; f < 60 * 15 && corpses.includes(corpse); f++) update(1 / 60);
    return { eaten: !corpses.includes(corpse), fed: beast.petHunger < 1, units: getPlayerFaction().units };
  });
  expect(r).toMatchObject({ eaten: true, fed: true });
  expect(r.units).toContain('beast');
  expect(errors).toEqual([]);
});

test('a hellhound alerts its keeper when attacked and joins the fight after the keeper (#314)', async ({ page }) => {
  const errors = await start(page, 'demons');
  const result = await page.evaluate(() => {
    spawnSettler('beast');
    const beast = settlers.find(s => s.type === 'beast');
    const keeper = settlers.find(s => s.type !== 'beast' && s.role !== 'pet');
    Object.assign(beast, { x: townHall.x + 180, y: townHall.y, speed: 0, petSleep: 0 });
    Object.assign(keeper, { x: beast.x + 10, y: beast.y, role: 'soldier', weapon: 'sword', speed: 0, attackCooldown: 0 });
    game.settlers = [beast, keeper];
    window.sim.run(1 / 60);

    const foe = createNormalEnemy({ x: beast.x + 20, y: beast.y }, 'raider');
    Object.assign(foe, { speed: 0, damage: 0, fromWave: true });
    game.enemies = [foe];
    damageSettler(beast, 1, foe);
    const alerted = keeper.petAttackTarget === foe;
    window.sim.run(1 / 60);
    return {
      alerted,
      keeperTargeted: keeper.fightTarget === foe,
      beastJoined: beast.activity === 'petFight',
      enemyDamaged: foe.hp < foe.maxHp
    };
  });
  expect(result).toEqual({ alerted: true, keeperTargeted: true, beastJoined: true, enemyDamaged: true });
  expect(errors).toEqual([]);
});

test('a dog panics and retreats when low health reduces its morale (#314)', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(() => {
    spawnSettler('dog');
    const dog = settlers.find(s => s.type === 'dog');
    Object.assign(dog, {
      x: townHall.x + 260, y: townHall.y, hp: dog.maxHp * 0.25,
      morale: GAME_CONFIG.morale.panicBelow + 1, wasLow: false, petSleep: 0
    });
    game.settlers = [dog];
    damageSettler(dog, 1);
    const panicked = dog.panic;
    window.sim.run(1 / 60);
    return { panicked, retreated: dog.activity === 'panic' };
  });
  expect(result).toEqual({ panicked: true, retreated: true });
  expect(errors).toEqual([]);
});

test('a hellhound panics and retreats when low health reduces its morale (#314)', async ({ page }) => {
  const errors = await start(page, 'demons');
  const result = await page.evaluate(() => {
    spawnSettler('beast');
    const beast = settlers.find(s => s.type === 'beast');
    Object.assign(beast, {
      x: townHall.x + 260, y: townHall.y, hp: beast.maxHp * 0.25,
      morale: GAME_CONFIG.morale.panicBelow + 1, wasLow: false, petSleep: 0
    });
    game.settlers = [beast];
    damageSettler(beast, 1);
    const panicked = beast.panic;
    window.sim.run(1 / 60);
    return { panicked, retreated: beast.activity === 'panic' };
  });
  expect(result).toEqual({ panicked: true, retreated: true });
  expect(errors).toEqual([]);
});

test('enemy dogs and hellhounds panic and retreat when low health reduces their morale (#314)', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(() => ['raider_dog', 'demon_beast'].map(key => {
    const enemy = createConfiguredEnemy({ x: townHall.x + 250, y: townHall.y }, key);
    Object.assign(enemy, {
      hp: enemy.maxHp * 0.25, morale: GAME_CONFIG.morale.panicBelow + 1,
      wasLow: false, speed: 60
    });
    game.enemies = [enemy];
    damageEnemy(enemy, 1);
    const panicked = enemy.panic;
    const before = Math.hypot(enemy.x - townHall.x, enemy.y - townHall.y);
    window.sim.run(0.5);
    return { key, panicked, retreated: Math.hypot(enemy.x - townHall.x, enemy.y - townHall.y) > before };
  }));
  expect(result).toEqual([
    { key: 'raider_dog', panicked: true, retreated: true },
    { key: 'demon_beast', panicked: true, retreated: true }
  ]);
  expect(errors).toEqual([]);
});

test('a ghost hovers by a grave, can\'t be hurt, flies into an enemy that comes near: it panics, the ghost is gone a while and back by a grave (#314)', async ({ page }) => {
  const errors = await start(page, 'undead');
  const r = await page.evaluate(() => {
    stock.souls = 1; // (a ghost costs a soul, #326)
    spawnSettler('ghost');
    const ghost = settlers.find(s => s.type === 'ghost');
    const grave = buildings.find(b => b.type === 'grave');
    ghost.x = grave.x; ghost.y = grave.y - 10; // (start at the home whose hovering behavior this tests)
    window.sim.run(3);
    const byGrave = Math.hypot(ghost.x - grave.x, ghost.y - grave.y);
    damageSettler(ghost, 999);
    const unhurt = ghost.hp === ghost.maxHp;
    const enemyGhost = createNormalEnemy({ x: ghost.x + 20, y: ghost.y }, 'raider');
    Object.assign(enemyGhost, { enemyKey: 'undead_ghost', ghostly: true, hp: 30, maxHp: 30 });
    const en = createNormalEnemy({ x: ghost.x + 10, y: ghost.y }, 'raider');
    Object.assign(en, { type: 'normal', bigBody: false, speed: 0, morale: 70, captain: false }); // (a living one: the undead never panic, #326)
    enemies = [enemyGhost, en];
    let panicked = false;
    for (let f = 0; f < 300 && !panicked; f++) { update(1 / 60); panicked = !!en.panic; }
    const gone = ghost.ghostGone > 0;
    const ignoredGhost = !(enemyGhost.ghostHits > 0);
    const ignoredPlayerGhost = !(ghost.ghostHits > 0);
    enemies = [];
    ghost.ghostGone = 0.05; window.sim.run(1);
    return { byGrave, unhurt, panicked, gone, ignoredGhost, ignoredPlayerGhost, back: !(ghost.ghostGone > 0), backByGrave: Math.hypot(ghost.x - grave.x, ghost.y - grave.y) };
  });
  expect(r.byGrave).toBeLessThan(60);
  expect(r).toMatchObject({ unhurt: true, panicked: true, gone: true, ignoredGhost: true, ignoredPlayerGhost: true, back: true });
  expect(r.backByGrave).toBeLessThan(60);
  expect(errors).toEqual([]);
});

test('player archers do not target enemy ghosts', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(() => {
    const { makeSettler } = window.sim.helpers;
    return ['bow', 'crossbow'].map((weapon, i) => {
      const archer = makeSettler(91 + i, townHall.x + 120, townHall.y, {
        weapon, role: 'archer', quiver: true, arrows: 5, speed: 0
      });
      const ghost = createConfiguredEnemy({ x: archer.x + 20, y: archer.y }, 'undead_ghost');
      ghost.markedTarget = true;
      game.settlers = [archer];
      game.enemies = [ghost];
      fightEnemies(archer, createSettlerTick(1 / 60));
      const autoTarget = archer.fightTarget || null;
      const automaticProjectiles = game.projectiles.filter(projectile => projectile.owner === archer).length;
      archer.orderTarget = ghost;
      fightByOrders(archer, 1 / 60, false);
      return {
        autoTarget,
        automaticProjectiles,
        rejectedOrder: archer.orderTarget === null,
        target: archer.fightTarget || null,
        daggerTarget: archer.daggerTarget || null,
        projectiles: game.projectiles.filter(projectile => projectile.owner === archer).length
      };
    });
  });
  expect(result).toEqual([
    { autoTarget: null, automaticProjectiles: 0, rejectedOrder: true, target: null, daggerTarget: null, projectiles: 0 },
    { autoTarget: null, automaticProjectiles: 0, rejectedOrder: true, target: null, daggerTarget: null, projectiles: 0 }
  ]);
  expect(errors).toEqual([]);
});

test('friendly and enemy ghosts ignore stone golems', async ({ page }) => {
  const errors = await start(page, 'undead');
  const result = await page.evaluate(async () => {
    const { tickPet } = await import('/js/domains/colony/pets/pets.behaviours.js');
    const { ORDERS } = await import('/js/domains/colony/settlers/settlers.orders.js');
    const friendlyGhost = createSettler('ghost', 9101, townHall.x + 120, townHall.y);
    const enemyGolem = createConfiguredEnemy({ x: friendlyGhost.x + 10, y: friendlyGhost.y }, 'ancient_stone_golem', 'big');
    game.settlers = [friendlyGhost];
    game.enemies = [enemyGolem];
    const enemyGolemHp = enemyGolem.hp;
    const ghostDive = ORDERS.find(order => order.kind === 'dive');
    const orderedTarget = ghostDive.find(friendlyGhost, () => true);
    tickPet(friendlyGhost, { dt: 1 / 60, isWaveActive: true });

    const playerGolem = createSettler('big', 9102, townHall.x + 240, townHall.y, { ancientStoneGolem: true });
    const enemyGhost = createConfiguredEnemy({ x: playerGolem.x + 10, y: playerGolem.y }, 'undead_ghost');
    game.settlers = [playerGolem];
    game.enemies = [enemyGhost];
    tickEnemy(enemyGhost, 1 / 60);
    return {
      friendlyGhostIgnored: friendlyGhost.ghostHits === undefined && enemyGolem.hp === enemyGolemHp,
      friendlyGhostCannotSelectGolem: orderedTarget === undefined,
      enemyGhostIgnored: enemyGhost.ghostHits === undefined && playerGolem.hp === playerGolem.maxHp,
      enemyGhostStillExists: enemyGhost.hp > 0
    };
  });
  expect(result).toEqual({
    friendlyGhostIgnored: true,
    friendlyGhostCannotSelectGolem: true,
    enemyGhostIgnored: true,
    enemyGhostStillExists: true
  });
  expect(errors).toEqual([]);
});

test('ghosts stun undead instead of panicking; big undead need two ghosts', async ({ page }) => {
  const errors = await start(page, 'undead');
  const playerResult = await page.evaluate(async () => {
    const { drawMoraleMarks } = await import('/js/domains/conflict/morale/morale.draw.js');
    const { makeSettler } = window.sim.helpers;
    const playerZombie = makeSettler(101, townHall.x + 120, townHall.y, {
      type: 'zombie', role: 'soldier', weapon: 'sword', speed: 0
    });
    const playerBigZombie = makeSettler(102, townHall.x + 180, townHall.y, {
      type: 'big_zombie', role: 'soldier', weapon: 'sword', speed: 0
    });
    const foe = createNormalEnemy({ x: playerZombie.x + 30, y: playerZombie.y }, 'raider');
    game.settlers = [playerZombie, playerBigZombie];
    game.enemies = [foe];
    const position = { x: playerZombie.x, y: playerZombie.y };
    const foeHp = foe.hp;
    ghostScare(playerZombie, 'settler');
    ghostScare(playerBigZombie, 'settler');
    const bigStunnedAfterOne = !!playerBigZombie.ghostStunnedUntil;
    ghostScare(playerBigZombie, 'settler');
    tickSettlers(1 / 60);
    const originalFill = ctx.fill;
    let stunMarks = 0;
    ctx.fill = function (...args) {
      if (ctx.fillStyle === '#c9b8df') stunMarks++;
      return originalFill.apply(this, args);
    };
    try { drawMoraleMarks(); } finally { ctx.fill = originalFill; }
    return {
      smallStunned: playerZombie.ghostStunnedUntil > game.pathTick,
      bigStunnedAfterOne,
      bigStunnedAfterTwo: playerBigZombie.ghostStunnedUntil > game.pathTick,
      playerDidNotMove: playerZombie.x === position.x && playerZombie.y === position.y,
      playerDidNotAttack: foe.hp === foeHp,
      stunMarks
    };
  });

  const enemyResult = await page.evaluate(async () => {
    const { drawMoraleMarks } = await import('/js/domains/conflict/morale/morale.draw.js');
    const enemyZombie = createConfiguredEnemy({ x: townHall.x + 240, y: townHall.y }, 'undead_zombie');
    const enemyBigZombie = createConfiguredEnemy({ x: townHall.x + 300, y: townHall.y }, 'undead_big_zombie');
    enemyZombie.speed = enemyBigZombie.speed = 0;
    const target = window.sim.helpers.makeSettler(103, townHall.x + 210, townHall.y, {
      weapon: 'sword', role: 'soldier', speed: 0
    });
    game.settlers = [target];
    game.enemies = [enemyZombie, enemyBigZombie];
    const position = { x: enemyZombie.x, y: enemyZombie.y };
    ghostScare(enemyZombie, 'enemy');
    ghostScare(enemyBigZombie, 'enemy');
    const bigStunnedAfterOne = !!enemyBigZombie.ghostStunnedUntil;
    ghostScare(enemyBigZombie, 'enemy');
    tickEnemy(enemyZombie, 1 / 60);
    const originalFill = ctx.fill;
    let stunMarks = 0;
    ctx.fill = function (...args) {
      if (ctx.fillStyle === '#c9b8df') stunMarks++;
      return originalFill.apply(this, args);
    };
    try { drawMoraleMarks(); } finally { ctx.fill = originalFill; }
    return {
      smallStunned: enemyZombie.ghostStunnedUntil > game.pathTick,
      bigStunnedAfterOne,
      bigStunnedAfterTwo: enemyBigZombie.ghostStunnedUntil > game.pathTick,
      enemyDidNotMove: enemyZombie.x === position.x && enemyZombie.y === position.y,
      stunMarks
    };
  });

  expect(playerResult).toEqual({
    smallStunned: true, bigStunnedAfterOne: false, bigStunnedAfterTwo: true,
    playerDidNotMove: true, playerDidNotAttack: true, stunMarks: 2
  });
  expect(enemyResult).toEqual({
    smallStunned: true, bigStunnedAfterOne: false, bigStunnedAfterTwo: true, enemyDidNotMove: true, stunMarks: 2
  });
  expect(errors).toEqual([]);
});

test('ghosts are tinted with their side colour', async ({ page }) => {
  await openGame(page);
  const colors = await page.evaluate(() => {
    game.gameMode = 'endless';
    sides.player.color = '#3498db';
    sides.enemy.color = '#e74c3c';
    const fill = ctx.fill, stroke = ctx.stroke;
    const painted = [];
    ctx.fill = function (...args) { painted.push(this.fillStyle); return fill.apply(this, args); };
    ctx.stroke = function (...args) { painted.push(this.strokeStyle); return stroke.apply(this, args); };
    const ghost = { x: 100, y: 100, radius: 10, visualRadius: 10, facing: 0, ghostGone: 0, look: { coat: 0 } };
    try {
      drawPet(ghost, 'ghost', false);
      const player = [...painted];
      painted.length = 0;
      drawPet(ghost, 'ghost', true);
      return { player, enemy: painted };
    } finally {
      ctx.fill = fill;
      ctx.stroke = stroke;
    }
  });
  expect(colors.player).toContain('#3498db');
  expect(colors.enemy).toContain('#e74c3c');
});

test('dogs and hellhounds wear collars in their side colour', async ({ page }) => {
  await openGame(page);
  const colors = await page.evaluate(() => {
    game.gameMode = 'endless';
    sides.player.color = '#3498db';
    sides.enemy.color = '#e74c3c';
    const fill = ctx.fill, quadraticCurveTo = ctx.quadraticCurveTo;
    const colors = [], curvedColors = [];
    ctx.fill = function (...args) {
      if (this.fillStyle === '#3498db' || this.fillStyle === '#e74c3c') colors.push(this.fillStyle);
      return fill.apply(this, args);
    };
    ctx.quadraticCurveTo = function (...args) {
      if (this.fillStyle === '#3498db' || this.fillStyle === '#e74c3c') curvedColors.push(this.fillStyle);
      return quadraticCurveTo.apply(this, args);
    };
    const hound = { x: 100, y: 100, radius: 10, visualRadius: 10, facing: 0, hp: 100, maxHp: 100, look: { coat: 0 } };
    try {
      for (const kind of ['dog', 'beast']) {
        drawPet(hound, kind, false);
        drawPet(hound, kind, true);
      }
      return { colors, curvedColors };
    } finally {
      ctx.fill = fill;
      ctx.quadraticCurveTo = quadraticCurveTo;
    }
  });
  expect(colors.colors).toEqual(['#3498db', '#e74c3c', '#3498db', '#e74c3c']);
  expect(colors.curvedColors.filter(color => color === '#3498db')).toHaveLength(8);
  expect(colors.curvedColors.filter(color => color === '#e74c3c')).toHaveLength(8);
});

test('a settler let go puts its gear in the store and walks away; its place free at once (#314)', async ({ page }) => {
  const errors = await start(page, 'humans');
  await page.evaluate(() => { isPaused = false; });
  const r = await page.evaluate(() => {
    const s = settlers[0];
    Object.assign(s, { weapon: 'iron_sword', role: 'soldier', tool: 'none', shield: true });
    const pop = getCurrentPop(), swords = game.armory['weapons:iron_sword'] || 0, shields = game.armory['gear:shield'] || 0;
    const done = dismissSettler(s);
    const popAfter = getCurrentPop();
    for (let f = 0; f < 60 * 40 && settlers.includes(s); f++) update(1 / 60);
    return { done, popDrop: pop - popAfter, swords: (game.armory['weapons:iron_sword'] || 0) - swords, shields: (game.armory['gear:shield'] || 0) - shields, gone: !settlers.includes(s), corpses: corpses.length };
  });
  expect(r).toEqual({ done: true, popDrop: 1, swords: 1, shields: 1, gone: true, corpses: 0 });
  // the button asks first
  await page.evaluate(() => { selectedSettler = settlers[0]; updateUI(); });
  await expect(page.locator('#btn-dismiss')).toBeVisible();
  await page.click('#btn-dismiss');
  await expect(page.locator('#btn-dismiss')).toContainText('?');
  const before = await page.evaluate(() => settlers.filter(s => !s.leaving).length);
  await page.click('#btn-dismiss');
  expect(await page.evaluate(() => settlers.filter(s => !s.leaving).length)).toBe(before - 1);
  expect(errors).toEqual([]);
});

test('turned big with none picked: the best armed and armoured soldier first (#314)', async ({ page }) => {
  const errors = await start(page, 'humans');
  const r = await page.evaluate(() => {
    const make = (id, extra) => { const s = window.sim.helpers.makeSettler(id, townHall.x + id * 10, townHall.y + 80, extra); settlers.push(s); return s; };
    settlers = [];
    make(1, {}); make(2, { weapon: 'sword', role: 'soldier' }); make(3, { weapon: 'iron_sword', role: 'soldier', armor: 'leather' }); make(4, { weapon: 'iron_spear', role: 'soldier', armor: 'iron', maxHp: 150, hp: 150 });
    buildings.push({ type: 'tent', x: 0, y: 0 }, { type: 'tent', x: 30, y: 0 });
    stock.food = 100; stock.wood = 100; selectedSettler = null;
    upgradeToBig();
    const first = settlers.find(s => s.type === 'big').id;
    upgradeToBig();
    const second = settlers.filter(s => s.type === 'big').map(s => s.id).find(id => id !== first);
    return { first, second };
  });
  expect(r).toEqual({ first: 4, second: 3 });
  expect(errors).toEqual([]);
});

test('enemy ghosts split between enemy necromancers and stay with them until settlers come near (#314)', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(() => {
    const y = townHall.y;
    const first = createConfiguredEnemy({ x: townHall.x - 400, y }, 'undead_necromancer');
    const second = createConfiguredEnemy({ x: townHall.x + 400, y }, 'undead_necromancer');
    const ghosts = Array.from({ length: 4 }, (_, i) =>
      createConfiguredEnemy({ x: i < 3 ? first.x + 20 + i : second.x + 20, y: y + 20 }, 'undead_ghost'));
    enemies = [first, second, ...ghosts];
    window.sim.run(1);
    return {
      firstCount: ghosts.filter(ghost => ghost.escort === first).length,
      secondCount: ghosts.filter(ghost => ghost.escort === second).length,
      stayNearNecromancer: ghosts.every(ghost => Math.hypot(ghost.x - ghost.escort.x, ghost.y - ghost.escort.y) < 100),
      noDive: ghosts.every(ghost => !ghost.fled)
    };
  });
  expect(result).toEqual({ firstCount: 3, secondCount: 1, stayNearNecromancer: true, noDive: true });
  expect(errors).toEqual([]);
});

test('pets in Battles on both sides, and possessed: a dog bites what\'s tapped, a ghost flies into it (#314)', async ({ page }) => {
  const errors = await start(page, 'humans');
  const r = await page.evaluate(() => {
    // (#326: one pet preset each faction, either side)
    const pets = BATTLE_PRESETS.filter(p => p.preset === 'pet');
    const own = pets.map(p => p.type).sort();
    const foes = pets.map(p => presetEnemyKey(p.faction, p.preset)).sort();
    // possessed dog: tap an enemy, bitten
    spawnSettler('dog');
    const dog = settlers.find(s => s.type === 'dog');
    const en = createNormalEnemy({ x: dog.x + 60, y: dog.y }, 'raider'); en.speed = 0; enemies = [en];
    dog.isPossessed = true;
    orderPossessed(dog, en.x, en.y);
    const hp = en.hp; window.sim.run(3);
    return { own, foes, bitten: hp - en.hp };
  });
  expect(r.own).toEqual(['beast', 'dog', 'ghost']);
  expect(r.foes.length).toBe(3);
  expect(r.bitten).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('a ghost that hits an enemy clears its selection and ends possession', async ({ page }) => {
  const errors = await start(page, 'humans');
  const result = await page.evaluate(() => {
    const selectedGhost = createSettler('ghost', 1, 300, 300);
    const nearbyEnemy = createNormalEnemy({ x: 305, y: 300 }, 'raider');
    game.settlers = [selectedGhost];
    game.enemies = [nearbyEnemy];
    game.selectedSettler = selectedGhost;
    game.selectedGroup = [];
    tickSettlers(1 / 60);
    const selectedCase = {
      attacked: selectedGhost.ghostGone > 0,
      selectionCleared: game.selectedSettler === null
    };

    const possessedGhost = createSettler('ghost', 2, 500, 300);
    const target = createNormalEnemy({ x: 505, y: 300 }, 'raider');
    game.settlers = [possessedGhost];
    game.enemies = [target];
    game.selectedSettler = possessedGhost;
    possessedGhost.isPossessed = true;
    orderPossessed(possessedGhost, target.x, target.y);
    tickSettlers(1 / 60);
    return {
      selectedCase,
      possessedCase: {
        attacked: possessedGhost.ghostGone > 0,
        selectionCleared: game.selectedSettler === null,
        possessionEnded: !possessedGhost.isPossessed
      }
    };
  });
  expect(result).toEqual({
    selectedCase: { attacked: true, selectionCleared: true },
    possessedCase: { attacked: true, selectionCleared: true, possessionEnded: true }
  });
  expect(errors).toEqual([]);
});
