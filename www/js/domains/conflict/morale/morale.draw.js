// Morale over heads (#207): a yellow "!" over a shaken unit, a red "!!" over a panicking one

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { isVisible } from '../../world/index.js';
import { game } from '../../../engine/world/index.js';
import { ctx, setFont } from '../../../engine/platform/index.js';
import { baseMorale } from './morale.rules.js';

function drawStunWhirlwind(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(game.pathTick * 0.08);
  ctx.strokeStyle = '#858b90';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-5, 3); ctx.quadraticCurveTo(0, 2, 1, -1); ctx.quadraticCurveTo(3, -4, 0, -4);
  ctx.quadraticCurveTo(-3, -4, -3, -2);
  ctx.moveTo(-2, 4); ctx.quadraticCurveTo(0, 4, 2, 2);
  ctx.moveTo(-1, 5.5); ctx.quadraticCurveTo(0, 5.8, 1, 5.5);
  ctx.stroke();
  ctx.restore();
}

function drawGhostStunMark(x, y) {
  ctx.save();
  ctx.strokeStyle = '#40334f';
  ctx.fillStyle = '#c9b8df';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - 5.5, y + 5.5);
  ctx.lineTo(x - 5.5, y - 1);
  ctx.quadraticCurveTo(x - 5.5, y - 6, x, y - 6);
  ctx.quadraticCurveTo(x + 5.5, y - 6, x + 5.5, y - 1);
  ctx.lineTo(x + 5.5, y + 5.5);
  ctx.lineTo(x + 2.5, y + 3);
  ctx.lineTo(x, y + 5.5);
  ctx.lineTo(x - 2.5, y + 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#40334f';
  ctx.beginPath();
  ctx.arc(x - 2, y - 1, 0.8, 0, Math.PI * 2);
  ctx.arc(x + 2, y - 1, 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawMoraleMarks() {
  const c = GAME_CONFIG.morale;
  let saved = false;
  for (const unit of [...game.settlers, ...game.enemies, ...game.boars]) {
    if (unit.isCarcass || !isVisible(unit.x, unit.y)) continue;
    const golemStunned = unit.stunnedUntil > game.pathTick;
    const ghostStunned = unit.ghostStunnedUntil > game.pathTick;
    const stunned = golemStunned || ghostStunned;
    if (unit.ancientStoneGolem && !stunned) continue;
    // shaken: well below where it settles, and not steady yet
    const shaken = !unit.ancientStoneGolem && unit.morale !== undefined && !unit.panic &&
      unit.morale < c.calmAbove && unit.morale < baseMorale(unit) - 10;
    if (!stunned && !unit.panic && !shaken) continue;
    const y = unit.y - (unit.visualRadius || unit.radius || 11) - 20;
    if (golemStunned) {
      drawStunWhirlwind(unit.x, y);
      continue;
    }
    if (ghostStunned) {
      drawGhostStunMark(unit.x, y);
      continue;
    }
    // (#322: the font is set only for a mark, there being mostly none: setting it every frame made the browser work out its styles)
    if (!saved) { saved = true; ctx.save(); setFont('bold 13px sans-serif'); ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)'; }
    const mark = unit.panic ? '!!' : '!';
    ctx.fillStyle = unit.panic ? '#ff4d4d' : '#f1c40f';
    ctx.strokeText(mark, unit.x, y); ctx.fillText(mark, unit.x, y);
  }
  if (saved) ctx.restore();
}
