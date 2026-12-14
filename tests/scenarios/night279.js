// The friend's batch of fixes (#279), part A2: the night and the AI
Object.assign(window.sim, (() => {
  const { start, helpers: { makeSettler, clearResources, placeBuilding } } = window.sim;
  const night = () => { const c = GAME_CONFIG.daytime; dayTime = c.morning + c.day + c.evening + 2; };
  const step = (seconds, each) => { for (let f = 0; f < seconds * 60; f++) { update(1 / 60); waveTimer = 999; if (each) each(); } };

  // A corpse by the tent: taken away before anyone sleeps there (8); asleep, the hurt mend (31)
  function corpseBySleep({ seed = 'corpse-sleep' } = {}) {
    start(seed); clearResources();
    settlers.length = 1;
    const s = settlers[0];
    const tent = placeBuilding('tent', townHall.x + 120, townHall.y + 15);
    s.x = tent.x + 40; s.y = tent.y;
    addCorpse({ x: tent.x + 20, y: tent.y + 30, radius: 10 }, 'enemy', 'raider');
    night();
    let carried = false;
    step(25, () => { if (s.carrying && s.carrying.type === 'corpse') carried = true; });
    const nearTent = game.corpses.filter(c => Math.hypot(c.x - tent.x, c.y - tent.y) < 90).length;
    const asleep = !!s.asleep;
    s.hp = 40;
    step(2);
    return { carried, nearTent, asleep, mended: s.hp > 40 };
  }

  // A torch post placed at night with every worker asleep: a soldier on watch builds it (9)
  function soldierTorch({ seed = 'soldier-torch' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    const w = makeSettler(600, townHall.x - 60, townHall.y + 50, {});
    const s1 = makeSettler(601, townHall.x + 40, townHall.y + 60, { weapon: 'sword', role: 'soldier' });
    const s2 = makeSettler(602, townHall.x + 60, townHall.y + 60, { weapon: 'sword', role: 'soldier' });
    settlers.push(w, s1, s2);
    stock.wood = 20;
    stock.torches = 2;
    night();
    step(8);
    const workerAsleep = !!w.asleep;
    const bp = createBuildingBlueprint('torch', townHall.x + 120, townHall.y + 75); bp.needs = { ...GAME_CONFIG.buildings.torch.cost }; blueprints.push(bp);
    const seen = new Set();
    step(25, () => { for (const o of [s1, s2]) seen.add(o.activity); });
    return { workerAsleep, soldierBuilt: seen.has('build') || seen.has('deliverMaterials'), torchUp: buildings.some(b => b.type === 'torch') };
  }

  // Ordered to work at night: a worker gets up for it, drowsy (half pace), and says it wants to sleep (14)
  function nightOrder({ seed = 'night-order' } = {}) {
    start(seed); clearResources();
    settlers.length = 1;
    const s = settlers[0];
    s.torchInHand = true;
    night();
    step(8);
    const sleptFirst = !!s.asleep;
    const bp = createBuildingBlueprint('wall_wood', townHall.x + 120, townHall.y - 75); bp.needs = { ...GAME_CONFIG.buildings.wall_wood.cost }; blueprints.push(bp);
    stock.wood = 20;
    let drowsy = false; const said = new Set();
    step(20, () => { if (s.drowsy) drowsy = true; if (s.say) said.add(s.say.text); });
    const built = buildings.some(b => b.type === 'wall_wood');
    step(6);
    return { sleptFirst, drowsy, said: t('voice.humans.sleepy').split('|').some(p => said.has(p)), built, backToSleep: !!s.asleep };
  }

  function nightBuildWaitsForMaterials({ seed = 'night-build-wait' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    const builder = makeSettler(9100, townHall.x + 180, townHall.y, { role: 'worker' });
    const carrier = makeSettler(9101, townHall.x + 180, townHall.y, { role: 'worker' });
    builder.torchInHand = true;
    const bp = createBuildingBlueprint('workshop', townHall.x + 180, townHall.y);
    bp.needs = { stone: 4 };
    bp.maxProgress = 1;
    blueprints.push(bp);
    carrier.carrying = { type: 'stone', amount: 4, forBlueprint: bp };
    settlers.push(builder, carrier);
    game.waveTimer = 999;
    night();
    resetTileIndex();
    game.pathTick++;
    step(1 / 60);
    const waitedAtBuild = builder.activity === 'build';
    step(2);
    return { waitedAtBuild, built: buildings.some(b => b.type === 'workshop') };
  }

  function nightBuildEscortedWithoutTorch({ seed = 'night-build-escort' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    stock.torches = 0;
    stock.wood = 0;
    const worker = makeSettler(9120, townHall.x + 20, townHall.y, { role: 'worker' });
    const watcher = makeSettler(9121, townHall.x + 30, townHall.y, { weapon: 'sword', role: 'soldier' });
    const escort = makeSettler(9122, townHall.x + 40, townHall.y, { weapon: 'sword', role: 'soldier' });
    settlers.push(worker, watcher, escort);
    game.waveTimer = 999;
    night();
    const reach = nightReach(worker);
    const bp = createBuildingBlueprint('wall_wood', townHall.x + reach + TILE_SIZE * 4, townHall.y);
    bp.needs = { wood: 1 };
    bp.maxProgress = 1;
    blueprints.push(bp);
    worker.carrying = { type: 'wood', amount: 1, forBlueprint: bp };
    resetTileIndex();
    game.pathTick++;
    step(1 / 60);
    const assignedAtStart = worker.escortId === escort.id && escort.escortingId === worker.id;
    let escorted = false, built = false, stable = true;
    let minGap = Infinity;
    for (let frame = 0; frame < 60 * 50 && !built; frame++) {
      update(1 / 60);
      waveTimer = 999;
      if (worker.escortId === escort.id && escort.escortingId === worker.id) {
        escorted = true;
        if (worker.x > townHall.x + reach) minGap = Math.min(minGap, Math.hypot(worker.x - escort.x, worker.y - escort.y));
        if (worker.asleep || bp.nightOrderBlocked) stable = false;
      }
      built = buildings.some(b => b.type === 'wall_wood');
    }
    return { outsideTorchRange: bp.x - townHall.x > reach, assignedAtStart, escorted, keptClear: Number.isFinite(minGap) && minGap > GAME_CONFIG.idle.guardRange * 0.5, stable, built };
  }

  function nightBuildSleepsWithoutTorchOrEscort({ seed = 'night-build-no-support' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    stock.torches = 0;
    stock.wood = 0;
    const worker = makeSettler(9130, townHall.x + 20, townHall.y, { role: 'worker' });
    settlers.push(worker);
    game.waveTimer = 999;
    night();
    const reach = nightReach(worker);
    const bp = createBuildingBlueprint('wall_wood', townHall.x + reach + TILE_SIZE * 4, townHall.y);
    bp.needs = { wood: 1 };
    blueprints.push(bp);
    worker.carrying = { type: 'wood', amount: 1, forBlueprint: bp };
    resetTileIndex();
    game.pathTick++;
    step(2);
    return {
      outsideTorchRange: bp.x - townHall.x > reach,
      asleep: worker.asleep,
      keptMaterials: worker.carrying?.forBlueprint === bp,
      blueprintStillWaiting: blueprints.includes(bp) && bp.needs.wood === 1
    };
  }

  function nightBuilderSkipsRaftFisher({ seed = 'night-builder-skips-raft-fisher' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    stock.torches = 0;
    const fisher = makeSettler(9142, townHall.x + 20, townHall.y, { role: 'worker', tool: 'rod' });
    fisher.bait = true;
    fisher.onRaft = true;
    const spot = { x: townHall.x + TILE_SIZE * 5, y: townHall.y, isFishing: true, fishCount: 2 };
    const raft = { x: spot.x, y: spot.y };
    fisher.raftTrip = { stage: 'working', raft };
    const worker = makeSettler(9143, townHall.x - 20, townHall.y, { role: 'worker', tool: 'axe' });
    settlers.push(fisher, worker);
    waterTiles.push(spot);
    const bp = createBuildingBlueprint('wall_wood', townHall.x + 60, townHall.y);
    bp.needs = {};
    blueprints.push(bp);
    game.waveTimer = 999;
    night();
    resetTileIndex();
    game.pathTick++;
    const tick = { dt: 1 / 60, isWaveActive: false, markedResources: [], resourceKind: new Map() };
    sleepAtNight(fisher, tick);
    sleepAtNight(worker, tick);
    return {
      fisherStayedFishing: !fisher.asleep && !fisher.drowsy && !fisher.nightResting,
      builderWoke: !worker.asleep && worker.drowsy,
      builderAssigned: worker.nightOrderTarget === bp,
      fisherNotAssigned: fisher.nightOrderTarget !== bp
    };
  }

  function nightCancelledOrderSleeps({ seed = 'night-cancelled-order' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    const worker = makeSettler(9103, townHall.x, townHall.y, { role: 'worker', tool: 'axe' });
    const tree = { x: townHall.x + 75, y: townHall.y, hp: 1000, maxHp: 1000, priority: 1, isGrowing: false };
    settlers.push(worker);
    trees.push(tree);
    game.waveTimer = 999;
    night();
    resetTileIndex();
    step(2);
    const wokeForOrder = !worker.asleep && worker.drowsy;
    trees.splice(trees.indexOf(tree), 1);
    resetTileIndex();
    step(8);
    return { wokeForOrder, sleptAfterOrderRemoved: !!worker.asleep && !worker.drowsy };
  }

  function nightGatheringOrderSleepsAfterDelivery({ seed = 'night-gathering-order-sleeps' } = {}) {
    const previousFaction = sides.player.faction;
    sides.player.faction = 'undead';
    start(seed); clearResources();
    settlers.length = 0;
    stock.wood = 0;
    const worker = makeSettler(9131, townHall.x + 40, townHall.y, { role: 'worker' });
    worker.asleep = true;
    const stick = { x: townHall.x + 80, y: townHall.y, hp: 1, maxHp: 1, priority: 1 };
    settlers.push(worker);
    sticks.push(stick);
    game.waveTimer = 999;
    night();
    resetTileIndex();
    let wokeForOrder = false, carriedLoad = false;
    step(20, () => {
      if (!worker.asleep && worker.drowsy) wokeForOrder = true;
      if (worker.carrying) carriedLoad = true;
    });
    const result = {
      wokeForOrder,
      carriedLoad,
      stickGathered: !sticks.includes(stick),
      delivered: stock.wood > 0,
      asleepAfterDelivery: worker.asleep && !worker.drowsy
    };
    sides.player.faction = previousFaction;
    return result;
  }

  async function nightEscortedOrderSleeps({ seed = 'night-escorted-order' } = {}) {
    const check = async inactive => {
      start(`${seed}-${inactive ? 'inactive' : 'removed'}`); clearResources();
      settlers.length = 0;
      stock.torches = 0;
      const watch = makeSettler(9110, townHall.x + 450, townHall.y, { weapon: 'sword', role: 'soldier' });
      const worker = makeSettler(9111, townHall.x + 500, townHall.y, { role: 'worker', tool: 'axe' });
      const guard = makeSettler(9112, worker.x + 20, worker.y, { weapon: 'sword', role: 'soldier' });
      const tree = { x: worker.x + 60, y: worker.y, hp: 1000, maxHp: 1000, priority: 1, isGrowing: false };
      settlers.push(watch, worker, guard);
      trees.push(tree);
      game.waveTimer = 999;
      night();
      resetTileIndex();
      step(2);
      const assignedEscort = worker.escortId === guard.id && guard.escortingId === worker.id;
      if (inactive) {
        settlers.splice(settlers.indexOf(watch), 1);
        settlers.splice(settlers.indexOf(guard), 1);
        worker.escortId = null;
        guard.escortingId = null;
        tree.nightOrderBlocked = true;
      }
      else {
        const { setResourcePriority } = await import('/js/domains/economy/gathering/index.js');
        setResourcePriority(tree, 0);
      }
      resetTileIndex();
      step(20);
      return {
        assignedEscort,
        slept: !!worker.asleep && !worker.drowsy,
        escortReleased: worker.escortId == null && guard.escortingId == null
      };
    };
    return { removed: await check(false), inactive: await check(true) };
  }

  async function nightMovementPace({ seed = 'night-movement-pace' } = {}) {
    const { moveEntityTowards } = await import('/js/engine/movement/index.js');
    const { nightTravelPace } = await import('/js/domains/colony/settlers/index.js');
    const { idlePastime } = await import('/js/domains/colony/settlers/settlers.idle.js');
    start(seed); clearResources();
    settlers.length = 0;
    const normal = makeSettler(9104, townHall.x - 100, townHall.y - 90, { role: 'worker', tool: 'axe' });
    const drowsy = makeSettler(9105, townHall.x - 100, townHall.y + 90, { role: 'worker', tool: 'axe', drowsy: true });
    settlers.push(normal, drowsy);
    const step = 1 / 60;
    moveEntityTowards(normal, normal.x + 100, normal.y, normal.speed, false, step);
    moveEntityTowards(drowsy, drowsy.x + 100, drowsy.y, drowsy.speed, false, step * GAME_CONFIG.daytime.drowsyPace);
    const normalDistance = Math.hypot(normal.aimVx, normal.aimVy);
    const drowsyDistance = Math.hypot(drowsy.aimVx, drowsy.aimVy);

    night();
    const watch = makeSettler(9106, townHall.x + 480, townHall.y, { weapon: 'sword', role: 'soldier' });
    const worker = makeSettler(9107, townHall.x + 500, townHall.y, { role: 'worker', tool: 'axe' });
    const guard = makeSettler(9108, worker.x + 10, worker.y, { weapon: 'sword', role: 'soldier' });
    worker.escortId = guard.id;
    guard.escortingId = worker.id;
    settlers = [watch, worker, guard];
    const torchWorker = makeSettler(9109, townHall.x + 500, townHall.y + 50, { role: 'worker', tool: 'axe' });
    torchWorker.torchInHand = true;
    const escortPace = nightTravelPace(worker), guardPace = nightTravelPace(guard);
    const torchPace = nightTravelPace(torchWorker);
    worker.drowsy = true;
    guard.speed = worker.speed * 0.7;
    worker.x = townHall.x + 11.5 * TILE_SIZE;
    worker.y = townHall.y + TILE_SIZE / 2;
    guard.x = worker.x - GAME_CONFIG.idle.guardRange - 3 * TILE_SIZE;
    guard.y = worker.y;
    const markedTree = { x: worker.x + 150, y: worker.y, hp: 10000, maxHp: 10000, priority: 1, isGrowing: false };
    trees.push(markedTree);
    worker.nightTravelPace = nightTravelPace(worker);
    guard.nightTravelPace = nightTravelPace(guard);
    worker.path = guard.path = null;
    worker.pathTarget = guard.pathTarget = null;
    const pace = GAME_CONFIG.daytime.drowsyPace;
    const escortTick = {
      dt: step, isWaveActive: false, markedResources: [markedTree], resourceKind: new Map([[markedTree, 'tree']])
    };
    // The guard accelerates smoothly. Compare its steady pace once both are moving.
    let workerStep = 0, guardStep = 0;
    for (let frame = 0; frame < 35; frame++) {
      game.pathTick++;
      const workerBefore = { x: worker.x, y: worker.y }, guardBefore = { x: guard.x, y: guard.y };
      moveEntityTowards(worker, markedTree.x, markedTree.y, worker.speed, false, step * pace);
      escortSettler(guard, escortTick);
      workerStep = Math.hypot(worker.x - workerBefore.x, worker.y - workerBefore.y);
      guardStep = Math.hypot(guard.x - guardBefore.x, guard.y - guardBefore.y);
    }
    const escortSpeedMatchesWorker = workerStep > 0 && Math.abs(workerStep - guardStep) < 0.01;

    guard.x = townHall.x + 100;
    guard.y = townHall.y + 180;
    guard.escortingId = null;
    guard.drowsy = false;
    guard.nightTravelPace = 1;
    guard.idle = { act: 'patrolEdge', left: 100, spot: null, partnerId: null, angle: 0, progress: { x: guard.x, y: guard.y } };
    const patrolStart = { x: guard.x, y: guard.y };
    dayTime = GAME_CONFIG.daytime.morning;
    idlePastime(guard, { dt: step });
    const dayPatrolDistance = Math.hypot(guard.x - patrolStart.x, guard.y - patrolStart.y);
    guard.x = patrolStart.x; guard.y = patrolStart.y; guard.path = null; guard.pathTarget = null;
    guard.idle = { act: 'patrolEdge', left: 100, spot: null, partnerId: null, angle: 0, progress: { x: guard.x, y: guard.y } };
    night();
    idlePastime(guard, { dt: step });
    const nightPatrolDistance = Math.hypot(guard.x - patrolStart.x, guard.y - patrolStart.y);
    return {
      movementUnchanged: Math.abs(normalDistance - drowsyDistance) < 0.01,
      torchTravelSlowed: torchPace === GAME_CONFIG.daytime.drowsyPace,
      escortPairTravelSlowed: escortPace === GAME_CONFIG.daytime.drowsyPace && guardPace === GAME_CONFIG.daytime.drowsyPace,
      escortSpeedMatchesWorker,
      patrolSlowerAtNight: nightPatrolDistance > 0 && nightPatrolDistance < dayPatrolDistance
    };
  }

  // Awake at night, hunger at half the rate (16); a soldier on watch cooks at the fire (15)
  function nightHunger({ seed = 'night-hunger' } = {}) {
    start(seed);
    const s = settlers[0];
    s.isPossessed = true; s.hunger = 30; dayTime = GAME_CONFIG.daytime.morning + 5;
    step(4);
    const day = 30 - s.hunger;
    s.hunger = 30; night();
    step(4);
    const nightRate = 30 - s.hunger;
    s.isPossessed = false;
    return { ratio: nightRate / day };
  }

  // An enemy tent still up at night: the soldiers stay up and go and break it (17)
  function nightTent({ seed = 'night-tent' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    for (let i = 0; i < 2; i++) settlers.push(makeSettler(700 + i, townHall.x + 40 * i, townHall.y + 60, { weapon: 'sword', role: 'soldier' }));
    enemyTents.push({ x: townHall.x + 300, y: townHall.y, hp: 60, maxHp: 60, waveActive: true, summonTimer: 0, summonsLeft: 0 });
    stock.firewood = 10;
    night();
    step(40, () => {});
    return { tentsLeft: enemyTents.length, asleep: settlers.filter(s => s.asleep).length };
  }

  // A medic hurt, no one else: it heals itself (21); a torch held, a weapon in the other hand: the torch goes
  // to its side in a fight (30)
  function medicSelf({ seed = 'medic-self' } = {}) {
    start(seed); clearResources();
    settlers.length = 1;
    const m = settlers[0];
    m.tool = 'medbag'; m.bagHerbs = 3; m.hp = 40; m.role = 'worker';
    const en = createConfiguredEnemy({ x: townHall.x + 400, y: townHall.y + 300 }, 'raider'); en.fromWave = true; en.speed = 0; enemies.push(en);
    step(6);
    return { hp: m.hp };
  }

  // At night a soldier on watch cooks at the fire (15)
  function nightCook({ seed = 'night-cook' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    for (let i = 0; i < 2; i++) settlers.push(makeSettler(600 + i, townHall.x - 40 + i * 30, townHall.y + 60, { weapon: 'sword', role: 'soldier' }));
    const fire = placeBuilding('campfire', townHall.x + 90, townHall.y + 15); fire.fuelLeft = 5;
    stock.rawMeat = 10; stock.food = 0; stock.firewood = 20;
    night();
    step(20);
    return { food: stock.food };
  }

  // A worker without a torch borrows an off-watch soldier; ending the escort releases both sides.
  function nightEscort({ seed = 'night-escort' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    const worker = makeSettler(9100, townHall.x + 500, townHall.y + 500, { role: 'worker', tool: 'axe', drowsy: true });
    const watch = makeSettler(9101, worker.x + 20, worker.y, { weapon: 'sword', role: 'soldier' });
    const guard = makeSettler(9102, worker.x + 40, worker.y, { weapon: 'sword', role: 'soldier' });
    guard.asleep = true;
    const tree = { x: worker.x + 50, y: worker.y, hp: 10000, maxHp: 10000, priority: 1, isGrowing: false };
    settlers.push(worker, watch, guard);
    trees.push(tree);
    stock.torches = 0;
    game.waveTimer = 999;
    night();
    says(watch, 'hired', true);
    const pickedOffWatchGuard = findEscort(worker) === guard;
    const rejectsFighterAsTarget = findEscort(guard) === null;
    const tick = { dt: 1 / 60, isWaveActive: false, markedResources: [tree], resourceKind: new Map([[tree, 'tree']]) };
    const assigned = fetchNightTorch(worker, tick);
    escortSettler(guard, tick);
    const escortWoke = !guard.asleep;
    const escortedCanReach = !Number.isFinite(nightReach(worker, tree));
    const fighterStillLimited = Number.isFinite(nightReach(guard));
    escortSettler(guard, { ...tick, isWaveActive: true });
    return {
      pickedOffWatchGuard, rejectsFighterAsTarget, assigned, escortWoke, escortedCanReach, fighterStillLimited,
      saidOnStart: t('voice.humans.nightEscort').split('|').includes(guard.say && guard.say.text),
      releasedBoth: worker.escortId == null && guard.escortingId == null,
      reachRestrictedAgain: Number.isFinite(nightReach(worker, tree))
    };
  }

  function nightWaveAlertDoesNotAssignUnneededEscort({ seed = 'night-wave-no-escort' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    stock.torches = 0;
    const worker = makeSettler(9130, townHall.x + 500, townHall.y + 500, { role: 'worker' });
    const watch = makeSettler(9131, worker.x + 20, worker.y, { weapon: 'sword', role: 'soldier' });
    const guard = makeSettler(9132, worker.x + 40, worker.y, { weapon: 'sword', role: 'soldier' });
    settlers.push(worker, watch, guard);
    game.waveTimer = 1;
    night();
    const tick = { dt: 1 / 60, isWaveActive: false, markedResources: [], resourceKind: new Map() };
    const availableGuard = findEscort(worker) === guard;
    const assigned = fetchNightTorch(worker, tick);
    return {
      availableGuard,
      assigned,
      noEscortAssigned: worker.escortId == null && guard.escortingId == null,
      guardDidNotSpeak: !guard.say
    };
  }

  async function nightMarkedOrderWakesSleepingEscort({ seed = 'night-marked-wakes-escort' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    stock.torches = 0;
    const worker = makeSettler(9120, townHall.x + 20, townHall.y, { role: 'worker', tool: 'axe' });
    const guard = makeSettler(9121, townHall.x + 500, townHall.y, { weapon: 'sword', role: 'soldier' });
    guard.asleep = true;
    game.waveTimer = 999;
    night();
    const torchReach = nightReach(worker, { x: townHall.x + 1000, y: townHall.y });
    const tree = { x: townHall.x + torchReach + TILE_SIZE * 4, y: townHall.y, hp: 10000, maxHp: 10000, priority: 0, isGrowing: false };
    const boar = { x: tree.x + 35, y: tree.y, hp: 10000, maxHp: 10000, priority: 1,
      wanderTimer: 99, wanderInterval: 99, targetX: tree.x + 35, targetY: tree.y };
    settlers.push(worker, guard);
    trees.push(tree);
    boars.push(boar);
    game.selectedSettler = null;
    game.selectedGroup = [];
    const guardStartedOutsideEscortRange = guard.x - worker.x > ((GAME_CONFIG.idle && GAME_CONFIG.idle.guardRange) || 120) * 2;
    resetTileIndex();
    game.buildMode = 'interact';
    mouse.x = tree.x;
    mouse.y = tree.y;
    const { handleCanvasClick } = await import('/js/ui/map-input.js');
    handleCanvasClick();
    const markedWithoutSelection = tree.priority > 0 && game.selectedSettler === null;
    let assignedOnce = false, assignmentLost = false;
    step(8, () => {
      if (worker.escortId === guard.id && guard.escortingId === worker.id) assignedOnce = true;
      else if (assignedOnce) assignmentLost = true;
    });
    return {
      escortAssigned: worker.escortId === guard.id && guard.escortingId === worker.id,
      escortWasOnWatch: onWatch(guard),
      markedWithoutSelection,
      guardStartedOutsideEscortRange,
      guardAwake: !guard.asleep,
      guardActivity: guard.activity,
      workerWorking: tree.hp < tree.maxHp,
      escortStayedAssigned: assignedOnce && !assignmentLost,
      guardDidNotHunt: boar.hp === boar.maxHp,
      notBlocked: !tree.nightOrderBlocked
    };
  }

  function nightMultipleMarksReserveOneEscort({ seed = 'night-multiple-marks-one-escort' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    stock.torches = 0;
    const workers = [
      makeSettler(9126, townHall.x + 20, townHall.y, { role: 'worker', tool: 'axe' }),
      makeSettler(9127, townHall.x - 20, townHall.y, { role: 'worker', tool: 'axe' })
    ];
    const guard = makeSettler(9128, townHall.x + 40, townHall.y, { weapon: 'sword', role: 'soldier' });
    settlers.push(...workers, guard);
    game.waveTimer = 999;
    night();
    const reach = nightReach(workers[0], { x: townHall.x + 1000, y: townHall.y });
    const resources = [0, 1, 2].map(i => ({
      x: townHall.x + reach + TILE_SIZE * (4 + i * 2),
      y: townHall.y,
      hp: 10000,
      maxHp: 10000,
      priority: 1,
      isGrowing: false
    }));
    trees.push(...resources);
    resetTileIndex();

    let previous = null, stable = true;
    step(8, () => {
      const current = workers.map(worker => worker.nightOrderTarget || null);
      if (previous && current.some((target, i) => target !== previous[i])) stable = false;
      previous = current;
    });
    const assigned = workers.map(worker => worker.nightOrderTarget).filter(target => resources.includes(target));
    return {
      assignedTargets: assigned.length,
      distinctTargets: new Set(assigned).size,
      blockedMarks: resources.filter(resource => resource.nightOrderBlocked).length,
      stable,
      oneEscort: workers.filter(worker => worker.escortId === guard.id).length === 1 &&
        workers.some(worker => worker.id === guard.escortingId && worker.escortId === guard.id)
    };
  }

  async function nightSelectedResourceOrder({ seed = 'night-selected-resource-order' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    stock.torches = 0;
    const worker = makeSettler(9140, townHall.x + 20, townHall.y, { role: 'worker', tool: 'axe' });
    const escort = makeSettler(9141, townHall.x + 40, townHall.y, { weapon: 'sword', role: 'soldier' });
    escort.asleep = true;
    settlers.push(worker, escort);
    game.selectedSettler = worker;
    game.selectedGroup = [];
    game.waveTimer = 999;
    night();
    game.wasNight = true;
    worker.torchNight = game.nightId;
    const escortWasOnWatch = onWatch(escort);
    const torchReach = nightReach(worker, { x: townHall.x + 1000, y: townHall.y });
    const targetX = townHall.x + torchReach + TILE_SIZE * 4;
    const tree = { x: targetX, y: townHall.y, hp: 100000, maxHp: 100000, priority: 0, isGrowing: false };
    trees.push(tree);
    resetTileIndex();
    game.buildMode = 'interact';
    mouse.x = tree.x;
    mouse.y = tree.y;
    const { handleCanvasClick } = await import('/js/ui/map-input.js');
    handleCanvasClick();
    const accepted = worker.order?.kind === 'harvest' && worker.order.target === tree;
    let escortAssigned = false;
    step(45, () => {
      if (worker.escortId === escort.id && escort.escortingId === worker.id) escortAssigned = true;
    });
    return {
      accepted,
      outsideTorchRange: targetX - townHall.x > torchReach,
      escortAssigned: escortAssigned && worker.escortId === escort.id && escort.escortingId === worker.id,
      escortWasOnWatch,
      escortAwake: !escort.asleep,
      worked: tree.hp < tree.maxHp,
      stayedPersonal: tree.priority === 0
    };
  }

  async function nightSelectedMoveOrder({ seed = 'night-selected-move-order' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    stock.torches = 0;
    const worker = makeSettler(9150, townHall.x + 20, townHall.y, { role: 'worker' });
    const escort = makeSettler(9151, townHall.x + 40, townHall.y, { weapon: 'sword', role: 'soldier' });
    escort.asleep = true;
    settlers.push(worker, escort);
    game.selectedSettler = worker;
    game.selectedGroup = [];
    game.waveTimer = 999;
    night();
    game.wasNight = true;
    worker.torchNight = game.nightId;
    const escortWasOnWatch = onWatch(escort);
    const torchReach = nightReach(worker, { x: townHall.x + 1000, y: townHall.y });
    const target = { x: townHall.x + torchReach + TILE_SIZE * 4, y: townHall.y };
    game.buildMode = 'interact';
    mouse.x = target.x;
    mouse.y = target.y;
    const { handleCanvasClick } = await import('/js/ui/map-input.js');
    handleCanvasClick();
    const accepted = worker.orderSpot?.x === target.x && worker.orderSpot?.y === target.y;
    resetTileIndex();
    let escortAssigned = false;
    step(30, () => {
      if (worker.escortId === escort.id && escort.escortingId === worker.id) escortAssigned = true;
    });
    return {
      accepted,
      outsideTorchRange: target.x - townHall.x > torchReach,
      escortAssigned: escortAssigned && worker.escortId === escort.id && escort.escortingId === worker.id,
      escortWasOnWatch,
      escortAwake: !escort.asleep,
      movedTowardOrder: worker.x > townHall.x + 100
    };
  }

  async function nightMarkedBoarWakesSoldierOutsideTorchRange({ seed = 'night-marked-boar-wakes-soldier' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    boars.length = 0;
    stock.torches = 0;
    const watch = makeSettler(9130, townHall.x + 280, townHall.y + 20, { weapon: 'sword', role: 'soldier' });
    const hunter = makeSettler(9131, townHall.x + 300, townHall.y + 20, { weapon: 'sword', role: 'soldier' });
    const boar = { x: townHall.x + 305, y: townHall.y + 20, hp: 100, maxHp: 100, priority: 1, nightOrderBlocked: true };
    settlers.push(watch, hunter);
    boars.push(boar);
    game.waveTimer = 999;
    night();
    resetTileIndex();
    const { nightReach } = await import('/js/domains/colony/settlers/index.js');
    let hunterWoke = false;
    step(3, () => {
      if (!hunter.asleep && hunter.drowsy && hunter.markTarget === boar) hunterWoke = true;
    });
    const range = nightReach(hunter, boar);
    return {
      outsideTorchRange: range !== Infinity && Math.hypot(boar.x - townHall.x, boar.y - townHall.y) > range,
      hunterWoke,
      boarMarkedAvailable: !boar.nightOrderBlocked,
      boarHurt: boar.hp < boar.maxHp,
      watcherDidNotHunt: watch.huntingBoar !== boar
    };
  }

  function nightTorchReturnsWhenOrderEnds({ seed = 'night-torch-return' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    stock.torches = 0;
    stock.wood = 20;
    townHall.store = townHall.store || {};
    townHall.store.torches = 0;
    const worker = makeSettler(9126, townHall.x, townHall.y, { role: 'worker', tool: 'axe', torchInHand: true });
    worker.torchReturnStorage = { x: townHall.x, y: townHall.y };
    const blueprint = createBuildingBlueprint('wall_wood', townHall.x + 150, townHall.y);
    blueprint.needs = { ...GAME_CONFIG.buildings.wall_wood.cost };
    settlers.push(worker);
    blueprints.push(blueprint);
    game.waveTimer = 999;
    night();
    resetTileIndex();
    step(1);
    const keptForOrder = worker.torchInHand && blueprints.includes(blueprint);
    blueprints.splice(blueprints.indexOf(blueprint), 1);
    resetTileIndex();
    step(8);
    return {
      keptForOrder,
      returnedToStock: !worker.torchInHand && stock.torches === 1,
      returnedToSource: townHall.store.torches === 1,
      asleepAfterReturn: !!worker.asleep
    };
  }

  function sleepingWorkerCraftsTorchAtNight({ seed = 'night-torch-craft-wakes-worker' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    stock.wood = 20;
    stock.rope = 20;
    stock.torches = 0;
    const worker = makeSettler(9127, townHall.x, townHall.y, { role: 'worker' });
    worker.asleep = true;
    settlers.push(worker);
    game.wasNight = true;
    night();
    craftRecipe('torch');
    const assigned = game.craftOrders.some(order => order.for === worker);
    let wokeToCraft = false;
    step(30, () => {
      if (!worker.asleep && game.craftOrders.some(order => order.for === worker)) wokeToCraft = true;
    });
    return {
      assigned,
      wokeToCraft,
      crafted: stock.torches > 0,
      asleepAfterCraft: worker.asleep && !game.craftOrders.some(order => order.for === worker)
    };
  }

  function undeadWorkerCraftsUnassignedRecipeAtNight({ seed = 'night-undead-craft-wakes-worker' } = {}) {
    const previousFaction = sides.player.faction;
    sides.player.faction = 'undead';
    start(seed); clearResources();
    settlers.length = 0;
    stock.wood = 20;
    stock.firewood = 0;
    const worker = makeSettler(9130, townHall.x, townHall.y, { role: 'worker', tool: 'axe' });
    worker.asleep = true;
    settlers.push(worker);
    game.wasNight = true;
    night();
    craftRecipe('firewood');
    let assigned = false, wokeToCraft = false;
    step(30, () => {
      if (game.craftOrders.some(order => order.crafter === worker)) {
        assigned = true;
        if (!worker.asleep) wokeToCraft = true;
      }
    });
    const result = {
      assigned,
      wokeToCraft,
      crafted: stock.firewood > 0,
      asleepAfterCraft: worker.asleep && !game.craftOrders.some(order => order.crafter === worker)
    };
    sides.player.faction = previousFaction;
    return result;
  }

  function nightBlockedMarkDoesNotKeepWaking({ seed = 'night-blocked-mark-stays-asleep' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    stock.torches = 0;
    const worker = makeSettler(9125, townHall.x, townHall.y, { role: 'worker', tool: 'axe', drowsy: true });
    const tree = { x: townHall.x + 300, y: townHall.y, hp: 10000, maxHp: 10000, priority: 1, isGrowing: false };
    settlers.push(worker);
    trees.push(tree);
    game.waveTimer = 999;
    night();
    resetTileIndex();
    let hasSlept = false, wakesAfterSleep = 0;
    step(8, () => {
      if (worker.asleep) hasSlept = true;
      else if (hasSlept) wakesAfterSleep++;
    });
    return {
      blocked: tree.nightOrderBlocked === true,
      asleep: !!worker.asleep,
      treeUntouched: tree.hp === tree.maxHp,
      wakesAfterSleep
    };
  }

  // An impossible marked job stays visible, is disabled for workers until dawn, and remains removable by tapping.
  async function nightBlockedMark({ seed = 'night-blocked-mark' } = {}) {
    start(seed); clearResources();
    settlers.length = 0;
    stock.torches = 0;
    const worker = makeSettler(9200, townHall.x, townHall.y, { role: 'worker', tool: 'axe', drowsy: true });
    const tree = { x: townHall.x + 300, y: townHall.y, hp: 100, maxHp: 100, priority: 1, isGrowing: false };
    settlers.push(worker);
    trees.push(tree);
    game.waveTimer = 999;
    night();
    resetTileIndex();
    step(1);
    const blocked = tree.nightOrderBlocked === true && tree.priority === 1;
    const inactiveForWorker = worker.markTarget !== tree && tree.hp === 100;
    const { ctx } = await import('/js/engine/platform/index.js');
    const { drawPriorityMarks } = await import('/js/domains/economy/gathering/index.js');
    const strokeRect = ctx.strokeRect;
    let frameColor = null;
    ctx.strokeRect = function (x, y, width, height) {
      if (x === tree.x - 15 && y === tree.y - 15) frameColor = this.strokeStyle;
      return strokeRect.call(this, x, y, width, height);
    };
    drawPriorityMarks();
    ctx.strokeRect = strokeRect;

    game.selectedSettler = worker;
    worker.x = tree.x;
    worker.y = tree.y;
    game.buildMode = 'interact';
    mouse.x = tree.x;
    mouse.y = tree.y;
    const { handleCanvasClick } = await import('/js/ui/map-input.js');
    handleCanvasClick();
    const removedByTap = tree.priority === 0 && !tree.nightOrderBlocked;
    let drawnAfterRemoval = false;
    ctx.strokeRect = function (x, y, width, height) {
      if (x === tree.x - 15 && y === tree.y - 15) drawnAfterRemoval = true;
      return strokeRect.call(this, x, y, width, height);
    };
    drawPriorityMarks();
    ctx.strokeRect = strokeRect;

    tree.priority = 1;
    tree.unreachableOrderBlocked = true;
    handleCanvasClick();
    const unreachableRemovedByTap = tree.priority === 0 && !tree.unreachableOrderBlocked;

    tree.priority = 1;
    tree.nightOrderBlocked = true;
    game.wasNight = true;
    dayTime = GAME_CONFIG.daytime.morning + 1;
    const { tickNight } = await import('/js/domains/colony/settlers/index.js');
    tickNight();
    return {
      blocked,
      grayFrame: frameColor === '#7f8c8d',
      inactiveForWorker,
      removedByTap,
      disappearedOnNextDraw: !drawnAfterRemoval,
      unreachableRemovedByTap,
      clearedAtDawn: !tree.nightOrderBlocked
    };
  }

  return { nightCook, corpseBySleep, soldierTorch, nightOrder, nightBuildWaitsForMaterials, nightBuildEscortedWithoutTorch, nightBuildSleepsWithoutTorchOrEscort, nightBuilderSkipsRaftFisher, nightCancelledOrderSleeps, nightGatheringOrderSleepsAfterDelivery, nightEscortedOrderSleeps, nightMovementPace, nightHunger, nightTent, medicSelf, nightEscort, nightWaveAlertDoesNotAssignUnneededEscort, nightMarkedOrderWakesSleepingEscort, nightMultipleMarksReserveOneEscort, nightSelectedResourceOrder, nightSelectedMoveOrder, nightMarkedBoarWakesSoldierOutsideTorchRange, nightTorchReturnsWhenOrderEnds, sleepingWorkerCraftsTorchAtNight, undeadWorkerCraftsUnassignedRecipeAtNight, nightBlockedMarkDoesNotKeepWaking, nightBlockedMark };
})());
