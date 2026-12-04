// Morale over heads (#207): a yellow "!" over a shaken unit, a red "!!" over a panicking one

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { isVisible } from '../../world/index.js';
import { game } from '../../../engine/world/index.js';
import { ctx, setFont } from '../../../engine/platform/index.js';
import { baseMorale } from './morale.rules.js';

export function drawMoraleMarks() {
  const c = GAME_CONFIG.morale;
  let saved = false;
  for (const unit of [...game.settlers, ...game.enemies, ...game.boars]) {
    if (unit.ancientStoneGolem || unit.morale === undefined || unit.isCarcass || !isVisible(unit.x, unit.y)) continue;
    // shaken: well below where it settles, and not steady yet
    const shaken = !unit.panic && unit.morale < c.calmAbove && unit.morale < baseMorale(unit) - 10;
    if (!unit.panic && !shaken) continue;
    // (#322: the font is set only for a mark, there being mostly none: setting it every frame made the browser work out its styles)
    if (!saved) { saved = true; ctx.save(); setFont('bold 13px sans-serif'); ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)'; }
    const mark = unit.panic ? '!!' : '!';
    const y = unit.y - (unit.visualRadius || unit.radius || 11) - 20;
    ctx.fillStyle = unit.panic ? '#ff4d4d' : '#f1c40f';
    ctx.strokeText(mark, unit.x, y); ctx.fillText(mark, unit.x, y);
  }
  if (saved) ctx.restore();
}
