// (#314) How pets look: side on, facing the way they go, in their coat (GAME_CONFIG.pets.coats), a female a
// little smaller. A dog: its body, legs stepping, head with a snout and floppy ears, a wagging tail. A
// hellhound: darker, small horns, glowing eyes, a ridge of spikes and an ember at its tail's tip. Asleep:
// lying low, eyes shut, with its Zs; hungry: a bone over it. A ghost: a pale sheet with a wavy hem, floating
// and bobbing, see-through, its eyes dark hollows; gone, nothing.

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { game } from '../../../engine/world/index.js';
import { animationTick, ctx, getAnimationFps } from '../../../engine/platform/index.js';
import { castShadow } from '../../world/index.js';
import { petKindOf } from '../settlers/index.js';
import { drawBodyBlood } from '../../conflict/combat/index.js';
import { isPetHungry } from './pets.behaviours.js';
import { drawHorn } from '../../factions/demons/index.js';
import { getEnemyColor, getHealthBarColor, getSettlerColor, shadeColor } from '../../factions/index.js';

const coatOf = (s, kind) => {
  const coats = GAME_CONFIG.pets.coats[kind];
  return coats[((s.look && s.look.coat) || 0) % coats.length];
};
const walkSamples = new WeakMap();

function animationWalk(unit, tick) {
  const rate = getAnimationFps();
  let sample = walkSamples.get(unit);
  if (!sample || sample.rate !== rate || sample.tick !== tick) {
    sample = { rate, tick, walk: unit.walk || 0 };
    walkSamples.set(unit, sample);
  }
  return sample.walk;
}

// kind: which pet (a settler's by its type; an enemy's given); enemy: the red side, its health bar red
export function drawPet(s, kind = petKindOf(s), enemy = false) {
  if (kind === 'ghost' && s.ghostGone > 0) return;
  const scale = s.look && s.look.female ? GAME_CONFIG.pets.femaleScale : 1;
  const d = Math.cos(s.facing ?? 0) < 0 ? -1 : 1;
  const r = s.visualRadius || s.radius || 11;
  const id = s.id ?? (s.animSeed ??= s.x * 0.013 + s.y * 0.021); // (an enemy has none: one from where it first stands)
  const tick = animationTick(game.pathTick);
  const sideColor = enemy ? getEnemyColor(null) : getSettlerColor(null);
  ctx.save();
  ctx.translate(s.x, s.y);
  if (s.isPossessed) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(0, r * 0.7, r * 1.2, r * 0.45, 0, 0, Math.PI * 2); ctx.stroke(); }
  if (s === game.selectedSettler) { ctx.strokeStyle = '#f1c40f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, r * 0.7, r * 1.3, r * 0.5, 0, 0, Math.PI * 2); ctx.stroke(); }
  ctx.scale(scale, scale);
  if (kind === 'ghost') drawGhost(s, d, id, sideColor, tick);
  else drawHound(s, d, kind, id, sideColor, tick);
  ctx.restore();
  if (kind !== 'ghost') drawBodyBlood(s, r);
  const top = s.y - r * 1.45;
  if (kind !== 'ghost' && isPetHungry(s)) drawBone(s.x + r, top - 10);
  if (s.petSleep > 0) drawZs(s.x + r, s.y - r);
  // a pet's health, always, as a settler's or an enemy's; a ghost can't be hurt
  if (kind !== 'ghost') {
    const w = enemy ? 24 : 30, h = enemy ? 3 : 4, lift = enemy ? 5 : 6;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(s.x - w / 2, top - lift, w, h);
    const classicColor = enemy ? '#e74c3c' : '#2ecc71';
    const factionColor = enemy ? getEnemyColor(null) : getSettlerColor(null);
    ctx.fillStyle = getHealthBarColor(factionColor, classicColor); ctx.fillRect(s.x - w / 2, top - lift, (Math.max(0, s.hp) / s.maxHp) * w, h);
  }
}

// A dog or a hellhound
function drawHound(s, d, kind, id, sideColor, tick) {
  const [coat, dark] = coatOf(s, kind), beast = kind === 'beast';
  const lying = s.petSleep > 0, eating = (s.working || 0) > 0 && s.workKind === 'devour';
  const step = lying ? 0 : Math.sin(animationWalk(s, tick) * 0.45) * 1.8;
  // (#326) a bite: a lunge of the whole body, its jaws open wide and snapping shut (bite: 0..1 through it)
  const since = tick - (s.struckAt ?? -1e9), biting = since >= 0 && since < 16, bite = biting ? since / 16 : 0;
  const lunge = biting ? Math.sin(Math.PI * bite) * 4 : 0, gape = biting ? Math.max(0, Math.sin(Math.PI * Math.min(1, bite * 1.6))) : 0;
  castShadow(ctx, 0, lying ? 4 : 8, 11, 3, lying ? 5 : 10, true);
  ctx.save();
  ctx.scale(d, 1);
  ctx.translate(lunge, lying ? 4 : 0);
  // legs (tucked under it lying)
  ctx.fillStyle = dark;
  if (!lying) for (const [lx, dy] of [[-7, step], [-3.5, -step], [4, step], [7.5, -step]]) ctx.fillRect(lx - 1.2, 2 + dy * 0.4, 2.4, 6.5);
  // the tail: up and wagging (a hellhound's with an ember at its tip)
  const wag = lying ? 0 : Math.sin(tick * 0.35 + id) * 0.5;
  ctx.strokeStyle = coat; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-9, -2); ctx.quadraticCurveTo(-13, -6 + wag * 4, -14 + wag * 3, lying ? -2 : -10); ctx.stroke();
  if (beast) { ctx.fillStyle = '#e8572a'; ctx.beginPath(); ctx.arc(-14 + wag * 3, lying ? -2 : -10, 1.8 + Math.sin(tick * 0.4) * 0.5, 0, Math.PI * 2); ctx.fill(); }
  // the body
  ctx.fillStyle = coat; ctx.strokeStyle = dark; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.ellipse(-1, 0, 10, lying ? 5 : 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (beast) { ctx.fillStyle = dark; for (let k = -7; k <= 3; k += 2.5) { ctx.beginPath(); ctx.moveTo(k - 1, -5); ctx.lineTo(k + 0.5, -8.5); ctx.lineTo(k + 1.6, -5); ctx.closePath(); ctx.fill(); } }
  // the head (down to its food eating, lunging biting)
  ctx.save();
  ctx.translate(0, eating ? 4 : lying ? 1 : 0);
  ctx.fillStyle = coat; ctx.strokeStyle = dark;
  ctx.beginPath(); ctx.ellipse(9, -4, 5, 4.2, 0.15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = sideColor; ctx.strokeStyle = dark; ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(4.2, -6.4);
  ctx.quadraticCurveTo(6.5, -5.4, 7.4, -2.4);
  ctx.quadraticCurveTo(7.9, -0.5, 8.6, 1.2);
  ctx.lineTo(6.7, 2);
  ctx.quadraticCurveTo(6, -0.2, 5.2, -2);
  ctx.quadraticCurveTo(4.3, -4, 3.1, -4.9);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // the jaws: the lower one dropping open as it bites (its mouth dark, teeth white), shut again as it snaps
  if (gape > 0.05) {
    const open = gape * 3.2;
    ctx.fillStyle = '#5a1414'; ctx.beginPath(); ctx.moveTo(11, -1.5); ctx.lineTo(16.5, -1.8); ctx.lineTo(15.5, -1.2 + open); ctx.lineTo(11, 0.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    for (const tx of [12.5, 14.5]) { ctx.beginPath(); ctx.moveTo(tx, -1.7); ctx.lineTo(tx + 0.6, -0.6); ctx.lineTo(tx + 1.2, -1.7); ctx.fill(); }
    ctx.fillStyle = coat; ctx.beginPath(); ctx.ellipse(13.3, -0.8 + open, 2.6, 1.1, 0.25 + gape * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  // the snout and its nose
  ctx.fillStyle = coat;
  ctx.beginPath(); ctx.ellipse(13.5, -2.5 - gape * 0.6, 3, 2, 0.1 - gape * 0.15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#1b1b1f'; ctx.beginPath(); ctx.arc(16, -3 - gape * 0.6, 1, 0, Math.PI * 2); ctx.fill();
  // ears: floppy (a dog's), pointed (a hellhound's), and small horns
  ctx.fillStyle = dark;
  if (beast) {
    ctx.beginPath(); ctx.moveTo(6.5, -7); ctx.lineTo(7.5, -12); ctx.lineTo(9.5, -7.5); ctx.closePath(); ctx.fill();
    drawHorn(10, -7.6, 1, 5.5); // (#326: the demons' own style of horn)
  } else {
    ctx.beginPath(); ctx.ellipse(7, -5, 2, 4, 0.5, 0, Math.PI * 2); ctx.fill();
  }
  // the eye: shut asleep; a hellhound's glowing
  if (lying) { ctx.strokeStyle = '#1b1b1f'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(9.5, -5); ctx.lineTo(11.5, -4.6); ctx.stroke(); }
  else { ctx.fillStyle = beast ? '#ffb347' : '#1b1b1f'; ctx.beginPath(); ctx.arc(10.5, -5, beast ? 1.2 : 0.9, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  ctx.restore();
}

// A ghost: a pale sheet, see-through, floating and bobbing, its hem waving
function drawGhost(s, d, id, color, tick) {
  const bob = Math.sin(tick * 0.08 + id) * 2.5;
  ctx.save();
  ctx.globalAlpha = 0.25; castShadow(ctx, 0, 10, 7, 2, 4, true); ctx.globalAlpha = 1;
  ctx.translate(0, -6 + bob);
  ctx.scale(d, 1);
  ctx.globalAlpha = 0.72;
  ctx.fillStyle = color; ctx.strokeStyle = shadeColor(color, -0.25); ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-7, 2);
  ctx.arc(0, -3, 7, Math.PI, 0);
  ctx.lineTo(7, 7);
  const wave = tick * 0.2 + id;
  for (let k = 0; k <= 4; k++) ctx.lineTo(7 - k * 3.5, 9 + Math.sin(wave + k * 1.7) * 1.8 + (k % 2 ? -2 : 0));
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // a wisp trailing behind it
  ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.ellipse(-9, 5, 4, 2, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = '#2c3e50';
  ctx.beginPath(); ctx.ellipse(1.5, -4, 1.4, 2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(5, -4, 1.2, 1.8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(3.5, 0.5, 1.2, 1.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Hungry: a bone over it
function drawBone(x, y) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.4);
  ctx.fillStyle = '#f5eee0'; ctx.strokeStyle = '#7f6a4b'; ctx.lineWidth = 0.8;
  ctx.fillRect(-4, -1, 8, 2); ctx.strokeRect(-4, -1, 8, 2);
  for (const [bx, by] of [[-4.5, -1.5], [-4.5, 1.5], [4.5, -1.5], [4.5, 1.5]]) { ctx.beginPath(); ctx.arc(bx, by, 1.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  ctx.restore();
}

/** @type {{ z: HTMLCanvasElement, Z: HTMLCanvasElement } | null} */
let petZSprites = null;
function getPetZSprites() {
  if (petZSprites || typeof document === 'undefined') return petZSprites;
  const make = ch => {
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const g = c.getContext('2d');
    if (g) { g.fillStyle = 'rgba(236, 240, 241, 0.85)'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 8, 8); }
    return c;
  };
  petZSprites = { z: make('z'), Z: make('Z') };
  return petZSprites;
}
function drawZs(x, y) {
  const sprites = getPetZSprites();
  if (!sprites) return;
  const was = ctx.globalAlpha;
  const t = (animationTick(game.pathTick) % 90) / 90;
  ctx.globalAlpha = was * (1 - t); ctx.drawImage(sprites.z, x - 4, y - t * 8 - 5, 8, 8);
  ctx.globalAlpha = was * Math.max(0, 1 - ((t + 0.5) % 1)); ctx.drawImage(sprites.Z, x, y - 4 - ((t + 0.5) % 1) * 8 - 5, 8, 8);
  ctx.globalAlpha = was;
}
