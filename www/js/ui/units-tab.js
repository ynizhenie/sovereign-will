// The Units tab is a roster: a tap on a tile has the camera follow that one (again: lets go); under it, Give
// (what the armory has for it) and Remove (what it is wearing).

import { GAME_CONFIG } from '../content/configs/index.js';
import { camera, clampCamera, onTap, t } from '../engine/platform/index.js';
import { game } from '../engine/world/index.js';
import { ensureUnitName, followWithCamera, getCameraFollowed, roleTitle, stopCameraFollow } from '../domains/colony/settlers/index.js';
import { givableTo } from '../domains/colony/equipment/index.js';
import { getPlayerFaction } from '../domains/factions/index.js';
import { getResourceIconName, setRichText } from './icons.js';
import { fillGearChips, fillGiveList, heldGear, updateUI } from './hud.js';
import { setSheetCloseHandler } from './sheets.js';

const ORDER = { soldier: 0, archer: 1, worker: 2, pet: 3 };

function groupTitle(s) {
  return s.role === 'pet' ? t('role.pet') : roleTitle(s);
}

function canGive(s) {
  return game.gameMode === 'endless' && s.role !== 'pet' && !s.temporary;
}

// The activity and exceptional states only; hunger is intentionally omitted from the roster.
function stateOf(s) {
  const key = `activity.${s.activity || 'patrol'}`;
  const parts = [t(key) === key ? t('activity.patrol') : t(key)];
  const items = s.carrying ? (s.carrying.items || [s.carrying]) : [];
  const carried = items.filter(item => item.amount > 0)
    .map(item => `${Math.round(item.amount)}[[${getResourceIconName(item.type)}]]`).join(' ');
  if (carried) parts[0] += `: ${carried}`;
  if (s.temporary !== undefined) parts.push(t('info.crumbles', { seconds: Math.ceil(s.temporary) }));
  if (s.panic) parts.push(t('info.panic'));
  return parts.join(' · ');
}

function focusUnit(s) {
  if (getCameraFollowed() === s) stopCameraFollow();
  else {
    camera.x = s.x; camera.y = s.y; clampCamera();
    followWithCamera(s);
  }
  updateUnitsTab(true);
}

function toggleGive(s) {
  openGiveId = openGiveId === s.id ? null : s.id;
  openGearOffId = null;
  shown = '';
  updateUnitsTab(true);
}

function toggleGearOff(s) {
  openGearOffId = openGearOffId === s.id ? null : s.id;
  openGiveId = null;
  shown = '';
  updateUnitsTab(true);
}

export function closeUnitGiveMenu() {
  if (openGiveId === null && openGearOffId === null) return;
  openGiveId = null;
  openGearOffId = null;
  shown = '';
  updateUnitsTab(true);
}

// Each frame while the tab is open (updateUI): the tiles, made again only when something on them changed
let shown = '', openGiveId = null, openGearOffId = null;
export function updateUnitsTab(force = false) {
  const pane = document.getElementById('tab-units');
  if (!pane || (!force && !pane.classList.contains('active'))) return;
  const followed = getCameraFollowed();
  const units = [...game.settlers].sort((a, b) => (ORDER[a.role] ?? 2) - (ORDER[b.role] ?? 2) || a.id - b.id);
  if (openGiveId !== null && !units.some(s => s.id === openGiveId && canGive(s))) openGiveId = null;
  if (openGearOffId !== null && !units.some(s => s.id === openGearOffId && !s.targetEquipment)) openGearOffId = null;
  const key = units.map(s => {
    const giveItems = openGiveId === s.id ? givableTo(s).map(i => i.join(':')).join(',') : '';
    const wornItems = heldGear(s);
    const wornKey = wornItems.map(i => i.join(':')).join(',');
    const gearOffItems = openGearOffId === s.id ? wornKey : '';
    return `${s.id}:${s.name}:${s.type}:${s.role}:${s.tool}:${s.weapon}:${s.whistle ? 1 : 0}:${s.banner ? 1 : 0}:${s.petHunger || 0}:${Math.ceil(s.hp / 5)}:${stateOf(s)}:${s.targetEquipment ? 1 : 0}:${wornKey}:${giveItems}:${gearOffItems}`;
  }).join('|') + `#${openGiveId || ''}#${openGearOffId || ''}#${followed ? followed.id : ''}`;
  if (!force && key === shown) return;
  shown = key;
  pane.innerHTML = '';
  const heading = document.createElement('div');
  heading.className = 'panel-heading';
  heading.textContent = t('units.count', { n: units.length });
  pane.appendChild(heading);
  if (!units.length) return;
  const groups = new Map();
  for (const s of units) {
    const title = groupTitle(s);
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(s);
  }
  for (const [title, members] of groups) {
    const groupHeading = document.createElement('div');
    groupHeading.className = 'craft-kind units-kind';
    groupHeading.textContent = title;
    pane.appendChild(groupHeading);
    const list = document.createElement('div');
    list.className = 'tile-grid units-list';
    for (const s of members) {
      const kind = GAME_CONFIG.settlerTypes[s.type] || GAME_CONFIG.settlerTypes.normal;
      const wrap = document.createElement('div');
      wrap.className = 'tile-wrap unit-tile';
      wrap.dataset.unit = String(s.id);
      const head = document.createElement('button');
      head.className = `btn tile unit-main${followed === s ? ' active' : ''}`;
      head.type = 'button';
      const name = document.createElement('span');
      name.className = 'tile-name';
      setRichText(name, `[[${kind.icon}]]`);
      const label = document.createElement('b');
      label.textContent = ensureUnitName(s, getPlayerFaction().id, game.settlers);
      name.appendChild(label);
      head.appendChild(name);
      const role = document.createElement('span');
      role.className = 'tile-cost';
      role.textContent = roleTitle(s);
      head.appendChild(role);
      const hp = document.createElement('span');
      hp.className = 'unit-hp';
      const bar = document.createElement('span');
      bar.style.width = `${Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100))}%`;
      hp.appendChild(bar);
      const state = document.createElement('span');
      state.className = 'unit-state';
      setRichText(state, stateOf(s));
      head.append(hp, state);
      head.setAttribute('aria-label', `${t('units.focus')}: ${ensureUnitName(s, getPlayerFaction().id, game.settlers)}`);
      onTap(head, () => focusUnit(s));
      wrap.appendChild(head);

      const actions = document.createElement('div');
      actions.className = 'tile-acts';
      if (canGive(s)) {
        const giveButton = document.createElement('button');
        giveButton.className = `btn tile-act unit-give-btn${openGiveId === s.id ? ' on' : ''}`;
        giveButton.type = 'button';
        giveButton.title = t('units.give');
        giveButton.textContent = t('units.giveButton');
        onTap(giveButton, () => toggleGive(s));
        actions.appendChild(giveButton);
      }
      const gearOffItems = heldGear(s);
      const removeButton = document.createElement('button');
      removeButton.className = `btn tile-act unit-remove-btn${openGearOffId === s.id ? ' on' : ''}`;
      removeButton.type = 'button';
      removeButton.title = t('units.removeEquipment');
      removeButton.textContent = t('units.removeButton');
      removeButton.disabled = !!s.targetEquipment;
      onTap(removeButton, () => toggleGearOff(s));
      actions.appendChild(removeButton);
      wrap.appendChild(actions);

      if (openGiveId === s.id && canGive(s)) {
        const giveList = document.createElement('div');
        giveList.className = 'give-list unit-give';
        fillGiveList(giveList, s, givableTo(s), () => { openGiveId = null; shown = ''; updateUnitsTab(true); });
        wrap.appendChild(giveList);
      }
      if (openGearOffId === s.id && !s.targetEquipment) {
        const gearOffList = document.createElement('div');
        gearOffList.className = 'give-list unit-gear-off';
        if (gearOffItems.length) {
          fillGearChips(gearOffList, s, gearOffItems, () => { openGearOffId = null; shown = ''; updateUnitsTab(true); }, { singleTap: true });
        } else {
          const none = document.createElement('div');
          none.className = 'give-empty';
          none.textContent = t('units.noGear');
          gearOffList.appendChild(none);
        }
        wrap.appendChild(gearOffList);
      }
      list.appendChild(wrap);
    }
    pane.appendChild(list);
  }
}

setSheetCloseHandler(closeUnitGiveMenu);
