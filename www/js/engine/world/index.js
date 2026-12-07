// The door of engine/world/: what it gives to the rest of the game. Other folders import from
// here, never from its files directly (ESLint checks it); a name not listed is the folder's own business.

export { ensureWaterBorder, getGridPos, getMapAreaScale, getTileIndex, isBorderZone, isDoor, isWithinTownHallBuffer, isWithinTownHallResourceBuffer, markTilesChanged, resetTileIndex, setWorldSize } from './grid.js';
export { removeIsolatedLandCells } from './land-mask.js';
export { applySeedFromUI, createDefaultSeed, createWorldSeed, initRng, rand } from './rng.js';
export { CONTINENT_SHAPES, DEFAULT_CONTINENT_SHAPE, centralLakeIslandThresholdForSeed, continentBayAnglesForSeed, continentShapeCountForSeed, continentShapeElevation, isCentralContinentIsland, isCentralContinentLake, isContinentShape, reachableLandFromMainland } from './continent-shape.js';
export { BOAR_LIMIT, BORDER_MARGIN, DEFAULT_MAP_TILES, setBorderMargin, TILE_SIZE, TOWN_HALL_HP, WORLD_LISTS, game, townHall } from './state.js';
export { newWorldEpoch, onceThisTick, registerWorldResetter, worldEpoch } from './once.js';
export { anyWithin, firstOf, forEachInRect, keepWhere, listStamp, someNear, thingAt } from './spatial.js';
