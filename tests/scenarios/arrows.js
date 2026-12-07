// Arrows are made (#249): ordered with no archer about, a worker makes them; with an archer, the archer;
// three quick jobs of 2 for an order of 6
Object.assign(window.sim, (() => {
  const { start, run, helpers: { makeSettler, clearResources } } = window.sim;
  function arrowsMade({ seed = 'arrows-made', archer = false, preparing = false } = {}) {
    start(seed); clearResources();
    const w = makeSettler(1, townHall.x + 40, townHall.y + 40);
    const a = makeSettler(2, townHall.x - 40, townHall.y + 40, { weapon: 'bow', role: 'archer', quiver: true, arrows: 12 });
    settlers = archer ? [w, a] : [w];
    window.sim.helpers.placeWorkshop(); // made at a workshop (#248)
    Object.assign(stock, { wood: 10, stone: 10, arrows: 0 });
    craftArrows();
    if (preparing) waveTimer = 8; // (defence alert, before any enemy is active)
    const orders = craftOrders.length, instant = stock.arrows;
    const makers = new Set();
    let carriedBeforeStored = false;
    run(20, { holdWaves: !preparing, each: () => {
      if (preparing) waveTimer = 8;
      settlers.forEach(s => {
        s.hunger = 999;
        if (s.activity === 'craftItem') makers.add(s.role);
        if (s.carrying?.items?.some(item => item.type === 'arrows') && stock.arrows < 6) carriedBeforeStored = true;
      });
    } });
    return { orders, instant, arrows: stock.arrows, makers: [...makers], carriedBeforeStored };
  }

  function archerRestockDuringPreparation({ seed = 'archer-restock-preparation' } = {}) {
    start(seed); clearResources();
    const a = makeSettler(1, townHall.x, townHall.y, { weapon: 'bow', role: 'archer', quiver: true, arrows: 0 });
    const enemy = createConfiguredEnemy({ x: townHall.x + 50, y: townHall.y }, 'raider');
    Object.assign(enemy, { fromWave: true, prepWave: 1 });
    settlers = [a];
    enemies = [enemy];
    game.wavePreparation = { wave: 1 };
    stock.arrows = 30;
    const restocked = restockQuiver(a, { dt: 1 / 60 });
    return { restocked, arrows: a.arrows, stock: stock.arrows };
  }

  return { arrowsMade, archerRestockDuringPreparation };
})());
