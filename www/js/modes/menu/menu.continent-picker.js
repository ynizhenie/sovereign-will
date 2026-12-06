import { onTap } from '../../engine/platform/index.js';

export function syncContinentShapePicker(select) {
  const choices = select.nextElementSibling;
  if (!choices || !choices.classList.contains('continent-shape-options')) return;
  choices.querySelectorAll('[data-shape]').forEach(option => {
    const active = option.dataset.shape === select.value;
    option.classList.toggle('active', active);
    option.setAttribute('aria-pressed', String(active));
  });
}

export function enhanceContinentShapePicker(select) {
  if (select.nextElementSibling?.classList.contains('continent-shape-options')) return;
  const id = select.id || 'generator-continent-shape';
  const labelElement = select.closest('label') || document.querySelector(`label[for="${id}"]`);
  const label = (labelElement?.querySelector('span')?.textContent || labelElement?.textContent || 'Continent shape')
    .trim().replace(/:$/, '');
  const choices = document.createElement('div');
  choices.className = 'wave-options continent-shape-options';
  choices.dataset.continentShapeOptions = id;
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', label);

  for (const source of select.options) {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'map-option continent-shape-option';
    option.dataset.shape = source.value;
    if (source.dataset.i18n) option.dataset.i18n = source.dataset.i18n;
    option.setAttribute('aria-pressed', 'false');
    option.textContent = source.textContent;
    onTap(option, () => {
      select.value = source.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    choices.appendChild(option);
  }
  select.insertAdjacentElement('afterend', choices);
  select.classList.add('continent-shape-native');
  select.setAttribute('aria-hidden', 'true');
  select.tabIndex = -1;
  syncContinentShapePicker(select);
}
