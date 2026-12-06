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
    stock.wood = 30;
    stock.stone = 20;
    stock.iron = 5;
    game.nightId = 1;
    game.dayTime = 0;
    game.traderLastVisitNightId = 0;
    game.waveTimer = 600;
    tickTrader(1 / 60);
    trader.status = 'waiting';
    trader.x = townHall.x + 120;
    trader.y = townHall.y;
    trader.offers = [
      { id: 'katana', goods: 'weapon', itemId: 'katana', amount: 1, remaining: 1, cost: { wood: 8, iron: 5 } },
      { id: 'food', goods: 'food', itemId: 'berries', amount: 4, remaining: 1, cost: { wood: 4, stone: 2 } }
    ];
    const opened = traderTapped(trader.x, trader.y - 31);
    const pausedWithoutMenu = game.isPaused && document.getElementById('pause-menu').hidden;
    const katanaBought = tradeTraderOffer('katana');
    const duplicateRejected = !tradeTraderOffer('katana');
    const foodBought = tradeTraderOffer('food');
    updateCraftLists();
    const result = {
      opened,
      pausedWithoutMenu,
      katanaBought,
      duplicateRejected,
      foodBought,
      katanaStock: game.armory['weapons:katana'],
      berries: game.foodMix.berries,
      wood: stock.wood,
      stone: stock.stone
    };
    closeTraderPanel();
    result.resumed = !game.isPaused;
    trader = null;
    return result;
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
    trader = {
      x: townHall.x + 120, y: townHall.y, status: 'waiting', stayLeft: 120, speed: 0.85,
      shore: { x: townHall.x, y: townHall.y }, seaPath: [], boat: {},
      phraseIndex: 0, phraseLeft: GAME_CONFIG.trader.phraseSeconds, offers: []
    };
    const first = t('trader.phrase.0');
    tickTrader(GAME_CONFIG.trader.phraseSeconds + 0.1);
    const second = t(`trader.phrase.${trader.phraseIndex}`);
    return { firstIndex: 0, nextIndex: trader.phraseIndex, distinct: first !== second };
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

  function traderRefusesTrade({ seed = 'trader-refuses' } = {}) {
    start(seed);
    trader = {
      x: townHall.x + 120, y: townHall.y, status: 'waiting', stayLeft: 120, boat: {},
      packSpot: { x: townHall.x + 150, y: townHall.y }, offers: []
    };
    const opened = traderTapped(trader.x, trader.y);
    return { opened, paused: game.isPaused };
  }

  return { traderPassesPlayerDoor, traderArrivalIsSeeded, traderTradePausesAndPays, traderLeavesForWaves, traderSchedule, traderSpeech,
    purchasedKatanaRules, traderReachesTownHall, traderRefusesTrade };
})());
