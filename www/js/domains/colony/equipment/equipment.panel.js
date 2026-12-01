// The Craft tab (#248, #261; #279: no sub-tabs): Tools, Weapons and Gear one after the other, each headed, in sections by where it's made (by
// hand at the town hall, at a workshop, at a smithy), a compact tile each: its icon, name and cost, how many
// wait in the armory. Tapping the tile makes one (into the armory); under a tile with some stored, a button
// to hand one out and one to take one apart. Recipes (into the stock) by their kind: arrows with the
// weapons (#248) and supplies.

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { escapeHtml, getResourceIconName, iconHtml, makeTile, renderSheetStock, tileMark } from '../../../ui/index.js';
import { onTap, statLabel, t } from '../../../engine/platform/index.js';
import { game } from '../../../engine/world/index.js';
import { getFreeStock, stock } from '../storage/index.js';
import { getPlayerFaction, isForPlayerFaction } from '../../factions/index.js';
import { countHeld, craftRecipe, giveStored, makeToStore, takeApartRecipe, takeApartStored } from './equipment.rules.js';
import { craftPlace, findWorkplace, getCraftOrderCost } from './equipment.crafting.js';

export const CRAFT_KINDS = ['tools', 'weapons', 'gear', 'supplies'];
const PLACES = ['hand', 'workshop', 'smithy'];

// What a sub-tab shows: [category, item] the player's faction makes
/** @returns {[string, any][]} */
function itemsOfKind(kind) {
  /** @type {[string, any][]} */
  const recipes = Object.values(GAME_CONFIG.recipes).filter(r => r.kind === kind && isForPlayerFaction(r)).map(r => ['recipes', r]);
  if (kind === 'tools') return [...Object.values(GAME_CONFIG.tools).filter(isForPlayerFaction).map(i => /** @type {[string, any]} */ (['tools', i])), ...recipes];
  if (kind === 'gear') return [...Object.values(GAME_CONFIG.gear).filter(isForPlayerFaction).map(i => /** @type {[string, any]} */ (['gear', i])), ...recipes];
  if (kind === 'supplies') return recipes;
  return [...Object.values(GAME_CONFIG.weapons).filter(w => w.id !== 'fist' && !w.hidden).map(i => /** @type {[string, any]} */ (['weapons', i])), ...recipes];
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
  const def = Object.values(GAME_CONFIG.buildings).find(b => b.crafts === place && isForPlayerFaction(b)) ||
    Object.values(GAME_CONFIG.buildings).find(b => b.crafts === place);
  return { icon: def ? def.icon : 'build', name: def ? def.label : place };
}

/** @type {HTMLElement[]} the places' headings, each with its own data-place (marked while it isn't built) */
let placeHeadings = [];

const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
const ROLE_BY_FAMILY = { axe: 'woodcutter', pickaxe: 'miner', rod: 'fisher', hoe: 'farmer', medic: 'medic', necro: 'necromancer' };

// A tile's second line, what the thing is for: who uses it (a tool's worker, a weapon's soldier or archer)
// or what it gives (a recipe's yield, gear's health or protection)
function useLine(category, item) {
  if (category === 'recipes') {
    const [id, n] = Object.entries(item.produces || {})[0] || [];
    return id ? `${escapeHtml(statLabel('makes'))} ${n} ${iconHtml(getResourceIconName(id))}` : '';
  }
  if (category === 'tools') return ROLE_BY_FAMILY[item.family] ? escapeHtml(capital(t(`role.${ROLE_BY_FAMILY[item.family]}`))) : '';
  if (category === 'weapons') {
    const ranged = item.family === 'bow' || item.family === 'crossbow';
    return `${escapeHtml(capital(t(ranged ? 'role.archer' : 'role.soldier')))} · ${escapeHtml(statLabel('damage'))} ${item.combat ? item.combat.damage : ''}`;
  }
  if (item.id === 'whistle') return escapeHtml(capital(t('role.foreman')));
  if (item.id === 'banner') return escapeHtml(capital(t('role.captain')));
  if (item.lantern) return escapeHtml(capital(t('role.necromancer')));
  if (item.charges) return `${escapeHtml(capital(t('role.farmer')))} · ${escapeHtml(statLabel('charges'))} ${item.charges}`;
  if (item.hpBonus) return `${escapeHtml(statLabel('hp'))} +${item.hpBonus}`;
  if (item.damageReduction) return escapeHtml(t('craft.protects', { n: Math.round(item.damageReduction * 100) }));
  if (item.extraLoads) return `${escapeHtml(statLabel('loads'))} +${item.extraLoads}`;
  return '';
}

// A tile's last line: what it costs, what's short in red as "have/need"
function costLine(own, plan) {
  // (its own price; red what's short, unless what's missing gets made on the way: rope from herbs, #306)
  const planShort = Object.entries(plan).some(([id, n]) => getFreeStock(id) < n);
  return Object.entries(own).filter(([, n]) => n > 0).map(([id, n]) => {
    const have = Math.floor(getFreeStock(id));
    return have < n && planShort
      ? `<span class="cost-part short" data-res="${id}">${have}/${n}${iconHtml(getResourceIconName(id))}</span>`
      : `<span class="cost-part" data-res="${id}">${n}${iconHtml(getResourceIconName(id))}</span>`;
  }).join(' ');
}

/** @type {{ key: string, category: string, id: string, button: HTMLButtonElement, count: HTMLElement, use: HTMLElement, cost: HTMLElement, place: string, useText: string, costText: string, acts: HTMLElement | null, give: HTMLButtonElement | null, apart: HTMLButtonElement | null, recipe: string | null }[]} */
let tiles = [];

// One sub-tab's sections into its pane
function renderKind(kind) {
  const pane = document.getElementById(`craft-${kind}`);
  if (!pane) return;
  pane.innerHTML = '';
  pane.className = 'craft-pane';
  pane.hidden = kind !== craftKind;
  const items = itemsOfKind(kind);
  const groups = document.createElement('div');
  groups.className = 'sheet-groups';
  pane.appendChild(groups);
  for (const place of PLACES) {
    const here = items.filter(([category, item]) => craftPlace(category, item.id) === place);
    if (!here.length) continue;
    const group = document.createElement('div');
    group.className = 'sheet-group craft-place';
    group.dataset.place = place;
    if (typeof group.style.setProperty === 'function') group.style.setProperty('--n', String(here.length)); // (the Node tests' page has none)
    const heading = document.createElement('div');
    heading.className = 'panel-heading';
    const where = placeHeading(place);
    heading.innerHTML = `${iconHtml(where.icon)} <span>${escapeHtml(where.name)}</span> <small class="place-missing">${escapeHtml(t('craft.buildFirst'))}</small>`;
    placeHeadings.push(group);
    const grid = document.createElement('div');
    grid.className = 'tile-grid';
    for (const [category, item] of here) {
      const key = `${category}:${item.id}`, recipe = category === 'recipes';
      const wrap = document.createElement('div');
      wrap.className = 'tile-wrap';
      wrap.dataset.item = key;
      const tile = makeTile({ ...item, cost: {} });
      tile.classList.add('craft-tile');
      const use = document.createElement('span');
      use.className = 'tile-use';
      const cost = document.createElement('span');
      cost.className = 'tile-cost';
      tile.append(' ', use, ' ', cost); // (the spaces: its text reads "name use cost")
      tile.dataset.info = key;
      tile.id = category === 'recipes' && item.id !== 'arrows' ? `btn-recipe-${item.id}` : `btn-${item.id}`; // (as the old buttons were)
      onTap(tile, () => (recipe ? craftRecipe(item.id) : makeToStore(category, item.id)));
      const count = document.createElement('span');
      count.className = 'tile-count';
      tile.appendChild(count);
      wrap.appendChild(tile);
      let acts = null, give = null, apart = null;
      if (!recipe) {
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
      tiles.push({ key, category, id: item.id, button: tile, count, use, cost, place, useText: '', costText: '', acts, give, apart, recipe: recipe ? Object.keys(item.produces)[0] : null });
    }
    group.append(heading, grid);
    groups.appendChild(group);
  }
}

export function renderCraftLists() {
  tiles = [];
  placeHeadings = [];
  for (const kind of CRAFT_KINDS) renderKind(kind);
  bindCraftTabs();
  updateCraftLists(true);
  showCraftKind(craftKind);
}

// The kind shown (2026-11-30: a tab each again, so one kind fits the sheet without scrolling)
let craftKind = 'tools';
export function showCraftKind(kind) {
  if (!CRAFT_KINDS.includes(kind)) return;
  craftKind = kind;
  for (const k of CRAFT_KINDS) { const pane = document.getElementById(`craft-${k}`); if (pane) pane.hidden = k !== kind; }
  for (const button of document.querySelectorAll('[data-craft-kind]')) button.classList.toggle('on', /** @type {HTMLElement} */ (button).dataset.craftKind === kind);
  renderSheetStock('tab-craft'); // (what this kind's prices ask for)
}

// The kinds' tabs: a tap shows that kind (the buttons are the page's own, bound once)
let tabsBound = false;
function bindCraftTabs() {
  if (tabsBound) return;
  tabsBound = true;
  for (const button of document.querySelectorAll('[data-craft-kind]')) onTap(button, () => showCraftKind(/** @type {HTMLElement} */ (button).dataset.craftKind || 'tools'));
}

// Each frame (updateUI): how many wait in the armory, and whether there's one to hand out or take apart; a
// lock on what's made at a workshop or a smithy not built yet (27.10, 20)
let shown = '';
export function updateCraftLists(force = false) {
  const built = Object.fromEntries(PLACES.map(place => [place, !!findWorkplace(place)]));
  const key = JSON.stringify(game.armory) + '|' + JSON.stringify(stock) + '|' + JSON.stringify(built) + '|' + JSON.stringify(game.unlocked || {}) +
    '|' + game.settlers.map(s => `${s.tool}:${s.weapon}`).join(',');
  if (!force && key === shown) return;
  shown = key;
  // (by hand is at the town hall, always there: only a workshop or a smithy can be not built yet)
  for (const group of placeHeadings) group.classList.toggle('not-built', !!group.dataset.place && group.dataset.place !== 'hand' && !built[group.dataset.place]);
  for (const r of tiles) {
    const noPlace = !built[craftPlace(r.category, r.id)];
    r.button.classList.toggle('no-place', noPlace);
    tileMark(r.button, 'tile-lock', 'lock', noPlace);
    const cost = getCraftOrderCost(r.category, r.id);
    r.button.dataset.craftCost = JSON.stringify(cost);
    // what it's for, and how many hold one now; what it costs, or what opens it
    const def = GAME_CONFIG[r.category][r.id];
    const held = r.recipe ? 0 : countHeld(r.category, r.id);
    const locked = r.button.classList.contains('locked'); // (cards on: opened by one, #255)
    const useText = locked ? `<span class="tile-why">${escapeHtml(t('craft.byCard'))}</span>`
      : [useLine(r.category, def), held > 0 ? escapeHtml(t('craft.held', { n: held })) : ''].filter(Boolean).join(' · ');
    const costText = costLine(def.cost || {}, cost);
    if (useText !== r.useText) { r.useText = useText; r.use.innerHTML = useText; }
    if (costText !== r.costText) { r.costText = costText; r.cost.innerHTML = costText; }
    const stored = r.recipe ? Math.floor(stock[r.recipe] || 0) : game.armory[r.key] || 0; // (a recipe: what it makes, in the stock)
    r.count.textContent = stored > 0 ? `×${stored}` : '';
    if (r.acts) {
      const recipe = r.recipe ? GAME_CONFIG.recipes[r.key.slice('recipes:'.length)] : null;
      const minToApart = recipe && recipe.disassemble ? Object.values(recipe.produces)[0] / (recipe.batches || 1) : 1;
      r.acts.hidden = stored < minToApart;
    }
  }
}
