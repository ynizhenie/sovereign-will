// A travelling merchant: a seeded boat route, a short visit by the town hall, and trades from shared stock.

import { GAME_CONFIG } from '../../../content/configs/index.js';
import { getSettlerReach, getReachSteps, isTileBlockedForSettler, moveEntityTowards } from '../../../engine/movement/index.js';
import { BORDER_MARGIN, TILE_SIZE, game, getGridPos, isBorderZone, rand, townHall } from '../../../engine/world/index.js';
import { t } from '../../../engine/platform/index.js';
import { addFood, addResources, getFreeStock, isFoodKind, payCost, syncFoodMix } from '../storage/index.js';
import { getPlayerFaction, sides } from '../../factions/index.js';

const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const keyOf = (gx, gy) => `${gx},${gy}`;
const randomInt = (min, max) => min + Math.floor(rand() * (max - min + 1));
const SALE_DEMAND_THRESHOLD = 5;
const SALE_PENALTY_PERCENT = 50;
const PURCHASE_PRICES = Object.freeze({
  katana: 8, food: 3, coal: 3, herbs: 3, rawMeat: 3, rawFish: 3, leather: 5, iron: 5, ironOre: 5,
  bones: 1, rot: 1
});
const UNDEAD_FOOD_IDS = new Set(['food', 'rawMeat', 'rawFish', 'wheat', 'rice']);
export const TRADER_SALE_OFFERS = Object.freeze([
  { id: 'wood', resourceId: 'wood', amount: 10 },
  { id: 'stone', resourceId: 'stone', amount: 10 },
  { id: 'food', resourceId: 'food', amount: 10, factions: ['humans', 'demons'] },
  { id: 'bones', resourceId: 'bones', amount: 50, factions: ['undead'] },
  { id: 'rot', resourceId: 'rot', amount: 25, factions: ['undead'] }
]);

export function getTraderSaleTerms(offerId) {
  const offer = TRADER_SALE_OFFERS.find(item => item.id === offerId);
  if (!offer) return null;
  const penalized = game.trader?.salePenalties?.includes(offerId) || false;
  return {
    amount: penalized ? Math.ceil(offer.amount * (1 + SALE_PENALTY_PERCENT / 100)) : offer.amount,
    penaltyPercent: penalized ? SALE_PENALTY_PERCENT : 0
  };
}

function waveWithin(seconds) {
  return Number.isFinite(game.waveTimer) && game.waveTimer <= seconds;
}

function waveIsActive() {
  return !!game.wavePreparation || !!game.demonWaveTransit ||
    game.enemies.some(enemy => enemy.fromWave && enemy.hp > 0);
}

function makeLook() {
  const female = rand() < GAME_CONFIG.looks.femaleChance;
  const weights = GAME_CONFIG.looks[female ? 'female' : 'male'];
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let choice = rand() * total;
  let style = weights.length - 1;
  for (let i = 0; i < weights.length; i++) {
    choice -= weights[i];
    if (choice < 0) { style = i; break; }
  }
  return { female, style, shade: Math.floor(rand() * 1e6) };
}

function shuffle(items) {
  const shuffled = items.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = randomInt(0, i);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function discountedPrice(price, percent) {
  const maxDiscount = Math.floor(price * 0.3);
  if (maxDiscount < 1) return { cost: { coins: price }, originalCost: { coins: price }, percent: 0 };
  const discount = Math.max(1, Math.min(maxDiscount, Math.round(price * percent / 100)));
  return { cost: { coins: price - discount }, originalCost: { coins: price }, percent: Math.round(discount * 100 / price) };
}

function undeadOffer(id) {
  const amount = id === 'bones' ? 50 : 25;
  return { id, goods: 'resource', itemId: id, amount, remaining: randomInt(4, 6), cost: { coins: 1 } };
}

function phraseList(key) {
  const phraseText = t(key);
  return phraseText && phraseText !== key ? phraseText.split('|').filter(Boolean) : [];
}

/** @param {import('../../../engine/world/types.js').Trader} trader */
function normalizeTraderHealth(trader) {
  const defaultHp = GAME_CONFIG.settlerTypes[trader.type]?.hp ?? GAME_CONFIG.settlerTypes.normal.hp;
  if (!Number.isFinite(trader.maxHp) || trader.maxHp <= 0) trader.maxHp = defaultHp;
  if (!Number.isFinite(trader.hp)) trader.hp = trader.maxHp;
  trader.hp = Math.max(0, Math.min(trader.hp, trader.maxHp));
}

/** @param {import('../../../engine/world/types.js').Trader} trader */
function dropTraderLoot(trader) {
  const yieldItems = {};
  const items = [];
  for (const offer of trader.offers || []) {
    const stockAmount = Math.floor(offer.amount * offer.remaining);
    if (stockAmount <= 0) continue;
    const amount = Math.min(stockAmount, Math.max(1, Math.floor(stockAmount * 0.1)));
    if (offer.goods === 'weapon' && GAME_CONFIG.weapons[offer.itemId]) {
      for (let i = 0; i < amount; i++) items.push(`weapons:${offer.itemId}`);
    } else if (GAME_CONFIG.resources[offer.itemId] || GAME_CONFIG.foodKinds[offer.itemId]) {
      yieldItems[offer.itemId] = (yieldItems[offer.itemId] || 0) + amount;
    }
  }
  if (Object.keys(yieldItems).length || items.length) {
    game.loot.push({ x: trader.x, y: trader.y, hp: 1, maxHp: 1, priority: 0, yield: yieldItems, items });
  }
}

/**
 * @param {import('../../../engine/world/types.js').Trader} trader
 * @param {number} amount
 */
export function damageTrader(trader, amount) {
  if (game.trader !== trader || !Number.isFinite(amount) || amount <= 0 || trader.hp <= 0) return false;
  normalizeTraderHealth(trader);
  trader.hp = Math.max(0, trader.hp - amount);
  if (trader.hp === 0) {
    dropTraderLoot(trader);
    trader.packSpot = null;
    if (trader.boat) {
      trader.x = trader.boat.x;
      trader.y = trader.boat.y;
      turnBoatBack(trader);
    } else {
      game.trader = null;
    }
  }
  return true;
}

/** @param {import('../../../engine/world/types.js').Trader} trader */
export function traderPhraseOptions(trader) {
  const offers = (trader.offers || []).filter(offer => offer.remaining > 0);
  const ids = new Set(offers.map(offer => offer.id));
  const phrases = phraseList('trader.phrase.generic');
  if (ids.has('katana')) phrases.push(...phraseList('trader.phrase.katana'));
  if (trader.faction !== 'undead' && offers.some(offer => offer.goods === 'food' || UNDEAD_FOOD_IDS.has(offer.id))) {
    phrases.push(...phraseList('trader.phrase.food'));
  }
  if (ids.has('bones')) phrases.push(...phraseList('trader.phrase.bones'));
  if (ids.has('rot')) phrases.push(...phraseList('trader.phrase.rot'));
  return phrases;
}

/** @param {import('../../../engine/world/types.js').Trader} trader */
function sayTraderPhrase(trader) {
  const options = traderPhraseOptions(trader).filter(phrase => phrase !== trader.say?.text);
  if (!options.length) return;
  const text = options[randomInt(0, options.length - 1)];
  trader.say = { text, until: game.pathTick + 150 * (text.length > 34 ? 1.6 : 1) };
}

/** @returns {import('../../../engine/world/types.js').Trader['offers']} */
function makeOffers() {
  const undead = getPlayerFaction().id === 'undead';
  const foodKinds = Object.keys(GAME_CONFIG.foodKinds).filter(isFoodKind);
  const food = foodKinds[Math.floor(rand() * foodKinds.length)];
  const foodAmount = randomInt(4, 6);
  const leatherAmount = randomInt(3, 5);
  const ironAmount = randomInt(3, 4);
  const coalAmount = randomInt(4, 6);
  const offers = [
    { id: 'katana', goods: 'weapon', itemId: 'katana', amount: 1, remaining: 1, cost: { coins: PURCHASE_PRICES.katana } },
    ...(undead ? [
      undeadOffer('bones'),
      undeadOffer('rot')
    ] : [
      { id: 'food', goods: 'food', itemId: food, amount: foodAmount, remaining: foodAmount + 1, cost: { coins: PURCHASE_PRICES.food } }
    ]),
    { id: 'leather', goods: 'resource', itemId: 'leather', amount: leatherAmount, remaining: leatherAmount, cost: { coins: PURCHASE_PRICES.leather } },
    { id: 'iron', goods: 'resource', itemId: 'iron', amount: ironAmount, remaining: ironAmount, cost: { coins: PURCHASE_PRICES.iron } },
    { id: 'coal', goods: 'resource', itemId: 'coal', amount: coalAmount, remaining: coalAmount, cost: { coins: PURCHASE_PRICES.coal } },
    { id: 'ironOre', goods: 'resource', itemId: 'ironOre', amount: randomInt(4, 5), remaining: randomInt(4, 5), cost: { coins: PURCHASE_PRICES.ironOre } },
    { id: 'herbs', goods: 'resource', itemId: 'herbs', amount: randomInt(4, 6), remaining: randomInt(4, 6), cost: { coins: PURCHASE_PRICES.herbs } },
    ...(undead ? [] : [
      { id: 'rawMeat', goods: 'resource', itemId: 'rawMeat', amount: randomInt(3, 4), remaining: randomInt(3, 4), cost: { coins: PURCHASE_PRICES.rawMeat } },
      { id: 'rawFish', goods: 'resource', itemId: 'rawFish', amount: randomInt(3, 4), remaining: randomInt(3, 4), cost: { coins: PURCHASE_PRICES.rawFish } }
    ])
  ];
  const discountedOffers = shuffle(offers.filter(item => Math.floor(item.cost.coins * 0.3) >= 1)).slice(0, 2);
  const discountSet = new Set(discountedOffers);
  const selected = [
    ...discountedOffers,
    ...shuffle(offers.filter(item => !discountSet.has(item))).slice(0, 4)
  ];
  for (const offer of discountedOffers) {
    const discounted = discountedPrice(offer.cost.coins, randomInt(10, 30));
    offer.discountPercent = discounted.percent;
    offer.originalCost = discounted.originalCost;
    offer.cost = discounted.cost;
  }
  return selected;
}

/** @param {import('../../../engine/world/types.js').Trader | null} trader */
export function normalizeTraderOffers(trader) {
  if (!trader) return;
  normalizeTraderHealth(trader);
  if (!Array.isArray(trader.offers)) return;
  if (getPlayerFaction().id === 'undead') {
    const ids = new Set(trader.offers.filter(offer => !UNDEAD_FOOD_IDS.has(offer.id) && offer.goods !== 'food').map(offer => offer.id));
    const replacements = ['bones', 'rot'];
    trader.offers = trader.offers.flatMap(offer => {
      if (!UNDEAD_FOOD_IDS.has(offer.id) && offer.goods !== 'food') return [offer];
      const id = replacements.find(candidate => !ids.has(candidate));
      if (!id) return [];
      ids.add(id);
      return [undeadOffer(id)];
    });
  }
  for (const offer of trader.offers) {
    const price = PURCHASE_PRICES[offer.id];
    if (!price) continue;
    const percent = offer.discountPercent ?? 0;
    if (percent > 0) {
      const discounted = discountedPrice(price, percent);
      if (discounted.percent > 0) {
        offer.cost = discounted.cost;
        offer.originalCost = discounted.originalCost;
        offer.discountPercent = discounted.percent;
      } else {
        offer.cost = { coins: price };
        delete offer.originalCost;
        delete offer.discountPercent;
      }
    } else {
      offer.cost = { coins: price };
      delete offer.originalCost;
      delete offer.discountPercent;
    }
  }
}

function findHallStop(reach) {
  const hall = getGridPos(townHall.x, townHall.y);
  const candidates = [];
  for (let gy = hall.gy - 5; gy <= hall.gy + 5; gy++) {
    for (let gx = hall.gx - 5; gx <= hall.gx + 5; gx++) {
      if (isBorderZone(gx, gy) || isTileBlockedForSettler(gx, gy)) continue;
      const distance = Math.hypot((gx + 0.5) * TILE_SIZE - townHall.x, (gy + 0.5) * TILE_SIZE - townHall.y);
      if (distance < townHall.radius + 48 || distance > townHall.radius + 150) continue;
      const steps = getReachSteps(reach, gx, gy);
      if (steps !== -1) candidates.push({ x: (gx + 0.5) * TILE_SIZE, y: (gy + 0.5) * TILE_SIZE, steps });
    }
  }
  candidates.sort((a, b) => a.steps - b.steps);
  return candidates.length ? candidates[Math.floor(rand() * Math.min(4, candidates.length))] : null;
}

function findPackSpot(origin, trader) {
  const reach = getSettlerReach(origin, true);
  const start = getGridPos(origin.x, origin.y);
  const isOccupied = (x, y) => [game.settlers, game.enemies, game.piles, game.loot, [trader]]
    .some(units => units.some(unit => unit && Math.hypot(unit.x - x, unit.y - y) < (unit.radius || 12) + 10));

  for (let radius = 1; radius < Math.max(game.COLS, game.ROWS); radius++) {
    const candidates = [];
    for (let gy = start.gy - radius; gy <= start.gy + radius; gy++) {
      for (let gx = start.gx - radius; gx <= start.gx + radius; gx++) {
        if (Math.max(Math.abs(gx - start.gx), Math.abs(gy - start.gy)) !== radius ||
            isBorderZone(gx, gy) || isTileBlockedForSettler(gx, gy) || getReachSteps(reach, gx, gy) === -1) continue;
        const x = (gx + 0.5) * TILE_SIZE, y = (gy + 0.5) * TILE_SIZE;
        if (!isOccupied(x, y)) candidates.push({ x, y, steps: getReachSteps(reach, gx, gy) });
      }
    }
    if (candidates.length) {
      candidates.sort((a, b) => a.steps - b.steps);
      return { x: candidates[0].x, y: candidates[0].y };
    }
  }
  return null;
}

function isMorning() {
  const scale = game.gameMode === 'endless' && !game.plagueMode ? game.daytimeScale : 1;
  return game.dayTime < GAME_CONFIG.daytime.morning * (Number.isFinite(scale) && scale > 0 ? scale : 1);
}

/** @param {import('../../../engine/world/types.js').Trader} trader @param {number} dt */
function faceNearestSettler(trader, dt) {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const settler of game.settlers) {
    if (settler.hp <= 0 || settler.leaving || settler.leftColony || (settler.ghostGone ?? 0) > 0) continue;
    const dx = settler.x - trader.x, dy = settler.y - trader.y;
    const distance = dx * dx + dy * dy;
    if (distance < nearestDistance) {
      nearest = settler;
      nearestDistance = distance;
    }
  }
  if (!nearest) return;
  const targetFacing = Math.atan2(nearest.y - trader.y, nearest.x - trader.x);
  const currentFacing = Number.isFinite(trader.facing) ? trader.facing : 0;
  const difference = Math.atan2(Math.sin(targetFacing - currentFacing), Math.cos(targetFacing - currentFacing));
  trader.facing = currentFacing + difference * Math.min(1, dt * 4);
}

function findSeaPlan() {
  if (!game.waterTiles.length) return null;
  const waterByKey = new Map(game.waterTiles.map(tile => {
    const { gx, gy } = getGridPos(tile.x, tile.y);
    return [keyOf(gx, gy), tile];
  }));
  const edgeWater = game.waterTiles.filter(tile => {
    const { gx, gy } = getGridPos(tile.x, tile.y);
    return gx === 0 || gy === 0 || gx === game.COLS - 1 || gy === game.ROWS - 1;
  });
  if (!edgeWater.length) return null;

  const startScores = edgeWater.map(tile => ({ tile, distance: Math.hypot(tile.x - townHall.x, tile.y - townHall.y) }));
  const nearest = startScores.reduce((min, entry) => Math.min(min, entry.distance), Infinity);
  const nearbyEdges = startScores.filter(entry => entry.distance <= nearest + TILE_SIZE * 4);
  const start = nearbyEdges[Math.floor(rand() * nearbyEdges.length)].tile;
  const startGrid = getGridPos(start.x, start.y);
  const startKey = keyOf(startGrid.gx, startGrid.gy);
  /** @typedef {{ key: string, tile: import('../../../engine/world/types.js').Point, steps: number, previous: SeaStep | null }} SeaStep */
  /** @type {SeaStep[]} */
  const queue = [{ key: startKey, tile: start, steps: 0, previous: null }];
  const seen = new Set([startKey]);
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i], [gx, gy] = current.key.split(',').map(Number);
    for (const [dx, dy] of directions) {
      const next = keyOf(gx + dx, gy + dy);
      const tile = waterByKey.get(next);
      if (!tile || seen.has(next)) continue;
      seen.add(next);
      queue.push({ key: next, tile, steps: current.steps + 1, previous: current });
    }
  }

  const reach = getSettlerReach({ x: townHall.x, y: townHall.y }, true);
  const near = BORDER_MARGIN + 1;
  const candidates = [];
  for (const water of queue) {
    const [waterGx, waterGy] = water.key.split(',').map(Number);
    for (let dy = -near; dy <= near; dy++) {
      for (let dx = -near; dx <= near; dx++) {
        const gx = waterGx + dx, gy = waterGy + dy;
        const shoreDistance = Math.abs(dx) + Math.abs(dy);
        if (shoreDistance === 0 || shoreDistance > near || isBorderZone(gx, gy) || waterByKey.has(keyOf(gx, gy)) ||
            isTileBlockedForSettler(gx, gy)) continue;
        const steps = getReachSteps(reach, gx, gy);
        if (steps === -1) continue;
        candidates.push({
          water,
          shore: { x: (gx + 0.5) * TILE_SIZE, y: (gy + 0.5) * TILE_SIZE },
          score: steps + shoreDistance * 4 + water.steps * 0.05
        });
      }
    }
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => a.score - b.score);
  const best = candidates[0].score;
  const nearBest = candidates.filter(candidate => candidate.score <= best + 2);
  const landing = nearBest[Math.floor(rand() * nearBest.length)];
  const seaPath = [];
  /** @type {SeaStep | null} */
  let step = landing.water;
  while (step) {
    seaPath.push({ x: step.tile.x, y: step.tile.y });
    step = step.previous;
  }
  seaPath.reverse();

  const { gx, gy } = getGridPos(start.x, start.y);
  let edge;
  if (gx === 0 && (gy < BORDER_MARGIN || gy >= game.ROWS - BORDER_MARGIN)) edge = { x: -1, y: 0 };
  else if (gx === game.COLS - 1 && (gy < BORDER_MARGIN || gy >= game.ROWS - BORDER_MARGIN)) edge = { x: 1, y: 0 };
  else if (gx === 0) edge = { x: -1, y: 0 };
  else if (gx === game.COLS - 1) edge = { x: 1, y: 0 };
  else if (gy === 0) edge = { x: 0, y: -1 };
  else edge = { x: 0, y: 1 };
  const outside = { x: start.x + edge.x * TILE_SIZE * 3, y: start.y + edge.y * TILE_SIZE * 3 };
  const hallStop = findHallStop(reach);
  if (!hallStop) return null;
  return { seaPath, shore: landing.shore, hallStop, outside };
}

function createTrader() {
  const plan = findSeaPlan();
  if (!plan) return null;
  const faction = getPlayerFaction().id;
  const type = getPlayerFaction().startUnits;
  const maxHp = GAME_CONFIG.settlerTypes[type]?.hp ?? GAME_CONFIG.settlerTypes.normal.hp;
  const salePenalties = (game.traderSalePenalties || []).filter(id =>
    TRADER_SALE_OFFERS.some(offer => offer.id === id && (!offer.factions || offer.factions.includes(faction))));
  const colors = GAME_CONFIG.factionColors.filter(color => color !== sides.player.color && color !== sides.enemy.color);
  if (!colors.length) throw new Error('No free faction color for the trader');
  const color = colors[Math.floor(rand() * colors.length)];
  /** @type {import('../../../engine/world/types.js').Trader} */
  const trader = {
    x: plan.outside.x,
    y: plan.outside.y,
    radius: 8,
    visualRadius: 12,
    hp: maxHp,
    maxHp,
    speed: GAME_CONFIG.trader.walkSpeed,
    faction,
    type,
    color,
    look: makeLook(),
    facing: Math.atan2(plan.seaPath[0].y - plan.outside.y, plan.seaPath[0].x - plan.outside.x),
    walk: 0,
    status: 'arriving',
    seaPath: plan.seaPath,
    shore: plan.shore,
    hallStop: { x: plan.hallStop.x, y: plan.hallStop.y },
    stayLeft: GAME_CONFIG.trader.visitSeconds,
    phraseLeft: GAME_CONFIG.trader.phraseSeconds,
    packSpot: null,
    offers: makeOffers(),
    salePenalties,
    saleCounts: {},
    boat: {
      x: plan.outside.x,
      y: plan.outside.y,
      angle: Math.atan2(plan.seaPath[0].y - plan.outside.y, plan.seaPath[0].x - plan.outside.x),
      route: plan.seaPath,
      index: 0,
      exit: { ...plan.outside },
      speed: GAME_CONFIG.trader.boatSpeed,
      moored: false
    }
  };
  sayTraderPhrase(trader);
  game.traderSalePenalties = [];
  return trader;
}

function advanceBoat(trader, dt, returnToExit = false) {
  const boat = trader.boat;
  const target = boat.route[boat.index] || (returnToExit ? boat.exit : null);
  if (!target) return true;
  const dx = target.x - boat.x, dy = target.y - boat.y, distance = Math.hypot(dx, dy);
  boat.angle = Math.atan2(dy, dx);
  const step = boat.speed * dt;
  if (distance <= step || distance < 1) {
    boat.x = target.x; boat.y = target.y;
    if (boat.index < boat.route.length) boat.index++;
    else return true;
  } else {
    boat.x += dx / distance * step;
    boat.y += dy / distance * step;
  }
  trader.x = boat.x;
  trader.y = boat.y;
  trader.facing = boat.angle;
  return false;
}

function beginDeparture(trader) {
  trader.status = 'walkingToShore';
  trader.packSpot = null;
  trader.path = null;
  trader.pathTarget = null;
  trader.boat.moored = true;
}

function turnBoatBack(trader) {
  trader.status = 'departing';
  trader.boat.route = trader.boat.route.slice(0, trader.boat.index).reverse();
  trader.boat.index = 0;
  trader.boat.moored = false;
}

function walkTrader(trader, target, dt) {
  const oldX = trader.x, oldY = trader.y;
  moveEntityTowards(trader, target.x, target.y, trader.speed, false, dt);
  const dx = trader.x - oldX, dy = trader.y - oldY;
  if (Math.hypot(dx, dy) > 0.01) {
    trader.facing = Math.atan2(dy, dx);
    trader.walk = (trader.walk || 0) + Math.hypot(dx, dy);
  }
}

export function resetTrader() {
  game.trader = null;
  game.traderLastVisitNightId = 0;
  game.traderSalePenalties = [];
}

export function tickTrader(dt) {
  if (game.gameMode !== 'endless' || game.plagueMode || !game.gameStarted || !game.traderEnabled) return;
  if (!game.trader) {
    const nightId = Number.isFinite(game.nightId) ? game.nightId : 0;
    if (nightId < 1 || nightId <= (game.traderLastVisitNightId || 0) || !isMorning() ||
        waveWithin(60) || waveIsActive()) return;
    // Inland halls can have no route from the sea and skip that morning's visit.
    game.trader = createTrader();
    game.traderLastVisitNightId = nightId;
    return;
  }

  const trader = game.trader;
  if (trader.status === 'arriving' && waveWithin(60)) turnBoatBack(trader);
  else if (waveWithin(30) && trader.status !== 'walkingToShore' && trader.status !== 'departing') beginDeparture(trader);
  if (trader.status === 'arriving') {
    if (advanceBoat(trader, dt)) {
      trader.boat.moored = true;
      trader.x = trader.shore.x;
      trader.y = trader.shore.y;
      trader.status = 'walkingToHall';
      trader.path = null;
      trader.pathTarget = null;
    }
  } else if (trader.status === 'walkingToHall') {
    walkTrader(trader, trader.hallStop, dt);
    if (Math.hypot(trader.x - trader.hallStop.x, trader.y - trader.hallStop.y) <= 12) {
      trader.x = trader.hallStop.x; trader.y = trader.hallStop.y;
      trader.status = 'waiting';
      trader.packSpot = findPackSpot(trader.hallStop, trader);
      if (!trader.packSpot) console.error('Trader could not find a free, reachable place to set down the pack');
    }
  } else if (trader.status === 'waiting') {
    faceNearestSettler(trader, dt);
    trader.stayLeft -= dt;
    trader.phraseLeft = (trader.phraseLeft ?? GAME_CONFIG.trader.phraseSeconds) - dt;
    if (trader.phraseLeft <= 0) {
      sayTraderPhrase(trader);
      trader.phraseLeft = GAME_CONFIG.trader.phraseSeconds;
    }
    if (trader.stayLeft <= 0) beginDeparture(trader);
  } else if (trader.status === 'walkingToShore') {
    walkTrader(trader, trader.shore, dt);
    if (Math.hypot(trader.x - trader.shore.x, trader.y - trader.shore.y) <= 12) {
      trader.x = trader.shore.x; trader.y = trader.shore.y;
      trader.status = 'departing';
      trader.boat.route = trader.seaPath.slice().reverse();
      trader.boat.index = 0;
      trader.x = trader.boat.x;
      trader.y = trader.boat.y;
      trader.boat.moored = false;
    }
  } else if (trader.status === 'departing' && advanceBoat(trader, dt, true)) {
    game.trader = null;
  }
}

export function dismissTrader() {
  const trader = game.trader;
  if (!trader || trader.status !== 'waiting') return false;
  beginDeparture(trader);
  return true;
}

export function tradeTraderOffer(offerId) {
  const trader = game.trader;
  const offer = trader?.status === 'waiting' && trader.offers.find(item => item.id === offerId);
  const undead = getPlayerFaction().id === 'undead';
  if (!offer || (undead && (offer.goods === 'food' || UNDEAD_FOOD_IDS.has(offer.id))) || (!undead && ['bones', 'rot'].includes(offer.id)) ||
      offer.remaining <= 0 || !Object.entries(offer.cost).every(([id, amount]) => getFreeStock(id) >= amount)) return false;

  payCost(offer.cost);
  offer.remaining--;
  if (offer.goods === 'food') addFood(offer.itemId, offer.amount);
  else if (offer.goods === 'weapon') {
    const key = `weapons:${offer.itemId}`;
    game.armory[key] = (game.armory[key] || 0) + offer.amount;
  } else addResources({ [offer.itemId]: offer.amount });
  return true;
}

/** @param {string} offerId */
export function sellTraderGoods(offerId) {
  const trader = game.trader;
  const offer = trader?.status === 'waiting' && TRADER_SALE_OFFERS.find(item => item.id === offerId);
  const terms = getTraderSaleTerms(offerId);
  if (!offer || (offer.factions && !offer.factions.includes(getPlayerFaction().id)) ||
      !terms || getFreeStock(offer.resourceId) < terms.amount) return false;
  payCost({ [offer.resourceId]: terms.amount });
  if (offer.resourceId === 'food') syncFoodMix();
  addResources({ coins: 1 });
  if (!trader.salePenalties?.includes(offerId)) {
    trader.saleCounts ||= {};
    trader.saleCounts[offerId] = (trader.saleCounts[offerId] || 0) + 1;
    if (trader.saleCounts[offerId] >= SALE_DEMAND_THRESHOLD) {
      game.traderSalePenalties = [...new Set([...(game.traderSalePenalties || []), offerId])];
    }
  }
  return true;
}
