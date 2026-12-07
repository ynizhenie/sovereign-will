// Gear picked up at and handed back to the town hall (#94)
Object.assign(window.sim, (() => {
  const { start, run, helpers: { makeSettler, clearResources, placeBuilding } } = window.sim;

  // An archer, a swordsman and a worker, all a way off the town hall. Orders one piece of gear with its
  // button and follows who gets it: not worn at once, worn once they've been to the town hall.
  function orderGearFor({ seed = 'gear-test', id, only }) {
    start(seed);
    clearResources();
    const hx = townHall.x, hy = townHall.y;
    const all = {
      archer: makeSettler(1, hx - 150, hy, { weapon: 'bow', role: 'archer', quiver: true, isPossessed: false }),
      soldier: makeSettler(2, hx + 150, hy, { weapon: 'sword', role: 'soldier' }),
      worker: makeSettler(3, hx, hy + 150)
    };
    settlers = only ? only.map(k => all[k]) : Object.values(all);
    selectedSettler = null;
    stock.iron = 20; stock.leather = 20; stock.wood = 20; stock.herbs = 10;
    const before = { iron: stock.iron, leather: stock.leather };
    if (GAME_CONFIG.gear[id].cost.iron) placeBuilding('smithy', hx + 15 - (hx % 30) + 90, hy + 15 - (hy % 30) + 90); // (#211)
    else window.sim.helpers.placeWorkshop(); // (#248)
    document.getElementById(`btn-${id}`).click();
    const wornAtOnce = Object.values(all).some(s => hasGear(s, id));
    const quiet = { each: () => {
      boars.length = 0;
      game.dayTime = 0;
      settlers.forEach(s => { s.hunger = 999; });
    } };
    run(45, quiet); // made (#211), into the store
    document.querySelector(`[data-item="gear:${id}"] .row-give`).click(); // handed out (#248)
    run(30, quiet); // then put on at the town hall
    const who = Object.keys(all).find(k => settlers.includes(all[k]) && hasGear(all[k], id)) || null;
    return { who, wornAtOnce, worn: !!who, maxHp: who ? all[who].maxHp : null,
      paid: { iron: before.iron - stock.iron, leather: before.leather - stock.leather }, stored: window.game.armory[`gear:${id}`] || 0 };
  }

  // A swordsman in armour: disarming the weapon keeps the armour; Take off armour hands it back
  function armorOff({ seed = 'armor-off-test' }) {
    start(seed);
    const s = makeSettler(1, townHall.x + 120, townHall.y, { weapon: 'sword', role: 'soldier' });
    settlers = [s];
    putOnGear(s, 'armor');
    stock.iron = 0;
    selectedSettler = s;
    disarmSettler('weapon');
    run(10);
    const afterDisarm = { armor: s.armor, maxHp: s.maxHp };
    orderGearOff('armor');
    run(10);
    return { afterDisarm, armor: s.armor, maxHp: s.maxHp, ironBack: stock.iron };
  }

  function equipmentOrdersAcrossWavePhases({ seed = 'equipment-wave-phases' } = {}) {
    start(seed);
    clearResources();
    game.gameMode = 'endless';
    const s = makeSettler(1, townHall.x, townHall.y, { weapon: 'sword', role: 'soldier' });
    settlers = [s];
    putOnGear(s, 'armor');
    selectedSettler = s;

    const preparingEnemy = createConfiguredEnemy({ x: townHall.x + 500, y: townHall.y }, 'raider');
    Object.assign(preparingEnemy, { fromWave: true, prepWave: game.waveNum, speed: 0, damage: 0 });
    enemies = [preparingEnemy];
    game.wavePreparation = { wave: game.waveNum, stage: 'gather' };
    waveTimer = 1;
    orderGearOff('armor');
    run(1 / 60, { holdWaves: false });
    const preparation = { armor: s.armor, pending: !!s.targetEquipment };

    game.wavePreparation = null;
    const attacker = createConfiguredEnemy({ x: townHall.x + 20, y: townHall.y }, 'raider');
    Object.assign(attacker, { fromWave: true, speed: 0, damage: 0 });
    enemies = [attacker];
    game.armory['weapons:bow'] = 1;
    const accepted = giveStoredTo(s, 'weapons', 'bow');
    damageSettler(s, 1, attacker);
    run(1 / 60);
    return {
      preparation,
      activeWave: { accepted, weapon: s.weapon, pending: !!s.targetEquipment, stored: game.armory['weapons:bow'] || 0 }
    };
  }

  function equipmentAtTownHall({ seed = 'equipment-at-town-hall' } = {}) {
    start(seed);
    clearResources();
    const settler = makeSettler(1, townHall.x + 150, townHall.y + 150);
    settlers = [settler];
    selectedSettler = settler;
    game.armory = { 'tools:axe': 1 };
    const accepted = giveStoredTo(settler, 'tools', 'axe');
    const quiet = { each: () => { settler.hunger = 999; } };
    run(20, quiet);
    const toolGiven = settler.tool === 'axe' && !settler.targetEquipment;
    putOnGear(settler, 'backpack');
    orderGearOff('backpack', true);
    run(20, quiet);
    return {
      accepted,
      toolGiven,
      equipmentOrderCleared: !settler.targetEquipment,
      gearRemoved: !settler.backpack,
      gearReturned: game.armory['gear:backpack'] === 1
    };
  }

  // A raider with a sword falls (its sword dropping whole): a worker picks the pile up, the sword goes into
  // the armory, and making a sword then takes it from there instead of the stock (#210)
  function lootToArmory({ seed = 'loot-armory' } = {}) {
    start(seed);
    clearResources();
    const loot = GAME_CONFIG.loot, chance = loot.itemChance, resourceChance = loot.resourceChance;
    loot.itemChance = 1;
    loot.resourceChance = 1;
    const en = createConfiguredEnemy({ x: townHall.x + 120, y: townHall.y + 40 }, 'raider');
    enemies = [en];
    en.hp = 0;
    removeDeadEnemies();
    loot.itemChance = chance;
    loot.resourceChance = resourceChance;
    const dropped = window.game.loot.some(pile => (pile.items || []).includes('weapons:sword'));
    const foodBefore = stock.food;
    settlers = [makeSettler(1, townHall.x + 60, townHall.y + 40)];
    // picked up, it's carried to the storage first, not in the armory at once (#261)
    let carried = null;
    run(15, { each: () => {
      settlers[0].hunger = 999;
      const c = settlers[0].carrying;
      if (carried === null && c && (c.items || [c]).some(i => i.type === 'armory:weapons:sword') && !window.game.armory['weapons:sword']) carried = true;
    } });
    const stored = window.game.armory['weapons:sword'] || 0;
    const foodCollected = stock.food > foodBefore;
    const wood = stock.wood = 0, stone = stock.stone = 0;
    craftWeapon('sword');
    return { dropped, picked: window.game.loot.length === 0, carried, stored, foodCollected, usedArmory: (window.game.armory['weapons:sword'] || 0) === stored - 1 && stock.wood === wood && stock.stone === stone,
      going: settlers[0].targetEquipment && settlers[0].targetEquipment.weapon };
  }

  function corpseResourcePriority({ seed = 'corpse-resource-priority' } = {}) {
    start(seed);
    clearResources();
    const worker = makeSettler(1, townHall.x + 60, townHall.y + 60, { tool: 'axe' });
    settlers = [worker];
    const tree = { x: townHall.x + 90, y: townHall.y + 60, hp: 100, maxHp: 100, isGrowing: false, priority: 0 };
    trees.push(tree);
    const itemChance = GAME_CONFIG.loot.itemChance, resourceChance = GAME_CONFIG.loot.resourceChance;
    try {
      GAME_CONFIG.loot.itemChance = 0;
      GAME_CONFIG.loot.resourceChance = 1;
      const enemy = createConfiguredEnemy({ x: townHall.x + 210, y: townHall.y + 60 }, 'raider');
      enemy.hp = 0;
      enemies = [enemy];
      removeDeadEnemies();
      const resource = window.game.loot.find(pile => pile.corpseDropAge !== undefined &&
        Object.values(pile.yield || {}).some(amount => amount > 0));
      run(0.05, { each: () => { worker.hunger = 999; } });
      return { corpseResourceExists: !!resource, pickedCorpseResource: worker.pickedRes === resource, treeUnpicked: worker.pickedRes !== tree };
    } finally {
      GAME_CONFIG.loot.itemChance = itemChance;
      GAME_CONFIG.loot.resourceChance = resourceChance;
    }
  }

  async function markedAllyItemLoot({ seed = 'marked-ally-item-loot', unavailable = 'sleeping' } = {}) {
    const [{ addCorpse }, { dropSettlerLoot }, { createSettlerTick }, { isFreeHands, pickResourceToHarvest }] = await Promise.all([
      import('/js/domains/conflict/combat/combat.rules.js'),
      import('/js/domains/colony/settlers/settlers.rules.js'),
      import('/js/domains/colony/settlers/settlers.behaviours.js'),
      import('/js/domains/economy/gathering/gathering.behaviours.js')
    ]);
    start(seed);
    clearResources();
    enemies = [];
    const worker = makeSettler(1, townHall.x + 60, townHall.y + 60, { tool: 'axe' });
    const unavailableWorker = makeSettler(2, townHall.x + 90, townHall.y + 60,
      unavailable === 'sleeping' ? { asleep: true } : { carrying: { type: 'wood', amount: 1, loads: 1 } });
    const fallen = makeSettler(3, townHall.x + 120, townHall.y + 60, { hp: 0, weapon: 'sword', tool: 'pickaxe' });
    settlers = [worker, unavailableWorker, fallen];
    game.loot = [];
    const itemChance = GAME_CONFIG.loot.itemChance;
    let corpse;
    try {
      GAME_CONFIG.loot.itemChance = 1;
      corpse = addCorpse(fallen, 'settler', fallen.type);
      dropSettlerLoot(fallen, corpse);
    } finally {
      GAME_CONFIG.loot.itemChance = itemChance;
    }
    const pile = game.loot.find(drop => drop.items?.includes('tools:pickaxe'));
    if (!pile) throw new Error('The fallen ally did not drop its pickaxe');
    pile.priority = 1;
    const tick = createSettlerTick(1 / 60);
    const picked = pickResourceToHarvest(worker, tick, true) === pile;
    return {
      marked: pile.priority > 0,
      inGame: game.loot.includes(pile),
      listed: tick.markedResources.includes(pile),
      kind: tick.resourceKind.get(pile),
      unavailableWorkerFree: isFreeHands(unavailableWorker),
      picked
    };
  }

  // Making things (#211, #248): no workshop, no axe; with one, an axe ordered is paid for, made there by a
  // worker (it fetches the materials, works a few seconds) and goes into the store, handed out from there;
  // an iron sword can't be ordered without a smithy, and with one it's made there
  function crafting({ seed = 'crafting' } = {}) {
    start(seed);
    clearResources();
    const w = makeSettler(1, townHall.x + 60, townHall.y + 60);
    settlers = [w];
    Object.assign(stock, { wood: 50, stone: 50, iron: 20 });
    window.game.armory = {};
    const noWorkshop = makeToStore('tools', 'axe') === false && window.game.craftOrders.length === 0 && stock.wood === 50;
    window.sim.helpers.placeWorkshop();
    makeToStore('tools', 'axe');
    const ordered = window.game.craftOrders.length === 1 && stock.wood === 45 && stock.stone === 45;
    let crafting = false, carriedBeforeStored = false;
    run(15, { each: () => {
      w.hunger = 999;
      if (w.activity === 'craftItem') crafting = true;
      if (w.carrying?.type === 'armory:tools:axe' && !window.game.armory['tools:axe']) carriedBeforeStored = true;
    } });
    const stored = window.game.armory['tools:axe'] === 1 && w.tool === 'none';
    giveStored('tools', 'axe');
    run(8, { each: () => { w.hunger = 999; } });
    const axe = w.tool === 'axe' && stored && noWorkshop;
    const noSmithy = craftWeapon('iron_sword') === false && window.game.craftOrders.length === 0 && stock.iron === 20;
    const g = getGridPos(townHall.x, townHall.y);
    const smithy = placeBuilding('smithy', (g.gx + 6) * TILE_SIZE + 15, g.gy * TILE_SIZE + 15);
    invalidateAllPaths();
    const w2 = makeSettler(2, townHall.x - 60, townHall.y + 60);
    settlers.push(w2);
    craftWeapon('iron_sword');
    let atSmithy = false;
    run(40, { each: () => { settlers.forEach(s => { s.hunger = 999; }); const o = window.game.craftOrders[0]; if (o && o.stage === 'work' && o.crafter && Math.hypot(o.crafter.x - smithy.x, o.crafter.y - smithy.y) < 50) atSmithy = true; } });
    giveStored('weapons', 'iron_sword');
    run(10, { each: () => { settlers.forEach(s => { s.hunger = 999; }); } });
    const sword = settlers.some(s => s.weapon === 'iron_sword');
    return { ordered, crafting, carriedBeforeStored, axe, noSmithy, atSmithy, sword };
  }

  // How long the making takes (#232, #248): an axe at a workshop half its time (2 s), an iron sword at the
  // smithy all of it (6 s); while working it's drawn making it, with the materials in its hands before
  function craftTimes({ seed = 'craft-times' } = {}) {
    start(seed);
    clearResources();
    const g = getGridPos(townHall.x, townHall.y);
    placeBuilding('smithy', (g.gx + 6) * TILE_SIZE + 15, g.gy * TILE_SIZE + 15);
    window.sim.helpers.placeWorkshop();
    invalidateAllPaths();
    const w = makeSettler(1, townHall.x + 60, townHall.y + 60);
    settlers = [w];
    Object.assign(stock, { wood: 50, stone: 50, iron: 20 });
    window.game.armory = {};
    const timeIt = order => {
      order();
      let work = 0, inHands = false, drawnMaking = false;
      run(20, { each: () => { w.hunger = 999; const o = window.game.craftOrders[0];
        if (o && o.stage === 'work') { work += 1 / 60; if (isCrafting(w)) drawnMaking = true; }
        if (o && o.stage === 'carry' && isCarryingInHands(w)) inHands = true; } });
      return { seconds: Math.round(work * 2) / 2, inHands, drawnMaking };
    };
    const axe = timeIt(() => assignTool('axe'));
    w.tool = 'none'; w.targetEquipment = null;
    const sword = timeIt(() => craftWeapon('iron_sword'));
    return { axe, sword };
  }

  function craftAfterCrafterLeaves({ seed = 'craft-after-crafter-leaves' } = {}) {
    start(seed);
    clearResources();
    const g = getGridPos(townHall.x, townHall.y);
    const workshop = window.sim.helpers.placeWorkshop();
    placeBuilding('smithy', (g.gx + 6) * TILE_SIZE + 15, g.gy * TILE_SIZE + 15);
    const first = makeSettler(1, workshop.x, workshop.y + 15);
    const second = makeSettler(2, workshop.x, workshop.y + 30);
    settlers = [first, second];
    Object.assign(stock, { leather: 24, iron: 3 });
    for (let i = 0; i < 4; i++) makeToStore('gear', 'leather_armor');
    makeToStore('gear', 'helmet');
    run(2.5, { each: () => { settlers.forEach(s => { s.hunger = 999; }); } });
    const assigned = window.game.craftOrders[0]?.crafter;
    if (assigned) assigned.isPossessed = true;
    run(45, { each: () => { settlers.forEach(s => { s.hunger = 999; }); } });
    return {
      assigned: assigned === first,
      releasedBundle: !assigned?.carrying?.forCraft,
      ordersLeft: window.game.craftOrders.length,
      leatherArmor: window.game.armory['gear:leather_armor'] || 0,
      helmets: window.game.armory['gear:helmet'] || 0,
      leather: stock.leather,
      iron: stock.iron
    };
  }

  return { craftAfterCrafterLeaves, craftTimes, crafting, lootToArmory, corpseResourcePriority, markedAllyItemLoot, orderGearFor, armorOff, equipmentAtTownHall, equipmentOrdersAcrossWavePhases };
})());
