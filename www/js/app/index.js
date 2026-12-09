// The door of app/: what it gives to the rest of the game. Other folders import from
// here, never from its files directly (ESLint checks it); a name not listed is the folder's own business.

export { fpsCounter, loop } from './main.js';
export { perf, perfMark, setPerfMonitor } from './perfmon.js';
export { prewarmMenuScene } from './render.js';
export { exitToMainMenu, resetGame, resetGameSteps, setPaused, togglePause } from './session.js';
export { MENU_SCENE_MUSIC, MUSIC_STYLES, SOUND, isTrackOn, musicCatalog, musicPreview, playSound, playWorkSound, previewTrack, setTrackOn } from './sounds.js';
