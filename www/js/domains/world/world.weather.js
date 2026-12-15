// Weather (#308), Endless only: clear, rain, fog or a storm, one after another (GAME_CONFIG.weather), each
// coming on and going off gradually (`level`). The wind can be calm or gust, and its direction turns slowly;
// rain and storms strengthen it while fog stills it. Grass, crops, trees, bushes and flames sway with it.
// Rain falls slanting with the wind, rings on the water; it waters the crops and makes the fires burn their fuel faster. Fog drifts and
// reshapes over everything. A storm is rain with a strong wind, lightning flashing now and then and thunder
// after. By day the air shimmers over the desert, and the water's surface moves (zoomed in).

import { GAME_CONFIG } from '../../content/configs/index.js';
import { forEachInRect, game, rand, TILE_SIZE, worldEpoch } from '../../engine/world/index.js';
import { animationTime, camera, canvas, ctx, getViewScale, glReady, glWaveDropAll, glWaveGroup, glWaves } from '../../engine/platform/index.js';
import { playSound } from '../../app/index.js';
import { getSun } from './world.daytime.js';

const config = () => GAME_CONFIG.weather;
/** @type {{ kind: string, level: number, left: number, streak: number, wind: number, windTo: number, windAngle: number, windAngleTo: number, windTurnIn: number, windSpeedIn: number, flash: number, thunderIn: number, nextBolt: number, bolt: { x: number, seed: number } | null, menuWind?: boolean }} */
const CLEAR = { kind: 'clear', level: 0, left: 0, streak: 1, wind: 0, windTo: 0, windAngle: 0, windAngleTo: 0, windTurnIn: 0, windSpeedIn: 0, flash: 0, thunderIn: -1, nextBolt: 0, bolt: null };
const MAX_CLEAR_STREAK = 5, MAX_OTHER_STREAK = 2;

/** @returns {typeof CLEAR} */
export function getWeather() {
  if (game.gameMode === 'menu') return game.weather?.menuWind ? game.weather : CLEAR;
  if (game.gameMode === 'editor') return game.editorHideTimeAndWeather ? CLEAR : game.weather || CLEAR;
  if (game.gameMode === 'endless' && !game.weatherEnabled) return CLEAR;
  return (game.gameMode === 'endless' || game.gameMode === 'battle') && game.weather ? game.weather : CLEAR;
}

function startingWind(lo, hi) {
  return lo + (hi - lo) * rand() ** 2.5;
}

// (#326) A battle's weather, picked in its settings: that kind all through the fight (null: clear)
export function setStandingWeather(kind) {
  if (kind === 'clear' || !config().wind[kind]) { game.weather = null; return; }
  const [lo, hi] = config().wind[kind];
  const angle = rand() * Math.PI * 2, wind = startingWind(lo, hi);
  game.weather = { ...CLEAR, kind, level: 1, left: Infinity, wind, windTo: wind, windAngle: angle, windAngleTo: angle, windTurnIn: 30 + rand() * 40, windSpeedIn: 12 + rand() * 18 };
}

export function setStartingWeather(kind) {
  const c = config();
  const startingKind = c.wind[kind] ? kind : 'clear';
  const [lo, hi] = c.wind[startingKind];
  const left = duration(startingKind, c);
  const wind = startingWind(lo, hi);
  const angle = rand() * Math.PI * 2;
  game.weather = { ...CLEAR, kind: startingKind, level: startingKind === 'clear' ? 0 : 1, left, streak: 1, wind, windTo: wind, windAngle: angle, windAngleTo: angle, windTurnIn: 30 + rand() * 40, windSpeedIn: 12 + rand() * 18 };
}

export function setMenuWind() {
  const [lo, hi] = config().wind.clear;
  const wind = startingWind(lo, hi), angle = rand() * Math.PI * 2;
  game.weather = { ...CLEAR, left: Infinity, wind, windTo: wind, windAngle: angle, windAngleTo: angle, windTurnIn: 30 + rand() * 40, windSpeedIn: 12 + rand() * 18, menuWind: true };
}
// rain falling now, 0..1 (a storm is rain too)
export const rainLevel = () => { const w = getWeather(); return w.kind === 'rain' || w.kind === 'storm' ? w.level : 0; };

function duration(kind, c = config()) {
  const [min, max] = kind === 'clear' ? c.clearSeconds : c.seconds;
  return min + rand() * (max - min);
}

function pickKind(after, streak, c) {
  const weights = { ...c.weights };
  if (after !== 'clear') weights.clear *= 2; // (a spell of weather, then most often clear again)
  if (streak >= (after === 'clear' ? MAX_CLEAR_STREAK : MAX_OTHER_STREAK)) weights[after] = 0;
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  if (total <= 0) throw new Error('Weather weights must include an available next kind');
  let n = rand() * total;
  let last = 'clear';
  for (const [kind, w] of Object.entries(weights)) {
    if (w <= 0) continue;
    last = kind;
    n -= w;
    if (n < 0) return kind;
  }
  return last;
}

export function tickWeather(dt) {
  if (game.gameMode === 'menu') {
    if (!game.weather?.menuWind) setMenuWind();
    tickWind(game.weather, dt, 'clear');
    return;
  }
  if (game.plagueMode) { game.weather = null; return; } // (#404: always clear)
  if (game.gameMode === 'endless' && !game.weatherEnabled) { game.weather = null; return; }
  if (game.gameMode === 'battle' && game.weather) game.weather.left = Infinity; // (a battle's stands: its wind and lightning go on)
  else if (game.gameMode !== 'endless' || !game.gameStarted) return;
  const c = config();
  if (!game.weather) game.weather = { ...CLEAR, left: duration('clear', c) };
  const w = game.weather;
  const kindBefore = w.kind;
  w.left -= dt;
  if (w.left <= 0) {
    const previousKind = w.kind, previousStreak = Math.max(1, w.streak || 1);
    w.kind = pickKind(previousKind, previousStreak, c);
    w.streak = w.kind === previousKind ? previousStreak + 1 : 1;
    w.left = duration(w.kind, c);
    w.level = 0;
  }
  // coming on at the start, going off at the end
  const goal = w.kind === 'clear' ? 0 : w.left > c.fade ? 1 : 0;
  w.level += Math.sign(goal - w.level) * Math.min(Math.abs(goal - w.level), dt / c.fade);
  tickWind(w, dt, w.kind, kindBefore);
  // a storm's lightning, and its thunder a moment after
  w.flash = Math.max(0, (w.flash || 0) - dt * 2.5);
  if (w.kind === 'storm' && w.level > 0.6) {
    w.nextBolt = (w.nextBolt || 0) - dt;
    if (w.nextBolt <= 0) {
      w.nextBolt = c.boltSeconds[0] + rand() * (c.boltSeconds[1] - c.boltSeconds[0]);
      w.flash = 1;
      w.bolt = { x: rand(), seed: Math.floor(rand() * 1e6) };
      w.thunderIn = 0.3 + rand() * 1.2;
    }
  }
  if (w.thunderIn > 0) { w.thunderIn -= dt; if (w.thunderIn <= 0) playSound('thunder'); }
}

function tickWind(w, dt, kind, kindBefore = kind) {
  const c = config(), [lo, hi] = c.wind[kind] || c.wind.clear;
  if (kind !== kindBefore) w.windSpeedIn = 0;
  w.windSpeedIn = Math.max(0, (Number.isFinite(w.windSpeedIn) ? w.windSpeedIn : 0) - dt);
  if (w.windSpeedIn <= 0) {
    w.windTo = rand() < 0.16 ? 0 : lo + rand() * (hi - lo);
    w.windSpeedIn = 16 + rand() * 24;
  }
  const speed = Number.isFinite(w.wind) ? w.wind : 0;
  w.wind = speed + ((Number.isFinite(w.windTo) ? w.windTo : 0) - speed) * Math.min(1, dt * 0.08);
  w.windTurnIn = Math.max(0, (Number.isFinite(w.windTurnIn) ? w.windTurnIn : 0) - dt);
  if (!Number.isFinite(w.windAngle)) w.windAngle = 0;
  if (!Number.isFinite(w.windAngleTo)) w.windAngleTo = w.windAngle;
  if (w.windTurnIn <= 0) {
    w.windAngleTo = rand() * Math.PI * 2;
    w.windTurnIn = 35 + rand() * 55;
  }
  const angleDelta = Math.atan2(Math.sin(w.windAngleTo - w.windAngle), Math.cos(w.windAngleTo - w.windAngle));
  w.windAngle = Math.atan2(Math.sin(w.windAngle + angleDelta * Math.min(1, dt * 0.08)), Math.cos(w.windAngle + angleDelta * Math.min(1, dt * 0.08)));
}

// A point's wind displacement, in px. Its animation clock honors the user's animation-FPS setting.
export function windVector(x, y, h, time = animationTime()) {
  const w = getWeather(), t = time;
  const gust = 0.6 + 0.4 * Math.sin(t * 0.7 + x * 0.004);
  const speed = Number.isFinite(w.wind) ? w.wind : 0;
  const s = speed * gust * (Math.sin(t * 2.4 + x * 0.05 + y * 0.03) * 0.5 + 0.7);
  const angle = Number.isFinite(w.windAngle) ? w.windAngle : 0, distance = s * h * 0.35;
  return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance * 0.22 };
}

// Horizontal displacement retained for callers that only draw sideways sway.
export const windSway = (x, y, h, time = animationTime()) => windVector(x, y, h, time).x;

// The wind's speed and direction, shared by nature, weather, and the graphics card.
export function windNow() {
  const w = getWeather(), angle = Number.isFinite(w.windAngle) ? w.windAngle : 0;
  return { wind: Number.isFinite(w.wind) ? w.wind : 0, x: Math.cos(angle), y: Math.sin(angle) };
}

// A flame trails slightly in the wind; the shared animation clock keeps carried and fixed torches in step.
export function drawWindFlame(x, y, scale = 1, phase = 0) {
  const { wind, x: windX, y: windY } = windNow(), time = animationTime();
  const flicker = Math.sin(time * 10 + phase) * 0.5 + Math.sin(time * 6.7 + phase * 1.7) * 0.25;
  const lean = windX * wind * 0.22 + windY * wind * 0.05 + flicker * 0.035;
  const centerX = x + windX * wind * (2 + flicker * 0.4) * scale;
  const centerY = y + windY * wind * 0.8 * scale;
  const k = 1 + flicker * 0.08 + wind * 0.025;
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(lean);
  ctx.fillStyle = '#e67e22'; ctx.beginPath(); ctx.ellipse(0, 0, 4 * k * scale, 6 * k * scale, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f9e79f'; ctx.beginPath(); ctx.ellipse(0, 1 * scale, 2 * k * scale, 3 * k * scale, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// The water's wavelets on the graphics card's canvas (the trial): the water round the screen in groups of GROUP x GROUP tiles,
// each made when it first comes near the screen and kept (the least recently seen dropped past MAX_GROUPS); made again when
// the water changes. A wavelet is where and when the game's canvas would draw it: the same sums of its tile
const GROUP = 16, MAX_GROUPS = 240;
/** @type {{ world: number, list: any[] | null, length: number, first: any, last: any, seen: Map<string, number>, frame: number }} */
const waveState = { world: -1, list: null, length: -1, first: undefined, last: undefined, seen: new Map(), frame: 0 };
function keepWavesOnCard(x0, y0, x1, y1, time, half, wind, windX, windY) {
  const water = game.waterTiles, w = waveState;
  if (w.world !== worldEpoch() || w.list !== water || w.length !== water.length || w.first !== water[0] || w.last !== water[water.length - 1]) {
    glWaveDropAll();
    Object.assign(w, { world: worldEpoch(), list: water, length: water.length, first: water[0], last: water[water.length - 1], seen: new Map() });
  }
  w.frame++;
  const size = GROUP * TILE_SIZE;
  for (let cy = Math.floor(y0 / size); cy <= Math.floor(y1 / size); cy++) {
    for (let cx = Math.floor(x0 / size); cx <= Math.floor(x1 / size); cx++) {
      const key = `${cx},${cy}`;
      if (!w.seen.has(key)) {
        /** @type {number[]} */
        const waves = [];
        forEachInRect(water, cx * size, cy * size, (cx + 1) * size - 0.01, (cy + 1) * size - 0.01, tile => {
          const h = (tile.x * 73856093) ^ (tile.y * 19349663);
          waves.push(tile.x - 12, tile.y - 6 + ((h >>> 8) % 12), (h & 255) / 255, h & 1);
        });
        glWaveGroup(key, waves);
      }
      w.seen.set(key, w.frame);
    }
  }
  if (w.seen.size > MAX_GROUPS) {
    for (const [key, frame] of [...w.seen].sort((a, b) => a[1] - b[1]).slice(0, w.seen.size - MAX_GROUPS)) { glWaveGroup(key, []); w.seen.delete(key); }
  }
  glWaves(true, time, half, wind, windX, windY);
}

// ---- On screen

// In the world (before the night's darkness): the water's surface moving and rain's rings on it (zoomed in),
// the desert's shimmer by day, the fog
export function drawWeatherWorld() {
  const scale = getViewScale(), halfW = canvas.width / 2 / scale + TILE_SIZE, halfH = canvas.height / 2 / scale + TILE_SIZE;
  // (#299) the tiles of a list on the screen, found by their tiles, not by going through all of a big map's
  const seen = list => { const found = []; forEachInRect(list, camera.x - halfW, camera.y - halfH, camera.x + halfW, camera.y + halfH, o => { found.push(o); }); return found; };
  const t = animationTime(), rain = rainLevel();
  const lowDetail = canvas.width * canvas.height > 1_000_000;
  if (scale >= 0.75) {
    // (#322) the wavelets of a lake: each was its own path, its own stroke and its own colour string (a thousand a frame on a big lake).
    // Now their strokes are grouped by how bright they are now (six steps, the way they fade in and out), a path and a stroke for each step;
    // and half of them (the other half's alike) when the view's not close
    const WAVES = 6;
    const sparse = scale < 1.2;
    const RAIN_STEPS = 8;
    const rainPaths = rain > 0.05 ? Array.from({ length: RAIN_STEPS }, () => new Path2D()) : null;
    const rainCounts = rainPaths ? new Uint32Array(RAIN_STEPS) : null;
    const rainEvery = Math.max(lowDetail ? 2 : 1, scale >= 1.2 ? 1 : scale >= 0.9 ? 2 : 4);
    // (with the trial on the wavelets are kept on the graphics card's canvas and move there: only the rain's rings are drawn here)
    const onCard = glReady(), weather = getWeather(), wind = Number.isFinite(weather.wind) ? weather.wind : 0;
    const waves = onCard ? null : Array.from({ length: WAVES }, () => new Path2D());
    const windX = Math.cos(weather.windAngle || 0), windY = Math.sin(weather.windAngle || 0);
    if (onCard) keepWavesOnCard(camera.x - halfW, camera.y - halfH, camera.x + halfW, camera.y + halfH, t, lowDetail || sparse, wind, windX, windY);
    if (!onCard || rain > 0.05) for (const tile of seen(game.waterTiles)) {
      const h = (tile.x * 73856093) ^ (tile.y * 19349663);
      if (rainPaths && rainCounts && !(h & (rainEvery - 1))) {
        for (let k = 0; k < (lowDetail ? 1 : 2); k++) {
          const q = (t * 1.3 + ((h >>> (k * 5)) & 63) / 63) % 1;
          const step = Math.min(RAIN_STEPS - 1, Math.floor((1 - q) * RAIN_STEPS));
          const x = tile.x - 8 + ((h >>> (k * 7)) % 16), y = tile.y - 8 + ((h >>> (k * 9 + 3)) % 16);
          const radiusX = 1 + q * 5, radiusY = 0.6 + q * 2.5;
          rainPaths[step].moveTo(x + radiusX, y);
          rainPaths[step].ellipse(x, y, radiusX, radiusY, 0, 0, Math.PI * 2);
          rainCounts[step]++;
        }
      }
      if ((lowDetail || sparse) && (h & 1)) continue;
      // a light wavelet drifting across it
      const p = ((t * 0.25 + (h & 255) / 255) % 1);
      const wx = tile.x - 12 + p * (14 + windX * wind * 10), wy = tile.y - 6 + ((h >>> 8) % 12) + p * windY * wind * 10;
      if (waves) {
        const path = waves[Math.min(WAVES - 1, Math.floor(Math.sin(p * Math.PI) * WAVES))];
        path.moveTo(wx - 5, wy); path.quadraticCurveTo(wx, wy - 2, wx + 5, wy);
      }
    }
    if (rainPaths && rainCounts) {
      ctx.lineWidth = 0.8;
      for (let i = 0; i < RAIN_STEPS; i++) if (rainCounts[i]) {
        ctx.strokeStyle = `rgba(220, 240, 255, ${0.45 * rain * (i + 0.5) / RAIN_STEPS})`;
        ctx.stroke(rainPaths[i]);
      }
    }
    ctx.lineWidth = 1.2;
    if (waves) waves.forEach((path, i) => { ctx.strokeStyle = `rgba(255, 255, 255, ${0.16 * (i + 0.5) / WAVES})`; ctx.stroke(path); });
    // the desert's air shimmering in the day's heat (not in rain)
    const heat = Math.max(0, getSun().alpha - 0.16) / 0.08 * (1 - rain);
    if (heat > 0.05) {
      ctx.lineWidth = 1;
      const SHIMMER = 4, shimmer = Array.from({ length: SHIMMER }, () => new Path2D());
      for (const tile of seen(game.desertTiles)) {
        const h = (tile.x * 2654435761) ^ tile.y;
        if (h & (lowDetail ? 3 : 1)) continue;
        const p = (t * 0.35 + ((h >>> 3) & 255) / 255) % 1, y = tile.y + 12 - p * 26;
        const path = shimmer[Math.min(SHIMMER - 1, Math.floor(Math.sin(p * Math.PI) * SHIMMER))];
        for (let k = 0; k <= 6; k++) { const x = tile.x - 12 + k * 4, yy = y + Math.sin(t * 6 + k + tile.x) * 1.5; if (k) path.lineTo(x, yy); else path.moveTo(x, yy); }
      }
      shimmer.forEach((path, i) => { ctx.strokeStyle = `rgba(255, 245, 220, ${0.22 * heat * (i + 0.5) / SHIMMER})`; ctx.stroke(path); });
    }
  }
  if (scale < 0.75 && glReady()) glWaves(false, t, false);
  // Fog: a mottled pale veil drifting across map coordinates, independent of screen panning and zoom.
  const w = getWeather();
  if (w.kind === 'fog' && w.level > 0) {
    ctx.fillStyle = `rgba(194, 207, 216, ${0.1 * w.level})`;
    ctx.fillRect(camera.x - halfW, camera.y - halfH, halfW * 2, halfH * 2);
    const tile = 900, texture = fogTexture(t), wind = Number.isFinite(w.wind) ? w.wind : 0;
    const windX = Math.cos(w.windAngle || 0), windY = Math.sin(w.windAngle || 0);
    const offsetX = ((t * windX * wind * 40 + Math.sin(t * 0.04) * 70) % tile + tile) % tile;
    const offsetY = ((t * windY * wind * 40 + Math.cos(t * 0.03) * 45) % tile + tile) % tile;
    const x0 = camera.x - halfW, x1 = camera.x + halfW;
    const y0 = camera.y - halfH, y1 = camera.y + halfH;
    ctx.save();
    ctx.globalAlpha = 0.42 * w.level;
    for (let gy = Math.floor((y0 - offsetY) / tile); gy <= Math.ceil((y1 - offsetY) / tile); gy++) {
      for (let gx = Math.floor((x0 - offsetX) / tile); gx <= Math.ceil((x1 - offsetX) / tile); gx++) {
        ctx.drawImage(texture, gx * tile + offsetX, gy * tile + offsetY, tile, tile);
      }
    }
    ctx.restore();
  }
}

// A seamless cloudy alpha texture: broad value-noise shapes replace the repeated circular fog banks.
// Precomputes the two 64x64 noise fields only when `shape` advances (every 24 s) instead of running
// ~400k hash/noise evaluations every 0.5 s on the main thread.
/** @type {HTMLCanvasElement | null} */
let fogTextureCanvas = null;
/** @type {ImageData | null} */
let fogTextureImage = null;
let fogTextureFrame = -1;
let fogShapeCached = -1;
/** @type {Float32Array | null} */
let fogFieldA = null;
/** @type {Float32Array | null} */
let fogFieldB = null;
const FOG_SIZE = 128;
const fogSmooth = t => t * t * (3 - 2 * t);
function fogHash(x, y, salt) {
  let h = Math.imul(x + salt, 374761393) + Math.imul(y - salt, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
function fogNoise(x, y, cells, salt) {
  const px = x * cells, py = y * cells, ix = Math.floor(px), iy = Math.floor(py);
  const fx = fogSmooth(px - ix), fy = fogSmooth(py - iy);
  const sample = (sx, sy) => fogHash((sx % cells + cells) % cells, (sy % cells + cells) % cells, salt) / 0xffffffff;
  const top = sample(ix, iy) * (1 - fx) + sample(ix + 1, iy) * fx;
  const bottom = sample(ix, iy + 1) * (1 - fx) + sample(ix + 1, iy + 1) * fx;
  return top * (1 - fy) + bottom * fy;
}
function buildFogField(shape) {
  const field = new Float32Array(FOG_SIZE * FOG_SIZE), seed = shape * 997;
  for (let y = 0; y < FOG_SIZE; y++) {
    const v = y / (FOG_SIZE - 1);
    for (let x = 0; x < FOG_SIZE; x++) {
      const u = x / (FOG_SIZE - 1);
      field[y * FOG_SIZE + x] = fogNoise(u, v, 2, 17 + seed) * 0.56 +
        fogNoise(u, v, 4, 43 + seed) * 0.29 +
        fogNoise(u, v, 8, 91 + seed) * 0.15;
    }
  }
  return field;
}
/** @param {number} time */
function fogTexture(time) {
  const frame = Math.floor(time * 2);
  if (fogTextureCanvas && frame === fogTextureFrame) return fogTextureCanvas;
  if (!fogTextureCanvas) {
    fogTextureCanvas = document.createElement('canvas');
    fogTextureCanvas.width = fogTextureCanvas.height = FOG_SIZE;
  }
  fogTextureFrame = frame;
  const c = fogTextureCanvas.getContext('2d');
  if (!c) return fogTextureCanvas;
  const phase = time / 24, shape = Math.floor(phase), morph = fogSmooth(phase - shape);
  if (shape !== fogShapeCached || !fogFieldA || !fogFieldB) {
    fogFieldA = shape === fogShapeCached + 1 && fogFieldB ? fogFieldB : buildFogField(shape);
    fogFieldB = buildFogField(shape + 1);
    fogShapeCached = shape;
  }
  if (!fogTextureImage) {
    fogTextureImage = c.createImageData(FOG_SIZE, FOG_SIZE);
    for (let i = 0; i < FOG_SIZE * FOG_SIZE; i++) {
      const p = i * 4;
      fogTextureImage.data[p] = 205; fogTextureImage.data[p + 1] = 216; fogTextureImage.data[p + 2] = 222;
    }
  }
  const data = fogTextureImage.data, inv = 1 - morph;
  for (let i = 0; i < FOG_SIZE * FOG_SIZE; i++) {
    const value = fogFieldA[i] * inv + fogFieldB[i] * morph;
    const cloud = Math.max(0, Math.min(1, (value - 0.42) / 0.28));
    data[i * 4 + 3] = Math.round(fogSmooth(cloud) * 210);
  }
  c.putImageData(fogTextureImage, 0, 0);
  return fogTextureCanvas;
}

// Over the screen (after the darkness): rain's streaks slanting with the wind and a dimmer sky, a storm's
// lightning (its flash, and the bolt)
export function drawWeatherScreen() {
  const w = getWeather(), rain = rainLevel();
  if (rain <= 0 && !(w.flash > 0)) return;
  const W = canvas.width, H = canvas.height, t = animationTime();
  if (rain > 0) {
    // (#326) a light dimming and not many streaks, in two depths: far ones short, thin and faint, near ones
    // longer and brighter; each a little different in speed, so the rain doesn't march
    ctx.fillStyle = `rgba(20, 30, 45, ${0.06 * rain * (w.kind === 'storm' ? 1.5 : 1)})`; ctx.fillRect(0, 0, W, H);
    const wind = Number.isFinite(w.wind) ? w.wind : 0;
    const windX = Math.cos(w.windAngle || 0) * wind;
    const slant = windX * 0.6, storm = w.kind === 'storm';
    const layers = [
      { n: storm ? 44 : 28, len: H * 0.022, speed: 1.1, alpha: 0.16, width: Math.max(0.8, W / 1800), salt: 1 },
      { n: storm ? 20 : 11, len: H * 0.05, speed: 1.7, alpha: 0.3, width: Math.max(1, W / 1100), salt: 7 }
    ];
    for (const { n, len, speed, alpha, width, salt } of layers) {
      ctx.strokeStyle = `rgba(205, 220, 238, ${alpha * (0.6 + 0.4 * rain)})`; ctx.lineWidth = width; ctx.lineCap = 'round';
      ctx.beginPath();
      const count = Math.round(n * rain);
      for (let i = 0; i < count; i++) {
        const k = i * salt + salt * 31;
        const sx = ((k * 7919) % 1000) / 1000, sp = speed * (0.85 + ((k * 104729) % 100) / 330);
        const y = ((t * sp + ((k * 3571) % 1000) / 1000) % 1) * (H + len) - len;
        const x = (sx * (W + H * 0.5) - H * 0.25 + slant * y) % (W + 40);
        ctx.moveTo(x, y); ctx.lineTo(x + slant * len, y + len);
      }
      ctx.stroke();
    }
  }
  if (w.flash > 0) {
    ctx.fillStyle = `rgba(235, 240, 255, ${0.5 * w.flash * w.flash})`; ctx.fillRect(0, 0, W, H);
    if (w.bolt && w.flash > 0.5) {
      // a jagged bolt down from the top
      const wind = Number.isFinite(w.wind) ? w.wind : 0;
      const windX = Math.cos(w.windAngle || 0) * wind, windY = Math.sin(w.windAngle || 0) * wind;
      let x = w.bolt.x * W, y = 0, s = w.bolt.seed;
      ctx.strokeStyle = `rgba(255, 255, 255, ${w.flash})`; ctx.lineWidth = Math.max(2, W / 500);
      ctx.beginPath(); ctx.moveTo(x, y);
      while (y < H * 0.6) { s = (s * 1103515245 + 12345) & 0x7fffffff; x += ((s % 100) - 50) * W / 2000 + windX * W * 0.002; y += H * 0.05 * (1 + windY * 0.03); ctx.lineTo(x, y); }
      ctx.stroke();
    }
  }
}
