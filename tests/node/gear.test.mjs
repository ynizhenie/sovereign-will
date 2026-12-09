// gear: the game's logic, run in Node (moved from tests/gear.spec.mjs; see tests/node/game.mjs)
import { test } from 'node:test';
import { expect } from './expect.mjs';
import { sim } from './game.mjs';

test('disarming the weapon keeps armour; Take off armour hands it back at the town hall (#94)', async () => {
  expect(await sim.armorOff({})).toEqual({
    afterDisarm: { armor: 'iron', maxHp: 150 }, armor: null, maxHp: 100, ironBack: 8
  });
});

test('equipment removal works during wave preparation and weapon delivery completes under attack', async () => {
  expect(await sim.equipmentOrdersAcrossWavePhases()).toEqual({
    preparation: { armor: null, pending: false },
    activeWave: { accepted: true, weapon: 'bow', pending: false, stored: 0 }
  });
});

test('a fallen enemy drops loot; a worker picks it up and carries it to the storage, the sword goes into the armory there and a sword is made from it (#210, #261)', async () => {
  expect(await sim.lootToArmory()).toEqual({ dropped: true, picked: true, carried: true, stored: 1, foodCollected: true, usedArmory: true, going: 'sword' });
});

test('things are made: an axe at a workshop (none without one) by a worker, into the store, then handed out; iron only with a smithy, and made there (#211, #248)', async () => {
  expect(await sim.crafting()).toEqual({ ordered: true, crafting: true, carriedBeforeStored: true, axe: true, noSmithy: true, atSmithy: true, sword: true });
});

test('things without iron are made quicker at a workshop (2 s for an axe) than iron ones at the smithy (6 s); the materials are carried in hands (#232)', async () => {
  expect(await sim.craftTimes()).toEqual({ axe: { seconds: 2, inHands: true, drawnMaking: true }, sword: { seconds: 6, inHands: true, drawnMaking: true } });
});
