// The door of domains/economy/farming/: what it gives to the rest of the game. Other folders import from
// here, never from its files directly (ESLint checks it); a name not listed is the folder's own business.

export { farmerGathersGrass, fertilize, findZoneBlockers, pickApples, pickTreeFruit, tendFarmZones, waterCrops } from './farming.behaviours.js';
// (an apple tree is picked where any other resource is worked: see gathering.behaviours)
export { pickApplesFrom, pickFruitFrom } from '../gathering/index.js';
export { drawBaseZoneBoundary, drawFarmPlots, drawFarmZones } from './farming.draw.js';
export { canBeFarmZone, growCrops, makeAppleTree, makePalmTree, placeAppleTrees, toggleFarmZone } from './farming.rules.js';
