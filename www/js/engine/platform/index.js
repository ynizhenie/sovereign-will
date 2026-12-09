// The door of engine/platform/: what it gives to the rest of the game. Other folders import from
// here, never from its files directly (ESLint checks it); a name not listed is the folder's own business.

export { audio, initAudio, midi, noise, setMusicOn, setMusicVolume, setSoundOn, setSoundVolume, startAudio, tone } from './audio.js';
export { animationDuration, animationTick, animationTime, animationTimeMs, getAnimationFps, setAnimationFps, setRenderFps } from './animation.js';
export { camera, clampCamera, getMaxZoom, getViewRect, setZoom, updateInputPos } from './camera.js';
export { VSYNC, canvas, canvasCssSize, ctx, drawProgressBar, drawingOn, fitCanvasToScreen, getBaseScale, getViewScale, initCanvas, screenPixelRatio, setFont, viewOrigin } from './canvas.js';
export { onTap } from './dom.js';
export { exportFile } from './files.js';
export { GL, glBand, glBeginFrame, glCamera, glChunk, glDrop, glDropAll, glEndFrame, glForgetChunk, glFrame, glGroups, glKeep, glKept, glLayer, glPoolStats, glReady, glSprite, glSway, glSwayDropAll, glWaveDropAll, glWaveGroup, glWaves, glWind } from './gl.js';
export { applyPageTexts, currentLanguage, initI18n, setLanguage, statLabel, t } from './i18n.js';
export { cameraDragMoved, initInput, isTap, isTouchScreen, keys, mouse, shiftDown } from './input.js';
export { DEV_SETTINGS, loadData, loadSetting, resetPreferences, saveData, saveSetting } from './storage.js';
