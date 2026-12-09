// The door of domains/world/: what it gives to the rest of the game. Other folders import from
// here, never from its files directly (ESLint checks it); a name not listed is the folder's own business.

export { CHUNK, chunkPaintTotals, chunkPictures, chunkStats, drawChunks, getFishingSpots, isPrewarmingChunks, markFishingChanged, drawGrassGround, drawMapBorder, drawOreVeins, drawRocks, drawSand, drawWater, isGroundCached, paintRockShadows, prewarmVisibleWorldChunks, setPrewarmingChunks, tileVariantHash, wasChunkDrawn } from './world.draw.js';
export { drawPaths, isPathTile, tickPaths } from './world.paths.js';
export { inReliefZone, reliefZoneSpot, toggleZone, zonesOf } from './world.zones.js';
export { drawWindFlame, drawWeatherScreen, drawWeatherWorld, getWeather, rainLevel, setMenuWind, setStandingWeather, setStartingWeather, tickWeather, windNow, windSway, windVector } from './world.weather.js';
export { areShadowsEnabled, beginShadowFrame, castCaught, castShadow, catchShadows, caughtShadows, drawShadowLayer, drawShadowPath, drawDarkness, drawFireflies, getDarkness, getDayPhase, getLights, getSun, endShadowFrame, isNight, MIN_SHADOW_ALPHA, nightProgress, setShadowsEnabled, setStaffTip, tickDaytime, timeOfPhase } from './world.daytime.js';
export { ORE_KINDS, generateMap, generateMapSteps, getMapCount, getOreSpawnerRadius, getOreSpawners, getOreSpotsAround, isDesertTile, isInsideRuin, isSavannaTile, isWaterReachable, markStartingZoneBoars, markStartingZoneResources, placeBeaches, placeEditorRuins, placeLakeBeaches, placeOre, placeRuinsAt, pointIn, spawnForestAware, spawnResource, startingBoarCount } from './world.generator.js';
export { isContinentMap } from './world.continent.js';
export { createMountainMask } from './world.mountains.js';
export { createPlagueEdgeEntrances, createPlagueEnemyRoute, createPlagueReachableGrid, createPlagueRouteCorridor, findPlaguePathTarget, hasReachablePlagueEdge } from './world.plague-paths.js';
export { drawTerritory, getFrontier, getFrontierTiles, getTerritoryBox, getTerritoryMask, hasTerritory, inEnemyTerritory, inTerritory, isOutskirts, setTerritoryEnabled, territoryRadiusToward } from './world.territory.js';
export { drawFog, exportFog, fogAt, hasFog, importFog, isExplored, isVisible, resetFog, tickFog } from './world.fog.js';
