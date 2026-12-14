// The door of engine/movement/: what it gives to the rest of the game. Other folders import from
// here, never from its files directly (ESLint checks it); a name not listed is the folder's own business.

export { clampEntityToBounds, collidesWithBoxList, collidesWithEnemyNaturalResource, collidesWithWall, collidesWithWater, ejectEntitiesFromTile, separateSettlersFromEnemies } from './collision.js';
export { countNear, forEachSettlerNear, someEnemyNear, someSettlerNear } from './neighbours.js';
export { findPathAStar, getEnemyReach, getReachDistanceToResource, getReachSteps, getSettlerReach, hasClearEnemyLine, invalidateAllPaths, isTileBlockedForEnemyStrict, isTileBlockedForSettler, isTownHallFootprintTile, resetSharedReach, setReachBounds } from './pathfinding.js';
export { getResourceApproachPoint, moveEntityTowards, rescueSettlerFromResource } from './steering.js';
export { canReachByRaft, createDockRaft, destroyLostRaft, destroyOrphanedRafts, getRaftApproachPoint, getRaftWorkTarget, isRaftNeededForSettlerReturn, moveEntityWithRaft, returnRaftToDock, tickRaftTrip, waterTileAt } from './rafts.js';
export { moveEntityTowardsFoot } from './steering.js';
