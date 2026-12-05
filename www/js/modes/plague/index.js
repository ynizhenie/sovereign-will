// The door of modes/plague/: shared entry points for the plague game mode.
export { applyPlagueCardOffer, exitPlagueMode, getPlaguePlayerFaction, initPlagueRules, markEnemyKillForPlague, markPlagueEnemyEscaped, plagueCardPending, plagueEnemyTarget, plagueIsDefeated, plagueLevel, preparePlagueSaveLoad, restorePlagueSaveState, restartPlagueGame, startPlagueGame, tickPlague, updatePlagueHud } from './plague.rules.js';
export { getPlagueMapSettings, PLAGUE_MAP_DEFAULTS, PLAGUE_MAP_GROUPS, PLAGUE_MAP_LIMITS, savePlagueMapSettings } from './plague.map-settings.js';
