// Boars: hurt, they run (and hide in the bushes)

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { BOAR_LIMIT, BORDER_MARGIN, TILE_SIZE, game, rand, townHall } from '../../../engine/world/index.js';
import { getViewRect } from '../../../engine/platform/index.js';
import { getFrontier, getTerritoryBox, hasTerritory, inEnemyTerritory, inTerritory, isInsideRuin, spawnResource, startingBoarCount } from '../../world/index.js';
import { collidesWithWall, collidesWithWater, invalidateAllPaths } from '../../../engine/movement/index.js';
import { isSpawnSpotFree } from '../building/index.js';
import { bleed } from '../../conflict/combat/index.js';
import { playSound } from '../../../app/index.js';
import { onUnitDeath, shakeOnHit } from '../../conflict/morale/index.js';
import { boarToBait } from './hunting.traps.js';
import { addUnitExperience, noteDay } from '../../colony/settlers/index.js';

// sourceX/Y: what it's fleeing from. seekHide: also head for a bush to hide in once out of danger
// (only when attacked, not when merely startled by a settler walking close — see boars.forEach in update()).
// Run from (sourceX, sourceY): a sprint to hide in grass when hit, or (wary) a slower back-off when a
// settler just comes close. Never into the strip along the map edge, where it would get cornered.
// A blow or an arrow: the boar bleeds (on itself and the ground), sometimes leaves dung out of
// fright, and runs; killed, it drops as a carcass for `collector` to butcher (see huntBoar). `damage`: the
// item's, as it is (#298: not twice it)
export function woundBoar(boar, damage, attacker, fromX, fromY) {
  boar.regenerationWait = GAME_CONFIG.mapResources.boar.regenerationDelay;
  boar.hp -= damage;
  bleed(boar, attacker);
  playSound('boar', boar);
  if (rand() < GAME_CONFIG.mapResources.boar.dungChance) game.dung.push({ x: boar.x, y: boar.y, age: 0, by: null, byLeft: true });
  if (boar.hp > 0) { shakeOnHit(boar); makeBoarFlee(boar, fromX, fromY); return; }
  onUnitDeath(boar, 'boar');
  if (GAME_CONFIG.continent.guaranteedStartBoars !== false &&
      hasTerritory() && !inTerritory(boar.x, boar.y)) {
    game.territoryBoarRespawnsPending = (game.territoryBoarRespawnsPending || 0) + 1;
  }
  if (attacker && game.settlers.includes(attacker)) {
    addUnitExperience(attacker, 1, 'hunting');
    noteDay(attacker, 'hunted'); // (its day, #306)
  }
  Object.assign(boar, { isCarcass: true, collector: attacker || null, fleeTimer: 0, hideTarget: null, hidden: false, butcher: 0 });
}

// (#306) the ground boars have dug, darker where one lies and for a while after it's gone (not saved: only a look)
/** @type {{ x: number, y: number, boar: any, age: number }[]} */
export const boarWallows = [];
// A new world (resetGame): the ground the last one's boars dug goes with it — together with the boar it
// belonged to, which no world but that one has (a look, so nothing of it is saved)
export function clearBoarWallows() {
  boarWallows.length = 0;
}
function endRest(boar) {
  if (!boar.rest) return;
  const w = boarWallows.find(o => o.boar === boar);
  if (w) w.boar = null;
  boar.rest = null;
}

function moveBoar(boar, x, y) {
  if (game.gameMode === 'menu' && game.menuScene === 'hunt') {
    const edge = (BORDER_MARGIN + 1) * TILE_SIZE;
    x = Math.max(edge, Math.min(game.WORLD_WIDTH - edge, x));
    y = Math.max(edge, Math.min(game.WORLD_HEIGHT - edge, y));
  }
  const dx = x - boar.x, dy = y - boar.y;
  if (dx) boar.faceX = Math.sign(dx);
  boar.step = ((boar.step || 0) + Math.hypot(dx, dy)) % 1000;
  boar.x = x;
  boar.y = y;
}

export function makeBoarFlee(boar, sourceX, sourceY, seekHide = true, wary = false) {
  endRest(boar); // (up and off, #306)
  // already running: only a hit turns a wary back-off into a sprint
  if ((boar.fleeTimer || 0) > 0 && (wary || boar.sprinting)) return;

  let dx = boar.x - sourceX;
  let dy = boar.y - sourceY;
  let distance = Math.hypot(dx, dy);
  if (distance === 0) {
    let angle = rand() * Math.PI * 2;
    dx = Math.cos(angle);
    dy = Math.sin(angle);
    distance = 1;
  }

  let fleeDistance = 80 + rand() * 60;
  const def = GAME_CONFIG.mapResources.boar;
  boar.fleeTimer = 1.2;
  boar.fleeSpeed = wary ? def.waryFleeSpeed : def.fleeSpeed;
  boar.sprinting = !wary;
  boar.hideTarget = null;

  let nearbyGrass = seekHide ? game.grassList.filter(grass => !isInsideRuin(grass.x, grass.y) &&
    Math.hypot(grass.x - boar.x, grass.y - boar.y) <= 360) : [];
  let hideGrass = nearbyGrass.length > 0 ? nearbyGrass : (seekHide ? game.grassList.filter(grass => !isInsideRuin(grass.x, grass.y)) : []);
  if (hideGrass.length > 0) {
    boar.hideTarget = hideGrass.reduce((nearest, grass) => {
      let nearestDistance = Math.hypot(nearest.x - boar.x, nearest.y - boar.y);
      let grassDistance = Math.hypot(grass.x - boar.x, grass.y - boar.y);
      return grassDistance < nearestDistance ? grass : nearest;
    });
    if (game.gameMode === 'menu' && game.menuScene === 'hunt') {
      keepInZone(boar, boar.hideTarget.x, boar.hideTarget.y);
    } else {
      boar.targetX = boar.hideTarget.x;
      boar.targetY = boar.hideTarget.y;
    }
  } else {
    const edge = (BORDER_MARGIN + 1) * TILE_SIZE;
    keepInZone(boar, Math.max(edge, Math.min(game.WORLD_WIDTH - edge, boar.x + dx / distance * fleeDistance)), Math.max(edge, Math.min(game.WORLD_HEIGHT - edge, boar.y + dy / distance * fleeDistance)));
  }
}

// (#326) A boar that came up on the base's land stays on it: a target off it is turned back towards the hall
// (one out in the wild goes where it likes)
function keepInZone(boar, x, y) {
  if (hasTerritory() && boar.inBase === undefined) boar.inBase = inTerritory(boar.x, boar.y);
  if (hasTerritory() && boar.inBase && !inTerritory(x, y)) {
    const d = Math.max(1, Math.hypot(townHall.x - boar.x, townHall.y - boar.y));
    x = boar.x + (townHall.x - boar.x) / d * 40; y = boar.y + (townHall.y - boar.y) / d * 40;
  }
  if (game.gameMode === 'menu' && game.menuScene === 'hunt') {
    const edge = (BORDER_MARGIN + 1) * TILE_SIZE;
    x = Math.max(edge, Math.min(game.WORLD_WIDTH - edge, x));
    y = Math.max(edge, Math.min(game.WORLD_HEIGHT - edge, y));
  }
  boar.targetX = x; boar.targetY = y;
}

const MANY_BOARS = 100;
const BOAR_RESPAWN_SECONDS = 25;
const MENU_HUNT_BOAR_RESPAWN_SECONDS = 8;
/** @type {{ boars: any[] | null, length: number, tick: number, count: number }} */
let baseBoars = { boars: null, length: -1, tick: 0, count: 0 };

function spawnMenuHuntBoar() {
  const view = getViewRect(-TILE_SIZE);
  const width = view.x1 - view.x0, height = view.y1 - view.y0;
  if (width <= 0 || height <= 0) return null;
  const pickPoint = () => ({
    x: view.x0 + rand() * width,
    y: view.y0 + rand() * height
  });
  const inView = point => point.x >= view.x0 && point.x <= view.x1 &&
    point.y >= view.y0 && point.y <= view.y1;
  return spawnResource('boar', null, null, 0, pickPoint, inView);
}

// A new boar every 25 s while there are fewer than BOAR_LIMIT; faster behind the menu's hunt scene.
export function tickBoarRespawn(dt) {
  if (game.plagueMode) return;
  const isMenuHunt = game.gameMode === 'menu' && game.menuScene === 'hunt';
  if (isMenuHunt) {
    game.boarRespawnTimer = Math.min(game.boarRespawnTimer, MENU_HUNT_BOAR_RESPAWN_SECONDS);
    if (game.boars.length >= BOAR_LIMIT) {
      game.boarRespawnTimer = MENU_HUNT_BOAR_RESPAWN_SECONDS;
      return;
    }
    game.boarRespawnTimer -= dt;
    if (game.boarRespawnTimer <= 0) {
      game.boarRespawnTimer = spawnMenuHuntBoar() ? MENU_HUNT_BOAR_RESPAWN_SECONDS : 5;
    }
    return;
  }
  const respawnSeconds = BOAR_RESPAWN_SECONDS;
  const territory = hasTerritory();
  if (territory && GAME_CONFIG.continent.guaranteedStartBoars === false) {
    game.territoryBoarRespawnsPending = 0;
  }
  if (territory && GAME_CONFIG.continent.guaranteedStartBoars !== false) {
    // (#322) with a great many boars on a big map, those on the base's land are counted every half a second, not every tick
    const many = game.boars.length >= MANY_BOARS;
    if (!many || baseBoars.boars !== game.boars || baseBoars.length !== game.boars.length || game.pathTick < baseBoars.tick || game.pathTick - baseBoars.tick >= 30) {
      const living = game.boars.filter(boar => !boar.isCarcass && inTerritory(boar.x, boar.y));
      living.forEach(boar => { boar.inBase = true; });
      baseBoars = { boars: game.boars, length: game.boars.length, tick: game.pathTick, count: living.length };
    }
    if (game.territoryBoarRespawnsPending > 0) {
      game.boarRespawnTimer -= dt;
      if (game.boarRespawnTimer <= 0) {
        if (spawnResource('boar')) {
          game.territoryBoarRespawnsPending--;
          game.boarRespawnTimer = respawnSeconds;
        } else game.boarRespawnTimer = 5;
      }
      return;
    }
    if (baseBoars.count >= startingBoarCount()) {
      game.boarRespawnTimer = respawnSeconds;
      return;
    }
    game.boarRespawnTimer -= dt;
    if (game.boarRespawnTimer <= 0) {
      game.boarRespawnTimer = spawnTerritoryBoar() ? respawnSeconds : 5;
    }
    return;
  }
  if (game.boars.length < BOAR_LIMIT) {
    game.boarRespawnTimer -= dt;
    if (game.boarRespawnTimer <= 0) {
      spawnResource('boar');
      game.boarRespawnTimer = respawnSeconds;
    }
  } else {
    game.boarRespawnTimer = respawnSeconds;
  }
}

function spawnTerritoryBoar() {
  const box = getTerritoryBox();
  const gx0 = Math.max(BORDER_MARGIN, Math.ceil(box.x0 / TILE_SIZE));
  const gy0 = Math.max(BORDER_MARGIN, Math.ceil(box.y0 / TILE_SIZE));
  const gx1 = Math.min(game.COLS - BORDER_MARGIN, Math.floor(box.x1 / TILE_SIZE));
  const gy1 = Math.min(game.ROWS - BORDER_MARGIN, Math.floor(box.y1 / TILE_SIZE));
  const hp = GAME_CONFIG.mapResources.boar.hp;
  for (let attempt = 0; attempt < 120; attempt++) {
    const gx = gx0 + Math.floor(rand() * Math.max(1, gx1 - gx0));
    const gy = gy0 + Math.floor(rand() * Math.max(1, gy1 - gy0));
    const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
    if (!inTerritory(x, y) || inEnemyTerritory(x, y) || isInsideRuin(x, y) ||
        Math.hypot(x - townHall.x, y - townHall.y) <= 140 || !isSpawnSpotFree(x, y)) continue;
    game.boars.push({ x, y, hp, maxHp: hp, priority: 0, wanderTimer: rand() * 4, wanderInterval: 3 + rand() * 3, targetX: x, targetY: y, inBase: true });
    return true;
  }
  return false;
}

// Boars: hide in the grass, run from settlers that come near, wander. (#299) One past the frontier, far from
// anyone (getFrontier), lives on too, but in steps of farEvery ticks at once, by turns: a big map has hundreds
export function tickBoars(tickDt) {
  const c = GAME_CONFIG.mapResources.boar;
  const threats = [...game.settlers, ...game.enemies].filter(unit => unit.hp > 0);
  for (let i = boarWallows.length - 1; i >= 0; i--) {
    const w = boarWallows[i];
    if (w.boar && (!game.boars.includes(w.boar) || w.boar.isCarcass || w.boar.rest === null)) w.boar = null;
    if (!w.boar && (w.age += tickDt) > c.wallowFade) boarWallows.splice(i, 1);
  }
  const f = hasTerritory() ? getFrontier() : null, view = f ? getViewRect(40) : null, every = c.farEvery;
  game.boars.forEach((b, i) => {
    const far = !!f && !b.isCarcass && (b.x < f.x0 || b.x > f.x1 || b.y < f.y0 || b.y > f.y1);
    const onScreen = !!view && b.x >= view.x0 && b.x <= view.x1 && b.y >= view.y0 && b.y <= view.y1;
    const skipFarStep = far && !onScreen;
    if (skipFarStep && (i + game.pathTick) % every) return;
    const k = skipFarStep ? every : 1, dt = tickDt * k; // (its steps and its time, farEvery ticks' worth)
    if (b.bloodAge !== undefined) b.bloodAge += dt;
    if (b.isCarcass) { endRest(b); return; }
    if (b.regenerationWait !== undefined) {
      const healingDt = Math.max(0, dt - b.regenerationWait);
      b.regenerationWait = Math.max(0, b.regenerationWait - dt);
      if (healingDt > 0 && b.hp < b.maxHp) {
        b.hp = Math.min(b.maxHp, b.hp + c.regenerationPerSecond * healingDt);
      }
    }
    // a baited iron trap near by: it goes for the food, and may be caught (#248)
    if (!b.hidden && !(b.fleeTimer > 0) && boarToBait(b)) return;

    if (b.hidden) {
      b.hideTimer -= dt;
      if (b.hideTimer <= 0) {
        b.hidden = false;
        b.hideTarget = null;
        b.wanderTimer = 0;
        for (const settler of game.settlers) {
          if (settler.petFlushTarget) delete settler.petFlushTarget;
        }
      }
      return;
    }

    if (b.fleeTimer > 0) b.fleeTimer -= dt;

    if ((b.fleeTimer || 0) <= 0 && !b.hideTarget) {
      let nearest = null, nearestDist = Infinity;
      for (const unit of threats) {
        let d = Math.hypot(unit.x - b.x, unit.y - b.y);
        if (d < nearestDist) { nearestDist = d; nearest = unit; }
      }
      if (nearest && nearestDist <= c.wary) makeBoarFlee(b, nearest.x, nearest.y, false, true);
    }

    if (b.hideTarget) {
      if (!game.grassList.includes(b.hideTarget)) {
        b.hideTarget = null;
      } else {
        let hideDistance = Math.hypot(b.hideTarget.x - b.x, b.hideTarget.y - b.y);
        if (hideDistance <= 18) {
          if (!isInsideRuin(b.x, b.y) && isInsideRuin(b.hideTarget.x, b.hideTarget.y)) {
            b.hideTarget = null;
            b.fleeTimer = 0;
            return;
          }
          if (game.gameMode === 'menu' && game.menuScene === 'hunt') moveBoar(b, b.hideTarget.x, b.hideTarget.y);
          else { b.x = b.hideTarget.x; b.y = b.hideTarget.y; }
          b.hidden = true;
          delete b.petHideAnnounced;
          b.hideTimer = 5;
          b.fleeTimer = 0;
          invalidateAllPaths();
          return;
        }
        let hideDx = (b.hideTarget.x - b.x) / hideDistance;
        let hideDy = (b.hideTarget.y - b.y) / hideDistance;
        let hideSpeed = (b.fleeSpeed || 1.35) * GAME_CONFIG.movementScale * k;
        if ((isInsideRuin(b.x, b.y) || !isInsideRuin(b.x + hideDx * hideSpeed, b.y + hideDy * hideSpeed)) &&
            !collidesWithWall(b.x + hideDx * hideSpeed, b.y + hideDy * hideSpeed, 12) &&
            !collidesWithWater(b.x + hideDx * hideSpeed, b.y + hideDy * hideSpeed, 12)) {
          moveBoar(b, b.x + hideDx * hideSpeed, b.y + hideDy * hideSpeed);
        } else {
          b.hideTarget = null;
          b.fleeTimer = 0;
        }
        return;
      }
    }

    // (#306) digging, then lying in what it dug: still, till its time's up or something scares it (makeBoarFlee)
    if (b.rest) {
      b.rest.left -= dt;
      if (b.rest.left > 0) return;
      if (b.rest.stage === 'dig') {
        b.rest = { stage: 'lie', left: c.restSeconds[0] + rand() * (c.restSeconds[1] - c.restSeconds[0]) };
        return;
      }
      endRest(b);
    }
    b.wanderTimer = (b.wanderTimer || 0) + dt;
    if ((b.fleeTimer || 0) <= 0 && b.wanderTimer >= (b.wanderInterval || 4.0)) {
      b.wanderTimer = 0;
      if (rand() < c.restChance) {
        b.rest = { stage: 'dig', left: c.digSeconds };
        b.targetX = b.x; b.targetY = b.y;
        if (boarWallows.length < 16) boarWallows.push({ x: b.x, y: b.y + 4, boar: b, age: 0 });
        return;
      }
      b.wanderInterval = 3 + rand() * 3;
      let ang = rand() * Math.PI * 2;
      let dist = 15 + rand() * 35;
      keepInZone(b, Math.max(60, Math.min(game.WORLD_WIDTH - 60, b.x + Math.cos(ang) * dist)), Math.max(60, Math.min(game.WORLD_HEIGHT - 60, b.y + Math.sin(ang) * dist)));
    }
    let dx = (b.targetX !== undefined ? b.targetX : b.x) - b.x;
    let dy = (b.targetY !== undefined ? b.targetY : b.y) - b.y;
    let dist = Math.hypot(dx, dy);
    if (dist > 2) {
      let speed = (b.fleeTimer > 0 ? (b.fleeSpeed || 0.65) : 0.3) * GAME_CONFIG.movementScale * k;
      let vx = (dx / dist) * speed;
      let vy = (dy / dist) * speed;
      if ((isInsideRuin(b.x, b.y) || !isInsideRuin(b.x + vx, b.y + vy)) &&
          !collidesWithWall(b.x + vx, b.y + vy, 12) && !collidesWithWater(b.x + vx, b.y + vy, 12)) {
        moveBoar(b, b.x + vx, b.y + vy);
      } else {
        b.wanderTimer = b.wanderInterval || 4.0;
        if (b.fleeTimer > 0) b.fleeTimer = 0;
      }
    }
  });
}
