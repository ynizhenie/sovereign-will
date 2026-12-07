// Saving and loading (#156)
Object.assign(window.sim, (() => {
  const { start, run, helpers: { tileCenter, makeSettler, placeBuilding } } = window.sim;
  const nearHall = (dx, dy) => { const g = getGridPos(townHall.x, townHall.y); return tileCenter(g.gx + dx, g.gy + dy); };
  const snapshot = () => ({
    settlers: settlers.map(s => [s.type, Math.round(s.x), Math.round(s.y), Math.round(s.hp), s.weapon, s.tool, s.carrying && s.carrying.type]),
    enemies: enemies.map(en => [en.enemyKey, Math.round(en.x), Math.round(en.y), Math.round(en.hp)]),
    stock: { ...stock }, waveNum, waveTimer: Math.round(waveTimer), buildings: buildings.map(b => [b.type, b.x, b.y, Math.round(b.hp)]),
    trees: trees.length, rand: rand(), coins: game.coins, traderSalePenalties: [...game.traderSalePenalties],
    traderEnabled: game.traderEnabled, weatherEnabled: game.weatherEnabled
  });
  // Loading rebuilds paths; allow a one-pixel difference in rounded settler positions.
  const sameProgress = (a, b) => {
    const { settlers: aSettlers, ...aRest } = a, { settlers: bSettlers, ...bRest } = b;
    const sameSettlers = aSettlers.length === bSettlers.length && aSettlers.every((unit, i) =>
      unit.length === bSettlers[i].length && unit.every((value, j) =>
        j === 1 || j === 2 ? Math.abs(value - bSettlers[i][j]) <= 1 : value === bSettlers[i][j]));
    return sameSettlers && JSON.stringify(aRest) === JSON.stringify(bRest);
  };

  // A game some way in, with a tower and its archer; saved (through JSON, as on the device), then a
  // different game, then the save loaded: the same game, pointers and all, and it goes on the same way
  function roundTrip({ seed = 'save-test' } = {}) {
    start(seed);
    game.traderEnabled = false;
    game.weatherEnabled = false;
    const originalPlayer = { ...sides.player };
    sides.player.faction = 'undead';
    const tower = placeBuilding('watchtower', nearHall(4, 0).x, nearHall(4, 0).y);
    const archer = makeSettler(900, townHall.x - 40, townHall.y + 40, { weapon: 'bow', role: 'archer', quiver: true, arrows: 12 });
    settlers.push(archer);
    stock.wood = 77;
    game.coins = 26;
    game.traderSalePenalties = ['wood'];
    run(15, { holdWaves: false });
    tower.guards = [archer]; archer.towerAssignment = tower; // pointers both ways, as the save is made
    const saved = JSON.parse(JSON.stringify(serializeGame()));
    const before = snapshot();
    // how it goes on without saving: from no caches, as a loaded game starts (#322: a settler's walking map is
    // used while it's a step or two from where it was worked out, and shared with its neighbours, so a game
    // that kept them goes a little differently from one that worked them out again)
    for (const unit of [...settlers, ...enemies]) for (const key of UNSAVED_FIELDS) delete unit[key];
    for (const s of settlers) storageChoice.delete(s);
    resetSharedReach();
    run(5, { holdWaves: false });
    const goesOn = snapshot();
    sides.player.faction = 'humans';

    document.getElementById('seed-input').value = 'another-game';
    applySeedFromUI(); resetGame();
    loadGame(saved);
    const factionRestored = saved.playerFaction === 'undead' && sides.player.faction === 'undead' && getPlayerFaction().id === 'undead';
    const after = snapshot();
    const savedTower = buildings.find(b => b.type === 'watchtower');
    const savedArcher = settlers.find(s => s.id === 900);
    const pointers = savedTower.guards.length === 1 && savedTower.guards[0] === savedArcher && savedArcher.towerAssignment === savedTower;
    run(5, { holdWaves: false });
    Object.assign(sides.player, originalPlayer);
    return {
      same: JSON.stringify(before) === JSON.stringify(after),
      pointers,
      sameAfterwards: sameProgress(goesOn, snapshot()),
      factionRestored,
      salePenaltiesRestored: game.traderSalePenalties.includes('wood'),
      traderDisabledRestored: !game.traderEnabled,
      weatherDisabledRestored: !game.weatherEnabled
    };
  }

  function legacyTraderCurrencyMigration({ seed = 'legacy-trader-currency' } = {}) {
    start(seed);
    game.trader = {
      status: 'waiting',
      offers: [
        { id: 'katana', goods: 'weapon', itemId: 'katana', amount: 1, remaining: 1,
          cost: { wood: 7, stone: 8 }, originalCost: { wood: 11, stone: 8 }, discountPercent: 20 },
        { id: 'food', goods: 'food', itemId: 'berries', amount: 4, remaining: 2, cost: { wood: 5, stone: 2 } }
      ]
    };
    const saved = JSON.parse(JSON.stringify(serializeGame()));
    delete saved.coins;
    delete saved.world.traderEnabled;
    delete saved.world.weatherEnabled;
    saved.stock.coins = 99;
    loadGame(saved);
    return {
      coins: game.coins,
      stockHasCoins: Object.prototype.hasOwnProperty.call(stock, 'coins'),
      traderEnabledByDefault: game.traderEnabled,
      weatherEnabledByDefault: game.weatherEnabled,
      offers: game.trader.offers.map(offer => ({ id: offer.id, cost: offer.cost, originalCost: offer.originalCost || null }))
    };
  }

  return { saveRoundTrip: roundTrip, legacyTraderCurrencyMigration };
})());
