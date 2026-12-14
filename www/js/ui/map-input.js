// A tap on the map, by the mode the panel set: select a settler, mark a resource, order, build, mark zones

import { GAME_CONFIG, getDefinition } from '../content/configs/index.js';
import { cameraDragMoved, canvas, isTap, isTouchScreen, mouse, shiftDown, t, updateInputPos } from '../engine/platform/index.js';
import { TILE_SIZE, game, isBorderZone, isWithinTownHallBuffer, townHall } from '../engine/world/index.js';
import { canReachByRaft, getReachDistanceToResource, getReachSteps, getSettlerReach } from '../engine/movement/index.js';
import { addResources, canAfford, formatCost, getFreeStock, getMissingCost, showCostError } from '../domains/colony/storage/index.js';
import { canBuild, createBuildingBlueprint, isBuildLocationAllowed } from '../domains/economy/building/index.js';
import { craftRecipe } from '../domains/colony/equipment/index.js';
import { inEnemyTerritory, inTerritory, isWaterReachable, toggleZone } from '../domains/world/index.js';
import { showNotification } from './toasts.js';
import { escapeHtml, iconHtml } from './icons.js';
import { closeOverlays, closeSheet, hidePlacing, showPlacing } from './sheets.js';
import { openBuildingCard } from './building-card.js';
import { closeSelectedCard, isSelectedCardVisible, openSelectedCard } from './selected-card-state.js';
import { ensureUnitName, getPossessed, getSelectedSettler, getSelection, orderPossessed, orderSelectedResource, roleTitle, toggleInGroup } from '../domains/colony/settlers/index.js';
import { getHarvestableResources, getMapResourceKind, hasMine, setResourcePriority, updateMarkedResourceAccessNow } from '../domains/economy/gathering/index.js';
import { toggleFarmZone } from '../domains/economy/farming/index.js';
import { toggleFishingZone } from '../domains/economy/fishing/index.js';
import { toggleBlightZone } from '../domains/factions/undead/index.js';
import { getPlayerFaction } from '../domains/factions/index.js';
import { isDefeated, isLocked, isPlacingRaidPortal, raid, raidTap } from '../modes/endless/index.js';
import { battle, battleTap } from '../modes/battle/index.js';
import { editorTap } from '../modes/editor/index.js';
import { canReachGolemOnFoot, commandTap, updateMarkedTargetAccessNow } from '../domains/conflict/combat/index.js';
import { scoutTapped } from '../domains/conflict/waves/index.js';
import { traderTapped } from './trader-panel.js';

const isCampTarget = target => !!(target.campStructure || target.campGuard || target.enemyCampStructure);
const canTargetCamp = target => !isCampTarget(target) ||
  (game.raidActive && target.campId === game.raidCampId);
const canTargetEnemy = enemy => canTargetCamp(enemy);

export function handleCanvasClick() {
  // battle mode: the field is editable only during setup; combat runs without player commands
  if (game.gameMode === 'battle') {
    if (battle.phase === 'setup') battleTap(mouse.x, mouse.y);
    return;
  }
  if (game.gameMode === 'editor') { editorTap(mouse.x, mouse.y); return; }
  if (isDefeated()) return; // the defeat screen's own buttons
  if (!game.plagueMode && traderTapped(mouse.x, mouse.y)) return;
  if (game.plagueMode) {
    game.selectedSettler = null; game.selectedGroup = []; game.addingToGroup = false;
    closeSelectedCard();
    const hero = game.settlers.find(s => s.plagueHero && s.hp > 0);
    if (hero) {
      const grave = game.buildings
        .filter(building => building.type === 'grave' && Math.hypot(mouse.x - building.x, mouse.y - building.y) < (building.radius || 14) + 10)
        .sort((a, b) => Math.hypot(mouse.x - a.x, mouse.y - a.y) - Math.hypot(mouse.x - b.x, mouse.y - b.y))[0];
      if (hero.plagueGraveTarget !== grave) {
        hero.graveTarget = null; hero.graveTimer = 0; hero.raising = undefined;
        hero.plagueGraveWorkActive = false;
      }
      hero.plagueGraveTarget = grave || null;
      hero.plagueMoveTarget = grave
        ? { x: grave.x, y: grave.y }
        : {
          x: Math.max(hero.radius, Math.min(game.WORLD_WIDTH - hero.radius, mouse.x)),
          y: Math.max(hero.radius, Math.min(game.WORLD_HEIGHT - hero.radius, mouse.y))
        };
    }
    return;
  }
  if ((!getPossessed() || isPlacingRaidPortal()) && raidTap(mouse.x, mouse.y)) return; // (orders in a raid's camp, #255)
  if (game.buildMode === 'interact' && removeBlockedMarkAtTap()) return;

  const p = getPossessed();
  if (p && orderPossessed(p, mouse.x, mouse.y)) return;
  if (game.buildMode === 'interact' && scoutTapped(mouse.x, mouse.y)) return; // (a scout pointed at: hunted, #279)
  if (game.buildMode === 'interact' && commandAtEnemy()) return; // (#326: the picked ones sent at it)
  if (game.buildMode === 'interact' && enemyTapped()) return;
  if (game.buildMode === 'interact' && selectTapped()) return;

  const tile = tapTile();
  // a building or the town hall: its card (#211), with its repair, hiring, the circle...
  if (game.buildMode === 'interact' && Math.hypot(mouse.x - townHall.x, mouse.y - townHall.y) < townHall.radius + 10) {
    openBuildingCard(townHall);
    return;
  }
  if (game.buildMode === 'interact' && buildingTapped(tile)) return;
  // Blight tab (the undead): mark ground for a necromancer to blight; the same tile again takes the
  // mark away, as farm zones
  if (game.buildMode === 'blight') {
    if (!isZoneMarked('blight', tile.gx, tile.gy) && !hasMapTileAccess(tile, false)) {
      showNotification(t('zone.unreachable'), true);
      return;
    }
    toggleBlightZone(tile.gx, tile.gy, tile.gxIdx, tile.gyIdx, false);
    return;
  }
  // Farming tab: paint (or clear) farm zone tiles
  if (game.buildMode.startsWith('zone_')) {
    const kind = game.buildMode.slice('zone_'.length);
    if (kind === 'fishing') {
      if (inEnemyTerritory(tile.gx, tile.gy)) { showNotification(t('mark.enemyTerritory'), true); return; }
      if (!toggleFishingZone(tile.gx, tile.gy)) showNotification(t('zone.fishingBadTile'), true);
      return;
    }
    if (kind === 'clear') toggleFishingZone(tile.gx, tile.gy, true);
    if (isBorderZone(tile.gxIdx, tile.gyIdx)) return;
    // (#299) only on the base's land (taking one off: anywhere)
    if (kind !== 'clear' && !inTerritory(tile.gx, tile.gy)) { showNotification(t('build.outside'), true); return; }
    if (kind !== 'clear' && !isZoneMarked(kind, tile.gx, tile.gy) && !hasMapTileAccess(tile, false)) {
      showNotification(t('zone.unreachable'), true);
      return;
    }
    // (#279) relief and post zones; Remove zone takes any off
    if (kind === 'relief' || kind === 'post' || kind === 'path') toggleZone(tile.gx, tile.gy, kind);
    else {
      if (kind === 'clear') {
        if (getPlayerFaction().id === 'undead') toggleBlightZone(tile.gx, tile.gy, tile.gxIdx, tile.gyIdx, true);
        toggleZone(tile.gx, tile.gy, 'clear');
      }
      toggleFarmZone(tile.gx, tile.gy, kind);
    }
    return;
  }
  if (game.buildMode !== 'interact' && game.buildMode !== 'demolish' && !canPlaceHere(tile)) return;

  if (game.buildMode === 'interact') markTapped();
  else if (getDefinition('buildings', game.buildMode)) placeBlueprint(tile);
  else if (game.buildMode === 'demolish') demolishTapped(tile);
}

function removeBlockedMarkAtTap() {
  const resource = getHarvestableResources().find(r =>
    r.priority > 0 && (r.nightOrderBlocked || r.unreachableOrderBlocked) && Math.hypot(mouse.x - r.x, mouse.y - r.y) < 22
  );
  if (!resource) return false;
  markResource(resource);
  return true;
}

// The tapped tile: its grid position and its centre
/** @returns {{ gxIdx: number, gyIdx: number, gx: number, gy: number }} */
function tapTile() {
  const gxIdx = Math.floor(mouse.x / TILE_SIZE);
  const gyIdx = Math.floor(mouse.y / TILE_SIZE);
  return { gxIdx, gyIdx, gx: gxIdx * TILE_SIZE + TILE_SIZE / 2, gy: gyIdx * TILE_SIZE + TILE_SIZE / 2 };
}

function hasMapTileAccess({ gxIdx, gyIdx, gx, gy }, adjacent) {
  const reach = getSettlerReach(townHall, true);
  const reachable = adjacent
    ? getReachDistanceToResource(reach, { x: gx, y: gy }) !== Infinity
    : getReachSteps(reach, gxIdx, gyIdx) !== -1;
  return reachable || canReachByRaft(townHall, { x: gx, y: gy }, true);
}

function isZoneMarked(kind, x, y) {
  if (kind === 'blight') return game.blightZones.some(zone => zone.x === x && zone.y === y);
  if (kind === 'fishing') return game.waterTiles.some(water => water.x === x && water.y === y && water.isFishing);
  if (kind === 'relief' || kind === 'post' || kind === 'path') {
    return game[`${kind}Zones`].some(zone => zone.x === x && zone.y === y);
  }
  return game.farmZones.some(zone => zone.x === x && zone.y === y && zone.crop === kind);
}

// Point mode on a settler: select it, or unselect it with a second tap. True when a settler was tapped.
function selectTapped() {
  let clickedSettler = game.settlers.find(s => Math.hypot(mouse.x - s.x, mouse.y - s.y) < s.visualRadius + 8);
  if (clickedSettler?.raider && raid.scouting) {
    closeSelectedCard();
    return true;
  }
  // (#326) a settler standing on things: the menu has it as well as them
  const here = clickedSettler && inTerritory(mouse.x, mouse.y) ? thingsOnTile() : [];
  if (here.length) {
    showPickMenu(here, tapClient, clickedSettler);
    return true;
  }
  // (#326) adding to the group (its card's button): in or out of it
  if (clickedSettler && game.addingToGroup && getSelectedSettler()) {
    toggleInGroup(clickedSettler);
    return true;
  }
  if (clickedSettler) {
    if (game.selectedSettler === clickedSettler && !isSelectedCardVisible(clickedSettler)) {
      openSelectedCard(clickedSettler);
      return true;
    }
    game.selectedSettler = (game.selectedSettler === clickedSettler) ? null : clickedSettler;
    game.selectedGroup = []; game.addingToGroup = false;
    return true;
  }
  return false;
}

// (#326) Endless with settlers picked: a tap on an enemy (or a tent) sends them all at it. True when it did
function commandAtEnemy() {
  const picked = game.gameMode === 'endless' ? getSelection() : [];
  if (!picked.length) return false;
  const away = p => Math.hypot(mouse.x - p.x, mouse.y - p.y);
  const campTargets = [...game.enemies, ...game.enemyTents, ...game.buildings].filter(isCampTarget);
  if (campTargets.some(target => !canTargetCamp(target) && away(target) < (target.radius || 20) + 10)) return true;
  const clickedGolem = game.enemies.find(enemy => enemy.hp > 0 && enemy.ancientStoneGolem &&
    canTargetEnemy(enemy) && away(enemy) < enemy.radius + 12);
  if (clickedGolem && picked.some(s => !canReachGolemOnFoot(s, clickedGolem))) {
    const ordered = commandTap(picked, mouse.x, mouse.y);
    if (ordered && clickedGolem.markedTarget) updateMarkedTargetAccessNow(clickedGolem);
    return ordered;
  }
  const onEnemy = game.enemies.some(en => en.hp > 0 && canTargetEnemy(en) && away(en) < en.radius + 12) ||
    game.enemyTents.some(et => canTargetCamp(et) && away(et) < (et.outpost ? 30 : 20)) ||
    game.buildings.some(building => building.side === 'red' && building.enemyCampStructure &&
      canTargetCamp(building) && away(building) < (building.radius || 15) + 10);
  if (!onEnemy || game.settlers.some(s => away(s) < s.visualRadius + 8)) return false;
  const target = [
    ...game.enemies.filter(en => en.hp > 0 && canTargetEnemy(en) && away(en) < en.radius + 12),
    ...game.enemyTents.filter(et => canTargetCamp(et) && away(et) < (et.outpost ? 30 : 20)),
    ...game.buildings.filter(building => building.side === 'red' && building.enemyCampStructure &&
      canTargetCamp(building) && away(building) < (building.radius || 15) + 10)
  ].sort((a, b) => away(a) - away(b))[0];
  const ordered = commandTap(picked, mouse.x, mouse.y);
  if (ordered && target?.markedTarget) updateMarkedTargetAccessNow(target);
  return ordered;
}

// Point mode on a building: its card (#211; its repair, the circle taking the selected settler in...).
// True when the tap was used.
function buildingTapped({ gx, gy }) {
  const building = game.buildings.find(b => b.x === gx && b.y === gy);
  if (!building) return false;
  openBuildingCard(building);
  return true;
}

// Can the build mode's thing go on this tile? (not the border, an enemy camp, a farm zone, the hall or an occupied tile;
// says why not)
function canPlaceHere({ gxIdx, gyIdx, gx, gy }) {
  if (isBorderZone(gxIdx, gyIdx)) {
    return false;
  }
  if (game.buildMode !== 'demolish' && inEnemyTerritory(gx, gy)) {
    showNotification(t('build.enemyTerritory'), true);
    return false;
  }
  if (game.farmZones.some(z => z.x === gx && z.y === gy)) {
    showNotification(t('build.zoneHere'), true);
    return false;
  }
  const item = getDefinition('buildings', game.buildMode);
  if (item && isWithinTownHallBuffer(gx, gy)) {
    showNotification(t('build.onHall'), true);
    return false;
  }
  if (item && !item.onWater && !hasMapTileAccess({ gxIdx, gyIdx, gx, gy }, true)) {
    showNotification(t('build.unreachable'), true);
    return false;
  }
  // a door on a wall, an iron door on a door: built over it (#248)
  if (item && upgradeTarget(item, gx, gy)) return true;
  // a fish trap on water a fisher could fish from (#248)
  if (item && item.onWater) {
    const water = game.waterTiles.find(w => w.x === gx && w.y === gy);
    if (!water || !isWaterReachable(water) || [...game.buildings, ...game.blueprints].some(b => b.x === gx && b.y === gy)) {
      showNotification(t('build.onWater'), true);
      return false;
    }
    return true;
  }
  if (item && item.onShore) {
    if (!game.waterTiles.some(w => Math.abs(w.x - gx) + Math.abs(w.y - gy) === TILE_SIZE)) {
      showNotification(t('build.onShore'), true);
      return false;
    }
    if (!isBuildLocationAllowed(gx, gy)) {
      showNotification(t('build.occupied'), true);
      return false;
    }
    return true;
  }
  // (#326, 27.10, 26) a mine on an iron or coal source, one each
  if (item && item.onSpawner) {
    const source = game.naturalRocks.find(r => r.oreSpawner && r.x === gx && r.y === gy);
    if (!source || [...game.buildings, ...game.blueprints].some(b => b.x === gx && b.y === gy)) {
      showNotification(t('build.onSpawner'), true);
      return false;
    }
    return true;
  }
  if (!isBuildLocationAllowed(gx, gy)) {
    if (Math.hypot(gx - townHall.x, gy - townHall.y) < townHall.radius + 15) {
      showNotification(t('build.onHall'), true);
    } else {
      showNotification(t('build.occupied'), true);
    }
    return false;
  }
  return true;
}

// Point mode on an enemy: marked as a priority target for armed settlers (again: unmarked). Before the
// settlers and buildings: an enemy is mostly tapped while it fights at a wall or next to a soldier, and that
// tap selected the soldier or ordered the wall's repair instead (#202). A settler nearer the tap than the
// enemy still gets it. True when the tap was used.
function enemyTapped() {
  const away = p => Math.hypot(mouse.x - p.x, mouse.y - p.y);
  // an enemy tent (a grave, a portal) too: armed settlers go and destroy it (#203)
  const tentRadius = 20;
  const campTargets = [...game.enemies, ...game.enemyTents, ...game.buildings].filter(isCampTarget);
  if (campTargets.some(target => !canTargetCamp(target) && away(target) < (target.radius || 20) + 10)) return true;
  const enemy = [
    ...game.enemies.filter(en => en.hp > 0 && canTargetEnemy(en) && away(en) < en.radius + 12),
    ...game.enemyTents.filter(et => canTargetCamp(et) && away(et) < (et.outpost ? 30 : tentRadius)),
    ...game.buildings.filter(building => building.side === 'red' && building.enemyCampStructure &&
      canTargetCamp(building) && away(building) < (building.radius || 15) + 10)
  ]
    .sort((a, b) => away(a) - away(b))[0];
  if (!enemy) return false;
  if (game.settlers.some(s => away(s) < s.visualRadius + 8 && away(s) < away(enemy))) return false;
  enemy.markedTarget = !enemy.markedTarget;
  if (enemy.markedTarget) updateMarkedTargetAccessNow(enemy);
  if (!enemy.markedTarget) {
    delete enemy.unreachableOrderBlocked;
    delete enemy.raftRequired;
  }
  return true;
}

// Point mode on the map: a resource marked "work here" (again: unmark). One kind of
// mark, no levels (the 1-2-3 levels were confusing, #232)
function markTapped() {
  // (#326) settlers picked and the ground tapped (nothing on it to mark): they go there and hold it
  const picked = game.gameMode === 'endless' ? getSelection() : [];
  if (picked.length && !thingsOnTile().length) {
    commandTap(picked, mouse.x, mouse.y);
    return;
  }
  if (inEnemyTerritory(mouse.x, mouse.y)) {
    if (getHarvestableResources().some(r => Math.hypot(mouse.x - r.x, mouse.y - r.y) < 22)) showNotification(t('mark.enemyTerritory'), true);
    return;
  }

  // several things there (a stick, a pebble and loot on one tile): a menu picks which (#261)
  const here = thingsOnTile();
  const source = !here.length && game.naturalRocks.find(r => r.oreSpawner && Math.hypot(mouse.x - r.x, mouse.y - r.y) < 22);
  if (source && !hasMine(source)) { showNotification(t('mark.needsMine'), true); return; } // (#326, 27.10, 26)
  if (here.length > 1) showPickMenu(here, tapClient);
  else if (here.length) markResource(here[0]);
}

// What can be marked on the tapped tile, nearest first (#326: only that tile's, not its neighbours'); none
// on it, the one nearest the tap within reach (one at a tile's edge)
function thingsOnTile() {
  const away = r => Math.hypot(mouse.x - r.x, mouse.y - r.y);
  const gx = Math.floor(mouse.x / TILE_SIZE), gy = Math.floor(mouse.y / TILE_SIZE);
  const resources = getHarvestableResources();
  if (getPlayerFaction().id === 'undead') resources.push(...game.corpses.filter(r => r.boarSkeleton));
  const near = resources.filter(r => away(r) < 22 && !r.oreSpawner).sort((a, b) => away(a) - away(b)); // (a source: by a mine, #326 27.10, 26)
  const onTile = near.filter(r => Math.floor(r.x / TILE_SIZE) === gx && Math.floor(r.y / TILE_SIZE) === gy);
  return onTile.length ? onTile : near.slice(0, 1);
}

function markResource(r) {
  if (r.priority && (r.nightOrderBlocked || r.unreachableOrderBlocked)) {
    setResourcePriority(r, 0);
    r.markIntent = null;
    return;
  }
  const selected = game.gameMode === 'endless' ? getSelectedSettler() : null;
  if (selected && orderSelectedResource(selected, r)) return;
  setResourcePriority(r, r.priority ? 0 : 1);
  if (r.priority) updateMarkedResourceAccessNow(r);
  // A ripe fruit tree is marked for its fruit, not for felling.
  if (r.apple || r.palm) {
    const ready = r.apple ? r.applesReady : r.coconutsReady;
    r.markIntent = ready ? (r.apple ? 'apples' : 'coconuts') : 'chop';
  }
}

// What a thing on the map is called and drawn as, for the menu: loot by what's in it
function resourceLook(r) {
  const kind = r.apple ? 'apple_tree' : r.palm ? 'palm' : r.oreSpawner ? `${r.oreSpawner}_spawner` : getMapResourceKind(r) || '';
  const [category, id] = ((r.items || [])[0] || '').split(':');
  const item = category && GAME_CONFIG[category] && GAME_CONFIG[category][id];
  if (item) return { icon: item.icon, name: item.label };
  if (kind === 'boar_skeleton') return { icon: 'bones', name: t('editor.tool.boar_skeleton') };
  if (kind === 'loot') {
    const food = Object.keys(r.yield || {}).find(id => GAME_CONFIG.foodKinds[id]);
    if (food) return { icon: GAME_CONFIG.foodKinds[food].icon, name: GAME_CONFIG.foodKinds[food].label };
    return { icon: 'bundle', name: t('pick.loot') };
  }
  const crop = kind === 'farm' ? r.crop || 'farm' : kind;
  const name = t(`editor.tool.${kind === 'natural_rock' ? 'rock' : crop}`);
  return { icon: kind === 'natural_rock' ? 'rock' : kind === 'farm' ? r.crop || 'wheat' : kind === 'palm' ? 'coconuts' : kind,
    name: name.startsWith('editor.') ? crop : name };
}

// The menu by the finger: a row for each thing, marked (or unmarked) by a tap on it; a tap anywhere
// else puts it away
/** @type {{ x: number, y: number }} */
let tapClient = { x: 0, y: 0 };
/** @param {any[]} resources @param {{ x: number, y: number }} at @param {any} [settler] */
export function showPickMenu(resources, at, settler) {
  hidePickMenu();
  const menu = document.createElement('div');
  menu.id = 'pick-menu';
  // (#326) the settler standing there: selected (unselected) by its row
  if (settler) {
    const b = document.createElement('button');
    b.className = 'btn';
    b.innerHTML = `${iconHtml(settler.role === 'pet' ? 'dog' : 'worker')} ${escapeHtml(ensureUnitName(settler, getPlayerFaction().id, game.settlers))}${game.selectedSettler === settler ? ` ${iconHtml('ok')}` : ''}`;
    b.addEventListener('click', () => { game.selectedSettler = game.selectedSettler === settler ? null : settler; hidePickMenu(); });
    menu.appendChild(b);
  }
  for (const r of resources) {
    const { icon, name } = resourceLook(r);
    const b = document.createElement('button');
    b.className = 'btn';
    b.innerHTML = `${iconHtml(icon)} ${escapeHtml(name)}${r.priority ? ` ${iconHtml('ok')}` : ''}`;
    b.addEventListener('click', () => { markResource(r); hidePickMenu(); });
    menu.appendChild(b);
  }
  document.body.appendChild(menu);
  const w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = `${Math.max(4, Math.min(window.innerWidth - w - 4, at.x - w / 2))}px`;
  menu.style.top = `${Math.max(4, Math.min(window.innerHeight - h - 4, at.y - h - 12))}px`;
  setTimeout(() => document.addEventListener('pointerdown', awayFromMenu, true), 0);
}

function awayFromMenu(e) {
  const menu = document.getElementById('pick-menu');
  if (menu && menu.contains(/** @type {Node} */ (e.target))) return;
  hidePickMenu();
}

export function hidePickMenu() {
  document.removeEventListener('pointerdown', awayFromMenu, true);
  const menu = document.getElementById('pick-menu');
  if (menu) menu.remove();
}

// A building mode: a blueprint on the tile, if the stock can pay (its cost stays in storage until builders
// bring it)
// What a building that upgrades (a door, #248) would be built over on this tile: a building of a kind it
// upgrades, with no blueprint on it already
function upgradeTarget(item, gx, gy) {
  if (!item.upgrades) return null;
  const old = game.buildings.find(b => b.x === gx && b.y === gy && item.upgrades.includes(b.type));
  return old && !game.blueprints.some(bp => bp.x === gx && bp.y === gy) ? old : null;
}

function placeBlueprint({ gx, gy }) {
  const building = getDefinition('buildings', game.buildMode);
  const replaces = upgradeTarget(building, gx, gy);
  if (isLocked('buildings', game.buildMode)) {
    showNotification(t('cards.locked', { name: building.label }), true);
  } else if (!building.onWater && !hasMapTileAccess({
    gxIdx: Math.floor(gx / TILE_SIZE),
    gyIdx: Math.floor(gy / TILE_SIZE),
    gx,
    gy
  }, true)) {
    showNotification(t('build.unreachable'), true);
  } else if (replaces || building.onWater || building.onSpawner || isBuildLocationAllowed(gx, gy)) {
    if (!canBuild(game.buildMode)) {
      const costs = Object.entries(building.cost || {});
      const missing = costs.filter(([id, amount]) => getFreeStock(id) < amount);
      const canPayOtherCosts = missing.length === 1 &&
        costs.filter(([id]) => id !== missing[0][0]).every(([id, amount]) => getFreeStock(id) >= amount);
      const resource = canPayOtherCosts ? missing[0][0] : null;
      const recipe = resource && Object.values(GAME_CONFIG.recipes).find(item => item.produces[resource]);
      if (!recipe || !craftRecipe(recipe.id, Math.ceil((missing[0][1] - getFreeStock(resource)) / (recipe.produces[resource] / (recipe.batches || 1))))) {
        if (resource !== 'rope' && resource !== 'torches') showCostError(building.cost || {}, t('cost.needs', { name: building.label }), getFreeStock);
        return;
      }
    }
    // its cost stays in storage until builders bring it
    const bp = createBuildingBlueprint(game.buildMode, gx, gy);
    bp.needs = { ...(building.cost || {}) };
    if (replaces) bp.replaces = replaces; // (it stands till the new one is built)
    game.blueprints.push(bp);
    // placed: back to Point, unless Shift is held to place another; on a touch screen the mode stays
    // (its chip's × puts it down)
    if (!shiftDown && !isTouchScreen()) setMode('interact');
  }
}

// Demolish mode: mark a building for demolition, or take a blueprint back (with what was brought for it)
function demolishTapped({ gx, gy }) {
  let targetBuilding = game.buildings.find(b => Math.abs(b.x - gx) < 15 && Math.abs(b.y - gy) < 15);
  if (targetBuilding) {
    if (!targetBuilding.isDemolishing) {
      targetBuilding.isDemolishing = true;
      game.blueprints.push({ type: 'demolish_building', targetBuilding: targetBuilding, x: targetBuilding.x, y: targetBuilding.y, progress: 0, maxProgress: 50 });
    }
    return;
  }
  let targetBp = game.blueprints.find(b => Math.abs(b.x - gx) < 15 && Math.abs(b.y - gy) < 15);
  if (targetBp) {
    if (targetBp.type === 'demolish_building' && targetBp.targetBuilding) {
      targetBp.targetBuilding.isDemolishing = false;
    }
    // materials already brought go back to storage
    const building = getDefinition('buildings', targetBp.type);
    const needs = targetBp.needs;
    if (building && needs) {
      addResources(Object.fromEntries(Object.entries(building.cost || {}).map(([id, amount]) => [id, amount - (needs[id] || 0)])));
    }
    game.blueprints.splice(game.blueprints.indexOf(targetBp), 1);
    return;
  }
}

export function processInteraction(clientX, clientY) {
  tapClient = { x: clientX, y: clientY };
  updateInputPos(clientX, clientY);
  handleCanvasClick();
}

export function setMode(mode) {
  game.buildMode = mode;
  document.querySelectorAll('.btn').forEach(b => b.classList.remove('active'));
  const button = document.getElementById('btn-' + mode);
  if (button) button.classList.add('active');
  // a tool picked: its sheet steps aside for the map, its chip shows what's being placed
  if (mode === 'interact' || !button) hidePlacing();
  else { closeSheet(); showPlacing(button.innerHTML, () => setMode('interact')); }

  const item = getDefinition('buildings', mode);
  if (!item) return;
  if (isLocked('buildings', mode)) { // (a card opens it, #255)
    showNotification(t('cards.locked', { name: item.label }), true);
    setMode('interact');
    return;
  }

  if (!canAfford(item.cost || {})) {
    const missing = getMissingCost(item.cost || {});
    showNotification(t('build.costs', { name: item.label, cost: formatCost(item.cost || {}), missing }), true);
  }
}

// What this file sets up as the game starts (called by app/boot.js)
export function initMapInput() {
  canvas.addEventListener('pointerup', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerType === 'mouse' && cameraDragMoved) return;

    if (e.pointerType === 'touch' && !isTap) return;
    closeOverlays(); // a tap on the map closes the open sheet (a drag to look around doesn't)
    processInteraction(e.clientX, e.clientY);
  });
}
