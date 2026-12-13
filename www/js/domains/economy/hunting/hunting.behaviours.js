// Hunting a boar and carrying its carcass home

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { TILE_SIZE, game, rand } from '../../../engine/world/index.js';
import { hasFog, isVisible } from '../../world/index.js';
import { getWeaponStats, isRangedWeapon } from '../../colony/equipment/index.js';
import { getPlayerFaction } from '../../factions/index.js';
import { finishHarvest } from '../gathering/index.js';
import { moveEntityTowards } from '../../../engine/movement/index.js';
import { woundBoar } from './hunting.rules.js';
import { hasLineOfFire, performAttack } from '../../conflict/combat/index.js';
import { faceTowards, getUnitAttackSpeedMultiplier, getUnitHuntingDamageMultiplier, petKindOf, startSwing } from '../../colony/settlers/index.js';
import { playWorkSound } from '../../../app/index.js';

const SEARCH_ROUND = 4 * TILE_SIZE; // (how far off where it really is a soldier looks for a boar in the dark)

/**
 * @typedef {Object} HuntBoar
 * @property {number} x
 * @property {number} y
 * @property {boolean} [isCarcass]
 * @property {boolean} [hidden]
 * @property {Object} [hideTarget]
 * @property {number} [fleeTimer]
 * @property {boolean} [sprinting]
 * @property {Object} [collector]
 * @property {number} [butcher]
 * @property {Record<string, number>} [yield]
 */

/**
 * @param {import('../../../engine/world/types.js').Settler} hunter
 * @param {HuntBoar} boar
 */
function hasFlushCompanion(hunter, boar) {
  const keepers = game.settlers.filter(s => (s.role === 'soldier' || s.role === 'archer') && !s.leaving && s.hp > 0);
  return game.settlers.some(pet => {
    const kind = petKindOf(pet);
    if ((kind !== 'dog' && kind !== 'beast') || pet.isPossessed || pet.leaving || pet.hp <= 0) return false;
    const linkedKeeper = pet.raftCompanionId == null ? null
      : game.settlers.find(s => s.id === pet.raftCompanionId && !s.leaving && s.hp > 0);
    const trip = /** @type {{stage?: string} | null | undefined} */ (linkedKeeper?.raftTrip);
    if (trip && (trip.stage !== 'working' || linkedKeeper.onRaft)) return false;
    let keeper = linkedKeeper || null;
    if (!keeper) {
      let nearest = Infinity;
      for (const candidate of keepers) {
        const distance = Math.hypot(candidate.x - pet.x, candidate.y - pet.y);
        if (distance < nearest) { nearest = distance; keeper = candidate; }
      }
    }
    const nearbyKeeper = linkedKeeper ||
      (keeper && Math.hypot(keeper.x - pet.x, keeper.y - pet.y) < 20 * TILE_SIZE ? keeper : null);
    return nearbyKeeper === hunter && hunter.huntingBoar === boar;
  });
}

// Hunt a boar or collect its carcass
/**
 * @param {import('../../../engine/world/types.js').Settler} s
 * @param {HuntBoar} boar
 * @param {{dt: number}} tick
 */
export function huntBoar(s, boar, tick) {
  const dt = tick.dt;
  s.huntingBoar = boar;
  let dist = Math.hypot(boar.x - s.x, boar.y - s.y);
  if (boar.isCarcass) {
    if (dist > 25) {
      moveEntityTowards(s, boar.x, boar.y, s.speed, false, dt);
    } else {
      // butchered where it lies, the blade going
      boar.collector = s;
      s.working = 0.1; s.workKind = 'butcher'; // (a knife, #279)
      faceTowards(s, boar.x, boar.y);
      boar.butcher = (boar.butcher || 0) + dt / GAME_CONFIG.mapResources.boar.butcherSeconds;
      playWorkSound(s, 'chop', 0.4);
      if (boar.butcher >= 1) {
        if (getPlayerFaction().id === 'undead') {
          /** @type {Record<string, number>} */
          const sourceYield = boar.yield || GAME_CONFIG.mapResources.boar.yield;
          const { rawMeat = 0, ...otherYield } = sourceYield;
          boar.yield = { ...otherYield, rot: (otherYield.rot || 0) + rawMeat };
        }
        finishHarvest(s, boar, 'boar');
      }
    }
    s.patrolTarget = null;
    return;
  }
  if (boar.hidden || boar.hideTarget) {
    const hasCompanion = hasFlushCompanion(s, boar);
    if (hasCompanion && !(boar.hideTarget && !boar.hidden)) {
      s.path = null;
      s.pathTarget = null;
      s.patrolTarget = null;
      s.moveVx = 0;
      s.moveVy = 0;
      return;
    }
    if (boar.hidden) {
      s.huntingBoar = null;
      if (s.markTarget === boar) s.markTarget = null;
      s.boarSearch = null;
      s.path = null;
      s.pathTarget = null;
      s.patrolTarget = null;
      s.moveVx = 0;
      s.moveVy = 0;
      return;
    }
  }
  // (27.10, 6) one in the dark: where it is isn't known, only about where; looked for there, from spot to
  // spot round it, till it's seen
  if (hasFog() && !isVisible(boar.x, boar.y)) {
    let guess = s.boarSearch;
    if (!guess || guess.boar !== boar || Math.hypot(s.x - guess.x, s.y - guess.y) < 15 || Math.hypot(boar.x - guess.x, boar.y - guess.y) > SEARCH_ROUND * 1.5) {
      const angle = rand() * Math.PI * 2, d = rand() * SEARCH_ROUND;
      guess = s.boarSearch = { boar, x: boar.x + Math.cos(angle) * d, y: boar.y + Math.sin(angle) * d };
    }
    moveEntityTowards(s, guess.x, guess.y, s.speed * 0.8, false, dt);
    s.patrolTarget = null;
    return;
  }
  s.boarSearch = null;
  const hunt = getWeaponStats(s, 'hunt');
  if (boar.hideTarget && !boar.hidden && hasFlushCompanion(s, boar)) {
    const chaseRange = 3 * TILE_SIZE;
    const distanceToGrass = Math.hypot(boar.x - boar.hideTarget.x, boar.y - boar.hideTarget.y);
    if (distanceToGrass <= chaseRange) {
      moveEntityTowards(s, boar.x, boar.y, s.speed, false, dt);
    } else {
      s.path = null;
      s.pathTarget = null;
      s.moveVx = 0;
      s.moveVy = 0;
    }
    s.patrolTarget = null;
    faceTowards(s, boar.x, boar.y);
    return;
  }
  if (dist > hunt.range) {
    moveEntityTowards(s, boar.x, boar.y, s.speed, false, dt);
  } else {
    if (isRangedWeapon(s.weapon)) {
      // only with a clear shot: no arrows wasted on trees and stones in the way
      if (hasLineOfFire(s.x, s.y, boar.x, boar.y)) performAttack(s, boar.x, boar.y, false, boar);
      else moveEntityTowards(s, boar.x, boar.y, s.speed, false, dt);
    } else if (!((boar.fleeTimer || 0) > 0 && boar.sprinting) && (s.attackCooldown ?? 0) <= 0) { // not mid-sprint
      woundBoar(boar, hunt.damage * hunt.multiplier * getUnitHuntingDamageMultiplier(s), s, s.x, s.y);
      const attackCooldown = hunt.cooldown / getUnitAttackSpeedMultiplier(s, 'melee');
      s.attackCooldown = attackCooldown;
      startSwing(s, Math.min(0.35, attackCooldown * 0.8));
      faceTowards(s, boar.x, boar.y);
    }
  }
  s.patrolTarget = null;
}
