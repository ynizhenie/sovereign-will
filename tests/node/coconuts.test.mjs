import { test } from 'node:test';
import { LANGUAGES } from '../../www/js/content/language/index.js';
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
