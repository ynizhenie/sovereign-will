// The Building tab: its buildings in sections (defence, homes and workshops, economy), and the Farming tab's crops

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
  for (const group of ['defense', 'homes', 'economy']) sectionFor(group);
  // (#279) crops aren't placed one by one any more: a farmer with a hoe plants them in the farm's zones
  const crops = Object.values(GAME_CONFIG.farming.crops);
  Object.values(GAME_CONFIG.buildings).filter(isForPlayerFaction).filter(item => !crops.includes(item.id)).forEach(item => {
    const actions = item.tab ? document.getElementById(`${item.tab}-actions`) : sectionFor(item.group || 'economy');
    if (actions) actions.appendChild(createConfigButton(item, setMode, 'buildings'));
  });
  for (const section of Object.values(buildSections)) {
    section.parentNode.hidden = section.children.length === 0;
    section.parentNode.style.setProperty('--n', String(section.children.length)); // (how wide it asks to be)
  }
}
