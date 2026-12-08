Object.assign(window.sim, (() => {
  const { start, helpers: { clearResources, placeBuilding } } = window.sim;

  function traderPassesPlayerDoor({ seed = 'trader-player-door' } = {}) {
    start(seed);
    clearResources();
    buildings = [];
    const door = placeBuilding('door', townHall.x + 180, townHall.y + 180);
    invalidateAllPaths();
    const trader = { x: door.x - 60, y: door.y, radius: 8, speed: 1 };
    const targetX = door.x + 60;
    for (let i = 0; i < 180; i++) moveEntityTowards(trader, targetX, door.y, trader.speed, false, 1 / 60);
    return { passedDoor: trader.x > targetX - 1 };
  }

  function traderArrivalIsSeeded({ seed = 'trader-seed' } = {}) {
    const visit = () => {
      start(seed);
      game.nightId = 1;
      game.dayTime = 0;
      game.traderLastVisitNightId = 0;
      game.waveTimer = 600;
      tickTrader(1 / 60);
      if (!trader) return null;
      return {
        status: trader.status,
        x: trader.x,
        y: trader.y,
        color: trader.color,
        freeColor: trader.color !== sides.player.color && trader.color !== sides.enemy.color,
        faction: trader.faction,
        sameFaction: trader.faction === getPlayerFaction().id,
        hp: trader.hp,
        maxHp: trader.maxHp,
        look: trader.look,
        seaPath: trader.seaPath,
        offers: trader.offers
      };
    };
    const first = visit();
    const second = visit();
    return { spawned: !!first, sameSeed: JSON.stringify(first) === JSON.stringify(second), first };
  }

  function traderTradePausesAndPays({ seed = 'trader-trade' } = {}) {
    start(seed);
    stock.wood = 30.75;
    stock.stone = 20;
    stock.iron = 5;
    game.coins = 30;
    game.nightId = 1;
    game.dayTime = 0;
    game.traderLastVisitNightId = 0;
    game.waveTimer = 600;
    tickTrader(1 / 60);
    trader.status = 'waiting';
    trader.x = townHall.x + 120;
    trader.y = townHall.y;
    trader.packSpot = { x: trader.x + 24, y: trader.y };
    trader.offers = [
      { id: 'katana', goods: 'weapon', itemId: 'katana', amount: 1, remaining: 1, cost: { coins: 12 },
        originalCost: { coins: 15 }, discountPercent: 20 },
      { id: 'food', goods: 'food', itemId: 'berries', amount: 4, remaining: 1, cost: { coins: 5 } }
    ];
    const bodyClickRejected = !traderTapped(trader.x, trader.y);
    const opened = traderTapped(trader.packSpot.x, trader.packSpot.y);
    const displayedCoinsOnOpen = document.getElementById('trader-coins')?.textContent;
    const displayedKatanaCost = document.querySelector('[data-trade-offer="katana"]')?.closest('.trader-offer')?.querySelector('.trader-offer-cost');
    const pausedWithoutMenu = game.isPaused && document.getElementById('pause-menu').hidden;
    const katanaBought = tradeTraderOffer('katana');
    const duplicateRejected = !tradeTraderOffer('katana');
    const berriesBefore = game.foodMix.berries || 0;
    const foodBought = tradeTraderOffer('food');
    const berriesBought = (game.foodMix.berries || 0) - berriesBefore;
    updateCraftLists();
    document.querySelector('[data-trader-tab="sell"]').click();
    const displayedWoodStock = document.querySelector('[data-trader-sell="wood"]')
      ?.closest('.trader-offer')?.querySelector('.trader-offer-stock')?.textContent.split(':').pop().trim();
    const sell = id => {
      const button = document.querySelector(`[data-trader-sell="${id}"]`);
      if (!button || button.disabled) return false;
      button.click();
      return true;
    };
    const sold = ['wood', 'stone', 'food'].map(sell);
    const result = {
      opened,
      bodyClickRejected,
      pausedWithoutMenu,
      discountShown: !!displayedKatanaCost?.querySelector('del') && displayedKatanaCost.textContent.includes('20%'),
      katanaBought,
      duplicateRejected,
      foodBought,
      sold,
      displayedWoodStock,
      katanaStock: game.armory['weapons:katana'],
      berries: berriesBought,
      wood: stock.wood,
      stone: stock.stone,
      food: stock.food,
      foodMix: Object.values(game.foodMix).reduce((sum, amount) => sum + amount, 0),
      coins: game.coins,
      displayedCoinsOnOpen,
      displayedCoinsAfterTrades: document.getElementById('trader-coins')?.textContent
    };
    closeTraderPanel();
    result.resumed = !game.isPaused;
    trader = null;
    return result;
  }

  function traderButtonFeedback({ seed = 'trader-trade' } = {}) {
    start(seed);
    stock.wood = 100;
    game.coins = 20;
    game.nightId = 1;
    game.dayTime = 0;
    game.traderLastVisitNightId = 0;
    game.waveTimer = 600;
    tickTrader(1 / 60);
    trader.status = 'waiting';
    trader.x = townHall.x + 120;
    trader.y = townHall.y;
    trader.packSpot = { x: trader.x + 24, y: trader.y };
    trader.offers = [
      { id: 'iron', goods: 'resource', itemId: 'iron', amount: 3, remaining: 1, cost: { coins: 5 } }
    ];
    traderTapped(trader.packSpot.x, trader.packSpot.y);

    document.querySelector('[data-trade-offer="iron"]').click();
    const purchaseFlashedGreen = document.querySelector('[data-trade-offer="iron"]')?.classList.contains('btn-ok');
    document.querySelector('[data-trader-tab="sell"]').click();
    document.querySelector('[data-trader-sell="wood"]').click();
    const saleFlashedGreen = document.querySelector('[data-trader-sell="wood"]')?.classList.contains('btn-ok');

    closeTraderPanel();
    trader = null;
    return { purchaseFlashedGreen, saleFlashedGreen };
  }

  function traderSaleDemand({ seed = 'trader-seed' } = {}) {
    start(seed);
    stock.wood = 300;
    game.nightId = 1;
    game.dayTime = 0;
    game.traderLastVisitNightId = 0;
    game.waveTimer = 600;
    tickTrader(1 / 60);
    if (!trader) return { spawned: false };
    trader.status = 'waiting';
    trader.x = townHall.x + 120;
    trader.y = townHall.y;
    const firstSalesSucceeded = Array.from({ length: 5 }, () => sellTraderGoods('wood')).every(Boolean);
    const penaltyQueued = game.traderSalePenalties.includes('wood');

    trader = null;
    game.nightId = 2;
    game.traderLastVisitNightId = 1;
    tickTrader(1 / 60);
    if (!trader) return { spawned: false, firstSalesSucceeded, penaltyQueued };
    trader.status = 'waiting';
    trader.x = townHall.x + 120;
    trader.y = townHall.y;
    trader.packSpot = { x: trader.x + 24, y: trader.y };
    const opened = traderTapped(trader.packSpot.x, trader.packSpot.y);
    document.querySelector('[data-trader-tab="sell"]').click();
    const woodCard = document.querySelector('[data-trader-sell="wood"]')?.closest('.trader-offer');
    const crossedOutAmount = woodCard?.querySelector('del')?.textContent;
    const surcharge = woodCard?.querySelector('.trader-surcharge')?.textContent;
    const stockBeforePenaltySale = stock.wood;
    const penaltySaleSucceeded = sellTraderGoods('wood');
    const penaltySaleAmount = stockBeforePenaltySale - stock.wood;
    for (let i = 0; i < 4; i++) sellTraderGoods('wood');
    const penaltyDidNotRenew = !game.traderSalePenalties.includes('wood');
    closeTraderPanel();

    trader = null;
    game.nightId = 3;
    game.traderLastVisitNightId = 2;
    tickTrader(1 / 60);
    const followingVisitReverted = !!trader && !trader.salePenalties.includes('wood');
    return {
      spawned: true,
      firstSalesSucceeded,
      penaltyQueued,
      opened,
      crossedOutAmount,
      surcharge,
      penaltySaleSucceeded,
      penaltySaleAmount,
      penaltyDidNotRenew,
      followingVisitReverted
    };
  }

  function undeadTraderExchanges({ seed = 'undead-trader' } = {}) {
    const previousFaction = sides.player.faction;
    sides.player.faction = 'undead';
    start(seed);
    game.coins = 10;
    stock.bones = 60;
    stock.rot = 30;
    game.nightId = 1;
    game.dayTime = 0;
    game.traderLastVisitNightId = 0;
    game.waveTimer = 600;
    tickTrader(1 / 60);
    trader.status = 'waiting';
    trader.x = townHall.x + 120;
    trader.y = townHall.y;
    trader.packSpot = { x: trader.x + 24, y: trader.y };
    const generatedOfferIds = trader.offers.map(offer => offer.id);
    const generatedDiscounts = trader.offers.filter(offer => offer.discountPercent).length;
    const generatedUndeadStock = Object.fromEntries(trader.offers
      .filter(offer => ['bones', 'rot'].includes(offer.id))
      .map(({ id, amount, remaining }) => [id, { amount, remaining }]));
    const generatedOffersValid = trader.offers.length === 6 &&
      new Set(generatedOfferIds).size === 6 &&
      !generatedOfferIds.includes('food') &&
      !generatedOfferIds.includes('rawMeat') &&
      !generatedOfferIds.includes('rawFish') &&
      trader.offers.every(offer => Object.keys(offer.cost).every(resource => resource === 'coins'));
    trader.offers = [
      { id: 'bones', goods: 'resource', itemId: 'bones', amount: 50, remaining: 1, cost: { coins: 1 } },
      { id: 'rot', goods: 'resource', itemId: 'rot', amount: 25, remaining: 1, cost: { coins: 1 } }
    ];
    traderTapped(trader.packSpot.x, trader.packSpot.y);
    document.querySelector('[data-trader-tab="sell"]').click();
    const saleIds = [...document.querySelectorAll('[data-trader-sell]')].map(button => button.dataset.traderSell);
    const sell = id => document.querySelector(`[data-trader-sell="${id}"]`)?.click();
    sell('bones');
    sell('rot');
    const soldStock = { bones: stock.bones, rot: stock.rot, coins: game.coins };
    document.querySelector('[data-trader-tab="buy"]').click();
    const buy = id => document.querySelector(`[data-trade-offer="${id}"]`)?.click();
    buy('bones');
    buy('rot');
    const boughtBones = stock.bones === 60;
    const boughtRot = stock.rot === 30;
    const foodPurchaseRejected = !tradeTraderOffer('food');
    const foodSaleRejected = !sellTraderGoods('food');
    const boughtStock = { bones: stock.bones, rot: stock.rot, coins: game.coins };
    closeTraderPanel();
    sides.player.faction = previousFaction;
    trader = null;
    return {
      generatedOffersValid,
      generatedDiscounts,
      generatedUndeadStock,
      saleIds,
      soldStock,
      boughtBones,
      boughtRot,
      foodPurchaseRejected,
      foodSaleRejected,
      boughtStock,
      foodSaleHidden: !saleIds.includes('food'),
      foodPurchaseMissing: !generatedOfferIds.includes('food'),
      rawFoodMissing: !generatedOfferIds.includes('rawMeat') && !generatedOfferIds.includes('rawFish')
    };
  }

  function currencyAndSoulsInExpandedPanel({ seed = 'currency-resource-panel' } = {}) {
    const previousFaction = sides.player.faction;
    const previousTraderEnabled = game.traderEnabled;
    document.body.classList.add('resources-open');
    const inspect = faction => {
      sides.player.faction = faction;
      start(`${seed}-${faction}`);
      game.gameMode = 'endless';
      game.traderEnabled = true;
      game.coins = 17;
      stock.souls = 4;
      updateUI();
      const coins = document.querySelector('#resources-hud #resource-coins-txt');
      const souls = document.querySelector('#resources-hud #resource-souls-txt');
      const populated = { coins: coins?.textContent, souls: souls?.textContent };
      const undeadCategoryResources = [...document.querySelectorAll('#group-undead-resources .res-line-items b')]
        .map(element => element.id);
      game.coins = 0;
      stock.souls = 0;
      updateUI();
      const coinsVisibleWhenEnabled = !!coins && !coins.closest('.res-chip').hidden;
      game.traderEnabled = false;
      updateUI();
      const coinsHiddenWhenTraderDisabled = !!coins && coins.closest('.res-chip').hidden;
      game.traderEnabled = true;
      updateUI();
      return {
        populated,
        undeadCategoryResources,
        coinsAtZero: coins?.textContent,
        coinsVisibleAtZero: coinsVisibleWhenEnabled,
        coinsHiddenWhenTraderDisabled,
        soulsAtZero: souls?.textContent,
        soulsVisibleAtZero: !!souls && !souls.closest('.res-chip').hidden,
        coinsInTopCategory: coins?.closest('.res-line') === document.querySelector('#resources-hud > .res-line:first-child'),
        soulsInTopCategory: !!souls && souls.closest('.res-line') === document.querySelector('#resources-hud > .res-line:first-child')
      };
    };
    const human = inspect('humans');
    const undead = inspect('undead');
    const topStripIds = [...document.querySelectorAll('#resource-strip b')].map(element => element.id);
    document.body.classList.remove('resources-open');
    sides.player.faction = previousFaction;
    game.traderEnabled = previousTraderEnabled;
    updateUI();
    return { human, undead, topStripIds };
  }

  function traderLeavesForWaves({ seed = 'trader-waves' } = {}) {
    start(seed);
    trader = { x: townHall.x + 120, y: townHall.y, status: 'waiting', stayLeft: 120, speed: 0.85,
      shore: { x: townHall.x, y: townHall.y }, seaPath: [], boat: {} };
    tickTrader(119);
    const staysForTwoMinutes = trader.status === 'waiting' && trader.stayLeft === 1;
    tickTrader(1);
    const leavesAfterVisit = trader.status === 'walkingToShore';

    start(seed);
    trader = { x: townHall.x + 120, y: townHall.y, status: 'waiting', stayLeft: 120, speed: 0.85,
      shore: { x: townHall.x, y: townHall.y }, seaPath: [], boat: {} };
    waveTimer = 30;
    tickTrader(1 / 60);
    const leavesBeforeWave = trader.status === 'walkingToShore';

    start(seed);
    trader = {
      status: 'arriving',
      seaPath: [{ x: 30, y: 30 }],
      boat: { route: [{ x: 30, y: 30 }], index: 1, exit: { x: -60, y: 30 }, x: 30, y: 30, speed: 82 }
    };
    waveTimer = 60;
    tickTrader(1 / 60);
    const turnsBackBeforeWave = trader.status === 'departing';
    return { staysForTwoMinutes, leavesAfterVisit, leavesBeforeWave, turnsBackBeforeWave };
  }

  function traderSchedule({ seed = 'trader-schedule' } = {}) {
    start(seed);
    game.waveTimer = 600;
    game.dayTime = 0;
    game.nightId = 0;
    tickTrader(1 / 60);
    const skipsFirstDay = !trader;

    game.nightId = 1;
    game.dayTime = GAME_CONFIG.daytime.morning * game.daytimeScale + 1;
    tickTrader(1 / 60);
    const waitsUntilMorning = !trader;

    game.dayTime = 0;
    game.waveTimer = 60;
    tickTrader(1 / 60);
    const waitsForWave = !trader;

    game.waveTimer = 600;
    tickTrader(1 / 60);
    const arrivesAfterWave = !!trader;
    const firstVisitNightId = game.traderLastVisitNightId;
    trader = null;
    tickTrader(1 / 60);
    const noDuplicateVisit = !trader;

    game.nightId = 2;
    game.dayTime = 0;
    tickTrader(1 / 60);
    const returnsNextMorning = !!trader && game.traderLastVisitNightId === 2;
    return { skipsFirstDay, waitsUntilMorning, waitsForWave, arrivesAfterWave, firstVisitNightId, noDuplicateVisit, returnsNextMorning };
  }

  function traderSpeech({ seed = 'trader-speech' } = {}) {
    start(seed);
    game.waveTimer = 999;
    const first = t('trader.phrase.generic').split('|')[0];
    trader = {
      x: townHall.x + 120, y: townHall.y, status: 'waiting', stayLeft: 120, speed: 0.85,
      shore: { x: townHall.x, y: townHall.y }, seaPath: [], boat: {}, faction: 'undead',
      phraseLeft: GAME_CONFIG.trader.phraseSeconds, say: { text: first, until: game.pathTick + 150 },
      offers: [{ id: 'rot', goods: 'resource', itemId: 'rot', amount: 25, remaining: 5, cost: { coins: 1 } }]
    };
    tickTrader(GAME_CONFIG.trader.phraseSeconds - 0.1);
    const waitedForCooldown = trader.say.text === first;
    tickTrader(0.2);
    const second = trader.say.text;
    return { waitedForCooldown, changedAfterCooldown: second !== first };
  }

  function purchasedKatanaRules({ seed = 'trader-katana-rules' } = {}) {
    start(seed);
    game.armory = {};
    updateCraftLists(true);
    const hiddenWithoutPurchases = document.getElementById('craft-purchased').hidden;
    game.armory['weapons:katana'] = 1;
    updateCraftLists(true);
    const shownAfterPurchase = !document.getElementById('craft-purchased').hidden;
    game.armory['weapons:katana'] = 0;
    updateCraftLists(true);
    const hiddenAfterLastItemRemoved = document.getElementById('craft-purchased').hidden;
    const craftRejected = makeToStore('weapons', 'katana') === false && game.craftOrders.length === 0;
    const directCraftRejected = orderCraft('weapons', 'katana') === 'purchasedOnly';
    game.armory['weapons:katana'] = 1;
    updateCraftLists(true);
    const given = giveStored('weapons', 'katana');
    const assigned = game.settlers.some(s => s.targetEquipment?.weapon === 'katana');
    const wood = stock.wood || 0, iron = stock.iron || 0;
    game.armory['weapons:katana'] = 1;
    const dismantled = takeApartStored('weapons', 'katana');
    return {
      craftRejected,
      directCraftRejected,
      hiddenWithoutPurchases,
      shownAfterPurchase,
      hiddenAfterLastItemRemoved,
      given,
      assigned,
      dismantled,
      woodRefunded: (stock.wood || 0) - wood,
      ironRefunded: (stock.iron || 0) - iron
    };
  }

  function traderReachesTownHall({ seed = 'trader-reaches-town-hall' } = {}) {
    start(seed);
    game.waveTimer = 600;
    game.nightId = 1;
    game.dayTime = 0;
    game.traderLastVisitNightId = 0;
    tickTrader(1 / 60);
    const spawned = !!trader;
    for (let i = 0; i < 1200 && trader && trader.status !== 'waiting'; i++) tickTrader(0.1);
    const reachedHall = !!trader && trader.status === 'waiting';
    return { spawned, reachedHall, waiting: trader?.status === 'waiting', packPlaced: !!trader?.packSpot };
  }

  function traderRefusesTrade(options) {
    if (!traderReachesTownHall(options).waiting) throw new Error('Expected the trader to reach the hall');
    const bodyClickRejected = !traderTapped(trader.x, trader.y);
    const opened = traderTapped(trader.packSpot.x, trader.packSpot.y);
    return { bodyClickRejected, opened, paused: game.isPaused };
  }

  function traderFacesNearestSettler({ seed = 'trader-reaches-town-hall' } = {}) {
    start(seed);
    game.nightId = 1;
    game.dayTime = 0;
    game.traderLastVisitNightId = 0;
    game.waveTimer = 600;
    tickTrader(1 / 60);
    if (!trader) throw new Error('Expected the trader to spawn');
    trader.status = 'waiting';
    trader.x = townHall.x + 120;
    trader.y = townHall.y;

    const activeSettlers = game.settlers.filter(settler => settler.hp > 0 && !settler.leaving);
    if (activeSettlers.length < 2) throw new Error('Expected at least two active settlers');
    const nearest = activeSettlers[0], farther = activeSettlers[1];
    for (const settler of game.settlers) {
      if (settler !== nearest && settler !== farther) settler.hp = 0;
    }
    nearest.x = trader.x;
    nearest.y = trader.y + 40;
    farther.x = trader.x + 100;
    farther.y = trader.y;
    trader.facing = 0;
    tickTrader(0.25);
    const facingError = Math.atan2(Math.sin(trader.facing - Math.PI / 2), Math.cos(trader.facing - Math.PI / 2));
    trader = null;
    return { facedNearest: Math.abs(facingError) < 0.001 };
  }

  function traderTakesEnemyDamage({ seed = 'trader-enemy-damage' } = {}) {
    start(seed);
    game.nightId = 1;
    game.dayTime = 0;
    game.traderLastVisitNightId = 0;
    game.waveTimer = 600;
    tickTrader(1 / 60);
    if (!trader) throw new Error('Expected the trader to spawn');
    for (let i = 0; i < 1200 && trader && trader.status !== 'waiting'; i++) tickTrader(0.1);
    if (trader.status !== 'waiting') throw new Error('Expected the trader to arrive before the test attack');
    trader.status = 'waiting';
    trader.x = townHall.x + 120;
    trader.y = townHall.y;
    trader.offers = [
      { id: 'iron', goods: 'resource', itemId: 'iron', amount: 10, remaining: 10, cost: { coins: 5 } }
    ];
    for (const settler of game.settlers) {
      settler.hp = 0;
      settler.x = 0;
      settler.y = 0;
    }

    const enemy = createConfiguredEnemy({ x: trader.x - 20, y: trader.y }, 'raider');
    enemy.speed = 0;
    enemies = [enemy];
    const initialHp = trader.hp;
    tickEnemy(enemy, 1 / 60);
    const meleeDamage = initialHp - trader.hp;

    const hpBeforeArrow = trader.hp;
    game.projectiles = [{
      x: trader.x - 20, y: trader.y, vx: 14, vy: 0, damage: 7, life: 10,
      fromEnemy: true, owner: enemy, skipTownHall: true
    }];
    tickProjectiles(1 / 60);
    const projectileDamage = hpBeforeArrow - trader.hp;

    const hpBeforePlayerProjectile = trader.hp;
    game.projectiles = [{
      x: trader.x + 20, y: trader.y, vx: -14, vy: 0, damage: 50, life: 10,
      fromEnemy: false, owner: null
    }];
    tickProjectiles(1 / 60);
    const playerProjectileDamage = hpBeforePlayerProjectile - trader.hp;

    const deathX = trader.x, deathY = trader.y;
    trader.hp = 1;
    enemy.nextStrikeTick = game.pathTick;
    tickEnemy(enemy, 1 / 60);
    const loot = game.loot.find(pile => pile.x === deathX && pile.y === deathY);
    const deadDeparting = game.trader?.hp === 0 && game.trader.status === 'departing';
    const departingTrader = game.trader;
    const boatBefore = departingTrader ? { x: departingTrader.boat.x, y: departingTrader.boat.y } : null;
    for (let i = 0; i < 10 && game.trader; i++) tickTrader(0.1);
    const boatMoved = !!boatBefore &&
      Math.hypot(departingTrader.boat.x - boatBefore.x, departingTrader.boat.y - boatBefore.y) > 0;
    for (let i = 0; i < 10000 && game.trader; i++) tickTrader(0.1);
    return {
      meleeDamage,
      projectileDamage,
      playerProjectileDamage,
      deadDeparting,
      boatMoved,
      boatEscaped: game.trader === null,
      droppedIron: loot?.yield?.iron || 0
    };
  }

  return { traderPassesPlayerDoor, traderArrivalIsSeeded, traderTradePausesAndPays, traderButtonFeedback, traderSaleDemand, undeadTraderExchanges, currencyAndSoulsInExpandedPanel, traderLeavesForWaves, traderSchedule, traderSpeech,
    purchasedKatanaRules, traderReachesTownHall, traderRefusesTrade, traderFacesNearestSettler, traderTakesEnemyDamage };
})());
