// The door of domains/conflict/combat/: what it gives to the rest of the game. Other folders import from
// here, never from its files directly (ESLint checks it); a name not listed is the folder's own business.

export { clearEnemyTents, engageEnemy, escortGatherers, fightEnemies, holdPost, joinsTentAssault, restockQuiver, shelterFromEnemy, strikeBack, TENT_ASSAULT_FIGHT_DISTANCE, updateMarkedTargetAccessNow } from './combat.behaviours.js';
export { clearOrders, commandTap, fightByOrders, followCommand, holdPosition, orderTap } from './combat.orders.js';
export { drawBloodOnGround, drawBodyBlood, drawBurning, drawCorpses, drawProjectiles, drawTargetMark, drawWeaponBlood } from './combat.draw.js';
export { addCorpse, addCorpseLoot, ageBloodAndDung, ageStuckArrows, applySpikeTraps, areAdjacentTiles, baseRadiusToward, bleed, breakEnemyBuildingOnPath, canBreakEnemyBuilding, canReachGolemOnFoot, damageEnemy, getBaseRadius, getProjectileAimPoint, hasLineOfFire, hasMeleeReach, isDefenseAlert, isInSafeArea, meleeApproachPoint, meleeStrikeDistance, performAttack, shouldUseRangedDagger, tickProjectiles, trackAllFootprints, tryGolemStun, updateBurning, updateCorpses } from './combat.rules.js';
