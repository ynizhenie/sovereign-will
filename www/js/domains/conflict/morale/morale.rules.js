// Morale and panic (#207): settlers, most enemies, and boars have it, 0..max. Hits, an ally falling close
// by, being outnumbered and a wave losing most of its number shake it; a foe falling close by, quiet and an
// own tent lift it. Below panicBelow a unit panics until it's back above calmAbove (what it does then:
// morale.behaviours.js). How steady each side is depends on its faction (GAME_CONFIG.morale).

import { GAME_CONFIG, getDefinition } from '../../../content/configs/index.js';
import { game, townHall } from '../../../engine/world/index.js';
import { getEnemyFaction, getPlayerFaction } from '../../factions/index.js';
import { hasGear } from '../../colony/equipment/index.js';
import { countNear } from '../../../engine/movement/index.js';
import { enemyFactionOf, getEnemyDef } from '../waves/index.js';

const config = () => GAME_CONFIG.morale;

// whose a unit is: 'settler', 'enemy' or 'boar'
function sideOf(unit) {
  if (game.settlers.includes(unit)) return 'settler';
  if (game.enemies.includes(unit)) return 'enemy';
  return 'boar';
}

// (#326, 27.10, 16: its own, not its side's: in a battle either side has any faction's units, and the green side's
// undead panicked where the red side's didn't)
function factionOf(unit, side = sideOf(unit)) {
  if (side === 'settler') { const own = Object.values(GAME_CONFIG.factions).find(f => (f.units || []).includes(unit.type)); return own ? own.id : getPlayerFaction().id; }
  if (side === 'enemy') return unit.enemyKey ? enemyFactionOf(unit.enemyKey).id : getEnemyFaction().id;
  return 'boar';
}

// Where a unit's morale starts and settles back to: its faction's, lower for the humans against demons or
// the undead
export function baseMorale(unit, side = sideOf(unit)) {
  const c = config();
  const faction = factionOf(unit, side);
  const foe = side === 'settler' ? getEnemyFaction().id : side === 'enemy' ? getPlayerFaction().id : null;
  return (c.base[faction] ?? c.base.humans) + ((c.scaryFoes[faction] || {})[foe] || 0);
}

export function getMorale(unit) {
  if (unit.ancientStoneGolem) return undefined;
  if (unit.morale === undefined) unit.morale = baseMorale(unit);
  return unit.morale;
}

// (#326) Who keeps its morale whatever comes: the undead (they don't panic at all), and anyone near a captain of its side
// (a banner: within the reach it gives its orders in), the captain too, and one it gave an order to
const isCaptainOf = side => (side === 'settler' ? s => hasGear(s, 'banner') && (s.role === 'soldier' || s.role === 'archer') : en => !!en.captain);
// its side's captains alive (#322: tickMorale finds them once for all of a side, not again for each unit)
const captainsOf = side => (side === 'settler' ? game.settlers : game.enemies).filter(a => a.hp > 0 && isCaptainOf(side)(a));
/** @param {any[]} [captains] */
function steadied(unit, side, captains) {
  if (side === 'boar') return false;
  if (factionOf(unit, side) === 'undead') return true;
  const reach = GAME_CONFIG.gear.banner.commands.reach;
  return (captains || captainsOf(side)).some(a => a === unit || unit.captainTarget && unit.orderedBy === a.id || Math.hypot(a.x - unit.x, a.y - unit.y) <= reach);
}

// below panicBelow: panic, until back at calmAbove (or its own base, if that's lower: the undead's)
function setMorale(unit, value, side = sideOf(unit)) {
  const c = config();
  unit.morale = Math.max(0, Math.min(c.max, value));
  if (unit.morale < c.panicBelow) {
    if (!unit.panic) delete unit.panicVoiceSpoken;
    unit.panic = true;
  } else if (unit.panic && unit.morale >= Math.min(c.calmAbove, baseMorale(unit, side))) {
    unit.panic = false;
    delete unit.panicVoiceSpoken;
  }
}

// (everyone: the armed take it whole too — a wave falling apart)
export function shakeMorale(unit, amount, side = sideOf(unit), everyone = false) {
  if (game.gameMode === 'menu' || unit.ghostly || unit.ancientStoneGolem || steadied(unit, side)) return; // (#326: a ghost never panics)
  const armed = !everyone && side !== 'boar' && unit.weapon && unit.weapon !== 'fist';
  setMorale(unit, getMorale(unit) - amount * (armed ? config().armedShare : 1), side);
}

export function liftMorale(unit, amount, side = sideOf(unit)) {
  if (unit.ancientStoneGolem) return;
  setMorale(unit, getMorale(unit) + amount, side);
}

export function isGhostStunned(unit) {
  if (unit.ghostStunnedUntil == null) return false;
  if (unit.ghostStunnedUntil > game.pathTick) return true;
  delete unit.ghostStunnedUntil;
  return false;
}

export function isStunned(unit) {
  if (unit.stunnedUntil != null && unit.stunnedUntil <= game.pathTick) delete unit.stunnedUntil;
  return (unit.stunnedUntil != null && unit.stunnedUntil > game.pathTick) || isGhostStunned(unit);
}

// A hit: a little each, a lot more as it falls below lowHpShare of its health
export function shakeOnHit(unit) {
  if (unit.ancientStoneGolem) return;
  const c = config();
  const low = unit.maxHp > 0 && unit.hp < unit.maxHp * c.lowHpShare;
  shakeMorale(unit, c.hit + (low && !unit.wasLow ? c.lowHp : 0));
  if (low) unit.wasLow = true;
}

// Someone fell: its side close by is shaken, the other side heartened (demons the more)
export function onUnitDeath(unit, side) {
  const c = config();
  const near = list => list.filter(o => o !== unit && o.hp > 0 && Math.hypot(o.x - unit.x, o.y - unit.y) <= c.nearRange);
  const own = side === 'settler' ? game.settlers : side === 'enemy' ? game.enemies : game.boars.filter(b => !b.isCarcass);
  const foes = side === 'settler' ? game.enemies : side === 'enemy' ? game.settlers : [];
  near(own).forEach(o => shakeMorale(o, c.allyDeath, side === 'boar' ? 'boar' : side));
  const foeSide = side === 'settler' ? 'enemy' : 'settler';
  near(foes).forEach(o => liftMorale(o, factionOf(o, foeSide) === 'demons' ? c.foeDeath * 2 : c.foeDeath, foeSide));
}

// A wave that's lost routShare of its number: everyone left of it is shaken hard, most will run
function checkRout() {
  const c = config();
  if (game.waveRouted || !game.waveSize) return;
  const pendingRaftUnits = (game.enemyRafts || []).flatMap(raft => raft.units || []);
  const wave = [...game.enemies.filter(en => en.fromWave), ...pendingRaftUnits];
  const left = wave.length;
  if (left > 0 && left <= game.waveSize * (1 - c.routShare) + 1e-9) { // (1 - 0.8 is a hair under 0.2)
    game.waveRouted = true;
    wave.forEach(en => shakeMorale(en, c.rout, 'enemy', true));
  }
}

// Every step: outnumbered units are shaken, quiet ones settle back towards their base; the undead and those by a
// captain hold
export function tickMorale(dt) {
  if (game.gameMode === 'menu') return;
  const c = config();
  checkRout();
  /** @type {[string, any[], any[]][]} */
  const groups = [['settler', game.settlers, game.enemies], ['enemy', game.enemies, game.settlers],
    ['boar', game.boars.filter(b => !b.isCarcass), [...game.settlers, ...game.enemies]]];
  for (const [side, units, foes] of groups) {
    const captains = side === 'boar' ? [] : captainsOf(side);
    for (const unit of units) {
      if (unit.ancientStoneGolem) {
        delete unit.morale;
        delete unit.panic;
        delete unit.wasLow;
        continue;
      }
      if (unit.morale === undefined) unit.morale = baseMorale(unit, side);
      if (steadied(unit, side, captains)) { setMorale(unit, Math.max(unit.morale, baseMorale(unit, side), config().calmAbove), side); continue; }
      // a panic passes by itself, foes about or not
      if (unit.panic) { setMorale(unit, unit.morale + c.panicRecoverPerSecond * dt, side); continue; }
      const near = o => o.hp > 0 && Math.abs(o.x - unit.x) <= c.nearRange && Math.abs(o.y - unit.y) <= c.nearRange && Math.hypot(o.x - unit.x, o.y - unit.y) <= c.nearRange;
      // (#425: from the units' buckets round it, not the whole lists)
      const around = list => list === game.settlers ? countNear('settlers', unit.x, unit.y, c.nearRange, near)
        : list === game.enemies ? countNear('enemies', unit.x, unit.y, c.nearRange, near)
          : list.reduce((n, o) => n + (near(o) ? 1 : 0), 0); // (the boars, or the boars' foes: through the list, as before)
      const foesNear = around(foes);
      if (foesNear > 0 && foesNear > (around(units) + 1) * c.outnumbered) {
        shakeMorale(unit, c.outnumberedPerSecond * dt, side);
      } else if (foesNear === 0) {
        const base = baseMorale(unit, side);
        const atHome = side === 'settler' && Math.hypot(townHall.x - unit.x, townHall.y - unit.y) < townHall.radius + 60;
        if (unit.morale < base) setMorale(unit, Math.min(base, unit.morale + (atHome ? 2 : 1) * c.recoverPerSecond * dt), side);
      }
    }
  }
}

// (#326) A ghost flies into it: a big one needs a second ghost within ghost.withinSeconds (the first
// shakes it), anyone else is affected at once. The undead are stunned instead of panicking.
export function ghostScare(unit, side = sideOf(unit)) {
  const g = GAME_CONFIG.pets.ghost, now = game.pathTick;
  const big = side === 'enemy' ? unit.type === 'big' || !!unit.bigBody : !!(getDefinition('settlerTypes', unit.type) || {}).big;
  const undead = factionOf(unit, side) === 'undead';
  unit.ghostHits = (unit.ghostHitsUntil > now ? unit.ghostHits || 0 : 0) + 1;
  unit.ghostHitsUntil = now + g.withinSeconds * 60;
  if (unit.ghostHits >= (big ? g.bigNeeds : 1)) {
    unit.ghostHits = 0;
    if (undead) unit.ghostStunnedUntil = now + g.stunSeconds * 60;
    else shakeMorale(unit, 9999, side, true);
  } else shakeMorale(unit, config().max * 0.3, side, true);
}
