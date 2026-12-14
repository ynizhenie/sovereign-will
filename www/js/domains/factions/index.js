// The door of domains/factions/: what it gives to the rest of the game. Other folders import from
// here, never from its files directly (ESLint checks it); a name not listed is the folder's own business.

export { applyFactionCosts, getBuildingColor, getEnemyColor, getEnemyFaction, getHealthBarColor, getPlayerFaction, getSettlerColor, getTownHallFaction, isForPlayerFaction, loadSides, setBattleColor, setSideColor, setSideFaction, shadeColor, sides } from './factions.rules.js';
