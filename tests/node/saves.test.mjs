// saves: the game's logic, run in Node (moved from tests/saves.spec.mjs; see tests/node/game.mjs)
import { test } from 'node:test';
import { expect } from './expect.mjs';
import { sim } from './game.mjs';

test('a saved game loads back exactly, pointers between things included, and goes on the same way (#156)', async () => {
  expect(await sim.saveRoundTrip()).toEqual({
    same: true, pointers: true, sameAfterwards: true, factionRestored: true, salePenaltiesRestored: true,
    traderDisabledRestored: true, weatherDisabledRestored: true
  });
});

test('legacy saves migrate trader prices to coins and start with no currency', async () => {
  expect(await sim.legacyTraderCurrencyMigration()).toEqual({
    coins: 0,
    stockHasCoins: false,
    traderEnabledByDefault: true,
    weatherEnabledByDefault: true,
    offers: [
      { id: 'katana', cost: { coins: 6 }, originalCost: { coins: 8 } },
      { id: 'food', cost: { coins: 3 }, originalCost: null }
    ]
  });
});
