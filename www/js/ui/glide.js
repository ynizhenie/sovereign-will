// In a row of options (Off / On, 30 / 60 / Screen, a language...) a soft light slides under the mouse from option to
// option, instead of each one only changing its colour as the pointer comes onto it. Only a mouse: a finger taps, it
// doesn't hover. The light is a thin layer over the row (pointer-events: none), so it lights the plank it's on.

const OPTION = '.wave-option, .fps-option, .difficulty-option, .cards-option, .map-option, .battle-size-option, ' +
  '.map-source-option, .editor-size-option, .faction-option';

/** @type {HTMLElement | null} */
let lit = null; // the row the light is in now

/** @param {HTMLElement} row */
function glideOf(row) {
  let glide = /** @type {HTMLElement | null} */ (row.querySelector(':scope > .glide'));
  if (!glide) {
    if (getComputedStyle(row).position === 'static') row.style.position = 'relative';
    glide = document.createElement('div');
    glide.className = 'glide';
    row.appendChild(glide);
    // (the row grown or shrunk under a still pointer, as when the map's gear comes or goes: the light put out, back at the
    // pointer's next move, not left the old size)
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (lit === row) dimGlide(); }).observe(row);
  }
  return glide;
}

/** @param {HTMLElement} row */
function dim(row) {
  const glide = row.querySelector(':scope > .glide');
  if (glide) glide.classList.remove('on');
}

/** @type {HTMLElement | null} */
let under = null; // the option the light is under

// The light put out (the rows moved under a still pointer, as when the menu's zoom changes): it comes back where the
// pointer is at its next move
export function dimGlide() { if (lit) dim(lit); lit = null; under = null; }

/** @param {HTMLElement} glide @param {HTMLElement} option */
function fit(glide, option) {
  // (as shares of its row, from where they're drawn: in pixels from offsetLeft it came out a menu's zoom too far and too
  // wide in some browsers, a frame hanging past the option)
  const row = /** @type {HTMLElement} */ (glide.parentElement);
  const box = row.getBoundingClientRect(), at = option.getBoundingClientRect();
  if (!box.width || !box.height) return;
  glide.style.left = `${((at.left - box.left) / box.width) * 100}%`;
  glide.style.top = `${((at.top - box.top) / box.height) * 100}%`;
  glide.style.width = `${(at.width / box.width) * 100}%`;
  glide.style.height = `${(at.height / box.height) * 100}%`;
}

export function initGlide() {
  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const option = /** @type {HTMLElement | null} */ (/** @type {Element} */ (e.target).closest?.(OPTION) || null);
    const row = option && !option.matches(':disabled') && !option.parentElement?.classList.contains('switch') ? option.parentElement : null;
    if (option === under && row === lit) return; // (the same option: nothing to move)
    if (row !== lit && lit) dim(lit);
    under = row ? option : null;
    if (!row || !option) { lit = null; return; }
    const glide = glideOf(row);
    // (coming into the row: put where the pointer is at once, then slide from there)
    if (row !== lit || !glide.classList.contains('on')) {
      glide.classList.add('jump');
      fit(glide, option);
      void glide.offsetWidth; // (the jump laid out before the slide is turned back on)
      glide.classList.remove('jump');
      glide.classList.add('on');
    } else fit(glide, option);
    lit = row;
  }, { passive: true });
  document.addEventListener('pointerleave', () => { if (lit) dim(lit); lit = null; under = null; });
}
