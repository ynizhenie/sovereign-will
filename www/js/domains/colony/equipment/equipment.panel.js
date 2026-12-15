// The Craft tab (#248, #261; #279: no sub-tabs): Tools, Weapons, Gear, Supplies and purchased-only armory items,
// each headed; craftable things are sectioned by where they're made (by
// hand at the town hall, at a workshop, at a smithy), a compact tile each: its icon, name and cost, how many
// wait in the armory. Tapping the tile makes one (into the armory); under a tile with some stored, a button
// to hand one out and one to take one apart. Recipes (into the stock) by their kind: arrows with the
// weapons (#248) and supplies.

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { escapeHtml, iconHtml, makeTile, renderSheetStock, tileMark } from '../../../ui/index.js';
import { onTap, t } from '../../../engine/platform/index.js';
import { game } from '../../../engine/world/index.js';
import { stock } from '../storage/index.js';
import { getPlayerFaction, isForPlayerFaction } from '../../factions/index.js';
import { craftRecipe, giveStored, makeToStore, takeApartRecipe, takeApartStored } from './equipment.rules.js';
import { craftPlace, findWorkplace, getCraftOrderCost } from './equipment.crafting.js';
import { getRaftDismantleOrderableCount, getRaftDismantleOrderCount, orderDockRaft, orderRaftDismantling } from '../../economy/building/index.js';

export const CRAFT_KINDS = ['tools', 'weapons', 'gear', 'supplies', 'purchased'];
const PLACES = ['hand', 'workshop', 'smithy', 'dock'];

// What a sub-tab shows: [category, item] the player's faction makes
/** @returns {[string, any][]} */
function itemsOfKind(kind) {
  if (kind === 'purchased') {
    return ['tools', 'weapons', 'gear'].flatMap(category =>
      Object.values(GAME_CONFIG[category])
        .filter(item => item.purchasedOnly && isForPlayerFaction(item))
        .map(item => /** @type {[string, any]} */ ([category, item]))
    );
  }
  /** @type {[string, any][]} */
  const recipes = Object.values(GAME_CONFIG.recipes).filter(r => r.kind === kind && isForPlayerFaction(r)).map(r => ['recipes', r]);
  const rafts = kind === 'supplies'
    ? /** @type {[string, any][]} */ ([['rafts', { ...GAME_CONFIG.buildings.dock.raft, id: 'raft', label: t('dock.raftName') }]])
    : [];
  if (kind === 'tools') return [...Object.values(GAME_CONFIG.tools).filter(i => !i.purchasedOnly && isForPlayerFaction(i)).map(i => /** @type {[string, any]} */ (['tools', i])), ...recipes];
  if (kind === 'gear') return [...Object.values(GAME_CONFIG.gear).filter(i => !i.purchasedOnly && isForPlayerFaction(i)).map(i => /** @type {[string, any]} */ (['gear', i])), ...recipes];
  if (kind === 'supplies') return [...recipes, ...rafts];
  return [...Object.values(GAME_CONFIG.weapons).filter(w => w.id !== 'fist' && !w.hidden && !w.purchasedOnly).map(i => /** @type {[string, any]} */ (['weapons', i])), ...recipes];
}

// A small button under a tile, its word on it (Give, Take apart)
function actButton(label, title, className, action) {
  const b = document.createElement('button');
  b.className = `btn tile-act ${className}`;
  b.title = title;
  b.textContent = label;
  onTap(b, action);
  return b;
}

// Where things are made, as its group's heading: the building's icon and name (the town hall by hand)
function placeHeading(place) {
  if (place === 'hand') {
    const hall = getPlayerFaction().hall || 'hall';
    return { icon: hall === 'hall' ? 'hall' : hall, name: t(`hall.${hall}`) };
  }
  if (place === 'dock') return { icon: GAME_CONFIG.buildings.dock.icon, name: GAME_CONFIG.buildings.dock.label };
  const def = Object.values(GAME_CONFIG.buildings).find(b => b.crafts === place && isForPlayerFaction(b)) ||
    Object.values(GAME_CONFIG.buildings).find(b => b.crafts === place);
  return { icon: def ? def.icon : 'build', name: def ? def.label : place };
}

/** @type {HTMLElement[]} the places' headings, each with its own data-place (marked while it isn't built) */
let placeHeadings = [];

/** @type {{ key: string, category: string, id: string, button: HTMLButtonElement, count: HTMLElement, acts: HTMLElement | null, give: HTMLButtonElement | null, apart: HTMLButtonElement | null, recipe: string | null }[]} */
let tiles = [];

// One sub-tab's sections into its pane
function renderKind(kind) {
  const pane = document.getElementById(`craft-${kind}`);
  if (!pane) return;
  pane.innerHTML = '';
  const title = document.createElement('div');
  title.className = 'craft-kind';
  title.textContent = t(`craft.kind.${kind}`);
  pane.appendChild(title);
  const items = itemsOfKind(kind);
  const groups = document.createElement('div');
  groups.className = 'sheet-groups';
  pane.appendChild(groups);
  const places = kind === 'purchased' ? [null] : PLACES;
  for (const place of places) {
    const here = place ? items.filter(([category, item]) => craftPlace(category, item.id) === place) : items;
    if (!here.length) continue;
    const group = document.createElement('div');
    group.className = 'sheet-group craft-place';
    if (place) {
      group.dataset.place = place;
      if (typeof group.style?.setProperty === 'function') group.style.setProperty('--n', String(here.length)); // (the Node tests' page has no style)
      const heading = document.createElement('div');
      heading.className = 'panel-heading';
      const where = placeHeading(place);
      heading.innerHTML = `${iconHtml(where.icon)} <span>${escapeHtml(where.name)}</span> <small class="place-missing">${escapeHtml(t('craft.buildFirst'))}</small>`;
      placeHeadings.push(group);
      group.appendChild(heading);
    }
    const grid = document.createElement('div');
    grid.className = 'tile-grid';
    for (const [category, item] of here) {
      const key = `${category}:${item.id}`, recipe = category === 'recipes';
      const wrap = document.createElement('div');
      wrap.className = 'tile-wrap';
      wrap.dataset.item = key;
      const tile = makeTile(item.purchasedOnly ? { ...item, cost: {} } : item, recipe ? ` [[to]] ${Object.values(item.produces)[0]}` : '');
      tile.dataset.info = key;
      tile.id = category === 'recipes' && item.id !== 'arrows' ? `btn-recipe-${item.id}` : `btn-${item.id}`; // (as the old buttons were)
      if (!item.purchasedOnly) onTap(tile, () => (recipe ? craftRecipe(item.id) : category === 'rafts' ? orderDockRaft() : makeToStore(category, item.id)));
      const count = document.createElement('span');
      count.className = 'tile-count';
      tile.appendChild(count);
      wrap.appendChild(tile);
      let acts = null, give = null, apart = null;
      if (category === 'rafts') {
        acts = document.createElement('div');
        acts.className = 'tile-acts';
        apart = actButton(t('craft.raftDismantleButton'), t('craft.raftDismantle'), 'row-apart', () => orderRaftDismantling());
        acts.appendChild(apart);
        wrap.appendChild(acts);
      } else if (!recipe) {
        acts = document.createElement('div');
        acts.className = 'tile-acts';
        give = actButton(t('craft.giveButton'), t('craft.give'), 'row-give', () => giveStored(category, item.id));
        apart = actButton(t('craft.apartButton'), t('craft.takeApart'), 'row-apart', () => takeApartStored(category, item.id));
        acts.append(give, apart);
        wrap.appendChild(acts);
      } else if (item.disassemble) {
        acts = document.createElement('div');
        acts.className = 'tile-acts';
        apart = actButton(t('craft.apartButton'), t('craft.takeApart'), 'row-apart', () => takeApartRecipe(item.id));
        acts.appendChild(apart);
        wrap.appendChild(acts);
      }
      grid.appendChild(wrap);
      tiles.push({ key, category, id: item.id, button: tile, count, acts, give, apart, recipe: recipe ? Object.keys(item.produces)[0] : null });
    }
    group.appendChild(grid);
    groups.appendChild(group);
  }
}

export function renderCraftLists() {
  tiles = [];
  placeHeadings = [];
  for (const kind of CRAFT_KINDS) renderKind(kind);
  renderSheetStock('tab-craft'); // (what its prices ask for)
  updateCraftLists(true);
}

// A kind's section brought into view (Tools, Weapons or Gear; there are no sub-tabs any more, #279)
export function showCraftKind(kind) {
  const pane = document.getElementById(`craft-${kind}`);
  if (pane && pane.scrollIntoView) pane.scrollIntoView({ block: 'start' });
}

// Each frame (updateUI): how many wait in the armory, and whether there's one to hand out or take apart; a
// lock on what's made at a workshop or a smithy not built yet (27.10, 20)
let shown = '';
export function updateCraftLists(force = false) {
  const built = Object.fromEntries(PLACES.map(place => [place, !!findWorkplace(place)]));
  let stockKey = '';
  for (const k of Object.keys(stock)) stockKey += `${k}:${Math.floor(stock[k] || 0)},`;
  const key = JSON.stringify(game.armory) + '|' + stockKey + '|' + JSON.stringify(built) +
    `|${game.rafts.length}|${getRaftDismantleOrderCount()}|${getRaftDismantleOrderableCount()}`;
  if (!force && key === shown) return;
  shown = key;
  // (by hand is at the town hall, always there: only a workshop or a smithy can be not built yet)
  for (const group of placeHeadings) group.classList.toggle('not-built', !!group.dataset.place && group.dataset.place !== 'hand' && !built[group.dataset.place]);
  const purchasedPane = document.getElementById('craft-purchased');
  if (purchasedPane) purchasedPane.hidden = !tiles.some(tile =>
    !!GAME_CONFIG[tile.category]?.[tile.id]?.purchasedOnly && (game.armory[tile.key] || 0) > 0);
  for (const r of tiles) {
    const purchasedOnly = !!GAME_CONFIG[r.category]?.[r.id]?.purchasedOnly;
    const noPlace = !purchasedOnly && !built[craftPlace(r.category, r.id)];
    r.button.classList.toggle('no-place', noPlace);
    tileMark(r.button, 'tile-lock', 'lock', noPlace);
    const cost = purchasedOnly ? {} : getCraftOrderCost(r.category, r.id);
    r.button.dataset.craftCost = JSON.stringify(cost);
    const stored = r.category === 'rafts' ? game.rafts.length
      : r.recipe ? Math.floor(stock[r.recipe] || 0) : game.armory[r.key] || 0; // (a recipe: what it makes, in the stock)
    r.count.textContent = stored > 0 ? `×${stored}` : '';
    const unavailable = purchasedOnly && stored < 1;
    r.button.disabled = unavailable;
    r.button.classList.toggle('purchased-unavailable', unavailable);
    if (r.acts) {
      const recipe = r.recipe ? GAME_CONFIG.recipes[r.key.slice('recipes:'.length)] : null;
      const minToApart = recipe && recipe.disassemble ? Object.values(recipe.produces)[0] / (recipe.batches || 1) : 1;
      r.acts.hidden = r.category === 'rafts' ? getRaftDismantleOrderableCount() < 1 : stored < minToApart;
    }
  }
}
