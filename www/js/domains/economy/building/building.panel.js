// The Building tab: its buildings in sections (defence, homes, economy), and the Farming tab's crops

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { t } from '../../../engine/platform/index.js';
import { createConfigButton, escapeHtml, setMode } from '../../../ui/index.js';
import { isForPlayerFaction } from '../../factions/index.js';

export function renderBuildTab() {
  const buildSections = {};
  const sectionFor = group => {
    if (buildSections[group]) return buildSections[group];
    const section = document.createElement('div');
    section.className = 'sheet-group panel-section';
    section.innerHTML = `<div class="panel-heading">${escapeHtml(t(`panel.${group}`))}</div><div class="tile-grid"></div>`;
    document.getElementById('build-actions').appendChild(section);
    return (buildSections[group] = section.lastChild);
  };
  // (the small ones last, so they sit side by side with the Actions: sheets.css)
  for (const group of ['defense', 'economy', 'homes']) sectionFor(group);
  // (#279) crops aren't placed one by one any more: a farmer with a hoe plants them in the farm's zones
  const crops = Object.values(GAME_CONFIG.farming.crops);
  Object.values(GAME_CONFIG.buildings).filter(isForPlayerFaction).filter(item => !crops.includes(item.id)).forEach(item => {
    const actions = item.tab ? document.getElementById(`${item.tab}-actions`) : sectionFor(item.group || 'economy');
    if (actions) actions.appendChild(createConfigButton(item, setMode, 'buildings'));
  });
  for (const section of Object.values(buildSections)) {
    section.parentNode.hidden = section.children.length === 0;
    // (how wide it asks to be: half its tiles across, so the sheet's groups sit in two rows, 2026-11-30)
    const style = section.parentNode.style;
    if (style && typeof style.setProperty === 'function') style.setProperty('--cols', String(Math.ceil(section.children.length / 2)));
  }
}
