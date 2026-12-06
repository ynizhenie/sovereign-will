// The travelling merchant's boat, packed goods, and trade mark.

import { drawFigure, simpleUnit, SKIN } from '../settlers/index.js';
import { drawIcon } from '../../../ui/index.js';
import { ctx, t } from '../../../engine/platform/index.js';
import { game } from '../../../engine/world/index.js';
import { isVisible } from '../../world/index.js';

function drawBoat(boat) {
  ctx.save();
  ctx.translate(boat.x, boat.y);
  ctx.rotate(boat.angle || 0);
  ctx.scale(1.35, 1);
  ctx.beginPath();
  ctx.moveTo(-23, -8); ctx.lineTo(-15, -12); ctx.lineTo(15, -12); ctx.lineTo(23, -8);
  ctx.lineTo(19, 7); ctx.lineTo(11, 12); ctx.lineTo(-13, 12); ctx.lineTo(-20, 7); ctx.closePath();
  ctx.fillStyle = '#6e4428'; ctx.fill();
  ctx.strokeStyle = '#2c1b13'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = 'rgba(230, 190, 130, 0.65)'; ctx.lineWidth = 1;
  for (const y of [-6, -1, 4]) { ctx.beginPath(); ctx.moveTo(-15, y); ctx.lineTo(15, y); ctx.stroke(); }
  ctx.restore();
}

function drawPack(trader, x, y, radius, onGround = false) {
  const behindX = onGround ? 0 : -Math.cos(trader.facing || 0) * radius * 0.55;
  const behindY = onGround ? 0 : -Math.sin(trader.facing || 0) * radius * 0.55 - 1;
  const icons = trader.offers.map(offer => offer.itemId === 'katana' ? 'katana' : offer.itemId);
  ctx.save();
  ctx.translate(x + behindX, y + behindY);
  ctx.fillStyle = '#50351f';
  ctx.strokeStyle = '#24180f';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(-radius * 0.7, -radius * 0.55, radius * 1.4, radius * 1.3, radius * 0.25); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#8b5a2b';
  ctx.beginPath(); ctx.roundRect(-radius * 0.7, -radius * 0.55, radius * 1.4, radius * 0.34, radius * 0.18); ctx.fill();
  for (let i = 0; i < icons.length; i++) {
    const col = i % 3, row = Math.floor(i / 3);
    drawIcon(ctx, icons[i], -radius * 0.42 + col * radius * 0.42, -radius * 0.25 + row * radius * 0.48, radius * 0.38);
  }
  ctx.restore();
}

function drawSpeech(trader) {
  const message = t(`trader.phrase.${trader.phraseIndex || 0}`);
  ctx.save();
  ctx.font = '12px sans-serif';
  const lines = [];
  let line = '';
  for (const word of message.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > 190) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  const width = Math.min(210, Math.max(...lines.map(text => ctx.measureText(text).width)) + 18);
  const height = lines.length * 15 + 12;
  const x = trader.x - width / 2, y = trader.y - 48 - height;
  ctx.fillStyle = 'rgba(255, 248, 226, 0.96)';
  ctx.strokeStyle = '#7b5522';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x, y, width, height, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(trader.x - 5, y + height); ctx.lineTo(trader.x + 2, y + height); ctx.lineTo(trader.x, y + height + 6); ctx.fill();
  ctx.fillStyle = '#3a2a19';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((text, index) => ctx.fillText(text, trader.x, y + 8 + index * 15, width - 12));
  ctx.restore();
}

export function drawTrader(trader = game.trader) {
  if (game.gameMode !== 'endless' || !game.gameStarted || game.plagueMode || !trader || !isVisible(trader.x, trader.y)) return;
  if (trader.boat) drawBoat(trader.boat);

  const onBoat = trader.status === 'arriving' || trader.status === 'departing';
  const unit = { ...trader, onRaft: onBoat };
  const radius = 14;
  if (trader.status === 'waiting' && trader.packSpot) drawPack(trader, trader.packSpot.x, trader.packSpot.y, radius, true);
  else drawPack(trader, trader.x, trader.y, radius);
  drawFigure(unit, {
    x: trader.x, y: trader.y, r: radius, body: trader.color, camoColor: trader.color,
    skin: SKIN[trader.faction] || SKIN.humans, horns: trader.faction === 'demons',
    hand: false, simple: simpleUnit(), shadow: false
  });
  if (trader.status === 'waiting') {
    drawSpeech(trader);
    ctx.beginPath(); ctx.arc(trader.x, trader.y - 31, 12, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.fill();
    ctx.strokeStyle = '#7b5522'; ctx.lineWidth = 1.5; ctx.stroke();
    drawIcon(ctx, 'trade', trader.x, trader.y - 31, 17);
  }
}
