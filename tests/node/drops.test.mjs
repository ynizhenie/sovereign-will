// drops: the game's logic, run in Node (moved from tests/drops.spec.mjs; see tests/node/game.mjs)
import { test } from 'node:test';
import { expect } from './expect.mjs';
import { sim } from './game.mjs';

test('grass gives herbs and splits its seed chance between wheat and rice; trees drop their own saplings (#103)', async () => {
  const r = await (() => {
    const { makeSettler } = window.sim.helpers;
    window.sim.start('drops-test');
    const s = makeSettler(1, 0, 0, { tool: 'axe' });
    const count = (kind, make, n = 400) => {
      const before = { ...stock };
      let carried = {};
      for (let i = 0; i < n; i++) {
        const r = make(); game[GAME_CONFIG.mapResources[kind].list].push(r);
        s.carrying = null;
        finishHarvest(s, r, kind);
        if (r.fallen) finishHarvest(s, r, kind); // (a tree: felled, then its log cut up, #279)
        if (s.carrying) for (const item of s.carrying.items || [s.carrying]) carried[item.type] = (carried[item.type] || 0) + item.amount;
      }
      const bonus = {};
      for (const k in stock) if (stock[k] !== before[k]) bonus[k] = (stock[k] - before[k]) / n;
      return { carried, bonus };
    };
    pendingRespawns.length = 0;
    const grass = count('grass', () => ({ x: 0, y: 0, hp: 1 }));
    const tree = count('tree', () => ({ x: 0, y: 0, hp: 3, isGrowing: false }));
    const apple = count('tree', () => makeAppleTree({ x: 0, y: 0, hp: 3, isGrowing: false }));
    return { grass, tree, apple };
  })();
  expect(r.grass.carried.herbs).toBe(400);
  expect(r.grass.carried.wheatSeeds).toBeGreaterThan(0.2 * 400);
  expect(r.grass.carried.wheatSeeds).toBeLessThan(0.3 * 400);
  expect(r.grass.carried.riceSeeds).toBeGreaterThan(0.2 * 400);
  expect(r.grass.carried.riceSeeds).toBeLessThan(0.3 * 400);
  expect(r.grass.carried.wheatSeeds + r.grass.carried.riceSeeds).toBeGreaterThan(0.4 * 400);
  expect(r.grass.carried.wheatSeeds + r.grass.carried.riceSeeds).toBeLessThan(0.6 * 400);
  expect(r.tree.carried.saplings).toBeGreaterThan(0.4 * 400);
  expect(r.tree.carried.saplings).toBeLessThan(0.6 * 400);
  expect(r.apple.carried.appleSaplings).toBeGreaterThan(0.4 * 400);
  expect(r.apple.carried.appleSaplings).toBeLessThan(0.6 * 400);
  expect(r.apple.carried.saplings).toBeUndefined();
  expect(r.grass.bonus.wheatSeeds).toBeUndefined();
  expect(r.grass.bonus.riceSeeds).toBeUndefined();
  expect(r.tree.bonus.saplings).toBeUndefined();
  expect(r.apple.bonus.appleSaplings).toBeUndefined();
});

test('grass in the menu fishing scene always gives 2 to 4 seeds', async () => {
  const amounts = await (() => {
    const { makeSettler } = window.sim.helpers;
    window.sim.start('menu-fishing-grass-seeds');
    game.gameMode = 'menu';
    game.menuScene = 'fishing';
    pendingRespawns.length = 0;
    const settler = makeSettler(1, 0, 0);
    const results = [];
    for (let i = 0; i < 100; i++) {
      const grass = { x: i, y: 0, hp: 1 };
      game.grassList.push(grass);
      settler.carrying = null;
      finishHarvest(settler, grass, 'grass');
      const items = settler.carrying.items || [settler.carrying];
      results.push({
        seeds: items.filter(item => item.type === 'wheatSeeds' || item.type === 'riceSeeds')
          .reduce((sum, item) => sum + item.amount, 0),
        seedKinds: items.filter(item => item.type === 'wheatSeeds' || item.type === 'riceSeeds').length
      });
    }
    return results;
  })();
  expect(amounts.every(result => result.seeds >= 2 && result.seeds <= 4 && result.seedKinds === 1)).toBe(true);
});

test('gathered item types use carry capacity, including big settlers and backpacks', () => {
  const { makeSettler } = window.sim.helpers;
  window.sim.start('gather-stack-capacity');
  game.loot.length = 0;
  const settlers = [
    makeSettler(1, 0, 0),
    makeSettler(2, 0, 0, { type: 'big' }),
    makeSettler(3, 0, 0, { backpack: true }),
    makeSettler(4, 0, 0, { type: 'big', backpack: true })
  ];
  for (const settler of settlers) {
    const resource = { x: 0, y: 0, hp: 1, yield: { herbs: 1, wheatSeeds: 1 }, items: [] };
    game.loot.push(resource);
    finishHarvest(settler, resource, 'loot');
  }
  const r = settlers.map(settler => ({
    loads: settler.carrying.loads,
    capacity: getCarryCapacity(settler),
    room: hasRoomToCarry(settler)
  }));
  expect(r).toEqual([
    { loads: 2, capacity: 1, room: false },
    { loads: 2, capacity: 2, room: false },
    { loads: 2, capacity: 2, room: false },
    { loads: 2, capacity: 3, room: true }
  ]);
});

test('a felled tree falls first, leaving its stump till it grows again elsewhere, then its log is cut into two pieces lying there, its wood shared between them (#279, #298)', async () => {
  const r = await (() => {
    const { makeSettler } = window.sim.helpers;
    window.sim.start('fell-in-two');
    const s = makeSettler(1, 0, 0, { tool: 'axe' });
    const tree = { x: 40, y: 0, hp: 3, isGrowing: false };
    trees.push(tree);
    logs.length = 0; stumps.length = 0; pendingRespawns.length = 0;
    // (no sapling in hand: it's a coin toss on felling, GAME_CONFIG.mapResources.tree.bonusChance)
    const bonus = GAME_CONFIG.mapResources.tree.bonusChance;
    GAME_CONFIG.mapResources.tree.bonusChance = {};
    finishHarvest(s, tree, 'tree');
    const fell = { fallen: !!tree.fallen, standing: trees.includes(tree), carrying: s.carrying, hp: tree.hp, bar: tree.maxHp, stump: stumps.map(st => [st.x, st.y]) };
    finishHarvest(s, tree, 'tree');
    GAME_CONFIG.mapResources.tree.bonusChance = bonus;
    // the log's cut up and gone; its stump stays till a tree's grown again
    const cut = { gone: !trees.includes(tree), carrying: s.carrying, pieces: logs.map(l => l.yield.wood).sort(), stump: stumps.length, waiting: pendingRespawns.length };
    pendingRespawns.forEach(p => { p.timer = 0; });
    updatePendingRespawns(0.1);
    return { fell, cut, stumpAfter: stumps.length };
  })();
  expect(r.fell).toEqual({ fallen: true, standing: true, carrying: null, hp: 3 * 0.6, bar: 3 * 0.6, stump: [[40, 10]] });
  expect(r.cut.gone).toBe(true);
  if (r.cut.carrying !== null) expect(r.cut.carrying).toEqual({ type: 'saplings', amount: 1, loads: 0 });
  expect(r.cut.pieces).toEqual([1, 2]);
  expect(r.cut.stump).toBe(1);
  expect(r.cut.waiting).toBe(1);
  expect(r.stumpAfter).toBe(0);
});
