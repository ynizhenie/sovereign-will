// terrain: the game's logic, run in Node (moved from tests/terrain.spec.mjs; see tests/node/game.mjs)
import { test } from 'node:test';
import { expect } from './expect.mjs';
import { sim } from './game.mjs';

test('lakes get a beach touching water, and rocks do not replace the sand (#79)', async () => {
  const r = await (() => ['maze-283', 'maze-137', 'shot', 'beach-a', 'beach-b'].map(seed => {
    window.sim.start(seed);
    const key = t => `${t.x},${t.y}`;
    const water = new Set(waterTiles.map(key));
    const touchesWater = b => [-1, 0, 1].some(dx => [-1, 0, 1].some(dy => water.has(`${b.x + dx * TILE_SIZE},${b.y + dy * TILE_SIZE}`)));
    return {
      lakes: waterTiles.length > 0, beaches: beachTiles.length,
      allTouchWater: beachTiles.every(touchesWater),
      noneOnWater: beachTiles.every(b => !water.has(key(b)))
    };
  }))();
  for (const map of r) {
    if (map.lakes) expect(map.beaches).toBeGreaterThan(0);
    expect(map.allTouchWater).toBe(true);
    expect(map.noneOnWater).toBe(true);
  }
  const shore = beachTiles.find(tile => waterTiles.some(water => !water.isOcean &&
    Math.max(Math.abs(water.x - tile.x), Math.abs(water.y - tile.y)) <= TILE_SIZE));
  expect(!!shore).toBe(true);
  naturalRocks.push({ ...shore, hp: 100, maxHp: 100 });
  placeBeaches(waterTiles.filter(water => !water.isOcean));
  expect(beachTiles.some(tile => tile.x === shore.x && tile.y === shore.y)).toBe(true);
});

test('a lake can add beaches over desert when its generator allows it', () => {
  setWorldSize(64, 64);
  sim.helpers.clearResources();
  const water = sim.helpers.tileCenter(15, 10);
  const shore = [];
  for (const dx of [-1, 0, 1]) {
    for (const dy of [-1, 0, 1]) {
      if (dx || dy) shore.push(sim.helpers.tileCenter(15 + dx, 10 + dy));
    }
  }
  game.waterTiles = [water];
  game.desertTiles = shore;
  resetTileIndex();

  expect(placeLakeBeaches([water], null)).toEqual([]);
  const beaches = placeLakeBeaches([water], null, true);
  expect(beaches.length).toBeGreaterThan(0);
  expect(beaches.every(tile => shore.some(point => tile.x === point.x && tile.y === point.y))).toBe(true);
});
