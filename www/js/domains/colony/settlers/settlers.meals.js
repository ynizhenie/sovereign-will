// Meals eaten (#248): a hungry settler goes to the nearest storage, takes its food and eats it there, a bite
// at a time, for meals.eatSeconds. An archer in a tower eats where it is; in a wave a meal waits till it's
// beaten (missed, it's eaten on the go when the next one's due, see tickMeals); with nothing to eat, there's
// no going for it

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { game } from '../../../engine/world/index.js';
import { canReachByRaft, getReachDistanceToResource, getSettlerReach } from '../../../engine/movement/index.js';
import { findNearestStorage, isAtStorage, isFoodKind, stock, walkToStorage } from '../storage/index.js';
import { isDefenseAlert } from '../../conflict/combat/index.js';
import { eatMeal, isBigBody } from './settlers.rules.js';
import { says } from './settlers.voices.js';

// The kind of food most in the stock, to be seen eating it
function foodLook() {
  const kinds = Object.entries(game.foodMix || {}).filter(([kind, n]) => isFoodKind(kind) && n >= 1).sort((a, b) => b[1] - a[1]);
  const kind = kinds.length ? GAME_CONFIG.foodKinds[kinds[0][0]] : null;
  return kind ? kind.icon : 'food';
}

// what a settler finishes before it goes to eat (its last tick's behaviour)
const BUSY = new Set(['followCommand', 'harvest', 'harvestMarked', 'build', 'repairBuilding', 'fish', 'pickApples', 'tendFarmZones', 'waterCrops', 'deliverMaterials', 'craftItem', 'cook']);
const mealTasks = new WeakMap();

function mealTaskTarget(s) {
  return s.orderTarget || s.orderSpot || s.markTarget || s.pickedRes || s.order?.target ||
    (s.carrying && (s.carrying.forBlueprint || s.carrying.forFire)) || null;
}

function taskTargetExists(target) {
  return game.blueprints.includes(target) || game.buildings.includes(target) ||
    game.enemies.includes(target) || game.enemyTents.includes(target) ||
    game.boars.includes(target) || game.corpses.includes(target) ||
    game.waterTiles.includes(target) || game.farmPlots.includes(target) ||
    game.farmZones.includes(target) ||
    Object.values(GAME_CONFIG.mapResources).some(def => game[def.list].includes(target));
}

function taskIsStillActive(s, task) {
  if (s.raftTrip) return true;
  if (task.activity === 'followCommand') {
    if (s.orderTarget === task.target || s.order?.target === task.target) return true;
    return s.orderSpot === task.target && Math.hypot(s.x - task.target.x, s.y - task.target.y) > 8;
  }
  if (task.target) {
    if (task.intent === 'apples' && !task.target.applesReady) return false;
    if (task.intent === 'coconuts' && !task.target.coconutsReady) return false;
    if (mealTaskTarget(s) !== task.target || !taskTargetExists(task.target)) return false;
    return getReachDistanceToResource(getSettlerReach(s), task.target) !== Infinity ||
      canReachByRaft(s, task.target);
  }
  return s.activity === task.activity && BUSY.has(s.activity) &&
    (!task.behaviour || s.lastBehaviour === task.behaviour);
}

export function goEat(s, tick) {
  if (s.eating) { mealTasks.delete(s); s.patrolTarget = null; return true; } // (counted down in tickMeals)
  if (s.isPossessed || !s.wantsMeal) { mealTasks.delete(s); return false; }
  const cost = isBigBody(s) ? 2 : 1;
  if (s.towerAssignment || (stock.food || 0) + (stock.worms || 0) < cost) {
    if ((stock.food || 0) + (stock.worms || 0) < cost) says(s, 'hungry'); // (nothing to eat, #252)
    mealTasks.delete(s);
    s.wantsMeal = false; eatMeal(s); return false;
  }
  if (tick.isWaveActive || isDefenseAlert() || s.carrying) return false; // (later: after the wave, its load home first)
  // Finish the active job before eating; a raft trip is part of that job too.
  if (s.raftTrip) return false;
  let task = mealTasks.get(s);
  if (!task && BUSY.has(s.activity)) {
    const target = mealTaskTarget(s);
    task = { activity: s.activity, behaviour: s.lastBehaviour, target, intent: target && target.markIntent };
    mealTasks.set(s, task);
  }
  if (task && taskIsStillActive(s, task)) return false;
  mealTasks.delete(s);
  s.patrolTarget = null;
  s.huntingBoar = null;
  s.markTarget = null;
  s.petFlushTarget = null;
  const storage = findNearestStorage(s);
  if (!isAtStorage(s, storage)) { walkToStorage(s, storage, tick.dt); return true; }
  const look = foodLook();
  s.wantsMeal = false;
  eatMeal(s);
  s.eating = { left: GAME_CONFIG.meals.eatSeconds, icon: look };
  return true;
}
