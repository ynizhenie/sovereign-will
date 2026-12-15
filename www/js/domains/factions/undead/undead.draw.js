// The necromancer's staff

import { isTabShown } from '../../../ui/index.js';
import { GAME_CONFIG } from '../../../content/configs/index.js';
import { TILE_SIZE, game } from '../../../engine/world/index.js';
import { animationDuration, animationTick, ctx, getViewRect } from '../../../engine/platform/index.js';
import { updateBlightCache } from './undead.rules.js';

// A necromancer's staff, a pale purple orb at its top
// (#326) in the other items' style: a gnarled shaft, bound in two places, a bone claw at its top holding a stone in
// its side's colour; in the dark the stone glows that colour (`color`; dark: how dark it is, 0..1)
export function drawStaff(color = '#bb8fce', dark = 0) {
  // held a third of the way up (#279: from the hand, not floating past it)
  ctx.fillStyle = '#5d3a1d'; ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)'; ctx.lineWidth = 0.7;
  ctx.beginPath(); ctx.moveTo(-7, -1); ctx.lineTo(6, -1.3); ctx.lineTo(9, -0.8); ctx.lineTo(17, -1.2); ctx.lineTo(17, 1.2); ctx.lineTo(9, 1); ctx.lineTo(6, 1.3); ctx.lineTo(-7, 1); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#c8b28a'; ctx.fillRect(2, -1.6, 1.4, 3.2); ctx.fillRect(14, -1.6, 1.4, 3.2); // (its bindings)
  // the claw: three bone prongs round the stone
  ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
  for (const side of [-1, 0, 1]) { ctx.beginPath(); ctx.moveTo(17, side * 0.8); ctx.quadraticCurveTo(19, side * 4.2, 22.5, side * 3.4); ctx.stroke(); }
  ctx.lineCap = 'butt';
  if (dark > 0) {
    const glow = ctx.createRadialGradient(21, 0, 1, 21, 0, 14);
    glow.addColorStop(0, color); glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save(); ctx.globalAlpha = Math.min(1, dark * 1.2) * (0.55 + 0.15 * Math.sin(animationTick(game.pathTick) * 0.08)); ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(21, 0, 14, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(21, 0, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)'; ctx.lineWidth = 0.7; ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'; ctx.beginPath(); ctx.arc(20, -1, 1.1, 0, Math.PI * 2); ctx.fill();
}

// A necromancer raising a corpse from afar: a wavering dark purple thread from it to the corpse (#203)
export function drawRaising() {
  const tick = animationTick(game.pathTick);
  for (const unit of [...game.settlers, ...game.enemies]) {
    const r = unit.raising;
    if (!r || r.until < game.pathTick) continue;
    const wave = Math.sin(tick * 0.3) * 4;
    ctx.save();
    ctx.strokeStyle = 'rgba(142, 68, 173, 0.7)'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    ctx.lineDashOffset = -tick;
    ctx.beginPath(); ctx.moveTo(unit.x, unit.y);
    ctx.quadraticCurveTo((unit.x + r.x) / 2 + wave, (unit.y + r.y) / 2 - wave, r.x, r.y); ctx.stroke();
    ctx.restore();
  }
}

// (#326) Souls in flight: a pale glowing dot with a short tail, from a raised corpse into the lantern at its necromancer's
// side, or from the lantern into a grave or the hall (only drawn; the count is kept at once, see tickLanterns)
export function drawSouls() {
  for (const fx of game.soulFx) {
    const k = Math.min(1, animationDuration(fx.t) / fx.dur), e = k * k * (3 - 2 * k);
    const to = fx.kind === 'in' ? { x: fx.who.x, y: fx.who.y - 2 } : fx.to;
    const back = Math.max(0, e - 0.12);
    const x = fx.x + (to.x - fx.x) * e, y = fx.y + (to.y - fx.y) * e - Math.sin(e * Math.PI) * 14;
    const px = fx.x + (to.x - fx.x) * back, py = fx.y + (to.y - fx.y) * back - Math.sin(back * Math.PI) * 14;
    ctx.save();
    ctx.globalAlpha = 0.85 * (1 - Math.max(0, k - 0.8) * 5);
    ctx.strokeStyle = 'rgba(170, 220, 255, 0.6)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 7);
    glow.addColorStop(0, 'rgba(235, 248, 255, 0.95)'); glow.addColorStop(1, 'rgba(120, 190, 255, 0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

export function drawPlagueReviveEffects() {
  if (!game.plagueMode || !game.plague?.reviveFx?.length) return;
  for (const fx of game.plague.reviveFx) {
    const progress = Math.min(1, animationDuration(fx.t) / fx.dur), alpha = 1 - progress;
    const radius = 7 + progress * 18;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#d4a0e8'; ctx.lineWidth = 2 * alpha;
    ctx.beginPath(); ctx.arc(fx.x, fx.y, radius, 0, Math.PI * 2); ctx.stroke();
    const glow = ctx.createRadialGradient(fx.x, fx.y, 1, fx.x, fx.y, radius);
    glow.addColorStop(0, 'rgba(190, 120, 220, 0.6)');
    glow.addColorStop(1, 'rgba(100, 45, 130, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(fx.x, fx.y, radius, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 6; i++) {
      const angle = i * Math.PI / 3 + progress * 1.5;
      const distance = 5 + progress * 16;
      ctx.fillStyle = '#e6c6f2';
      ctx.beginPath();
      ctx.arc(fx.x + Math.cos(angle) * distance, fx.y + Math.sin(angle) * distance - progress * 12,
        1.5 * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// Cached blight tile layout and 8 px edge-fade strips so drawBlight doesn't split strings or createLinearGradient per edge every frame
const BLIGHT_BLEND = 8;
/** @type {{ keys: Set<string>, tiles: { key: string, bx: number, by: number, mask: number }[] } | null} */
let blightLayout = null;
/** @type {{ left: HTMLCanvasElement, right: HTMLCanvasElement, top: HTMLCanvasElement, bottom: HTMLCanvasElement } | null} */
let blightEdges = null;
function getBlightEdges() {
  if (blightEdges || typeof document === 'undefined') return blightEdges;
  const make = (w, h, x0, y0, x1, y1) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (!g) return null;
    const grad = g.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, 'rgba(74, 35, 90, 0.28)');
    grad.addColorStop(1, 'rgba(74, 35, 90, 0)');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    return c;
  };
  const left = make(BLIGHT_BLEND, 1, BLIGHT_BLEND, 0, 0, 0);
  const right = make(BLIGHT_BLEND, 1, 0, 0, BLIGHT_BLEND, 0);
  const top = make(1, BLIGHT_BLEND, 0, BLIGHT_BLEND, 0, 0);
  const bottom = make(1, BLIGHT_BLEND, 0, 0, 0, BLIGHT_BLEND);
  if (!left || !right || !top || !bottom) return null;
  blightEdges = { left, right, top, bottom };
  return blightEdges;
}

// The undead's blighted ground, and ground marked for it (while the Blight tab is open)
export function drawBlight() {
  const blight = updateBlightCache();
  if (blight.keys.size) {
    if (!blightLayout || blightLayout.keys !== blight.keys) {
      const tiles = [];
      for (const key of blight.keys) {
        const comma = key.indexOf(','), bx = Number(key.slice(0, comma)), by = Number(key.slice(comma + 1));
        const mask =
          (blight.keys.has(`${bx - TILE_SIZE},${by}`) ? 0 : 1) |
          (blight.keys.has(`${bx + TILE_SIZE},${by}`) ? 0 : 2) |
          (blight.keys.has(`${bx},${by - TILE_SIZE}`) ? 0 : 4) |
          (blight.keys.has(`${bx},${by + TILE_SIZE}`) ? 0 : 8);
        tiles.push({ key, bx, by, mask });
      }
      blightLayout = { keys: blight.keys, tiles };
    }
    /** @type {Map<string, number> | null} */
    let fading = null;
    for (const z of game.blightZones) {
      if (z.clearing !== undefined) {
        if (!fading) fading = new Map();
        fading.set(`${z.x},${z.y}`, z.clearing / GAME_CONFIG.blight.clearSeconds);
      }
    }
    const v = getViewRect(TILE_SIZE + BLIGHT_BLEND), half = TILE_SIZE / 2, edges = getBlightEdges();
    ctx.fillStyle = 'rgba(74, 35, 90, 0.28)';
    for (const { key, bx, by, mask } of blightLayout.tiles) {
      if (bx < v.x0 || bx > v.x1 || by < v.y0 || by > v.y1) continue;
      const share = !fading || blight.base.has(key) ? 1 : (fading.get(key) ?? 1);
      if (share <= 0) continue;
      const x0 = bx - half, y0 = by - half;
      if (share === 1) {
        ctx.fillRect(x0, y0, TILE_SIZE, TILE_SIZE);
        if (edges && mask) {
          if (mask & 1) ctx.drawImage(edges.left, x0 - BLIGHT_BLEND, y0, BLIGHT_BLEND, TILE_SIZE);
          if (mask & 2) ctx.drawImage(edges.right, x0 + TILE_SIZE, y0, BLIGHT_BLEND, TILE_SIZE);
          if (mask & 4) ctx.drawImage(edges.top, x0, y0 - BLIGHT_BLEND, TILE_SIZE, BLIGHT_BLEND);
          if (mask & 8) ctx.drawImage(edges.bottom, x0, y0 + TILE_SIZE, TILE_SIZE, BLIGHT_BLEND);
        }
      } else {
        const was = ctx.globalAlpha;
        ctx.globalAlpha = was * share;
        ctx.fillRect(x0, y0, TILE_SIZE, TILE_SIZE);
        if (edges && mask) {
          if (mask & 1) ctx.drawImage(edges.left, x0 - BLIGHT_BLEND, y0, BLIGHT_BLEND, TILE_SIZE);
          if (mask & 2) ctx.drawImage(edges.right, x0 + TILE_SIZE, y0, BLIGHT_BLEND, TILE_SIZE);
          if (mask & 4) ctx.drawImage(edges.top, x0, y0 - BLIGHT_BLEND, TILE_SIZE, BLIGHT_BLEND);
          if (mask & 8) ctx.drawImage(edges.bottom, x0, y0 + TILE_SIZE, TILE_SIZE, BLIGHT_BLEND);
        }
        ctx.globalAlpha = was;
      }
    }
  }
  if (isTabShown('tab-farming')) game.blightZones.forEach(z => {
    if (z.done) return;
    ctx.strokeStyle = 'rgba(187, 143, 206, 0.8)'; ctx.lineWidth = 1;
    ctx.strokeRect(z.x - 13.5, z.y - 13.5, TILE_SIZE - 3, TILE_SIZE - 3);
  });
}
