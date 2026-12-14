// Settlers: making one, hiring and upgrading, population, kinds, getting hurt, meals, and which one the
// player has selected or possesses

import { GAME_CONFIG, getDefinition } from '../../../content/configs/index.js';
import { t } from '../../../engine/platform/index.js';
import { TILE_SIZE, game, getGridPos, isWithinTownHallBuffer, rand, townHall, keepWhere } from '../../../engine/world/index.js';
import { armorOf, hasGear, hasWorkingShield, helmetOf } from '../equipment/index.js';
import { canAfford, payCost, showCostError, stock } from '../storage/index.js';
import { getPlayerFaction, isForPlayerFaction } from '../../factions/index.js';
import { showNotification } from '../../../ui/index.js';
import { addCorpse, addCorpseLoot, bleed } from '../../conflict/combat/index.js';
import { isDefeated } from '../../../modes/endless/index.js';
import { battle } from '../../../modes/battle/index.js';
import { playSound } from '../../../app/index.js';
import { onUnitDeath, shakeOnHit } from '../../conflict/morale/index.js';
import { says } from './settlers.voices.js';
import { newLook } from './settlers.looks.js';
import { generateUnitName } from './settlers.names.js';
import { isNight } from '../../world/index.js';
import { isSpawnSpotFree } from '../../economy/building/index.js';
import { destroyLostRaft, destroyOrphanedRafts } from '../../../engine/movement/index.js';
import { addUnitExperience, getUnitHealthBonus, getUnitLevel, getUnitWeaponProgressionTrack } from './settlers.progression.js';

// The start's limit, plus what each tent (or grave) adds
export function getMaxPop() {
  return game.buildings.reduce((sum, b) => sum + (b.side === 'red' ? 0 : ((getDefinition('buildings', b.type) || {}).population || 0)), GAME_CONFIG.start.population);
}

// Too many settlers: the hint names the player's own home (a tent, a grave, a sacrificial circle) (#200)
function showPopLimit() {
  const home = Object.values(GAME_CONFIG.buildings).find(b => b.population && isForPlayerFaction(b));
  showNotification(home ? t('pop.limit', { name: getDefinition('buildings', home.id).label, icon: home.icon }) : t('pop.limitNoHome'), true);
}

// Raised zombies don't count: they're temporary; nor one let go, on its way out (#314)
export function getCurrentPop() {
  return game.settlers.reduce((sum, s) => sum + (s.temporary || s.leaving ? 0 : GAME_CONFIG.settlerTypes[s.type].population), 0);
}

// (#314) Which pet it is (a dog, a beast, a ghost), or null for anyone else; a ghost can't be hurt or hit
export function petKindOf(unit) {
  return (getDefinition('settlerTypes', unit.type) || {}).pet || null;
}
export const isPet = unit => !!petKindOf(unit);
export const isUntouchable = unit => petKindOf(unit) === 'ghost';

// A pet's look: a female or a male (drawn a little smaller), one of its kind's coats
export function newPetLook(kind) {
  const c = GAME_CONFIG.pets;
  return { female: Math.random() < c.femaleChance, coat: Math.floor(Math.random() * c.coats[kind].length), style: 0, shade: 0 };
}

// A big body: a giant or a big zombie (settlerTypes with big), or a big enemy (a big archer, medic or
// necromancer too: bigBody, 27.10, 32)
export function isBigBody(unit) {
  return unit.type === 'big' || !!unit.bigBody || !!(getDefinition('settlerTypes', unit.type) || {}).big;
}

// A settler turns into another kind of its faction (a faction's bowUnits, if it has any), keeping
// its share of hp, its armour and everything it holds
export function changeSettlerType(s, type) {
  const t = GAME_CONFIG.settlerTypes[type];
  if (!t || s.type === type) return;
  const share = s.hp / s.maxHp;
  const bonus = armorOf(s) ? armorOf(s).hpBonus : 0;
  Object.assign(s, { type, speed: t.speed, radius: t.radius, visualRadius: t.visualRadius,
    maxHp: t.hp + bonus + getUnitHealthBonus(getUnitLevel(s, 'melee')) });
  s.hp = s.maxHp * share;
}

// the last few settlers made: their names are taken too, though they may not be in game.settlers yet (Endless's two at
// the start were made in one push, and the second's name was picked with the first not yet in the list: the same, now and then)
/** @type {{ name: string }[]} */
const lastMade = [];
// A new settler of a GAME_CONFIG.settlerTypes kind, unarmed, as a worker; an archer kind
// comes with its bow and a full quiver, a necromancer with its raises
/** @returns {import('../../../engine/world/types.js').Settler} */
export function createSettler(typeKey, id, x, y, extra = {}) {
  const t = GAME_CONFIG.settlerTypes[typeKey];
  const faction = Object.values(GAME_CONFIG.factions).find(f => (f.units || []).includes(typeKey))?.id || getPlayerFaction().id;
  const look = extra.look || (t.pet ? newPetLook(t.pet) : newLook(faction, !!t.big));
  /** @type {import('../../../engine/world/types.js').Settler} */
  const s = {
    id, x, y, hp: t.hp, maxHp: t.hp, ...(t.pet === 'ghost' ? {} : { experience: 0, level: 1 }), ...extra,
    isPossessed: false, speed: t.speed, radius: t.radius, visualRadius: t.visualRadius, weapon: 'fist', tool: 'none', role: 'worker', type: typeKey,
    carrying: null, targetEquipment: null, attackCooldown: 0, path: [], pathTarget: null, patrolTemplate: null, deadProcessed: false,
    name: extra.name || generateUnitName(getPlayerFaction().id, look.female, [...game.settlers, ...lastMade], t.pet || null),
    nameGenerated: extra.nameGenerated ?? !extra.name,
    look // (#306; a pet's its own, #314)
  };
  lastMade.push({ name: s.name || '' });
  if (lastMade.length > 8) lastMade.shift();
  if (t.pet) s.role = 'pet';
  if (t.pet === 'ghost') Object.assign(s, { ghostly: true }); // (nobody pushes it or is pushed by it)
  if (t.archer) Object.assign(s, { weapon: t.archerWeapon || 'bow', role: 'archer', quiver: true, quiverCapacity: 12, arrows: 12 });
  return s;
}

export function spawnSettler(type = 'normal') {
  const settlerType = GAME_CONFIG.settlerTypes[type];
  if (!settlerType) return;

  if (settlerType.population > 0 && getCurrentPop() + settlerType.population > getMaxPop()) {
    showPopLimit();
    return;
  }
  // (#326) a ghost: needs a built grave, and at most the base's few plus one a grave (it takes no room otherwise)
  if (settlerType.pet === 'ghost') {
    const graves = game.buildings.filter(b => b.type === 'grave' && b.side !== 'red').length, limit = GAME_CONFIG.pets.ghost.limit;
    if (!graves) { showNotification(t('ghost.needGrave'), true); return; }
    if (game.settlers.filter(s => s.type === type).length >= limit.base + graves * limit.perGrave) { showNotification(t('ghost.limit', { n: limit.base + graves * limit.perGrave }), true); return; }
  }
  if (!canAfford(settlerType.hireCost)) {
    showCostError(settlerType.hireCost, t('cost.needs', { name: settlerType.label }));
    return;
  }
  const spawn = findHireSpawn();
  if (!spawn) {
    showNotification(t('hire.noSpawn'), true);
    return;
  }
  payCost(settlerType.hireCost);
  const hired = createSettler(type, Date.now() + rand(), spawn.x, spawn.y, { armor: null, hasArmor: false }); // (#298: 'none' was taken for armour since leather)
  game.settlers.push(hired);
  says(hired, 'hired'); // (#252)
  showNotification(t('hire.done', { name: hired.name }), false);
  playSound('hire');
}

function findHireSpawn() {
  const centre = getGridPos(townHall.x, townHall.y), candidates = [];
  for (let gy = centre.gy - 2; gy <= centre.gy + 1; gy++) {
    for (let gx = centre.gx - 2; gx <= centre.gx + 1; gx++) {
      const x = gx * TILE_SIZE + TILE_SIZE / 2, y = gy * TILE_SIZE + TILE_SIZE / 2;
      if (gx < 0 || gy < 0 || gx >= game.COLS || gy >= game.ROWS ||
        !isWithinTownHallBuffer(x, y) || !isSpawnSpotFree(x, y)) continue;
      candidates.push({ x, y });
    }
  }
  return candidates.length ? candidates[Math.floor(rand() * candidates.length)] : null;
}

// The faction's upgrade: a worker into a giant, a zombie into a big zombie
export function getUpgrade() {
  const [from, to] = Object.entries(getPlayerFaction().upgrades || {})[0] || [];
  return from ? { from, to, normal: GAME_CONFIG.settlerTypes[from], big: GAME_CONFIG.settlerTypes[to] } : null;
}

// (#314) Who's turned big first: a soldier before a worker, then by its weapon (iron, then any, then fists) and
// its armour (iron, then leather) and a shield
const WEAPON_RANK = { iron: 3, plain: 2, club: 1, fist: 0 };
export function upgradeRank(s) {
  const weapon = s.weapon === 'fist' ? WEAPON_RANK.fist : s.weapon.startsWith('iron_') ? WEAPON_RANK.iron : s.weapon === 'club' ? WEAPON_RANK.club : WEAPON_RANK.plain;
  const armour = armorOf(s) ? (armorOf(s).armorKind === 'iron' ? 2 : armorOf(s).armorKind === 'leather' ? 1 : 0.5) : 0;
  return (s.role !== 'worker' ? 100 : 0) + weapon * 10 + armour * 3 + (hasWorkingShield(s) ? 1 : 0);
}

export function upgradeToBig(target) {
  const upgrade = getUpgrade();
  if (!upgrade) return;
  const { normal, big } = upgrade;
  if (!target) target = getSelectedSettler() || getPossessed();
  // (#314) none picked: the best armed and armoured first, soldiers before workers
  if (!target || target.type !== upgrade.from) {
    target = game.settlers.filter(s => s.type === upgrade.from && !s.leaving).sort((a, b) => upgradeRank(b) - upgradeRank(a))[0];
  }

  if (!target || target.type !== upgrade.from) {
    showNotification(t('upgrade.noone'), true);
    return;
  }
  if (getCurrentPop() + big.population - normal.population > getMaxPop()) {
    showPopLimit();
    return;
  }
  if (!canAfford(big.upgradeCost)) {
    showCostError(big.upgradeCost, t('upgrade.needs', { name: big.label }));
    return;
  }

  payCost(big.upgradeCost);

  target.type = upgrade.to;
  const maxHp = big.hp + (armorOf(target)?.hpBonus || 0) + getUnitHealthBonus(getUnitLevel(target, 'melee'));
  target.hp = Math.min(target.hp + (maxHp - target.maxHp), maxHp);
  target.maxHp = maxHp;
  target.speed = big.speed;
  target.radius = big.radius;
  target.visualRadius = big.visualRadius;
  playSound('craftDone', target);
  showNotification(t('upgrade.done', { name: big.label }), false);
}

// (#314) Let one go (reverse hiring): what it wears and holds into the store (and its load into the stock),
// and it walks to the town hall and is gone there (see leaveColony, #326); its place in the population free
// at once. A raised zombie can't be let go: it's not hired
export function dismissSettler(s) {
  if (!s || s.leaving || s.temporary || !game.settlers.includes(s)) return false;
  const keep = (category, id) => { game.armory[`${category}:${id}`] = (game.armory[`${category}:${id}`] || 0) + 1; };
  if (s.weapon && s.weapon !== 'fist') keep('weapons', s.weapon);
  if (s.tool && s.tool !== 'none') keep('tools', s.tool);
  const armour = armorOf(s);
  if (armour) keep('gear', armour.id);
  for (const id of Object.keys(GAME_CONFIG.gear)) if (!GAME_CONFIG.gear[id].armorKind && hasGear(s, id)) keep('gear', id);
  if (s.carrying && s.carrying.type && stock[s.carrying.type] !== undefined) stock[s.carrying.type] += s.carrying.amount || 0;
  Object.assign(s, { leaving: true, weapon: 'fist', tool: 'none', role: 'worker', armor: null, carrying: null, targetEquipment: null, isPossessed: false, markTarget: null, path: [], pathTarget: null });
  for (const id of Object.keys(GAME_CONFIG.gear)) if (!GAME_CONFIG.gear[id].armorKind && s[id]) s[id] = false;
  delete s.helmetGear;
  s.hp = Math.min(s.hp, s.maxHp = GAME_CONFIG.settlerTypes[s.type].hp);
  if (game.selectedSettler === s) game.selectedSettler = null;
  says(s, 'dismissed');
  showNotification(t('dismiss.done', { name: GAME_CONFIG.settlerTypes[s.type].label }), false);
  return true;
}

// attacker: the enemy dealing the damage, remembered so the settler can strike back (see update())
/** @param {string | null} [attackerTrack] */
export function damageSettler(settler, amount, attacker = null, attackerTrack = null) {
  if (isUntouchable(settler)) return; // (a ghost, #314)
  let damage = armorOf(settler) ? amount * (1 - armorOf(settler).damageReduction) : amount;
  if (hasWorkingShield(settler)) damage *= 1 - GAME_CONFIG.gear.shield.damageReduction;
  const helmet = helmetOf(settler);
  if (helmet) damage *= 1 - helmet.damageReduction; // (#326, 27.10, 27)
  const wasWell = settler.hp >= settler.maxHp * 0.3;
  settler.hp -= damage;
  if (damage > 0) { bleed(settler, attacker); playSound('hurt', settler); shakeOnHit(settler); }
  if (wasWell && settler.hp > 0 && settler.hp < settler.maxHp * 0.3) says(settler, 'hurt', true); // (#252)
  if (attacker) {
    settler.lastAttacker = attacker;
    settler.lastAttackerTrack = attackerTrack || getUnitWeaponProgressionTrack(attacker) || undefined;
    settler.lastAttackedTick = game.pathTick;
    if (game.enemies.includes(attacker)) {
      const lockActive = settler.retaliationUntil > game.pathTick;
      if (!lockActive || settler.retaliationTarget === attacker) {
        settler.retaliationTarget = attacker;
        settler.retaliationUntil = game.pathTick + 90;
      }
    }
    if (game.gameMode === 'endless' && (petKindOf(settler) === 'dog' || petKindOf(settler) === 'beast')) {
      const keeper = game.settlers.find(s => s.id === settler.petKeeperId);
      if (keeper && keeper.hp > 0 && !keeper.isPossessed) {
        keeper.petAttackTarget = attacker;
        keeper.petAttackTick = game.pathTick;
        keeper.fightTarget = attacker;
      }
    }
  }
}

// The enemy that hit this settler in the last few seconds, if it's still alive
export function getRecentAttacker(settler) {
  const recent = game.pathTick - (settler.lastAttackedTick ?? -Infinity) < 4 * 60;
  return recent && game.enemies.includes(settler.lastAttacker) ? settler.lastAttacker : null;
}

// Keep retaliating against one attacker briefly so incoming shots from a group don't make a settler zigzag.
export function getRetaliationTarget(settler) {
  const target = settler.retaliationTarget;
  return settler.retaliationUntil > game.pathTick && target?.hp > 0 && game.enemies.includes(target) ? target : null;
}

export function getPossessed() { return game.settlers.find(s => s.isPossessed); }

// the settler picked in the UI, if it's still alive
export function getSelectedSettler() {
  return game.selectedSettler && game.settlers.includes(game.selectedSettler) ? game.selectedSettler : null;
}

export function unpossess() {
  game.settlers.forEach(s => s.isPossessed = false);
}

// (#326) The selected settler possessed (by its card's button), or let go again; a battle's only in a fight
export function switchPossession() {
  const s = getSelectedSettler();
  if (!s || isDefeated()) return;
  if (game.gameMode === 'battle' && battle.phase !== 'fight') return;
  const was = s.isPossessed;
  unpossess();
  if (!was) { s.isPossessed = true; s.order = null; s.path = null; }
}

export function deselectSettler() { game.selectedSettler = null; game.selectedGroup = []; game.addingToGroup = false; }

// (#326) Who's picked: the selected one and the group with it (those still about)
export function getSelection() {
  const lead = getSelectedSettler();
  if (!lead) return [];
  game.selectedGroup = keepWhere(game.selectedGroup, s => s !== lead && game.settlers.includes(s));
  return [lead, ...game.selectedGroup];
}

// (#326) All the soldiers and archers into the group with the selected one
export function selectAllSoldiers() {
  const lead = getSelectedSettler();
  if (!lead) return;
  game.selectedGroup = game.settlers.filter(s => s !== lead && (s.role === 'soldier' || s.role === 'archer') && !s.leaving);
}

// (#326) A settler into the group, or out of it again (the selected one: it stays)
export function toggleInGroup(s) {
  if (s === getSelectedSettler()) return;
  const i = game.selectedGroup.indexOf(s);
  if (i >= 0) game.selectedGroup.splice(i, 1); else game.selectedGroup.push(s);
}

// One settler's meal: food from the stock (2 for a big one), worms when it runs short; a few
// meals in, it needs to go (see relieve)
export function eatMeal(s) {
  playSound('eat', s);
  const cost = isBigBody(s) ? 2 : 1;
  const short = Math.max(0, cost - stock.food);
  stock.food = Math.max(0, stock.food - cost);
  stock.worms = Math.max(0, (stock.worms || 0) - short);
  s.meals = (s.meals || 0) + 1;
  if (s.meals >= GAME_CONFIG.relief.mealsBefore) s.needsRelief = true;
  if (Math.random() < 0.12) says(s, 'ate'); // (#279)
}

// Meals, each settler on its own clock, for a faction that eats (the undead don't)
export function tickMeals(dt) {
  if (game.gameMode === 'endless' && getPlayerFaction().eats) {
    const meals = GAME_CONFIG.meals;
    for (const s of game.settlers) {
      if (s.hunger === undefined) s.hunger = meals.seconds * (meals.firstShare + (1 - meals.firstShare) * rand());
      // its meal eaten here, not only while goEat runs: put to bed, called away or in a wave, it's done in its time
      // and doesn't stay frozen at its mouth (#279); asleep, it's put away
      if (isPet(s)) continue; // (fed their own way, #314)
      if (s.eating) { s.eating.left -= dt; if (s.eating.left <= 0 || s.asleep) s.eating = null; }
      if (s.asleep) continue; // (it stands still in its sleep, #257)
      s.hunger -= dt * (isNight() ? meals.nightFactor : 1); // (awake at night, slower, #279)
      // hungry: it goes and gets its meal (goEat, #248); the last one still not eaten, it's eaten on the go
      if (s.hunger <= 0) { s.hunger = meals.seconds; if (s.wantsMeal) eatMeal(s); else s.wantsMeal = true; }
    }
  }
}

// A fallen settler's carried goods drop intact; equipped items use the same loot chance as enemies (#279).
// Endless only (a battle's units come back as they were placed)
/** @param {ReturnType<typeof addCorpse>|null} [corpse] */
export function dropSettlerLoot(s, corpse = null) {
  const endlessLoot = game.gameMode === 'endless' && !game.plagueMode;
  let lootIndex = 0;
  if (s.bagHerbs > 0) {
    if (endlessLoot && corpse) addCorpseLoot(corpse, { yield: { herbs: s.bagHerbs }, items: [] }, lootIndex++);
    else stock.herbs += s.bagHerbs;
    s.bagHerbs = 0;
  }
  if (!endlessLoot) return; // (#404: the Plague's dead keep theirs, to rise with it)
  if (s.carrying) {
    const carriedLoot = { yield: /** @type {Record<string, number>} */ ({}), items: /** @type {string[]} */ ([]) };
    const carriedItems = s.carrying.items || [s.carrying];
    for (const item of carriedItems) {
      const type = item.type === 'smelterDelivery' ? s.carrying.resource : item.type;
      const amount = item.amount || 0;
      if (typeof type !== 'string' || amount <= 0) continue;
      if (type.startsWith('armory:')) {
        for (let count = 0; count < amount; count++) carriedLoot.items.push(type.slice(7));
      } else if ((GAME_CONFIG.resources[type] && (!GAME_CONFIG.resources[type].intangible || GAME_CONFIG.resources[type].currency)) || GAME_CONFIG.foodKinds[type]) {
        carriedLoot.yield[type] = (carriedLoot.yield[type] || 0) + amount;
      }
    }
    if (Object.keys(carriedLoot.yield).length || carriedLoot.items.length) {
      if (corpse) addCorpseLoot(corpse, carriedLoot, lootIndex++);
      else game.loot.push({ ...carriedLoot, x: s.x, y: s.y, hp: 1, maxHp: 1, priority: 0 });
    }
  }
  const held = [];
  if (s.weapon && s.weapon !== 'fist' && getDefinition('weapons', s.weapon)) held.push(`weapons:${s.weapon}`);
  if (s.tool && s.tool !== 'none' && getDefinition('tools', s.tool)) held.push(`tools:${s.tool}`);
  for (const id of Object.keys(GAME_CONFIG.gear)) if (hasGear(s, id) && getDefinition('gear', id)) held.push(`gear:${id}`);
  held.forEach((key, i) => {
    if (rand() >= GAME_CONFIG.loot.itemChance) return;
    if (corpse) {
      addCorpseLoot(corpse, { yield: {}, items: [key] }, i + lootIndex);
      return;
    }
    const a = i * 2.1;
    game.loot.push({ x: s.x + Math.cos(a) * 8 * i, y: s.y + Math.sin(a) * 8 * i, hp: 1, maxHp: 1, priority: 0, yield: {}, items: [key] });
  });
}

// Dead settlers: what they held dropped (or lost), a corpse, and off the list
export function removeDeadSettlers() {
  game.settlers.forEach(s => {
    if (s.hp <= 0 && !s.deadProcessed) {
      s.deadProcessed = true;
      if (!s.fled) {
        addUnitExperience(s.lastAttacker, 1, s.lastAttackerTrack);
        onUnitDeath(s, 'settler');
      }
      const battleGolem = game.gameMode === 'battle' && s.ancientStoneGolem;
      if (battleGolem) playSound('death', s, true);
      const corpse = !s.crumbled && !battleGolem ? addCorpse(s, 'settler', s.type) : null; // a crumbled zombie leaves only rot
      if (!s.fled && !battleGolem) dropSettlerLoot(s, corpse);
      const lostRaft = s.raftTrip?.raft || game.rafts.find(raft => raft.passenger === s);
      if (lostRaft) destroyLostRaft(lostRaft);
      if (game.selectedSettler === s) game.selectedSettler = null;
    }
  });
  game.settlers = keepWhere(game.settlers, s => s.hp > 0);
  destroyOrphanedRafts();
}
