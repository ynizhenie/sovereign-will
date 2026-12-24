// What enemies do by themselves, each tick

import { GAME_CONFIG, getDefinition } from '../../../content/configs/index.js';
import { getWeaponStats, isRangedWeapon, isSpearWeapon } from '../../colony/equipment/index.js';
import { TILE_SIZE, firstOf, game, getGridPos, isDoor, rand, someNear, townHall } from '../../../engine/world/index.js';
import { getTerritoryMask, hasFog, inEnemyTerritory, inTerritory, isNight } from '../../world/index.js';
import { removeBuilding } from '../../economy/building/index.js';
import { enemyBuildingAttack, enemyDamagePerSecond, enemyFactionOf, enemyHitCooldown, findNearestEnemyTent, getEnemyDef, setEnemyLevelForWave } from './waves.rules.js';
import { getEnemyFaction } from '../../factions/index.js';
import { stepScoutExit } from './waves.scouts.js';
import { addUnitExperience, damageSettler, faceTowards, getUnitAttackSpeedMultiplier, getUnitHealingSpeedMultiplier, getUnitWeaponProgressionTrack, isBigBody, isUntouchable, speak, startSwing, tauntOnSight } from '../../colony/settlers/index.js';
import { fellTree, scheduleRespawn } from '../../economy/gathering/index.js';
import { enemyNecromancy } from '../../factions/undead/index.js';
import { clampEntityToBounds, collidesWithBoxList, findPathAStar, invalidateAllPaths, isTileBlockedForEnemyStrict, isTileBlockedForSettler, moveEntityTowards } from '../../../engine/movement/index.js';
import { damageEnemy, getProjectileAimPoint, hasLineOfFire, hasMeleeReach, meleeApproachPoint, meleeStrikeDistance, shouldUseRangedDagger, tryGolemStun } from '../combat/index.js';
import { findTowerExit } from '../towers/index.js';
import { playSound } from '../../../app/index.js';
import { enemyMedicKeepsBack, enemyPanic, ghostScare, isStunned, necromancerKeepsBack, shakeMorale } from '../morale/index.js';
import { markPlagueEnemyEscaped, plagueEnemyTarget } from '../../../modes/plague/index.js';
import { damageTrader } from '../../colony/trader/index.js';

let waveTerritoryMaskTick = -1;
let waveTerritoryMask = null;
let waveEnemyCamps = [];

function blocksPlayerTerritory(gx, gy) {
  if (waveTerritoryMaskTick !== game.pathTick) {
    waveTerritoryMaskTick = game.pathTick;
    waveTerritoryMask = getTerritoryMask();
    const camps = game.enemyCamps?.length ? game.enemyCamps : game.enemyCamp ? [game.enemyCamp] : [];
    waveEnemyCamps = camps.map(camp => ({ ...getGridPos(camp.x, camp.y), radius: camp.radius || 0 }));
  }
  if (!waveTerritoryMask || gx < 0 || gy < 0 || gx >= game.COLS || gy >= game.ROWS ||
      !waveTerritoryMask[gy * game.COLS + gx]) return false;
  return !waveEnemyCamps.some(camp => Math.abs(gx - camp.gx) <= camp.radius && Math.abs(gy - camp.gy) <= camp.radius);
}

// Every enemy's tick, last first
export function tickEnemies(dt) {
  const tick = { meleeFighting: new Map(), meleeOn: new Map(), meleeAngles: new Map() };
  for (let i = game.enemies.length - 1; i >= 0; i--) tickEnemy(game.enemies[i], dt, tick);
}

function tendCampfire(en, dt) {
  if (!en.campFireKeeper) return false;
  const fire = game.buildings.find(building => building.enemyCampStructure && building.campId === en.campId &&
    building.type === 'campfire' && building.hp > 0);
  const outpost = game.enemyTents.find(tent => tent.campStructure && tent.outpost && tent.campId === en.campId && tent.hp > 0);
  if (!fire || !outpost || !en.guard) return false;
  const fuelLeft = fire.fuelLeft || 0;
  if ((en.campFuelLoad || 0) > 0) {
    if (Math.hypot(en.guard.x - en.x, en.guard.y - en.y) > 12) {
      moveEntityTowards(en, en.guard.x, en.guard.y, en.speed, true, dt);
      return true;
    }
    fire.fuelLeft = Math.max(fire.fuelLeft || 0, GAME_CONFIG.raid.fireFuelPerTend);
    en.campFuelLoad = 0;
  } else if (fuelLeft <= GAME_CONFIG.raid.fireFuelReserve) {
    const centre = getGridPos(outpost.x, outpost.y);
    const fireCell = getGridPos(fire.x, fire.y);
    let pickup = null;
    for (let radius = 1; radius <= GAME_CONFIG.raid.campRadiusTiles + 1 && !pickup; radius++) {
      for (let dy = -radius; dy <= radius && !pickup; dy++) for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const gx = centre.gx + dx, gy = centre.gy + dy;
        const x = gx * TILE_SIZE + TILE_SIZE / 2, y = gy * TILE_SIZE + TILE_SIZE / 2;
        if ((gx === fireCell.gx && gy === fireCell.gy) || isTileBlockedForSettler(gx, gy) ||
            game.enemies.some(enemy => enemy.hp > 0 && Math.hypot(enemy.x - x, enemy.y - y) < 26)) continue;
        pickup = { x, y };
        break;
      }
    }
    if (!pickup) return true;
    if (Math.hypot(pickup.x - en.x, pickup.y - en.y) > 38) {
      moveEntityTowards(en, pickup.x, pickup.y, en.speed, true, dt);
      return true;
    }
    en.campFuelLoad = GAME_CONFIG.raid.fireFuelPerTend;
    moveEntityTowards(en, en.guard.x, en.guard.y, en.speed, true, dt);
    return true;
  }
  if (Math.hypot(en.guard.x - en.x, en.guard.y - en.y) > 6) {
    moveEntityTowards(en, en.guard.x, en.guard.y, en.speed, true, dt);
    return true;
  }
  faceTowards(en, fire.x, fire.y);
  campGuardTalk(en, dt);
  return true;
}

function campGuardIntruder(en) {
  const camp = (game.enemyCamps || []).find(item => item.id === en.campId) || game.enemyCamp;
  if (!camp) return null;
  const reach = GAME_CONFIG.raid.guardTiles * TILE_SIZE;
  return game.settlers.find(settler => settler.hp > 0 && !isUntouchable(settler) &&
    (!settler.raider || (game.raidActive && en.campId === game.raidCampId)) &&
    Math.hypot(settler.x - camp.x, settler.y - camp.y) <= reach) || null;
}

function campGuardBuildingTarget(en) {
  const camp = (game.enemyCamps || []).find(item => item.id === en.campId) || game.enemyCamp;
  if (!camp) return null;
  const reach = GAME_CONFIG.raid.guardTiles * TILE_SIZE;
  let target = null, nearest = Infinity;
  for (const building of game.buildings) {
    if (building.side === 'red' || building.enemyCampStructure || building.hp <= 0 ||
        Math.hypot(building.x - camp.x, building.y - camp.y) > reach) continue;
    const distance = Math.hypot(building.x - en.x, building.y - en.y);
    if (distance < nearest) { target = building; nearest = distance; }
  }
  return target;
}

function campGuardTarget(en) {
  const intruder = campGuardIntruder(en);
  const building = campGuardBuildingTarget(en);
  if (!intruder || !building) return intruder || building;
  // Keep one guard on nearby structures while the rest defend against player units.
  const buildingGuard = game.enemies.some(other => other !== en && other.campGuard && other.campId === en.campId &&
    other.hp > 0 && game.buildings.some(building => building === other.campIntruderTarget));
  return buildingGuard ? intruder : building;
}

/** @typedef {import('../../../engine/world/types.js').Enemy} Enemy */
/** @typedef {import('../../../engine/world/types.js').Settler} Settler */
/** @typedef {import('../../../engine/world/types.js').TownHall} TownHall */
/** @typedef {import('../../../engine/world/types.js').Trader} Trader */
/** @typedef {import('../../../engine/world/types.js').Enemy & { healTarget?: import('../../../engine/world/types.js').Enemy | null }} EnemyWithHealTarget */

// An enemy medic (#203) follows one wounded ally at a time and heals at close range. True while it heals.
function enemyHeal(en, healer, dt) {
  if (game.plagueMode) en.herbs = Infinity;
  else if (en.herbs === undefined) en.herbs = healer.bagSize;
  const battle = game.gameMode === 'battle';
  const medic = GAME_CONFIG.medic;
  const healRange = healer.healRange ?? medic.range;
  const isSupport = unit => {
    const def = getEnemyDef(unit);
    return !!(def.healer || def.necromancer);
  };
  const available = other => other.hp > 0 && other.hp < other.maxHp &&
    !game.enemies.some(unit => unit !== en && unit.hp > 0 && isSupport(unit) &&
      /** @type {EnemyWithHealTarget} */ (unit).healTarget === other);
  const support = /** @type {EnemyWithHealTarget} */ (en);
  let patient = support.healTarget && game.enemies.includes(support.healTarget) && available(support.healTarget) &&
    Math.hypot(support.healTarget.x - en.x, support.healTarget.y - en.y) <= healer.range ? support.healTarget : null;
  let best = patient ? -1 : Infinity;
  if (!patient) {
    for (const other of game.enemies) {
      if (other === en || !available(other)) continue;
      const def = getEnemyDef(other);
      const score = Math.hypot(other.x - en.x, other.y - en.y) + (def.type === 'archer' || def.weapon !== 'fist' ? 0 : 10000);
      if (score < best) { best = score; patient = other; }
    }
  }
  if (!patient && en.hp < en.maxHp && available(en)) patient = en;
  if (!patient) { support.healTarget = null; return false; }
  support.healTarget = patient;
  if (!battle && en.herbs <= 0) {
    const tent = game.enemyHerbStock > 0 ? findNearestEnemyTent(en) : null;
    if (!tent) return false;
    if (Math.hypot(tent.x - en.x, tent.y - en.y) > GAME_CONFIG.enemyTents.buildDistance) {
      moveEntityTowards(en, tent.x, tent.y, en.speed, true, dt);
      return true;
    }
    const refill = Math.min(healer.refill, game.enemyHerbStock);
    en.herbs += refill;
    game.enemyHerbStock -= refill;
  }
  if (Math.hypot(patient.x - en.x, patient.y - en.y) > healRange + patient.radius) {
    moveEntityTowards(en, patient.x, patient.y, en.speed, true, dt);
  } else {
    en.healTimer = (en.healTimer || 0) + dt * getUnitHealingSpeedMultiplier(en);
    addUnitExperience(en, dt / GAME_CONFIG.unitProgression.healingSecondsPerExperience, 'healing');
    if (en.healTimer >= healer.healSeconds) {
      en.healTimer %= healer.healSeconds;
      if (!battle) en.herbs--;
      patient.hp = Math.min(patient.maxHp, patient.hp + medic.healPerHerb);
    }
    patient.treatedAt = game.pathTick; // (#326: green crosses rising off it)
    en.working = 0.1;
    en.workKind = 'heal';
    faceTowards(en, patient.x, patient.y);
  }
  return true;
}

// (#314) Enemy ghosts keep to their necromancers, split between them, and dive at nearby settlers.
function enemyGhost(en) {
  const g = GAME_CONFIG.pets.ghost;
  const necros = game.enemies.filter(other => other.hp > 0 && getEnemyDef(other).necromancer);
  if (en.escort && !necros.includes(en.escort)) en.escort = null;
  if (!en.escort) {
    const taken = n => game.enemies.filter(other => other !== en && getEnemyDef(other).pet === 'ghost' && other.escort === n).length;
    let best = Infinity;
    for (const necro of necros) {
      if (taken(necro) >= g.carry) continue;
      const d = Math.hypot(necro.x - en.x, necro.y - en.y);
      if (d < best) { best = d; en.escort = necro; }
    }
  }

  const reach = g.diveTiles * TILE_SIZE;
  const nearby = x => game.settlers.filter(s => s.hp > 0 && !s.ancientStoneGolem && !s.panic && !isStunned(s) &&
    !isUntouchable(s) && Math.hypot(s.x - x.x, s.y - x.y) <= reach);
  const targets = [...nearby(en), ...(en.escort ? nearby(en.escort) : [])];
  let target = null, best = Infinity;
  for (const settler of targets) {
    const d = Math.hypot(settler.x - en.x, settler.y - en.y);
    if (d < best) { best = d; target = settler; }
  }
  if (target) {
    const d = Math.hypot(target.x - en.x, target.y - en.y), step = g.diveSpeed * GAME_CONFIG.movementScale;
    faceTowards(en, target.x, target.y);
    if (d > Math.max(14, step)) { en.x += (target.x - en.x) / d * step; en.y += (target.y - en.y) / d * step; return; }
    target.ghostPanicFrom = { x: en.x, y: en.y };
    ghostScare(target, 'settler');
    Object.assign(en, { hp: 0, crumbled: true, rewardGranted: true, fled: true });
    return;
  }

  const homes = en.escort ? [en.escort] : game.enemyTents.length ? game.enemyTents : en.battleEntry ? [en.battleEntry] : [townHall];
  const home = homes[Math.abs(en.id || 0) % homes.length];
  const t = game.pathTick / 60 + (en.id || 0);
  const x = home.x + Math.cos(t * 0.8) * 26, y = home.y - 12 + Math.sin(t * 1.1) * 14;
  const d = Math.hypot(x - en.x, y - en.y), step = en.speed * 0.6 * GAME_CONFIG.movementScale;
  if (d > 0.5) {
    faceTowards(en, x, y);
    en.x += (x - en.x) / d * Math.min(step, d);
    en.y += (y - en.y) / d * Math.min(step, d);
  }
}

// Enemy dogs and beasts keep with their fighters, but attack when an opponent is near either of them.
// With no fighters to follow, they use the ordinary enemy combat behaviour and advance into the fight.
function enemyPetKeepsNear(en, dt) {
  const c = GAME_CONFIG.pets;
  const fighters = game.enemies.filter(other => {
    if (other === en || other.hp <= 0) return false;
    const def = getEnemyDef(other);
    return !def.pet && !def.healer && !def.necromancer;
  });
  /** @type {import('../../../engine/world/types.js').Enemy | null} */
  let keeper = null;
  for (const other of fighters) {
    if (!keeper || Math.hypot(other.x - en.x, other.y - en.y) < Math.hypot(keeper.x - en.x, keeper.y - en.y)) keeper = other;
  }
  if (!keeper || Math.hypot(keeper.x - en.x, keeper.y - en.y) >= 20 * TILE_SIZE) return false;

  const guard = c.guardTiles * TILE_SIZE;
  if (game.settlers.some(s => s.hp > 0 && !isUntouchable(s) &&
    (Math.hypot(s.x - en.x, s.y - en.y) <= guard || Math.hypot(s.x - keeper.x, s.y - keeper.y) <= guard))) return false;

  const angle = (Number(en.id) || 0) * 2.399;
  const radius = c.followTiles * TILE_SIZE;
  const x = keeper.x + Math.cos(angle) * radius, y = keeper.y + Math.sin(angle) * radius;
  const off = Math.hypot(x - en.x, y - en.y);
  if (off > 44 || (en.petFollowing && off > 10)) {
    en.petFollowing = true;
    moveEntityTowards(en, x, y, en.speed, true, dt);
  } else {
    en.petFollowing = false;
  }
  return true;
}

function stopEnemyCorpseMeal(en) {
  en.corpseMealTarget = null;
  en.corpseMealTimer = 0;
  if (en.workKind === 'devour') { en.working = 0; en.workKind = null; }
}

function enemyEatCorpse(en, dt) {
  const recentlyStruck = en.struckBy && game.settlers.includes(en.struckBy) && en.struckBy.hp > 0 &&
    game.pathTick - (en.struckTick ?? -Infinity) < STRUCK_TICKS;
  const nearbySettler = game.settlers.some(s => s.hp > 0 && !isUntouchable(s) &&
    Math.hypot(s.x - en.x, s.y - en.y) <= GAME_CONFIG.pets.guardTiles * TILE_SIZE);
  if (enemyFactionOf(en.enemyKey).id !== 'demons' || en.hp >= en.maxHp || recentlyStruck || nearbySettler) {
    stopEnemyCorpseMeal(en);
    return false;
  }

  const available = corpse => game.corpses.includes(corpse) && !corpse.raising &&
    !(corpse.raisedBy && corpse.raisedBy.hp > 0) &&
    !game.enemies.some(other => other !== en && other.hp > 0 && other.corpseMealTarget === corpse);
  let corpse = available(en.corpseMealTarget) ? en.corpseMealTarget : null;
  if (!corpse) {
    corpse = game.corpses.filter(available)
      .sort((a, b) => Math.hypot(a.x - en.x, a.y - en.y) - Math.hypot(b.x - en.x, b.y - en.y))[0] || null;
  }
  if (!corpse) { stopEnemyCorpseMeal(en); return false; }
  en.corpseMealTarget = corpse;
  if (Math.hypot(corpse.x - en.x, corpse.y - en.y) > 16) {
    moveEntityTowards(en, corpse.x, corpse.y, en.speed, true, dt);
    en.corpseMealTimer = 0;
    return true;
  }
  faceTowards(en, corpse.x, corpse.y);
  en.working = 0.1;
  en.workKind = 'devour';
  en.corpseMealTimer = (en.corpseMealTimer || 0) + dt;
  if (en.corpseMealTimer >= GAME_CONFIG.eatCorpseSeconds) {
    game.corpses.splice(game.corpses.indexOf(corpse), 1);
    en.hp = en.maxHp;
    stopEnemyCorpseMeal(en);
    playSound('eat', en);
  }
  return true;
}

// One enemy: builds its tent, or picks a target (a settler near it or the town hall), shoots or walks up,
// breaks through what blocks its way, and strikes
export function tickEnemy(en, dt, tick = { meleeFighting: new Map() }) {
  if (en.hp <= 0) return;
  tick.meleeOn ||= new Map();
  tick.meleeAngles ||= new Map();
  en.aimVx = 0;
  en.aimVy = 0;
  if (game.gameMode === 'menu' && game.menuScene === 'demon' && en.menuStaged) {
    const target = en.menuEntryTarget;
    if (target && Math.hypot(target.x - en.x, target.y - en.y) > 8) {
      moveEntityTowards(en, target.x, target.y, en.speed, true, dt);
    }
    return;
  }
  if (game.gameMode === 'menu' && game.menuScene === 'fight' && en.menuStaged) {
    const target = en.menuEntryTarget;
    if (target && Math.hypot(target.x - en.x, target.y - en.y) > 8) {
      moveEntityTowards(en, target.x, target.y, en.speed, true, dt);
      return;
    }
    en.menuStaged = false;
    delete en.menuEntryTarget;
  }
  if (en.menuThreat && (!en.attackTarget || !game.settlers.includes(en.attackTarget) || en.attackTarget.hp <= 0)) {
    if (!en.attackTarget || !game.settlers.includes(en.attackTarget) || en.attackTarget.hp <= 0) return;
  }
  if (en.weapon === 'rifle' && game.gameMode === 'battle') {
    en.attackCooldown = Math.max(0, (en.attackCooldown || 0) - dt);
    if ((en.rifleAmmo || 0) <= 0 && en.attackCooldown === 0) en.rifleAmmo = GAME_CONFIG.weapons.rifle.combat.magazine;
  }
  if (en.portalTransit) return;
  if (isStunned(en)) return;
  const activeCampGuard = en.campGuard && game.raidActive && en.campId === game.raidCampId;
  const chasingScout = en.campGuard && en.scoutChasing && en.attackTarget &&
    game.settlers.includes(en.attackTarget);
  if (en.campGuard && !activeCampGuard && !chasingScout) {
    const target = campGuardTarget(en);
    if (target) {
      en.guardOff = true;
      en.campIntruderTarget = target;
      en.attackTarget = target;
      en.asleep = false;
      delete en.campSleepSpot;
      delete en.campPatrolTarget;
      if (game.buildings.includes(target)) {
        const { range } = enemyBuildingAttack(getEnemyDef(en));
        const reach = range ?? en.radius + (target.radius || 15) + 4;
        if (Math.hypot(target.x - en.x, target.y - en.y) > reach) {
          moveEntityTowards(en, target.x, target.y, en.speed, true, dt);
        } else {
          breakBuilding(en, target, getEnemyDef(en), dt);
        }
        return;
      }
    } else {
      if (en.campIntruderTarget) {
        en.attackTarget = null;
        delete en.campIntruderTarget;
        en.guardOff = false;
        en.path = null;
        en.pathTarget = null;
      }
      if (tendCampfire(en, dt)) return;
      if (sleepByCampStructure(en, dt)) return;
      if (en.guard) holdGuardPost(en, dt);
      return;
    }
  }
  if (activeCampGuard) {
    en.asleep = false;
    delete en.campSleepSpot;
  }
  if (en.hp < en.maxHp * 0.3 && !en.hurtVoiceSpoken && !getEnemyDef(en).pet &&
      speak(en, getEnemyFaction().id, 'hurt', true)) en.hurtVoiceSpoken = true;
  clampEntityToBounds(en);
  if (en.ancientStoneGolem && game.gameMode !== 'battle') {
    tickRuinGolem(en, dt);
    return;
  }
  const enemyDef = getEnemyDef(en);
  if (game.plagueMode && tickPlagueEnemy(en, dt)) return;
  if (en.buildTarget) { buildEnemyTent(en, dt, enemyDef); return; }
  if (en.fromWave && game.wavePreparation && en.prepWave === game.wavePreparation.wave) {
    if (en.musterRoute && en.musterRoute.length === 0) return;
    if (en.muster) {
      if (en.musterRoute?.length) {
        const waypoint = en.musterRoute[0];
        if (Math.hypot(waypoint.x - en.x, waypoint.y - en.y) <= 10) en.musterRoute.shift();
        else moveEntityTowards(en, waypoint.x, waypoint.y, en.speed, true, dt, false, blocksPlayerTerritory);
      } else if (Math.hypot(en.muster.x - en.x, en.muster.y - en.y) > 6) {
        moveEntityTowards(en, en.muster.x, en.muster.y, en.speed, true, dt, false, blocksPlayerTerritory);
      }
      else faceTowards(en, townHall.x, townHall.y);
    }
    return;
  }
  if (enemyDef.pet === 'ghost') { enemyGhost(en); return; } // (#314)
  if (game.gameMode === 'battle' && !game.settlers.some(s => s.hp > 0 && !isUntouchable(s))) return;
  if (en.trapped) return; // held in an iron trap (#248): it can't move or strike till it's free
  const ownedTemporaryZombie = !!en.raisedBy && en.temporary !== undefined;
  if (ownedTemporaryZombie && enemyZombieFollowsMaster(en, dt)) return;
  const combatPet = enemyDef.pet === 'dog' || enemyDef.pet === 'beast';
  if ((combatPet || (!enemyDef.pet && !ownedTemporaryZombie)) && enemyPanic(en, dt)) {
    if (!en.buildTarget) return; // in a panic: away to heal (#207)
    en.musterUntil = 0;
  }
  if (enemyEatCorpse(en, dt)) return;
  if (combatPet && enemyPetKeepsNear(en, dt)) return;
  if (en.guard && holdGuardPost(en, dt)) return; // (a defender of an enemy camp, #255)
  if (en.scout) { scoutFlees(en, dt); return; } // (a scout the player pointed at: it only runs, #279)
  if (en.captain) captainOrdersEnemies(en, dt); // (gathering too: the one it tells goes at once)
  if (en.musterUntil && musterHold(en, dt)) return; // (a wave gathering first, #279)

  if (game.pathTick % 15 === 0) {
    const sight = Math.max(GAME_CONFIG.fog.enemySightTiles * TILE_SIZE, enemyDef.ranged ? shotOf(enemyDef).range + 30 : 0);
    const visible = game.settlers.filter(settler => settler.hp > 0 && !isUntouchable(settler) &&
      Math.hypot(settler.x - en.x, settler.y - en.y) <= sight);
    for (const settler of visible) {
      if (tauntOnSight(en, settler)) break;
    }
  }
  if (enemyDef.necromancer && enemyNecromancy(en, enemyDef.necromancer, dt)) return;
  if (enemyDef.necromancer && necromancerKeepsBack(en, dt)) return; // behind its own (#207)
  if (enemyDef.healer && enemyHeal(en, enemyDef.healer, dt)) return;
  if (enemyDef.healer && enemyMedicKeepsBack(en, dt)) return;
  if (enemyDef.ranged && enemyOnPlatform(en, enemyDef, dt)) {
    en.weapon = enemyDef.weapon;
    en.daggerTarget = null;
    en.swingWeapon = null;
    return;
  }
  // (#326) one that hit it a moment ago, still on its feet: it turns on that one, not on with the wall or tent it was breaking
  const struckByGolem = en.struckBy?.ancientStoneGolem && en.struckBy.golemActive &&
    !game.wavePreparation && (en.fromWave || en.waveSummoned);
  const struck = en.struckBy && (game.settlers.includes(en.struckBy) || struckByGolem) && en.struckBy.hp > 0 &&
    !isUntouchable(en.struckBy) &&
    game.pathTick - (en.struckTick || -Infinity) < STRUCK_TICKS ? en.struckBy : null;
  if (struck) en.attackTarget = struck;
  const { target, minDist } = chooseEnemyTarget(en, tick);
  const { shooting, meleeDef, moveTarget: initialMoveTarget } = chooseEnemyAttack(en, enemyDef, target);
  let moveTarget = initialMoveTarget;
  // (#326) an archer out of arrows (and tents to fill up at) draws its dagger, as the player's do
  en.weapon = enemyDef.ranged && meleeDef !== enemyDef ? 'dagger' : en.raisedWeapon || meleeDef.weapon || 'sword';
  const inMelee = !shooting && moveTarget === target;
  const meleePathClear = !inMelee || target === townHall || hasMeleeReach(en, target);
  // an archer with no clear shot walks closer instead of standing off
  const clearShot = shooting && hasLineOfFire(en.x, en.y, target.x, target.y);
  const keepsAway = clearShot && minDist < enemyDef.ranged.keepAway;

  // a melee enemy close enough to strike stands and fights instead of walking into its target
  // the drawn size of a settler: a big one keeps a wider attack distance
  const targetRadius = target === townHall ? townHall.radius : (/** @type {Settler} */ (target).visualRadius || target.radius);
  const daggerStats = enemyDef.ranged && meleeDef !== enemyDef
    ? (GAME_CONFIG.weapons[enemyDef.weapon] || {}).dagger
    : null;
  const meleeWeapon = getDefinition('weapons', meleeDef.weapon) || GAME_CONFIG.weapons.fist;
  const attackRange = daggerStats
    ? targetRadius + daggerStats.range
    : meleeStrikeDistance(en, target, meleeWeapon.combat.range);
  let meleeSlotTarget = null;
  if (inMelee) {
    const slot = tick.meleeOn.get(target) || 0;
    tick.meleeOn.set(target, slot + 1);
    if (!tick.meleeAngles.has(target)) {
      tick.meleeAngles.set(target, Math.atan2(en.y - target.y, en.x - target.x));
    }
    const bodyDistance = targetRadius + en.radius;
    // Keep long-reach weapons outside the crowding distance while still inside their strike range.
    const slotRadius = Math.max(bodyDistance + 8, attackRange - 4);
    if (meleePathClear) {
      meleeSlotTarget = meleeApproachPoint(target, tick.meleeAngles.get(target), slot, slotRadius, true);
      moveTarget = meleeSlotTarget;
    }
  }
  // (#326: not through a shut door or a wall: it walks on, breaking its way to it, instead)
  const canStrike = inMelee && minDist < attackRange && meleePathClear;
  const canShoot = shooting && clearShot && minDist < shotOf(enemyDef).range;
  const holdsGround = keepsAway || canStrike || canShoot;
  const breakingThrough = walkOrBreakThrough(en, enemyDef, moveTarget, holdsGround, dt, canStrike || canShoot);
  if (breakingThrough) return;
  if (shooting) enemyShoot(en, enemyDef, target, minDist, clearShot, dt);
  if (canStrike) {
    if (target !== townHall) tick.meleeFighting.set(target, (tick.meleeFighting.get(target) || 0) + 1);
    enemyStrike(en, enemyDef, meleeDef, target, dt);
  }
}

function tickRuinGolem(golem, dt) {
  if (!golem.golemActive) {
    golem.asleep = true;
    return;
  }
  if (!golem.golemLevelApplied) {
    setEnemyLevelForWave(golem, golem.golemActivationWave ?? game.waveNum);
    golem.golemLevelApplied = true;
  }
  golem.asleep = false;
  if (isStunned(golem)) return;
  const isLiveUnit = unit => unit && unit.hp > 0 && !isUntouchable(unit) &&
    (game.settlers.includes(unit) || game.enemies.includes(unit));
  const preparingWaveEnemy = unit => unit?.fromWave && game.wavePreparation &&
    unit.prepWave === game.wavePreparation.wave;
  if (preparingWaveEnemy(golem.golemAggroTarget)) golem.golemAggroTarget = null;
  const struckRecently = game.pathTick - (golem.struckTick ?? -Infinity) < STRUCK_TICKS;
  if (struckRecently && isLiveUnit(golem.struckBy) && !preparingWaveEnemy(golem.struckBy)) golem.golemAggroTarget = golem.struckBy;
  else if (golem.golemAggroTarget === golem.struckBy) golem.golemAggroTarget = null;
  const radius = GAME_CONFIG.ruins.golem.activationRadiusTiles * TILE_SIZE;
  const inRange = unit => Math.hypot(unit.x - golem.golemHome.x, unit.y - golem.golemHome.y) <= radius;
  const reachable = unit => !!findPathAStar(golem.x, golem.y, unit.x, unit.y, true, 100)?.reached;
  if (!isLiveUnit(golem.golemAggroTarget) || preparingWaveEnemy(golem.golemAggroTarget) ||
      !inRange(golem.golemAggroTarget) || !reachable(golem.golemAggroTarget)) golem.golemAggroTarget = null;
  let target = golem.golemAggroTarget;
  if (!target) {
    if (!isLiveUnit(golem.golemTarget) || !inRange(golem.golemTarget) ||
        preparingWaveEnemy(golem.golemTarget) ||
        (!preparingWaveEnemy(golem.golemTarget) && !reachable(golem.golemTarget)) ||
        (golem.golemTarget.ancientStoneGolem && !golem.golemTarget.golemActive)) golem.golemTarget = null;
    target = golem.golemTarget || [...game.settlers, ...game.enemies]
      .filter(unit => unit !== golem && isLiveUnit(unit) && inRange(unit) &&
        !preparingWaveEnemy(unit) &&
        reachable(unit) &&
        (!unit.ancientStoneGolem || unit.golemActive))
      .sort((a, b) => Math.hypot(a.x - golem.x, a.y - golem.y) - Math.hypot(b.x - golem.x, b.y - golem.y))[0] || null;
    golem.golemTarget = target;
  }
  if (!target) {
    golem.attackTarget = null;
    if (golem.hp < golem.maxHp) {
      golem.hp = Math.min(golem.maxHp, golem.hp + GAME_CONFIG.ruins.golem.regenerationPerSecond * dt);
    }
    if (!golem.golemSpawn) golem.golemSpawn = { x: golem.x, y: golem.y };
    if (Math.hypot(golem.golemSpawn.x - golem.x, golem.golemSpawn.y - golem.y) > 8) {
      moveEntityTowards(golem, golem.golemSpawn.x, golem.golemSpawn.y, golem.speed, true, dt);
    }
    return;
  }
  golem.golemSpawn ||= { x: golem.x, y: golem.y };
  golem.attackTarget = target;
  const distance = Math.hypot(target.x - golem.x, target.y - golem.y);
  const spearTarget = game.settlers.includes(target) && isSpearWeapon(target.weapon);
  const spearStats = spearTarget ? getWeaponStats(target, 'combat') : null;
  const spearReach = spearStats ? meleeStrikeDistance(golem, target, spearStats.range) : 0;
  const reach = spearTarget ? spearReach : golem.radius + (target.visualRadius || target.radius) + 10;
  if (distance > reach || !hasMeleeReach(golem, target)) {
    walkOrBreakThrough(golem, getEnemyDef(golem), target, false, dt, false, true);
    return;
  }
  faceTowards(golem, target.x, target.y);
  golem.golemAttackCooldown = Math.max(0, (golem.golemAttackCooldown || 0) - dt);
  if (golem.golemAttackCooldown > 0) return;
  golem.golemAttackCooldown = GAME_CONFIG.ruins.golem.strikeCooldown / getUnitAttackSpeedMultiplier(golem, 'melee');
  startSwing(golem, 0.5);
  golem.struckAt = game.pathTick;
  playSound('swing', golem);
  const damage = GAME_CONFIG.ruins.golem.strikeDamage;
  if (game.settlers.includes(target)) {
    damageSettler(target, damage, golem);
  } else {
    target.lastHitBy = golem;
    damageEnemy(target, damage);
    target.struckBy = golem;
    target.struckTick = game.pathTick;
  }
  tryGolemStun(golem, target);
  playSound('hit', target);
}
const STRUCK_TICKS = 120; // (2 s: how long a hit turns it)

function enemyZombieFollowsMaster(en, dt) {
  const master = en.raisedBy;
  const necro = master && getEnemyDef(master).necromancer;
  if (!master || !necro || master.hp <= 0 || !game.enemies.includes(master)) {
    en.raisedBy = null;
    return false;
  }
  const fromMaster = unit => Math.hypot(unit.x - master.x, unit.y - master.y);
  const commanded = game.settlers.filter(s => s.hp > 0 && !isUntouchable(s) &&
    fromMaster(s) <= (necro.commandTiles || 10) * TILE_SIZE)
    .sort((a, b) => Math.hypot(a.x - en.x, a.y - en.y) - Math.hypot(b.x - en.x, b.y - en.y))[0];
  const guarded = game.settlers.find(s => s.hp > 0 && !isUntouchable(s) &&
    Math.hypot(s.x - en.x, s.y - en.y) < (necro.guardTiles || 3) * TILE_SIZE);
  const foe = commanded || guarded;
  if (foe) {
    en.attackTarget = foe;
    return false;
  }
  en.attackTarget = null;
  const away = Math.hypot(master.x - en.x, master.y - en.y);
  if (away > (necro.leashTiles || 4) * TILE_SIZE) moveEntityTowards(en, master.x, master.y, en.speed, true, dt);
  else if (away > TILE_SIZE) moveEntityTowards(en, master.x, master.y, en.speed * 0.4, true, dt);
  return true;
}

function tickPlagueEnemy(en, dt) {
  const target = plagueEnemyTarget(en);
  if (target) { en.attackTarget = target; return false; }
  en.attackTarget = null;
  const goal = en.plagueGoal;
  if (!goal) return false;
  if (Math.hypot(goal.x - en.x, goal.y - en.y) <= 14) {
    markPlagueEnemyEscaped(en);
    const index = game.enemies.indexOf(en);
    if (index >= 0) game.enemies.splice(index, 1);
    return true;
  }
  moveEntityTowards(en, goal.x, goal.y, en.speed, true, dt);
  return true;
}

// (#326) An enemy archer and its own side's platform (a watchtower of the red side's, in a battle): up a free one
// near it, it shoots from there, farther and over the walls, as the player's archers do from theirs. True
// while it's on its way up or on it
const PLATFORM_TILES = 12;
function findEnemyPlatformEntry(en, tower) {
  const centre = getGridPos(tower.x, tower.y);
  const candidates = [[1, 0], [0, 1], [-1, 0], [0, -1]]
    .map(([dx, dy]) => ({ gx: centre.gx + dx, gy: centre.gy + dy }))
    .filter(({ gx, gy }) => !isTileBlockedForEnemyStrict(gx, gy))
    .map(({ gx, gy }) => ({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 }))
    .sort((a, b) => Math.hypot(a.x - en.x, a.y - en.y) - Math.hypot(b.x - en.x, b.y - en.y));
  for (const point of candidates) {
    const path = findPathAStar(en.x, en.y, point.x, point.y, true);
    if (path.reached && !path.isBlockedPath) return point;
  }
  return null;
}

function enemyOnPlatform(en, enemyDef, dt) {
  if (game.gameMode !== 'battle' || !game.settlers.length) { en.platform = null; en.platformEntry = null; return false; }
  if (en.platform && !game.buildings.includes(en.platform)) { en.platform = null; en.platformEntry = null; }
  if (!en.platform && game.pathTick < (en.platformRestUntil || 0)) return false; // (down a while ago with nothing in reach)
  if (!en.platform) {
    const taken = new Set(game.enemies.map(o => o.platform).filter(Boolean));
    const candidates = game.buildings.filter(b => b.type === 'watchtower' && b.side === 'red' && !taken.has(b) &&
      Math.hypot(b.x - en.x, b.y - en.y) < PLATFORM_TILES * 30)
      .sort((a, b) => Math.hypot(a.x - en.x, a.y - en.y) - Math.hypot(b.x - en.x, b.y - en.y));
    for (const candidate of candidates) {
      const point = findEnemyPlatformEntry(en, candidate);
      if (!point) continue;
      en.platform = candidate;
      en.platformEntry = { tower: candidate, ...point };
      break;
    }
    if (!en.platform) return false;
  }
  const tower = /** @type {any} */ (en.platform);
  if (!en.platformEntry || en.platformEntry.tower !== tower) {
    const point = findEnemyPlatformEntry(en, tower);
    if (!point) {
      en.platform = null;
      en.platformEntry = null;
      en.platformRestUntil = game.pathTick + (tower.tower.restSeconds || 10) * 60;
      return false;
    }
    en.platformEntry = { tower, ...point };
  }
  let entry = en.platformEntry;
  const entryGrid = getGridPos(entry.x, entry.y);
  const centre = getGridPos(tower.x, tower.y);
  if (Math.abs(entryGrid.gx - centre.gx) + Math.abs(entryGrid.gy - centre.gy) !== 1 ||
      isTileBlockedForEnemyStrict(entryGrid.gx, entryGrid.gy)) {
    const point = findEnemyPlatformEntry(en, tower);
    if (!point) {
      en.platform = null;
      en.platformEntry = null;
      en.platformRestUntil = game.pathTick + (tower.tower.restSeconds || 10) * 60;
      return false;
    }
    entry = en.platformEntry = { tower, ...point };
  }
  if (Math.hypot(tower.x - en.x, tower.y - en.y) > 1 && Math.hypot(entry.x - en.x, entry.y - en.y) > 8) {
    moveEntityTowards(en, entry.x, entry.y, en.speed, true, dt);
    return true;
  }
  en.x = tower.x; en.y = tower.y;
  const range = shotOf(enemyDef).range * (tower.tower.reach || 1);
  const target = game.settlers.filter(s => s.hp > 0 && !isUntouchable(s) && Math.hypot(s.x - tower.x, s.y - tower.y) < range && hasLineOfFire(tower.x, tower.y, s.x, s.y, true))
    .sort((a, b) => Math.hypot(a.x - tower.x, a.y - tower.y) - Math.hypot(b.x - tower.x, b.y - tower.y))[0];
  // (#326) nothing in reach for a while (the player's archer up its own platform out of reach, say): down, and not up again
  // for a while: neither side waits for the other for ever
  if (!target) {
    en.platformIdle = (en.platformIdle || 0) + dt;
    if (en.platformIdle > (tower.tower.idleSeconds || 4)) {
      const down = findTowerExit(tower, en, true);
      if (!down) { en.platformIdle = 0; return true; }
      Object.assign(en, { x: down.x, y: down.y, path: null, platformIdle: 0, platform: null, platformEntry: null, platformRestUntil: game.pathTick + (tower.tower.restSeconds || 10) * 60 });
      return false;
    }
    return true;
  }
  en.platformIdle = 0;
  enemyShoot(en, enemyDef, target, Math.hypot(target.x - tower.x, target.y - tower.y), true, dt, tower);
  return true;
}

// A defender of an enemy camp (#255): at its post till a raider comes within guardTiles of it, or of itself.
// True while it holds the post
// (#279) once off its post it goes after them, a retreat or a scout running too (guardOff), till the camp's
// gone back to
function holdGuardPost(en, dt) {
  if (en.guardOff) return false;
  if (campGuardIntruder(en)) {
    en.guardOff = true;
    return false;
  }
  const camp = (game.enemyCamps || []).find(item => item.id === en.campId) || game.enemyCamp;
  if (!camp) return true;
  en.campPatrolWait = Math.max(0, (en.campPatrolWait ?? 8 + rand() * 8) - dt);
  if (!en.campPatrolTarget || Math.hypot(en.campPatrolTarget.x - en.x, en.campPatrolTarget.y - en.y) < 10) {
    if (en.campPatrolWait <= 0) {
      const post = getGridPos(en.guard.x, en.guard.y), centre = getGridPos(camp.x, camp.y);
      const options = [];
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const gx = post.gx + dx, gy = post.gy + dy, x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
        if (Math.max(Math.abs(gx - centre.gx), Math.abs(gy - centre.gy)) >= 2 &&
          Math.hypot(x - en.guard.x, y - en.guard.y) >= TILE_SIZE &&
          inEnemyTerritory(x, y) && !isTileBlockedForEnemyStrict(gx, gy) &&
          !game.enemies.some(other => other !== en && other.hp > 0 &&
            (Math.hypot(other.x - x, other.y - y) < TILE_SIZE * 1.5 ||
              (other.campGuard && other.campId === en.campId && other.campPatrolTarget &&
                Math.hypot(other.campPatrolTarget.x - x, other.campPatrolTarget.y - y) < TILE_SIZE * 1.5)))) options.push({ x, y });
      }
      if (options.length) {
        en.campPatrolTarget = options[Math.floor(rand() * options.length)];
        en.campPatrolWait = 12 + rand() * 10;
      } else {
        en.campPatrolTarget = null;
        en.campPatrolWait = 6 + rand() * 6;
      }
    }
  }
  if (en.campPatrolTarget) {
    if (Math.hypot(en.campPatrolTarget.x - en.x, en.campPatrolTarget.y - en.y) < 10) {
      delete en.campPatrolProgress;
    } else {
      if (!en.campPatrolProgress) en.campPatrolProgress = { x: en.x, y: en.y, elapsed: 0 };
      const progress = en.campPatrolProgress;
      if (Math.hypot(progress.x - en.x, progress.y - en.y) > 2) {
        progress.x = en.x; progress.y = en.y; progress.elapsed = 0;
      } else progress.elapsed += dt;
      if (progress.elapsed > 5) {
        en.campPatrolTarget = null;
        en.path = null; en.pathTarget = null;
        en.campPatrolWait = 4 + rand() * 4;
        delete en.campPatrolProgress;
      }
    }
  } else delete en.campPatrolProgress;
  campGuardTalk(en, dt);
  const partner = campGuardPartner(en);
  if ((en.say && en.say.until >= game.pathTick) || (partner?.say && partner.say.until >= game.pathTick)) {
    if (partner) {
      faceTowards(en, partner.x, partner.y);
      faceTowards(partner, en.x, en.y);
    }
  } else if (en.campPatrolTarget && Math.hypot(en.campPatrolTarget.x - en.x, en.campPatrolTarget.y - en.y) > 6) {
    moveEntityTowards(en, en.campPatrolTarget.x, en.campPatrolTarget.y, en.speed * 0.6, true, dt, false, blocksPlayerTerritory);
  } else {
    faceTowards(en, partner?.x ?? en.campPatrolTarget?.x ?? camp.x, partner?.y ?? en.campPatrolTarget?.y ?? camp.y);
  }
  return true;
}

function sleepByCampStructure(en, dt) {
  if (!isNight() || en.campFireKeeper) {
    en.asleep = false;
    delete en.campSleepSpot;
    return false;
  }
  const camp = (game.enemyCamps || []).find(item => item.id === en.campId) || game.enemyCamp;
  if (!camp) return false;
  const alertRange = GAME_CONFIG.raid.guardTiles * TILE_SIZE;
  if (game.settlers.some(settler => (!settler.raider || (game.raidActive && en.campId === game.raidCampId)) &&
      (Math.hypot(settler.x - en.guard.x, settler.y - en.guard.y) < alertRange ||
        Math.hypot(settler.x - en.x, settler.y - en.y) < alertRange * 0.6))) {
    en.asleep = false;
    delete en.campSleepSpot;
    return false;
  }
  if (!en.campSleepSpot) {
    const anchors = [
      ...game.enemyTents.filter(tent => tent.campStructure && tent.campId === en.campId),
      ...game.buildings.filter(building => building.enemyCampStructure && building.campId === en.campId &&
        ['campfire', 'warehouse'].includes(building.type))
    ];
    const options = [];
    for (const anchor of anchors) {
      const base = getGridPos(anchor.x, anchor.y);
      for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const gx = base.gx + dx, gy = base.gy + dy, spot = { x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 };
        if (inEnemyTerritory(spot.x, spot.y) && !isTileBlockedForEnemyStrict(gx, gy) &&
          !game.enemies.some(other => other !== en && other.hp > 0 &&
            (Math.hypot(other.x - spot.x, other.y - spot.y) < 25 ||
              (other.campGuard && other.campId === en.campId && other.campSleepSpot &&
                Math.hypot(other.campSleepSpot.x - spot.x, other.campSleepSpot.y - spot.y) < 25)))) options.push(spot);
      }
    }
    en.campSleepSpot = options.sort((a, b) => Math.hypot(a.x - en.x, a.y - en.y) - Math.hypot(b.x - en.x, b.y - en.y))[0] || en.guard;
  }
  if (!en.campSleepSpot) return false;
  if (Math.hypot(en.campSleepSpot.x - en.x, en.campSleepSpot.y - en.y) > 10) {
    en.asleep = false;
    moveEntityTowards(en, en.campSleepSpot.x, en.campSleepSpot.y, en.speed, true, dt);
  } else {
    en.asleep = true;
    campGuardTalk(en, dt);
  }
  return true;
}

function campGuardTalk(en, dt) {
  en.campTalkTimer = (en.campTalkTimer ?? rand() * 12) - dt;
  const camp = (game.enemyCamps || []).find(item => item.id === en.campId) || game.enemyCamp;
  const partner = campGuardPartner(en);
  // (either one talking: the fire keeper too, listening, turns from the fire to the one talking)
  if (partner && ((en.say?.until ?? -1) >= game.pathTick || (partner.say?.until ?? -1) >= game.pathTick)) {
    faceTowards(en, partner.x, partner.y);
    faceTowards(partner, en.x, en.y);
  }
  if (en.campTalkTimer > 0 || en.asleep) return;
  if (!camp) return;
  if (!partner) {
    en.campTalkTimer = 8 + rand() * 8;
    return;
  }
  const isReply = !!en.campTalkReply;
  if (camp.campTalkUntil === undefined) {
    camp.campTalkUntil = game.pathTick + (20 + rand() * 10) * 60;
    en.campTalkTimer = 8 + rand() * 8;
    return;
  }
  if (!isReply && game.pathTick < camp.campTalkUntil) {
    en.campTalkTimer = 8 + rand() * 8;
    return;
  }
  if (!speak(en, getEnemyFaction().id, 'camp', isReply)) {
    en.campTalkTimer = 4 + rand() * 6;
    return;
  }
  en.campTalkTimer = 15 + rand() * 20;
  delete en.campTalkReply;
  if (!isReply) camp.campTalkUntil = game.pathTick + (30 + rand() * 20) * 60;
  faceTowards(en, partner.x, partner.y);
  faceTowards(partner, en.x, en.y);
  en.campTalkPartnerName = partner.name;
  partner.campTalkPartnerName = en.name;
  if (!isReply) {
    partner.campTalkTimer = Math.min(partner.campTalkTimer ?? Infinity, 2 + rand() * 2);
    partner.campTalkReply = true;
  }
}

function campGuardPartner(en) {
  const assigned = game.enemies.find(other => other !== en && other.name === en.campTalkPartnerName &&
    other.hp > 0 && other.campGuard && other.campId === en.campId);
  if (assigned) return assigned;
  let partner = null, nearest = TILE_SIZE * 4;
  for (const other of game.enemies) {
    if (other === en || other.hp <= 0 || !other.campGuard || other.campId !== en.campId) continue;
    const distance = Math.hypot(other.x - en.x, other.y - en.y);
    if (distance < nearest) { nearest = distance; partner = other; }
  }
  return partner;
}

// (#279) a wave's enemy gathering where it came in before it attacks: it stands facing the base and shouts at
// the settlers now and then; a settler coming close, or the time up, and it's off. True while it gathers
function musterHold(en, dt) {
  const m = GAME_CONFIG.waveMuster;
  if (game.pathTick >= en.musterUntil || game.settlers.some(s => Math.hypot(s.x - en.x, s.y - en.y) < m.musterBreak) || en.hp < en.maxHp) {
    en.musterUntil = 0;
    return false;
  }
  if (Math.hypot(en.muster.x - en.x, en.muster.y - en.y) > 6) moveEntityTowards(en, en.muster.x, en.muster.y, en.speed, true, dt);
  else faceTowards(en, townHall.x, townHall.y);
  const hasTargets = game.settlers.some(settler => settler.hp > 0);
  if (hasTargets && Math.random() < dt * 0.12) speak(en, getEnemyFaction().id, 'taunt');
  return true;
}

// (#279) an enemy commander: every everySeconds it tells one of its own within reach, in turn, which settler
// to go for, one each, the nearest to it first (as the player's captain does, settlers.commanders.js)
function captainOrdersEnemies(en, dt) {
  const c = GAME_CONFIG.waveMuster.captain;
  en.orderIn = (en.orderIn ?? 0) - dt;
  if (en.orderIn > 0) return;
  en.orderIn = c.everySeconds;
  const squad = game.enemies.filter(o => o !== en && o.hp > 0 && !o.scout && Math.hypot(o.x - en.x, o.y - en.y) < c.reach);
  if (!squad.length) return;
  en.orderTurn = ((en.orderTurn || 0) + 1) % squad.length;
  const to = squad[en.orderTurn];
  const taken = new Set(squad.filter(o => o !== to).map(o => o.attackTarget).filter(Boolean));
  const target = game.settlers.filter(s => !taken.has(s)).sort((a, b) => Math.hypot(a.x - en.x, a.y - en.y) - Math.hypot(b.x - en.x, b.y - en.y))[0];
  if (!target) return;
  to.attackTarget = target;
  to.musterUntil = 0; // (told: it goes)
  to.orderBubble = { icon: 'swords', until: game.pathTick + 60 };
  en.orderBubble = { icon: 'swords', until: game.pathTick + 40 };
}

// (#279) a scout the player pointed at: off to the nearest edge of the map as fast as it can, gone there
// (#279: not at once: it stays looking till one of them comes within fleeTiles of it, or it's hit)
function scoutFlees(en, dt) {
  if (!en.fleeing) {
    if (en.hp < en.maxHp || game.settlers.some(s => Math.hypot(s.x - en.x, s.y - en.y) < GAME_CONFIG.scouts.fleeTiles * 30)) en.fleeing = true;
    else { faceTowards(en, townHall.x, townHall.y); return; }
  }
  if (stepScoutExit(en, en.speed * 1.2, dt)) { en.fled = true; en.crumbled = true; en.hp = 0; } // (gone: no corpse, no spoils)
}

// A tent builder walks to its site and builds; the tent stands once the work is done
function buildEnemyTent(en, dt, enemyDef) {
  let site = en.buildTarget;
  const tentConfig = GAME_CONFIG.enemyTents;
  let distToSite = Math.hypot(site.x - en.x, site.y - en.y);
  if (distToSite > tentConfig.buildDistance) {
    en.working = 0;
    en.workKind = null;
    walkOrBreakThrough(en, enemyDef, site, false, dt);
  } else {
    faceTowards(en, site.x, site.y);
    en.working = Math.max(en.working || 0, 0.1);
    en.workKind = 'build';
    if (!game.enemyTentBlueprints.includes(site)) game.enemyTentBlueprints.push(site);
    site.progress += dt * tentConfig.buildRate;
    if (site.progress >= site.maxProgress) {
      game.enemyTents.push({
        x: site.x, y: site.y, hp: tentConfig.hp, maxHp: tentConfig.hp,
        summonTimer: 0, summonsLeft: tentConfig.summonsPerWave, waveActive: !!site.waveActive,
        spawner: getEnemyFaction().spawner || 'tent'
      });
      const tent = game.enemyTents[game.enemyTents.length - 1];
      if (site.waveActive && game.wavePreparation) {
        tent.summonWave = game.wavePreparation.wave;
      } else if (site.waveActive) {
        tent.summonWave = game.waveNum;
      }
      playSound('tentUp', site);
      game.enemyTentBlueprints.splice(game.enemyTentBlueprints.indexOf(site), 1);
      en.buildTarget = null;
      invalidateAllPaths();
    }
  }
}

// What the enemy goes for: a locked or nearest settler/trader, or the town hall; and how far that is
/** @returns {{ target: Settler | Trader | TownHall | Enemy, minDist: number }} */
function chooseEnemyTarget(en, tick) {
  if (game.gameMode === 'menu' && game.menuScene === 'fight') {
    const target = game.settlers
      .filter(s => s.hp > 0 && !isUntouchable(s) && !isEnemyTargetFull(s, tick))
      .sort((a, b) => Math.hypot(a.x - en.x, a.y - en.y) - Math.hypot(b.x - en.x, b.y - en.y))[0];
    if (target) {
      en.attackTarget = target;
      return { target, minDist: Math.hypot(en.x - target.x, en.y - target.y) };
    }
  }
  if (game.plagueMode) {
    let target = plagueEnemyTarget(en);
    if (target && isEnemyTargetFull(target, tick)) {
      target = game.settlers
        .filter(s => !isUntouchable(s) && !isEnemyTargetFull(s, tick))
        .sort((a, b) => Math.hypot(en.x - a.x, en.y - a.y) - Math.hypot(en.x - b.x, en.y - b.y))[0] || null;
    }
    return { target: target || en.plagueGoal || townHall, minDist: target ? Math.hypot(en.x - target.x, en.y - target.y) : Math.hypot(en.x - (en.plagueGoal || townHall).x, en.y - (en.plagueGoal || townHall).y) };
  }
  /** @type {Settler | Trader | TownHall | Enemy} */
  let target = townHall;
  let minDist = Math.hypot(en.x - townHall.x, en.y - townHall.y);
  let closestSettler = /** @type {Settler | null} */ (null);

  // (#326) in the fog an enemy sees a settler only close to it (an archer: as far as it shoots), or one that has
  // hit it a moment ago; else it knows just its goal, the town hall
  const fog = GAME_CONFIG.fog, foggy = hasFog();
  const def = getEnemyDef(en);
  const sight = Math.max(fog.enemySightTiles * TILE_SIZE, def.ranged ? shotOf(def).range + 30 : 0);
  const sees = (s, d) => !foggy || d <= sight || (en.struckBy === s && game.pathTick - (en.struckTick || -Infinity) < fog.enemyRememberSeconds * 60);
  const isFull = s => isEnemyTargetFull(s, tick);
  // (#425: the distance first, squared: only one nearer than the best so far is asked the rest)
  for (const s of game.settlers) {
    const dx = en.x - s.x, dy = en.y - s.y, d2 = dx * dx + dy * dy;
    if (d2 >= minDist * minDist) continue;
    if (isUntouchable(s) || isFull(s)) continue; // (a ghost: nothing to hit, #314)
    const d = Math.sqrt(d2);
    if (sees(s, d)) { minDist = d; closestSettler = s; }
  }

  const trader = game.trader?.status === 'waiting' && game.trader.hp > 0 ? game.trader : null;
  if (trader) {
    const distance = Math.hypot(en.x - trader.x, en.y - trader.y);
    if (distance < minDist && !isFull(trader) && sees(trader, distance)) {
      target = trader;
      minDist = distance;
    }
  }
  const canTargetGolem = !game.wavePreparation && (en.fromWave || en.waveSummoned);
  const eligibleGolem = unit => {
    if (!unit) return false;
    if (!unit.ancientStoneGolem || !unit.golemActive || unit.hp <= 0 || isUntouchable(unit)) return false;
    const aggro = unit.golemAggroTarget || unit.golemTarget;
    return game.enemies.includes(aggro) && aggro !== unit &&
      (aggro.fromWave || aggro.waveSummoned) &&
      !!findPathAStar(en.x, en.y, unit.x, unit.y, true, 100)?.reached;
  };
  if (canTargetGolem) {
    const golem = game.enemies.filter(eligibleGolem)
      .sort((a, b) => Math.hypot(en.x - a.x, en.y - a.y) - Math.hypot(en.x - b.x, en.y - b.y))[0];
    if (golem) {
      const distance = Math.hypot(en.x - golem.x, en.y - golem.y);
      if (distance < minDist && !isFull(golem) && sees(golem, distance)) {
        target = golem;
        minDist = distance;
      }
    }
  }

  let lockedTarget = en.attackTarget;
  const lockedSettler = game.settlers.find(settler => settler === lockedTarget) || null;
  const lockedGolem = canTargetGolem && eligibleGolem(lockedTarget) ? lockedTarget : null;
  if (lockedTarget && ((!lockedSettler && lockedTarget !== trader && !lockedGolem) || lockedTarget.hp <= 0 ||
      (lockedSettler && isUntouchable(lockedSettler)) || isFull(lockedTarget) ||
      (!en.scoutChasing && en.campIntruderTarget !== lockedTarget &&
        !sees(lockedTarget, Math.hypot(en.x - lockedTarget.x, en.y - lockedTarget.y) * (foggy ? 0.7 : 1))))) lockedTarget = null;
  if (lockedTarget) {
    let lockedDist = Math.hypot(en.x - lockedTarget.x, en.y - lockedTarget.y);
    if (!closestSettler || lockedDist <= minDist + 40) {
      target = lockedTarget;
      minDist = lockedDist;
    } else {
      target = closestSettler;
      en.attackTarget = closestSettler;
      minDist = Math.hypot(en.x - closestSettler.x, en.y - closestSettler.y);
    }
  } else if (closestSettler) {
    target = closestSettler;
    en.attackTarget = closestSettler;
    minDist = Math.hypot(en.x - closestSettler.x, en.y - closestSettler.y);
  }
  return { target, minDist };
}

function isEnemyTargetFull(settler, tick) {
  const limit = isBigBody(settler) ? GAME_CONFIG.combatAI.meleePerBig : GAME_CONFIG.combatAI.meleePerEnemy;
  return (tick.meleeFighting.get(settler) || 0) >= limit;
}

// How it attacks: an archer shoots; with an empty quiver it walks to the nearest enemy tent for more
// arrows, or fights like its melee enemy when the tents have none left. moveTarget: where it walks.
/** @returns {{ shooting: boolean, meleeDef: Object, moveTarget: { x: number, y: number } }} */
function chooseEnemyAttack(en, enemyDef, target) {
  let shooting = en.type === 'archer';
  let meleeDef = game.plagueMode && enemyDef.healer
    ? { ...enemyDef, weapon: 'fist' }
    : enemyDef;
  /** @type {{ x: number, y: number }} */
  let moveTarget = target;
  const quiver = enemyDef.quiver;
  const closeDagger = !!quiver && shouldUseRangedDagger(
    en,
    target === townHall ? null : target,
    enemyDef.weapon,
    !!target && en.struckBy === target && !isRangedWeapon(target.weapon) &&
      game.pathTick - (en.struckTick ?? -Infinity) < STRUCK_TICKS
  );
  if (closeDagger) {
    shooting = false;
    meleeDef = getDefinition('enemies', quiver.melee) || enemyDef;
  } else if (quiver && game.plagueMode) {
    en.arrows = Infinity;
  } else if (quiver && en.arrows <= 0) {
    const tent = game.enemyArrowStock > 0 ? findNearestEnemyTent(en) : null;
    if (tent) {
      if (Math.hypot(tent.x - en.x, tent.y - en.y) <= GAME_CONFIG.enemyTents.buildDistance) {
        const taken = Math.min(quiver.refill, game.enemyArrowStock);
        en.arrows += taken;
        game.enemyArrowStock -= taken;
      } else {
        shooting = false;
        moveTarget = tent;
      }
    } else {
      shooting = false;
      meleeDef = getDefinition('enemies', quiver.melee) || enemyDef;
    }
  }
  return { shooting, meleeDef, moveTarget };
}

// (#326) An archer's shot as the player's own with that bow or crossbow: its reach, its arrows' speed and flight (its
// damage and rate are already the player's unit's, see asPlayerUnit); a kind's own numbers only for a weapon with none
function shotOf(enemyDef) {
  const ranged = enemyDef.ranged, w = (getDefinition('weapons', enemyDef.weapon) || {}).combat;
  if (!w || !w.projectileSpeed) return { range: ranged.range, arrowSpeed: ranged.arrowSpeed, arrowLife: ranged.arrowLife, cooldown: ranged.cooldown };
  return { range: w.approach, arrowSpeed: w.projectileSpeed, arrowLife: w.projectileLife, cooldown: w.cooldown };
}

// An archer's shot, when its cooldown is over and it has a clear line within range
// (fromTower: up a platform, #326: its reach, over the walls)
/** @param {any} [fromTower] */
function enemyShoot(en, enemyDef, target, minDist, clearShot, dt, fromTower = null) {
  const shot = shotOf(enemyDef), reach = fromTower ? fromTower.tower.reach || 1 : 1;
  if (enemyDef.weapon !== 'rifle') en.attackCooldown = (en.attackCooldown || 0) - dt;
  if (clearShot && minDist < shot.range * reach && en.attackCooldown <= 0) {
    const origin = fromTower || en;
    const aim = getProjectileAimPoint(en, target, shot.arrowSpeed, shot.arrowLife * reach, origin.x, origin.y);
    let angle = Math.atan2(aim.y - origin.y, aim.x - origin.x);
    const bolt = enemyDef.weapon === 'crossbow';
    const rifle = enemyDef.weapon === 'rifle';
    if (rifle && (en.rifleAmmo || 0) <= 0) return;
    playSound(rifle ? 'rifle' : bolt ? 'crossbow' : 'bow', en);
    game.projectiles.push({ x: en.x, y: en.y, vx: Math.cos(angle) * shot.arrowSpeed, vy: Math.sin(angle) * shot.arrowSpeed, damage: en.damage * (en.panic && getEnemyFaction().id === 'undead' ? GAME_CONFIG.morale.panicDamage : 1),
      life: shot.arrowLife * reach, fromEnemy: true, owner: en, fromTower: !!fromTower, bolt, bullet: rifle,
      progressionTrack: getUnitWeaponProgressionTrack(en),
      skipTownHall: game.gameMode === 'menu' && en.attackTarget?.type === 'demon' });
    startSwing(en, 0.3);
    faceTowards(en, target.x, target.y);
    if (rifle) {
      en.rifleAmmo--;
      en.attackCooldown = en.rifleAmmo === 0 ? GAME_CONFIG.weapons.rifle.combat.reload : shot.cooldown / getUnitAttackSpeedMultiplier(en, 'ranged') / (en.battleAttackSpeed || 1);
    } else en.attackCooldown = (en.shotCooldown || shot.cooldown) /
      getUnitAttackSpeedMultiplier(en, 'ranged') / (game.gameMode === 'battle' ? en.battleAttackSpeed || 1 : 1); // (a bow's rate in a settler's hands, #255)
    en.swingWeapon = null;
    en.shotAt = game.pathTick; en.shotLen = en.attackCooldown; en.struckAt = game.pathTick; // (its next arrow drawn, #306)
    if (enemyDef.quiver && game.gameMode !== 'battle' && !game.plagueMode) en.arrows--;
  }
}

// Walking on, or breaking what's in the way: a building it touches, or (on a blocked path) a resource.
function walkOrBreakThrough(en, enemyDef, moveTarget, holdsGround, dt, prioritizeTarget = false, buildingsOnly = false) {
  // box distance, not center distance: an enemy pressed against a wall off-center is still touching it.
  // Use the same collision body as movement, so big enemies don't hit things beside the corridor.
  const contactRadius = Math.min(en.radius, 13) + 2;
  // spikes are walked over, not besieged; (#326) its own doors (the red side's) walked through
  // (#322: among those round it, not every building for every enemy every tick)
  let touchingBuilding = firstOf(game.buildings, en.x, en.y, contactRadius + 15, b => !(getDefinition('buildings', b.type) || {}).walkable && !(b.side === 'red' && isDoor(b)) && collidesWithBoxList(en.x, en.y, contactRadius, [b], 15));
  if (touchingBuilding) {
    if (touchingBuilding.battleMazeWall) {
      if (!holdsGround) moveEntityTowards(en, moveTarget.x, moveTarget.y, en.speed, true, dt);
      return false;
    }
    if (game.plagueMode && touchingBuilding.plagueCemetery) {
      moveEntityTowards(en, moveTarget.x, moveTarget.y, en.speed, true, dt);
      return false;
    }
    // (#326) its own it never breaks: round it
    const own = touchingBuilding.side === 'red';
    if (!prioritizeTarget && !own && en.isBlockedPath) {
      // Break only when the chosen path actually goes through it. Once a breach opens, connected
      // neighbouring walls are no longer treated as obstacles if the replanned route goes around.
      return breakBuilding(en, touchingBuilding, enemyDef, dt);
    } else {
      let dx = en.x - touchingBuilding.x;
      let dy = en.y - touchingBuilding.y;
      let dist = Math.hypot(dx, dy);
      let minDist = en.radius + 15;
      if (dist < minDist && dist > 0) {
        en.x += (dx / dist) * (minDist - dist);
        en.y += (dy / dist) * (minDist - dist);
      }
      if (!holdsGround) moveEntityTowards(en, moveTarget.x, moveTarget.y, en.speed, true, dt);
    }
    return false;
  }
  const { range } = enemyBuildingAttack(enemyDef);
  const pathBuilding = !prioritizeTarget && range != null && en.isBlockedPath && en.path?.length
    ? en.path.slice(0, 8).map(next => firstOf(game.buildings, next.x, next.y, 1, b =>
      b.side !== 'red' && !b.battleMazeWall && !(game.plagueMode && b.plagueCemetery) &&
      !(getDefinition('buildings', b.type) || {}).walkable &&
      Math.abs(b.x - next.x) < 1 && Math.abs(b.y - next.y) < 1))
      .find(Boolean)
    : null;
  if (pathBuilding && Math.hypot(pathBuilding.x - en.x, pathBuilding.y - en.y) <= range) {
    return breakBuilding(en, pathBuilding, enemyDef, dt);
  }
  const blockedRes = !buildingsOnly && en.isBlockedPath ? findBlockingResource(en, contactRadius, enemyDef) : null;
  if (blockedRes && !prioritizeTarget) return breakResource(en, blockedRes, enemyDef, dt);
  if (!holdsGround) moveEntityTowards(en, moveTarget.x, moveTarget.y, en.speed, true, dt);
  return false;
}

function breakBuilding(en, building, enemyDef, dt) {
  if (building.battleMazeWall) return false;
  const { damage, cooldown, range } = enemyBuildingAttack(enemyDef);
  if (range != null && Math.hypot(building.x - en.x, building.y - en.y) > range) return false;
  en.siegeTarget = building;
  en.siegeTargetTick = game.pathTick;
  if (game.gameMode === 'battle' && en.nextStrikeTick == null) en.nextStrikeTick = game.pathTick + 1;
  if (game.pathTick < (en.nextStrikeTick || 0)) return damage > 0;
  en.nextStrikeTick = game.pathTick + Math.max(1, Math.round(cooldown / getUnitAttackSpeedMultiplier(en, 'melee') / dt));
  if (enemyDef.ranged) { en.weapon = 'dagger'; en.swingWeapon = 'dagger'; }
  faceTowards(en, building.x, building.y);
  startSwing(en, Math.min(0.5, cooldown));
  playSound('swing', en);
  en.struckAt = game.pathTick;
  building.hp -= damage;
  if (building.hp <= 0) removeBuilding(building);
  return damage > 0;
}

// Siege-capable enemies can break raw ore in their way, never its source; a big one also breaks cacti.
// (#322: looked for by the tiles round it, not through every tree and bush of a big map, every tick)
function findBlockingResource(en, contactRadius, enemyDef) {
  const lists = [
    game.trees, game.boulders, game.berryBushes, game.grassList,
    ...(en.type === 'big' ? [game.cacti] : []),
    ...(enemyDef.siege.resources > 0 ? [game.ironOres, game.coalOres] : [])
  ];
  for (const list of lists) {
    let found = null;
    someNear(list, en.x, en.y, contactRadius + 15, r => !(list === game.trees && r.isGrowing) && collidesWithBoxList(en.x, en.y, contactRadius, [r], 15) && (found = r));
    if (found) return found;
  }
  return null;
}

// Trees and boulders take a while and grow back; bushes and grass go at once; a big one wears down the rest.
function breakResource(en, blockedRes, enemyDef, dt) {
  const isTree = game.trees.includes(blockedRes);
  if (isTree && blockedRes.fallen &&
      game.pathTick - (blockedRes.fallAt ?? game.pathTick) < GAME_CONFIG.mapResources.tree.fellInTwo.fallSeconds * 60) return true;
  if (en.resourceStrikeTarget !== blockedRes) {
    en.resourceStrikeTarget = blockedRes;
    en.resourceStrikeTick = game.pathTick;
  }
  if (game.pathTick >= en.resourceStrikeTick) {
    if (enemyDef.ranged) { en.weapon = 'dagger'; en.swingWeapon = 'dagger'; }
    faceTowards(en, blockedRes.x, blockedRes.y);
    startSwing(en, 0.3);
    playSound('swing', en);
    en.struckAt = game.pathTick;
    en.resourceStrikeTick = game.pathTick + 30;
  }
  if (isTree) {
    if (enemyDef.siege.resources <= 0) return false;
    blockedRes.hp -= dt * enemyDef.siege.resources;
    if (blockedRes.hp <= 0) {
      if (fellTree(blockedRes, en.x, en.y)) return true;
      game.trees.splice(game.trees.indexOf(blockedRes), 1);
      scheduleRespawn('tree', blockedRes.x, blockedRes.y, blockedRes.stump, blockedRes);
      invalidateAllPaths();
    }
    return true;
  } else if (game.boulders.includes(blockedRes)) {
    if (enemyDef.siege.resources <= 0) return false;
    blockedRes.hp -= dt * enemyDef.siege.resources;
    if (blockedRes.hp <= 0) {
      game.boulders.splice(game.boulders.indexOf(blockedRes), 1);
      scheduleRespawn('boulder');
      invalidateAllPaths();
    }
    return true;
  } else if (game.berryBushes.includes(blockedRes)) {
    game.berryBushes.splice(game.berryBushes.indexOf(blockedRes), 1);
    scheduleRespawn('berry_bush');
    invalidateAllPaths();
    return true;
  } else if (game.grassList.includes(blockedRes)) {
    game.grassList.splice(game.grassList.indexOf(blockedRes), 1);
    scheduleRespawn('grass');
    invalidateAllPaths();
    return true;
  } else if (game.ironOres.includes(blockedRes) || game.coalOres.includes(blockedRes)) {
    if (enemyDef.siege.resources <= 0) return false;
    const oreKind = game.ironOres.includes(blockedRes) ? 'iron_ore' : 'coal_ore';
    const list = oreKind === 'iron_ore' ? game.ironOres : game.coalOres;
    blockedRes.hp -= dt * enemyDef.siege.resources;
    if (blockedRes.hp <= 0) {
      list.splice(list.indexOf(blockedRes), 1);
      scheduleRespawn(oreKind, blockedRes.x, blockedRes.y, null, blockedRes);
      invalidateAllPaths();
    }
    return true;
  } else if (en.type === 'big') {
    if (enemyDef.siege.resources <= 0) return false;
    blockedRes.hp -= dt * enemyDef.siege.resources;
    if (blockedRes.hp <= 0) {
      const index = game.cacti.indexOf(blockedRes);
      if (index >= 0) game.cacti.splice(index, 1);
      invalidateAllPaths();
    }
    return true;
  }
  return false;
}

// A melee strike at its target; a big one hits the nearest others round it (or the hall) too, up to
// splashMax in all (#209)
function enemyStrike(en, enemyDef, meleeDef, target, dt) {
  // the undead fight on in a panic, weaker (#232: morale.panicDamage); an archer out of arrows and tents
  // fights at its melee kind's strength, as the player's own would (#255)
  const shaken = en.panic && getEnemyFaction().id === 'undead' ? GAME_CONFIG.morale.panicDamage : 1;
  const dagger = enemyDef.ranged && meleeDef !== enemyDef ? (GAME_CONFIG.weapons[enemyDef.weapon] || {}).dagger : null; // (#326: weak)
  const meleeDamage = (dagger ? dagger.damage / dagger.cooldown : meleeDef === enemyDef ? en.damage : (en.meleeDamage ?? (en.meleeDamage = enemyDamagePerSecond(meleeDef)))) * shaken;
  faceTowards(en, target.x, target.y);
  // (#326) a blow at a time, as the player's own strike, not hp drained a little every tick: one every
  // cooldown of its kind's weapon, as much as that many seconds of its damage; the first at once
  // (27.10, 16: the wait runs on whether it's in reach or not, as a settler's attackCooldown: stepping out of
  // reach and back for a moment, as bodies jostle, gave it its next blow at once, and it won every even fight)
  const cooldown = dagger ? dagger.cooldown : enemyHitCooldown(meleeDef);
  if (game.gameMode === 'battle' && en.nextStrikeTick == null) {
    en.nextStrikeTick = game.pathTick + 1;
    return;
  }
  if (game.pathTick < (en.nextStrikeTick || 0)) return;
  const attackCooldown = cooldown / getUnitAttackSpeedMultiplier(en, 'melee') / (game.gameMode === 'battle' ? en.battleAttackSpeed || 1 : 1);
  en.nextStrikeTick = game.pathTick + Math.max(1, Math.round(attackCooldown / dt));
  en.swingWeapon = dagger ? 'dagger' : null;
  startSwing(en, enemyDef.healer ? 0.3 : Math.min(0.5, cooldown)); en.struckAt = game.pathTick; // (#326: a dog's bite drawn from its swing)
  const blow = cooldown * shaken;
  const trader = game.trader?.status === 'waiting' && game.trader.hp > 0 ? game.trader : null;
  if (en.type === 'big') {
    let splashRadius = enemyDef.splash.radius;
    let splashDamage = blow * en.damage * enemyDef.splash.share;
    if (target === townHall) townHall.hp -= blow * en.damage;
    else if (target === trader) damageTrader(target, blow * en.damage);
    else if (target.ancientStoneGolem) {
      damageEnemy(target, blow * en.damage);
      target.struckBy = en;
      target.struckTick = game.pathTick;
    }
    else {
      damageSettler(target, blow * en.damage, en, getUnitWeaponProgressionTrack(en));
      tryGolemStun(en, target);
    }

    /** @type {any[]} */
    const around = game.settlers.filter(s => s !== target && Math.hypot(en.x - s.x, en.y - s.y) < splashRadius + s.radius);
    if (target !== townHall && Math.hypot(en.x - townHall.x, en.y - townHall.y) < splashRadius + townHall.radius) around.push(townHall);
    if (trader && trader !== target && Math.hypot(en.x - trader.x, en.y - trader.y) < splashRadius + trader.radius) around.push(trader);
    const edge = o => Math.hypot(en.x - o.x, en.y - o.y) - (o.radius || 0);
    for (const o of around.sort((a, b) => edge(a) - edge(b)).slice(0, GAME_CONFIG.combatAI.splashMax - 1)) {
      if (o === townHall) townHall.hp -= splashDamage;
      else if (o === trader) damageTrader(o, splashDamage);
      else {
        damageSettler(o, splashDamage, en, getUnitWeaponProgressionTrack(en));
        tryGolemStun(en, o);
      }
    }
  } else {
    if (target === townHall) townHall.hp -= cooldown * meleeDamage;
    else if (target === trader) damageTrader(target, cooldown * meleeDamage);
    else if (target.ancientStoneGolem) {
      damageEnemy(target, cooldown * meleeDamage);
      target.struckBy = en;
      target.struckTick = game.pathTick;
    }
    else {
      damageSettler(target, cooldown * meleeDamage, en, getUnitWeaponProgressionTrack(en));
      tryGolemStun(en, target);
    }
  }
}
