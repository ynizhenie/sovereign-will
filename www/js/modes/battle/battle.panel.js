// The battle's panel: units and buildings by faction, nature tools, what to place, and the settings

import { GAME_CONFIG, getDefinition } from '../../content/configs/index.js';
import { closeSheet, escapeHtml, hidePlacing, iconHtml, openSheet, richText, setRichText, showPlacing, toggleSheet } from '../../ui/index.js';
import { isRangedWeapon } from '../../domains/colony/equipment/index.js';
import { camera, drawingOn, getBaseScale, onTap, t } from '../../engine/platform/index.js';
import { game } from '../../engine/world/index.js';
import { setBattleColor, sides } from '../../domains/factions/index.js';
import { showMenuScreen } from '../menu/index.js';
import { battlePresetLabel, bigPresetOf, getBattleBuildings, getBattlePresets } from './battle.roster.js';
import { activateBattleBackrooms, battle, battleArmor, clearBattleSide, makeBattleUnit, restoreBattleChoices, saveBattleChoices, setBattleDifficulty, setBattleField, setBattleFieldHighlight, setBattleFieldSize, setBattleLayout, setBattleLevel, setBattleLook, startBattleMode } from './battle.setup.js';
import { cancelBattleFight, startBattleFight } from './battle.rules.js';
import { drawSettlers, forgetUnitPictures, getUnitHealthBonus, getUnitProgressionTrack, unitPictures } from '../../domains/colony/settlers/index.js';
import { BATTLE_NATURE_TOOLS } from './battle.nature.js';
import { renderEnvironmentPalette } from '../../ui/environment-palette.js';

let secretFieldClicks = 0;
let lastSecretFieldClick = 0;
const SECRET_RIFLE_HOLD_MS = 5000;
/** @type {{ button: HTMLElement, pointerId: number, unlockTimer: ReturnType<typeof setTimeout> } | null} */
let secretRifleHold = null;
let suppressNextUnitsTap = false;
/** @type {Set<string>} */
const collapsedUnitFactions = new Set();

export function resetBattleSecretTapCount() {
  secretFieldClicks = 0;
  lastSecretFieldClick = 0;
  suppressNextUnitsTap = false;
  cancelSecretRifleHold();
}

function cancelSecretRifleHold() {
  if (!secretRifleHold) return;
  clearTimeout(secretRifleHold.unlockTimer);
  secretRifleHold = null;
}

/** @param {HTMLElement} button @param {PointerEvent} event */
function startSecretRifleHold(button, event) {
  if (battle.phase !== 'setup' || battle.rifleUnlocked || !event.isPrimary ||
      (event.pointerType === 'mouse' && event.button !== 0)) return;
  suppressNextUnitsTap = false;
  cancelSecretRifleHold();
  const unlockTimer = setTimeout(() => {
    if (!secretRifleHold || secretRifleHold.button !== button) return;
    if (battle.phase === 'setup') {
      battle.rifleUnlocked = true;
      battle.preset = 'humans:rifle';
      setBattleCategory('units');
      openSheet('battle', 'units');
      suppressNextUnitsTap = true;
    }
    cancelSecretRifleHold();
  }, SECRET_RIFLE_HOLD_MS);
  secretRifleHold = { button, pointerId: event.pointerId, unlockTimer };
}

/** @param {PointerEvent} event */
function endSecretRifleHold(event) {
  if (secretRifleHold && event.pointerId === secretRifleHold.pointerId) cancelSecretRifleHold();
}

export function renderBattlePanel() {
  const panel = document.getElementById('battle-panel');
  renderBattleFieldSizes();
  const levelPicker = document.getElementById('battle-unit-level');
  if (levelPicker) {
    const selectedPreset = getBattlePresets().find(preset => preset.id === battle.preset);
    levelPicker.hidden = battle.category !== 'units' || !getUnitProgressionTrack(selectedPreset);
    levelPicker.querySelectorAll('[data-battle-level]').forEach(button => {
      button.classList.toggle('on', Number(button.dataset.battleLevel) === battle.level);
      /** @type {HTMLButtonElement} */ (button).disabled = battle.phase !== 'off' && battle.phase !== 'setup';
    });
  }
  // armour and helmet: a choice of one each, on a track; the add-ons: a switch each, on or off
  document.querySelectorAll('[data-battle-armor]').forEach(b => b.classList.toggle('on', b.dataset.battleArmor === (battle.armor || 'none')));
  const helmet = battle.helmet === true ? 'helmet' : battle.helmet || 'none';
  document.querySelectorAll('[data-battle-helmet]').forEach(b => b.classList.toggle('on', b.dataset.battleHelmet === helmet));
  document.querySelectorAll('.battle-toggle[data-battle-gear]').forEach(b => {
    const on = !!battle[/** @type {'shield' | 'banner' | 'torch' | 'big'} */ (b.dataset.battleGear)];
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  });
  // (#326) the time of day and weather
  document.querySelectorAll('[data-battle-look]').forEach(b => {
    b.classList.toggle('on', String(battle[/** @type {'time' | 'weather'} */ (b.dataset.battleLook)]) === b.dataset.value);
    /** @type {HTMLButtonElement} */ (b).disabled = battle.phase !== 'setup';
  });
  document.querySelectorAll('[data-battle-field]').forEach(b => {
    const selected = b.dataset.battleField === battle.field;
    const inSettings = !!b.closest('[data-sheet="battle-settings"]');
    b.classList.toggle('active', !inSettings && selected);
    b.classList.toggle('on', inSettings && selected);
    if (inSettings) /** @type {HTMLButtonElement} */ (b).disabled = battle.phase !== 'setup';
  });
  document.querySelectorAll('[data-battle-layout]').forEach(b => {
    const selected = b.dataset.battleLayout === battle.layout;
    const inSettings = !!b.closest('[data-sheet="battle-settings"]');
    b.classList.toggle('active', !inSettings && selected);
    b.classList.toggle('on', inSettings && selected);
    if (inSettings) /** @type {HTMLButtonElement} */ (b).disabled = battle.phase !== 'setup';
  });
  document.querySelectorAll('[data-battle-highlight]').forEach(b => b.classList.toggle('on', b.dataset.battleHighlight === battle.fieldHighlight));
  document.querySelectorAll('[data-battle-difficulty]').forEach(b => {
    const selected = b.dataset.battleDifficulty === battle.difficulty;
    const inSettings = !!b.closest('[data-sheet="battle-settings"]');
    b.classList.toggle('active', !inSettings && selected);
    b.classList.toggle('on', inSettings && selected);
  });
  // what the chosen difficulty does to the red side (#255)
  const hint = document.getElementById('battle-difficulty-hint');
  if (hint) {
    hint.dataset.i18n = battle.difficulty === 'hard' ? 'battle.hardHint' : 'battle.normalHint';
    setRichText(hint, t(hint.dataset.i18n));
  }
  renderBattleColors();
  panel.dataset.category = battle.category;
  const presets = document.getElementById('battle-presets');
  presets.innerHTML = '';
  const groupedTiles = battle.category === 'buildings' || battle.category === 'nature';
  presets.classList.toggle('sheet-groups', groupedTiles);
  // picked: the sheet steps aside for the field, the chip says what a tap places
  let chosen = '';
  // (#326) in sections under headings, as Endless's Build and Craft: no sub-tabs. Units: a faction each;
  // buildings: the same purpose groups as Endless's Build tab
  let grid = presets;
  /** @param {string} title @param {number} count @param {string|null} [factionId] */
  const section = (title, count, factionId = null) => {
    const heading = factionId
      ? document.createElement('button')
      : document.createElement('div');
    heading.className = factionId ? 'panel-heading battle-unit-heading' : 'panel-heading';
    heading.textContent = title;
    const nextGrid = document.createElement('div');
    nextGrid.className = 'tile-grid';
    if (groupedTiles || factionId) {
      const group = document.createElement('div');
      group.className = 'sheet-group panel-section';
      group.style.setProperty('--n', String(count));
      if (factionId) {
        group.dataset.battleFaction = factionId;
        const collapsed = collapsedUnitFactions.has(factionId);
        heading.setAttribute('type', 'button');
        heading.dataset.battleFactionToggle = factionId;
        heading.setAttribute('aria-expanded', String(!collapsed));
        nextGrid.hidden = collapsed;
        onTap(heading, () => {
          const shouldCollapse = !collapsedUnitFactions.has(factionId);
          if (shouldCollapse) collapsedUnitFactions.add(factionId);
          else collapsedUnitFactions.delete(factionId);
          nextGrid.hidden = shouldCollapse;
          heading.setAttribute('aria-expanded', String(!shouldCollapse));
        });
      }
      group.append(heading, nextGrid);
      presets.appendChild(group);
    } else {
      presets.append(heading, nextGrid);
    }
    grid = nextGrid;
  };
  // a tile (as Endless's, #255): its icons and name, and under them what it is in a fight
  const add = (id, active, icons, name, stats, pick) => {
    const button = document.createElement('button');
    button.className = 'btn tile' + (active ? ' active' : '');
    button.dataset.preset = id;
    button.innerHTML = `<span class="tile-name">${icons.map(i => iconHtml(i)).join('')} <b>${escapeHtml(name)}</b></span>${stats ? ` <span class="tile-cost">${richText(stats)}</span>` : ''}`;
    onTap(button, () => { pick(); saveBattleChoices(); renderBattlePanel(); });
    grid.appendChild(button);
    if (active) chosen = /** @type {HTMLElement} */ (button.querySelector('.tile-name')).innerHTML;
  };
  const factions = Object.values(GAME_CONFIG.factions).filter(f => f.ready);
  if (battle.category === 'buildings') {
    const available = new Set([
      ...getBattleBuildings(),
      ...factions.flatMap(faction => getBattleBuildings(faction.id))
    ]);
    for (const group of ['defense', 'homes', 'economy']) {
      const ids = Object.values(GAME_CONFIG.buildings)
        .filter(def => available.has(def.id) && (def.group || 'economy') === group)
        .map(def => def.id);
      if (!ids.length) continue;
      section(t(`panel.${group}`), ids.length);
      for (const id of ids) {
        const def = getDefinition('buildings', id);
        add(id, battle.building === id, [def.icon], def.label, `[[heart]]${(def.build && def.build.hp) || ''}`, () => { battle.building = id; });
      }
    }
  } else if (battle.category === 'nature') {
    chosen = renderEnvironmentPalette(presets, BATTLE_NATURE_TOOLS, battle.natureTool, 'preset', tool => {
      battle.natureTool = tool.id;
      saveBattleChoices();
      renderBattlePanel();
    });
  } else {
    for (const faction of [...factions, { id: 'neutral', label: t('battle.neutralUnits') }]) {
      const factionPresets = getBattlePresets().filter(p => p.faction === faction.id && (p.size !== 'big' || p.ancientStoneGolem));
      if (!factionPresets.length) continue;
      section(faction.label, factionPresets.length, faction.id);
      for (const preset of factionPresets) {
        const shown = (battle.big && bigPresetOf(preset)) || preset; // (#326: as a big one, when the switch is on)
        const { icons, hp, damage } = presetStats(shown);
        add(preset.id, battle.preset === preset.id, icons, battlePresetLabel(shown), `[[heart]]${hp} [[swords]]${damage}`, () => {
          battle.preset = preset.id;
        });
      }
    }
  }
  panel.dataset.phase = battle.phase;
  document.body.dataset.battlePhase = battle.phase;
  if (battle.phase === 'setup') showPlacing(chosen);
  else { hidePlacing(); closeSheet(); }
  updateBattleTop();
  drawBattlePreview();
  placeSheetTracks();
}

// A track's chosen option under a green plank that slides along it (as the main menu's settings, style.css .sheet-track):
// placed again whenever the choice or the track's size changes (a sheet shown, say)
/** @type {WeakSet<HTMLElement>} */
const trackSet = new WeakSet();
function placeTrack(/** @type {HTMLElement} */ track) {
  let thumb = /** @type {HTMLElement | null} */ (track.querySelector(':scope > .segment-thumb'));
  if (!thumb) { thumb = document.createElement('div'); thumb.className = 'segment-thumb jump'; track.prepend(thumb); }
  const chosen = /** @type {HTMLElement | null} */ (track.querySelector(':scope > .on'));
  thumb.hidden = !chosen || !track.offsetWidth;
  if (thumb.hidden || !chosen) { thumb.classList.add('jump'); return; }
  thumb.style.width = `${chosen.offsetWidth}px`;
  thumb.style.height = `${chosen.offsetHeight}px`;
  thumb.style.transform = `translate(${chosen.offsetLeft}px, ${chosen.offsetTop - 3}px)`;
  if (thumb.classList.contains('jump')) { void thumb.offsetWidth; thumb.classList.remove('jump'); }
}
function placeSheetTracks() {
  for (const track of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.sheet-track'))) {
    if (!trackSet.has(track)) {
      trackSet.add(track);
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => placeTrack(track)).observe(track);
    }
    placeTrack(track);
  }
}

// What the next unit placed looks like: the very unit a tap would make on your side (its level, armour, helmet, shield,
// banner; big), drawn into the sheet's picture. A look kept for each kind, so it doesn't change face at every tap
/** @type {Map<string, any>} */
const previewLooks = new Map();
function drawBattlePreview() {
  const picture = /** @type {HTMLCanvasElement | null} */ (document.getElementById('battle-preview'));
  if (!picture || battle.category !== 'units' || battle.phase !== 'setup') return;
  const preset = getBattlePresets().find(p => p.id === battle.preset);
  if (!preset) return;
  const shown = (battle.big && bigPresetOf(preset)) || preset;
  const track = getUnitProgressionTrack(shown);
  const entry = { preview: true, presetId: shown.id, x: TILE_PREVIEW, y: TILE_PREVIEW, id: -1, look: previewLooks.get(shown.id), level: track ? battle.level : 1,
    armor: battle.armor, shield: battle.shield, helmet: battle.helmet, banner: battle.banner, torch: battle.torch };
  const count = game.settlers.length;
  makeBattleUnit(entry);
  if (game.settlers.length === count) return;
  const unit = game.settlers.pop();
  if (!unit) return;
  previewLooks.set(shown.id, entry.look);
  Object.assign(unit, { facing: 0.35, isIdle: false });
  const ratio = Math.min(2, window.devicePixelRatio || 1), size = 112;
  if (picture.width !== size * ratio) { picture.width = size * ratio; picture.height = size * ratio; }
  const g = /** @type {CanvasRenderingContext2D} */ (picture.getContext('2d'));
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, picture.width, picture.height);
  // (drawn as the field draws it, at a big zoom: the camera on it for the moment, the unit drawn straight, not its picture)
  const r = unit.visualRadius || unit.radius || 11, scale = (size * 0.22 / r) * ratio;
  const was = { x: camera.x, y: camera.y, zoom: camera.zoom, pictures: unitPictures.on };
  camera.x = unit.x; camera.y = unit.y; camera.zoom = scale / getBaseScale(); unitPictures.on = false;
  g.setTransform(scale, 0, 0, scale, picture.width / 2 - unit.x * scale, picture.height * 0.62 - unit.y * scale);
  const before = drawingOn(g);
  try { drawSettlers(unit, true); } finally {
    drawingOn(before);
    camera.x = was.x; camera.y = was.y; camera.zoom = was.zoom; unitPictures.on = was.pictures;
  }
}
const TILE_PREVIEW = 45; // (a spot on the green side: a unit made there is yours)

function renderBattleFieldSizes() {
  document.querySelectorAll('[data-battle-size]').forEach(button => {
    const active = button.dataset.battleSize === battle.fieldSize;
    const inSettings = !!button.closest('[data-sheet="battle-settings"]');
    button.classList.toggle('active', !inSettings && active);
    button.classList.toggle('on', inSettings && active);
    if (inSettings) {
      /** @type {HTMLButtonElement} */ (button).disabled = battle.phase !== 'setup';
    }
  });
  document.querySelectorAll('.battle-size-custom').forEach(container => {
    container.hidden = battle.fieldSize !== 'custom';
    const width = container.querySelector('input[id$="-cols"]');
    const height = container.querySelector('input[id$="-rows"]');
    if (width) {
      /** @type {HTMLInputElement} */ (width).value = String(battle.fieldCols);
      /** @type {HTMLInputElement} */ (width).disabled = container.classList.contains('battle-size-ingame') && battle.phase !== 'setup';
    }
    if (height) {
      /** @type {HTMLInputElement} */ (height).value = String(battle.fieldRows);
      /** @type {HTMLInputElement} */ (height).disabled = container.classList.contains('battle-size-ingame') && battle.phase !== 'setup';
    }
  });
}

// What a unit is: its icons (kind and weapon or tool), hp, and damage (a hit's, an arrow's), with the
// armour picked (as one of yours: on the red half the difficulty may take some hp off)
function presetStats(preset) {
  const kind = GAME_CONFIG.settlerTypes[preset.type], weapon = getDefinition('weapons', preset.weapon);
  const tool = preset.tool && getDefinition('tools', preset.tool);
  const hit = preset.ancientStoneGolem ? GAME_CONFIG.ruins.golem.strikeDamage
    : kind.bite ? kind.bite.damage : kind.pet ? 0 : preset.weapon === 'fist' && tool && tool.combatDamage ? tool.combatDamage : weapon.combat.damage;
  const armour = kind.pet || preset.ancientStoneGolem ? null : battleArmor(battle.armor);
  const track = getUnitProgressionTrack(preset), level = track ? battle.level : 1;
  const baseHp = preset.ancientStoneGolem ? GAME_CONFIG.enemies.ancient_stone_golem.hp : kind.hp;
  const hp = baseHp + (armour && !isRangedWeapon(preset.weapon) ? armour.hpBonus : 0) + getUnitHealthBonus(track === 'melee' ? level : 1);
  const damage = preset.ancientStoneGolem ? hit : Math.round(hit * kind.damageMultiplier);
  const icons = preset.ancientStoneGolem ? ['ancient_stone_golem']
    : kind.pet ? [kind.icon]
      : [kind.icon, tool ? tool.icon : weapon.icon];
  return { icons, hp: Math.round(hp), damage };
}

// The top bar's middle: placing, fighting or who won, and how many stand on each side
export function updateBattleTop() {
  // (#326: who won is said in the middle of the field, not up here)
  const label = battle.phase === 'fight' ? t('battle.phase.fight') : t('battle.phase.setup');
  document.getElementById('battle-phase-label').textContent = label;
  // (#326) each side's broom on its colour
  for (const side of /** @type {('green' | 'red')[]} */ (['green', 'red'])) {
    document.getElementById(`battle-clear-${side}`).style.background = sides.battle[side];
    document.getElementById(`battle-count-${side}`).style.color = sides.battle[side];
  }
  document.getElementById('battle-count-green').textContent = String(game.settlers.length);
  document.getElementById('battle-count-red').textContent = String(game.enemies.length);
}

// The dock's category: its sheet's units or buildings (what was picked in each is kept)
export function setBattleCategory(category) {
  battle.category = category;
  saveBattleChoices();
  renderBattlePanel();
}

// (#306) the sides' colours: a swatch each, the other side's taken
function renderBattleColors() {
  for (const side of /** @type {('green' | 'red')[]} */ (['green', 'red'])) {
    const row = document.getElementById(`battle-colors-${side}`);
    if (!row) continue;
    const other = side === 'green' ? sides.battle.red : sides.battle.green;
    row.innerHTML = '';
    for (const color of GAME_CONFIG.factionColors) {
      const swatch = document.createElement('button');
      swatch.className = 'color-swatch' + (sides.battle[side] === color ? ' active' : '');
      swatch.style.background = color;
      swatch.dataset.color = color;
      swatch.disabled = color === other;
      swatch.setAttribute('aria-label', color);
      // (the units and buildings placed in the new colour at once, not each at its next pose)
      onTap(swatch, () => { setBattleColor(side, color); forgetUnitPictures(); renderBattlePanel(); });
      row.appendChild(swatch);
    }
  }
}

// What this file sets up as the game starts (called by app/boot.js)
export function initBattlePanel() {
  restoreBattleChoices();
  renderBattleFieldSizes();
  document.getElementById('mode-battles').disabled = false;
  onTap(document.getElementById('mode-battles'), () => { renderBattlePanel(); showMenuScreen('battle'); });
  onTap(document.getElementById('battle-play'), startBattleMode);
  onTap(document.getElementById('battle-fight'), startBattleFight);
  onTap(document.getElementById('battle-cancel'), cancelBattleFight);
  onTap(document.getElementById('battle-clear-green'), () => clearBattleSide('green'));
  onTap(document.getElementById('battle-clear-red'), () => clearBattleSide('red'));
  // the dock: a category's sheet opens (again: closes)
  /** @type {NodeListOf<HTMLElement>} */
  const battleCategories = document.querySelectorAll('[data-battle-category]');
  battleCategories.forEach(b => {
    if (b.dataset.battleCategory === 'units') {
      b.addEventListener('pointerdown', event => startSecretRifleHold(b, event));
      b.addEventListener('pointerleave', endSecretRifleHold);
      b.addEventListener('lostpointercapture', endSecretRifleHold);
      b.addEventListener('contextmenu', event => { if (secretRifleHold) event.preventDefault(); });
    }
    onTap(b, () => {
      if (b.dataset.battleCategory === 'units' && suppressNextUnitsTap) {
        suppressNextUnitsTap = false;
        return;
      }
      setBattleCategory(b.dataset.battleCategory);
      toggleSheet('battle', b.dataset.battleCategory);
    });
  });
  window.addEventListener('pointerup', endSecretRifleHold, true);
  window.addEventListener('pointercancel', endSecretRifleHold, true);
  window.addEventListener('blur', cancelSecretRifleHold);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelSecretRifleHold(); });
  // armour and helmet: none or one of their kinds (#298, #326); the shield, big, banner and torch switched on and off (#279)
  document.querySelectorAll('[data-battle-armor]').forEach(b => onTap(b, () => {
    battle.armor = b.dataset.battleArmor === 'none' ? false : b.dataset.battleArmor || false;
    saveBattleChoices();
    renderBattlePanel();
  }));
  document.querySelectorAll('[data-battle-helmet]').forEach(b => onTap(b, () => {
    battle.helmet = b.dataset.battleHelmet === 'none' ? false : b.dataset.battleHelmet || false;
    saveBattleChoices();
    renderBattlePanel();
  }));
  document.querySelectorAll('.battle-toggle[data-battle-gear]').forEach(b => onTap(b, () => {
    const gear = /** @type {'shield' | 'banner' | 'torch' | 'big'} */ (b.dataset.battleGear);
    battle[gear] = !battle[gear];
    saveBattleChoices();
    renderBattlePanel();
  }));
  document.querySelectorAll('[data-battle-level]').forEach(button => onTap(button, () => {
    setBattleLevel(Number(button.dataset.battleLevel));
    renderBattlePanel();
  }));
  document.querySelectorAll('[data-battle-look]').forEach(b => onTap(b, () => {
    const key = /** @type {'time' | 'weather'} */ (b.dataset.battleLook);
    setBattleLook(key, b.dataset.value);
    renderBattlePanel();
  }));
  // the battle's settings (#255): the field and difficulty
  document.querySelectorAll('[data-battle-size]').forEach(button => onTap(button, () => {
    setBattleFieldSize(button.dataset.battleSize);
    renderBattlePanel();
  }));
  document.querySelectorAll('.battle-size-custom input').forEach(input => input.addEventListener('change', () => {
    const container = input.closest('.battle-size-custom');
    const width = container?.querySelector('input[id$="-cols"]');
    const height = container?.querySelector('input[id$="-rows"]');
    if (width && height) setBattleFieldSize('custom', Number(/** @type {HTMLInputElement} */ (width).value), Number(/** @type {HTMLInputElement} */ (height).value));
    renderBattlePanel();
  }));
  document.querySelectorAll('[data-battle-field]').forEach(b => onTap(b, () => { setBattleField(b.dataset.battleField); renderBattlePanel(); }));
  document.querySelectorAll('[data-battle-layout]').forEach(b => onTap(b, () => { setBattleLayout(b.dataset.battleLayout); renderBattlePanel(); }));
  const secretTrigger = /** @type {HTMLButtonElement | null} */ (document.querySelector('[data-battle-secret-trigger]'));
  if (secretTrigger) {
    onTap(secretTrigger, () => {
      const now = performance.now();
      secretFieldClicks = now - lastSecretFieldClick > 2000 ? 1 : secretFieldClicks + 1;
      lastSecretFieldClick = now;
      if (secretFieldClicks >= 10) {
        secretFieldClicks = 0;
        activateBattleBackrooms();
        renderBattlePanel();
      }
    });
    secretTrigger.addEventListener('keydown', /** @param {KeyboardEvent} event */ event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        secretTrigger.click();
      }
    });
  }
  document.querySelectorAll('[data-battle-highlight]').forEach(b => onTap(b, () => {
    setBattleFieldHighlight(b.dataset.battleHighlight);
    renderBattlePanel();
  }));
  document.querySelectorAll('[data-battle-difficulty]').forEach(b => onTap(b, () => { setBattleDifficulty(b.dataset.battleDifficulty); renderBattlePanel(); }));
}
