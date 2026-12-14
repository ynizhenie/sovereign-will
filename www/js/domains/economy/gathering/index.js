// The door of domains/economy/gathering/: what it gives to the rest of the game. Other folders import from
// here, never from its files directly (ESLint checks it); a name not listed is the folder's own business.

export { canGather, getWorkPriority, isFreeHands, harvest, harvestMarked, pickApplesFrom, pickFruitFrom, updateMarkedResourceAccess, updateMarkedResourceAccessNow, workResource } from './gathering.behaviours.js';
export { depthSortedTrees, drawBackroomsNatureFront, drawCactiBouldersGrassBushes, drawDepthTree, drawHarvestProgress, drawPriorityMarks, drawStillShadows, drawSticksPebblesOre, stillShadowsVersion, drawTrees, drawWindLeaves } from './gathering.draw.js';
export { drawFarmPlotArt } from './gathering.art.js';
export { addMapResource, fellTree, finishHarvest, getHarvestableResources, hasMine, getMapResourceDef, getWorkableResources, getMapResourceKind, scheduleRespawn, updatePendingRespawns, appleTreesAmong, fruitTreesAmong, getTreeFruitConfig, isTreeFruitReady, growingTrees, markTreesChanged, setResourcePriority } from './gathering.rules.js';
export { keepNatureOnCard, treesToDrawOver } from './gathering.card.js';
