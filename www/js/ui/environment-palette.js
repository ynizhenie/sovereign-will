import { onTap } from '../engine/platform/dom.js';
import { t } from '../engine/platform/i18n.js';
import { escapeHtml, iconHtml } from './icons.js';

const SECTIONS = ['ground', 'objects', 'ore'];

/** @param {HTMLElement} container
 * @param {{ id: string, icon: string, section?: string, category?: string }[]} tools
 * @param {string} selectedId
 * @param {'tool' | 'preset'} dataKey
 * @param {(tool: { id: string, icon: string, section?: string, category?: string }) => void} onSelect
 */
export function renderEnvironmentPalette(container, tools, selectedId, dataKey, onSelect) {
  container.innerHTML = '';
  container.classList.add('sheet-groups');
  let chosen = '';

  for (const section of SECTIONS) {
    const sectionTools = tools.filter(tool => tool.section === section);
    if (!sectionTools.length) continue;

    const group = document.createElement('div');
    group.className = 'sheet-group panel-section';
    group.style.setProperty('--n', String(sectionTools.length));

    const heading = document.createElement('div');
    heading.className = 'panel-heading';
    heading.textContent = t(`editor.section.${section}`);

    const grid = document.createElement('div');
    grid.className = 'tile-grid';
    for (const tool of sectionTools) {
      const button = document.createElement('button');
      button.className = 'btn tile' + (selectedId === tool.id ? ' active' : '');
      button.dataset[dataKey] = tool.id;
      button.innerHTML = `<span class="tile-name">${iconHtml(tool.icon)} <b>${escapeHtml(t(`editor.tool.${tool.id}`))}</b></span>`;
      onTap(button, () => onSelect(tool));
      grid.appendChild(button);
      if (selectedId === tool.id) chosen = /** @type {HTMLElement} */ (button.querySelector('.tile-name')).innerHTML;
    }

    group.append(heading, grid);
    container.appendChild(group);
  }

  return chosen;
}
