// The demons, stage two (#250): corpses cut up or put in pits, the den, portals letting a wave out a few at a
// time, cages
Object.assign(window.sim, (() => {
  const { start, run, helpers: { tileCenter, clearResources, placeBuilding } } = window.sim;
  const nearHall = (dx, dy) => { const g = getGridPos(townHall.x, townHall.y); return tileCenter(g.gx + dx, g.gy + dy); };
  const asFactions = (player, enemy, seed) => { sides.player.faction = player; sides.enemy.faction = enemy; start(seed); clearResources(); invalidateAllPaths(); };
  const back = () => { sides.player.faction = 'humans'; sides.enemy.faction = 'humans'; };
  const calm = () => { settlers.forEach(s => { s.hunger = 999; }); boars = []; boarRespawnTimer = 999; pendingRespawns = []; corpses.forEach(c => { c.age = 0; }); };
  const corpseAt = (p, big = false) => ({ ...p, radius: big ? 16 : 11, side: 'enemy', kind: 'demon_imp', age: 0, big, wormsTaken: false });
  const soldier = (id, p, extra = {}) => Object.assign(createSettler('imp', id, p.x, p.y), { weapon: 'sword', role: 'soldier' }, extra);

  // After a wave, with nobody wounded, a soldier cuts the corpses up for raw meat (more off a big one) and
  // carries it home; with a demon wounded, they're left for it to eat. pit: a corpse pit takes 3 of them
  // first, and they keep longer in it
  function butcher({ seed = 'demon-butcher', wounded = false, pit = false } = {}) {
    asFactions('demons', 'humans', seed);
    const s = soldier(1, nearHall(2, 2));
    const others = wounded ? [Object.assign(createSettler('imp', 2, nearHall(-3, 2).x, nearHall(-3, 2).y), { hp: 30 })] : [];
    settlers = [s, ...others];
    const thePit = pit ? placeBuilding('corpse_pit', nearHall(-4, -2).x, nearHall(-4, -2).y) : null;
    invalidateAllPaths();
    corpses = [corpseAt(nearHall(4, 3)), corpseAt(nearHall(5, -2), true), ...(pit ? [corpseAt(nearHall(3, -3)), corpseAt(nearHall(-2, 4))] : [])];
    stock.rawMeat = 0;
    run(pit ? 60 : 30, { each: () => { calm(); if (thePit) (thePit.corpses || []).forEach(c => { c.age = 0; }); } });
    const r = { corpses: corpses.length, meat: pit ? [3, 6].includes(stock.rawMeat) : stock.rawMeat, inPit: thePit ? (thePit.corpses || []).length : null };
    // in the pit they keep: a while later, still there, where on the ground they'd be gone
    if (thePit) {
      settlers = [];
      const lifetime = GAME_CONFIG.corpses.seconds;
      thePit.corpses.forEach(c => { c.age = 0; });
      for (let f = 0; f < lifetime * 60 * 0.8; f++) tickDemonCamp(1 / 60);
      r.kept = thePit.corpses.length === 3;
    }
    back();
    return r;
  }

  // A wounded demon eats one out of a corpse pit, whole again
  function eatFromPit({ seed = 'demon-pit-eat' } = {}) {
    asFactions('demons', 'humans', seed);
    const pit = placeBuilding('corpse_pit', nearHall(4, 2).x, nearHall(4, 2).y);
    pit.corpses = [corpseAt(pit), corpseAt(pit)];
    invalidateAllPaths();
    const s = Object.assign(createSettler('imp', 1, nearHall(1, 2).x, nearHall(1, 2).y), { hp: 20 });
    settlers = [s];
    corpses = [];
    run(10, { each: calm });
    back();
    return { whole: s.hp === s.maxHp, leftInPit: pit.corpses.length };
  }

  // An unrelated surviving enemy should not keep the demon camp from tending corpses once its wave is over
  function corpsesAfterWave({ seed = 'demon-corpses-after-wave' } = {}) {
    asFactions('demons', 'humans', seed);
    const small = corpseAt(nearHall(4, 3));
    const big = corpseAt(nearHall(5, -2), true);
    const soldierUnit = soldier(1, big);
    const wounded = Object.assign(createSettler('imp', 2, small.x, small.y), { hp: 30 });
    settlers = [soldierUnit, wounded];
    corpses = [small, big];
    const lingering = createConfiguredEnemy(nearHall(20, 20), 'raider');
    lingering.speed = 0;
    lingering.damage = 0;
    enemies = [lingering];
    enemyTents = [];
    enemyRafts = [];
    portalQueue = [];
    stock.rawMeat = 0;
    let butcheredWhileWounded = false;
    run(12, { each: () => {
      calm();
      if (wounded.hp < wounded.maxHp && soldierUnit.workKind === 'butcher') butcheredWhileWounded = true;
    } });
    const result = { healed: wounded.hp === wounded.maxHp, butcheredWhileWounded, corpses: corpses.length, meat: stock.rawMeat };
    back();
    return result;
  }

  // A distant enemy archer that hits a demon must interrupt corpse work, even outside the usual defense area
  function retaliatesToDistantArcher({ seed = 'demon-distant-archer' } = {}) {
    asFactions('demons', 'humans', seed);
    const soldierUnit = soldier(1, nearHall(2, 2));
    const corpse = corpseAt(nearHall(3, 3));
    const archer = createConfiguredEnemy(nearHall(20, 2), 'raider_archer');
    archer.speed = 0;
    archer.damage = 0;
    archer.fromWave = false;
    settlers = [soldierUnit];
    corpses = [corpse];
    enemies = [archer];
    enemyTents = [];
    enemyRafts = [];
    portalQueue = [];
    game.wavePreparation = null;
    damageSettler(soldierUnit, 1, archer);
    run(0.1, { each: calm });
    const result = {
      retaliated: soldierUnit.fightTarget === archer,
      corpseWork: soldierUnit.workKind === 'butcher',
      corpseStillThere: corpses.includes(corpse)
    };
    back();
    return result;
  }

  // Old units left in a save after a faction switch must not keep demon-only corpse behavior
  function foreignUnitsIgnoreCorpses({ seed = 'foreign-corpse-processing' } = {}) {
    asFactions('humans', 'undead', `${seed}-humans`);
    buildings = [];
    const impAt = nearHall(3, 3), beastAt = nearHall(16, 3);
    const imp = Object.assign(createSettler('imp', 1, impAt.x, impAt.y), { hp: 20 });
    const beast = Object.assign(createSettler('beast', 2, beastAt.x, beastAt.y), { hp: 20, petHunger: 1 });
    settlers = [imp, beast];
    corpses = [corpseAt(impAt), corpseAt(beastAt)];
    enemies = [];
    enemyTents = [];
    enemyRafts = [];
    portalQueue = [];
    stock.rawMeat = stock.food = 0;
    foodMix = {};
    run(5, { each: calm });
    const humanFaction = { corpses: corpses.length, rawMeat: stock.rawMeat };

    asFactions('demons', 'humans', `${seed}-demons`);
    buildings = [];
    const humanAt = nearHall(3, 3);
    const humanSoldier = Object.assign(createSettler('normal', 3, humanAt.x, humanAt.y), { weapon: 'sword', role: 'soldier' });
    const corpse = corpseAt(humanAt);
    settlers = [humanSoldier];
    corpses = [corpse];
    enemies = [];
    enemyTents = [];
    enemyRafts = [];
    portalQueue = [];
    stock.rawMeat = 0;
    run(5, { each: calm });
    const demonFaction = { corpseStillThere: corpses.includes(corpse), rawMeat: stock.rawMeat };
    back();
    return { humanFaction, demonFaction };
  }

  // Enemy demons and their beast recover fully on corpses
  function enemyDemonsEatCorpses({ seed = 'enemy-demon-corpse-meal' } = {}) {
    asFactions('humans', 'demons', seed);
    game.wavePreparation = null;
    const impAt = nearHall(8, 0), beastAt = nearHall(16, 0), raiderAt = nearHall(-8, 0), far = nearHall(-20, -20);
    const imp = createConfiguredEnemy(impAt, 'demon_imp');
    const beast = createConfiguredEnemy(beastAt, 'demon_beast');
    const raider = createConfiguredEnemy(raiderAt, 'raider');
    imp.hp = 10;
    beast.hp = 20;
    raider.hp = 10;
    imp.speed = beast.speed = raider.speed = 0;
    raider.damage = 0;
    settlers = [createSettler('normal', 1, far.x, far.y)];
    enemies = [imp, beast, raider];
    corpses = [
      { ...impAt, radius: 11, side: 'settler', kind: 'normal', age: 0 },
      { ...beastAt, radius: 11, side: 'settler', kind: 'normal', age: 0 },
      { ...raiderAt, radius: 11, side: 'settler', kind: 'normal', age: 0 }
    ];
    enemyTents = [];
    enemyRafts = [];
    portalQueue = [];
    run(4, { each: () => corpses.forEach(c => { c.age = 0; }) });
    const result = {
      impHealed: imp.hp === imp.maxHp,
      beastHealed: beast.hp === beast.maxHp,
      nonDemonUnhealed: raider.hp === 10,
      corpses: corpses.length
    };
    back();
    return result;
  }

  // The player's hellhound also heals fully after devouring a corpse
  function playerHellhoundHeals({ seed = 'player-hellhound-corpse-meal' } = {}) {
    asFactions('demons', 'humans', seed);
    const spot = nearHall(3, 3);
    const beast = Object.assign(createSettler('beast', 1, spot.x, spot.y), { hp: 10, petHunger: 1 });
    settlers = [beast];
    enemies = [];
    corpses = [corpseAt(spot)];
    run(4, { each: calm });
    const result = { healed: beast.hp === beast.maxHp, corpses: corpses.length };
    back();
    return result;
  }

  // A wounded demon eats an undead corpse; an extra one becomes rot in the demon food stock
  function eatAndButcherUndead({ seed = 'demon-undead-corpse' } = {}) {
    asFactions('demons', 'undead', seed);
    const small = Object.assign(corpseAt(nearHall(4, 3)), { kind: 'undead_zombie' });
    const big = Object.assign(corpseAt(nearHall(5, -2), true), { kind: 'undead_big_zombie' });
    const soldierUnit = soldier(1, big);
    const wounded = Object.assign(createSettler('imp', 2, small.x, small.y), { hp: 30 });
    settlers = [soldierUnit, wounded];
    corpses = [small, big];
    enemies = [];
    enemyTents = [];
    enemyRafts = [];
    portalQueue = [];
    stock.food = stock.rot = stock.rawMeat = 0;
    foodMix = {};
    let healed = false;
    run(12, { each: () => { calm(); healed ||= wounded.hp === wounded.maxHp; } });
    const result = {
      healed,
      corpses: corpses.length,
      food: stock.food,
      rotFood: foodMix.rot || 0,
      rotResource: stock.rot,
      rotIsFood: isFoodKind('rot')
    };
    back();
    return result;
  }

  // The den is the demons' home now (#250): room for 2 more; the circle is for sacrifices only
  function den({ seed = 'demon-den' } = {}) {
    asFactions('demons', 'humans', seed);
    const base = getMaxPop();
    placeBuilding('sacrifice_circle', nearHall(4, 0).x, nearHall(4, 0).y);
    const withCircle = getMaxPop();
    placeBuilding('demon_den', nearHall(-4, 0).x, nearHall(-4, 0).y);
    const r = { circle: withCircle - base, den: getMaxPop() - withCircle };
    back();
    return r;
  }

  // An enemy demon wave comes out of the portals a few at a time (batch every `seconds`), and the portals
  // open out of the base
  function portalBatches({ seed = 'demon-portal-batches' } = {}) {
    asFactions('humans', 'demons', seed);
    settlers = [];
    enemies = enemies.filter(en => !en.ancientStoneGolem); // (the ruins' golems: no part of a wave)
    const c = GAME_CONFIG.portalWave;
    waveNum = 30; // (a big one)
    startNextWave();
    const first = enemies.length, queued = portalQueue.length;
    run(c.seconds + 0.1, { holdWaves: true, each: calm });
    const second = enemies.length;
    run(c.seconds * Math.ceil(queued / c.batch) + 1, { each: calm });
    const outOfBase = enemyTents.every(t => Math.hypot(t.x - townHall.x, t.y - townHall.y) > getBaseRadius() + c.awayTiles * TILE_SIZE - 1);
    const r = { first: first <= c.batch && first > 0, queued: queued > 0, second: second > first && second <= first + c.batch, allOut: portalQueue.length === 0, outOfBase };
    back();
    return r;
  }

  // At a wave's end a soldier catches the badly wounded enemy and locks it in the free cage; left long
  // enough, it dies there, a corpse; eaten: a wounded demon whole again, the cage free
  function cage({ seed = 'demon-cage', eat = false } = {}) {
    asFactions('demons', 'humans', seed);
    const theCage = placeBuilding('cage', nearHall(-3, 2).x, nearHall(-3, 2).y);
    invalidateAllPaths();
    const s = soldier(1, nearHall(3, 1), { hp: 1e4, maxHp: 1e4 });
    settlers = [s];
    const en = createConfiguredEnemy(nearHall(5, 1), 'raider');
    Object.assign(en, { speed: 0, damage: 0, hp: en.maxHp * 0.15 });
    enemies = [en];
    let caught = false;
    run(15, { each: () => { calm(); waveTimer = 50; if (s.carrying && s.carrying.type === 'captive') caught = true; } });
    const r = { caught, inCage: !!theCage.captive, enemyGone: !enemies.includes(en) };
    if (eat) {
      const hungry = Object.assign(createSettler('imp', 2, nearHall(-1, 2).x, nearHall(-1, 2).y), { hp: 20 });
      settlers = [hungry];
      run(10, { each: calm });
      Object.assign(r, { whole: hungry.hp === hungry.maxHp, cageFree: !theCage.captive });
    } else {
      settlers = [];
      const n = corpses.length;
      for (let f = 0; f < (GAME_CONFIG.buildings.cage.cage.captiveSeconds + 1) * 60; f++) tickDemonCamp(1 / 60);
      Object.assign(r, { died: !theCage.captive && corpses.length === n + 1 });
    }
    back();
    return r;
  }

  return { demonButcher: butcher, demonEatFromPit: eatFromPit, demonCorpsesAfterWave: corpsesAfterWave,
    demonRetaliatesToDistantArcher: retaliatesToDistantArcher,
    demonForeignUnitsIgnoreCorpses: foreignUnitsIgnoreCorpses,
    demonEnemiesEatCorpses: enemyDemonsEatCorpses,
    demonPetHealsFromCorpse: playerHellhoundHeals,
    demonUndeadCorpses: eatAndButcherUndead,
    demonDen: den, demonPortalBatches: portalBatches, demonCage: cage };
})());
