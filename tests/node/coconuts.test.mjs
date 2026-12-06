import { test } from 'node:test';
import { LANGUAGES } from '../../www/js/content/language/index.js';
import { GAME_CONFIG } from '../../www/js/content/configs/index.js';
import { expect } from './expect.mjs';
import { sim } from './game.mjs';

test('coconuts are gathered, and a falling one damages and stuns the settler', async () => {
  expect(await sim.coconutHarvest({})).toEqual({
    marked: true,
    carried: 1,
    ready: false,
    damage: 6,
    stunned: true,
    dropped: true
  });
});

test('a marked palm is assigned before ordinary work, to one settler at a time', async () => {
  expect(await sim.markedPalmPriority({})).toEqual({
    firstAssignedPalm: true,
    secondAssigned: false,
    ordinaryNotAssigned: true,
    oneFruitAssignment: true
  });
});

test('a tool user does not take a marked palm from a free-hands gatherer on the next tick', async () => {
  expect(await sim.freeHandsKeepMarkedPalm({})).toEqual({
    handTakesFirst: true,
    toolDoesNotStealNextTick: true,
    handKeepsPalmNextTick: true
  });
});

test('a coconut order interrupts a settler reusing its automatic behaviour', async () => {
  expect(await sim.markedPalmInterruptsAutoWork({})).toEqual({
    firstWentForPalm: true,
    secondDidNotDuplicate: true,
    automaticResourceDidNotWin: true
  });
});

test('a selected settler follows a coconut order instead of returning to automatic gathering', async () => {
  expect(await sim.selectedCoconutOrder({})).toEqual({
    accepted: true,
    orderKind: 'coconuts',
    activity: 'followCommand'
  });
});

test('map generator defaults to 10 percent palms', () => {
  expect(GAME_CONFIG.continent.grow.beach.palm).toBe(0.1);
  expect(GAME_CONFIG.continent.grow.desertBeach.palm).toBe(0.1);
});

test('map generator palm labels are translated in all supported languages', () => {
  const labels = Object.fromEntries(Object.entries(LANGUAGES).map(([id, language]) => [id, {
    generator: language.text['gen.res.palm'],
    palm: language.text['editor.tool.palm'],
    coconut: language.names.foodKinds.coconuts,
    sapling: language.names.resources.coconutSaplings,
    zone: language.text['btn.zonePalm']
  }]));
  expect(labels).toEqual({
    en: { generator: 'Palm trees', palm: 'Palm tree', coconut: 'Coconuts', sapling: 'Palm saplings', zone: '[[zone_palm]] Palm zone' },
    uk: { generator: 'Пальми', palm: 'Пальма', coconut: 'Кокоси', sapling: 'Саджанці пальми', zone: '[[zone_palm]] Зона пальм' },
    ru: { generator: 'Пальмы', palm: 'Пальма', coconut: 'Кокосы', sapling: 'Саженцы пальмы', zone: '[[zone_palm]] Зона пальм' }
  });
});

test('coconut palms drop saplings and their zone plants only on beaches or nearby desert', async () => {
  expect(await sim.palmSaplingDrops({})).toEqual({ picked: true, felled: true });
  expect(await sim.palmZonePlanting({})).toEqual({
    zones: ['palm', 'palm'],
    plantedOnBeachAndNearDesert: true,
    saplingsLeft: 0
  });
});
