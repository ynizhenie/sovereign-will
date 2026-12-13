// The map: how it's generated, what grows on it

export const mapConfig = {
  // ---- Things on the map to gather
  //
  // list: the world list they live in. tool: tool family needed (axe / pickaxe); without one it's
  // gathered by hand, by settlers who have no tool (or anyone, if the player marks it).
  // markOnly: settlers only work it when the player marks it. hp: toughness. blocksArrows: arrows stop at it.
  // yield: what finishing it gives; bonusChance: { resource: chance } of one extra;
  // bonusChoice: one item from `items` at the shared `chance`.
  // regrow: where it grows back after map.respawnDelay ('forest', 'anywhere', 'nearby' = around where
  // it was, 'spawner' = around an ore spawner, after map.oreRespawnDelay); none = gone for good.
  // forestShare: share of regrowth in a forest (default map.forestUndergrowthShare).
  // clearsPath: removing it can open a way (paths are re-planned).
  //
  // work (settlers): pickup — taken at once; seconds — takes that long (per tool if an object);
  //   chop — loses hp per second by settler type, times toolBonus; drain — loses hp per second by tool.
  mapResources: {
    // (#279) fellInTwo: felled, it falls (fallSeconds) and gives `first` of its yield; the log lying there is cut
    // up (logHp of its hp) for the rest
    tree: { list: 'trees', blocksArrows: true, tool: 'axe', hp: 3, yield: { wood: 3 }, bonusChance: { saplings: 0.5 }, regrow: 'forest', forestShare: 1,
      fellInTwo: { logHp: 0.6, fallSeconds: 0.8, pieces: 2 },
      work: { chop: { normal: 1.5, big: 2.5 }, toolBonus: { iron_axe: 1.9 } } },
    cactus: { list: 'cacti', blocksArrows: true, tool: 'axe', hp: 2, yield: { wood: 1 }, regrow: 'nearby',
      work: { chop: { normal: 1.5, big: 2.5 }, toolBonus: { iron_axe: 1.9 } } },
    boulder: { list: 'boulders', blocksArrows: true, tool: 'pickaxe', hp: 4, yield: { stone: 3 }, regrow: 'anywhere',
      work: { chop: { normal: 1.5, big: 2.5 } } },
    ruin_wall: { list: 'ruinWalls', blocksArrows: true, tool: 'pickaxe', markOnly: true, hp: 80, yield: { stone: 4 }, clearsPath: true,
      work: { drain: { pickaxe: 24, iron_pickaxe: 36 } } },
    iron_ore: { list: 'ironOres', blocksArrows: true, tool: 'pickaxe', hp: 5, yield: { ironOre: 3 }, regrow: 'spawner',
      work: { seconds: { pickaxe: 3.0, iron_pickaxe: 2.0 } } },
    coal_ore: { list: 'coalOres', blocksArrows: true, tool: 'pickaxe', hp: 5, yield: { coal: 3 }, regrow: 'spawner',
      work: { seconds: { pickaxe: 2.5, iron_pickaxe: 1.7 } } },
    // spawnerWork (#248): an ore spawner (rock too) with a mine on it (#326, 27.10, 26) is mined for one of its ore
    // every `seconds`, never used up
    natural_rock: { list: 'naturalRocks', blocksArrows: true, tool: 'pickaxe', markOnly: true, hp: 100, yield: { stone: 15 }, clearsPath: true,
      work: { drain: { pickaxe: 25, iron_pickaxe: 38 } }, spawnerWork: { seconds: { pickaxe: 9, iron_pickaxe: 6 } } },
    stick: { list: 'sticks', hp: 1, yield: { wood: 1 }, regrow: 'forest', work: { pickup: true } },
    pebble: { list: 'pebbles', hp: 1, yield: { stone: 1 }, regrow: 'anywhere', work: { pickup: true } },
    // a piece of a felled tree's log (#298): picked up, its own yield (its share of the tree's wood); no regrowth
    log: { list: 'logs', hp: 1, yield: { wood: 1 }, work: { pickup: true } },
    raft_wreck: { list: 'raftWrecks', tool: 'axe', hp: 12, yield: { wood: 2, rope: 1 }, work: { seconds: 6 } },
    // what a fallen enemy dropped (#210): picked up like a stick; its yield and items are its own
    loot: { list: 'loot', hp: 1, yield: {}, work: { pickup: true } },
    grass: { list: 'grassList', hp: 1, yield: { herbs: 1 }, bonusChoice: { chance: 0.5, items: ['wheatSeeds', 'riceSeeds'] }, regrow: 'forest', work: { seconds: 1.5 } },
    berry_bush: { list: 'berryBushes', blocksArrows: true, hp: 1, yield: { berries: 2 }, regrow: 'forest', work: { seconds: 2.0 } },
    farm: { list: 'farmPlots', yield: { wheat: 4, wheatSeeds: 1 }, work: { seconds: 2.5 } },
    // boars are hunted rather than worked (see huntBoar); this is what one gives.
    // wary: how close a unit can get before a calm boar bolts (see tickBoars).
    // (#298) hp 30, hit for an item's damage (no ×2 any more): not down in one blow, but by an arrow or iron
    // after a hit, wait regenerationDelay seconds, then recover regenerationPerSecond hp per second
    boar: { list: 'boars', hp: 30, regenerationDelay: 30, regenerationPerSecond: 1,
      yield: { rawMeat: 6, leather: 2 }, clearsPath: true,
      // wary: backs off from a unit this close, at waryFleeSpeed (slower than settlers, so it can be
      // caught); fleeSpeed: its sprint once it's actually hit
      wary: 100, waryFleeSpeed: 0.6, fleeSpeed: 1.35,
      // (#306) left be, now and then (restChance at a stop) it digs the ground (digSeconds) and lies there a while
      // (restSeconds, from..to); the ground it dug stays darker while it's there and wallowFade s after it's gone
      restChance: 0.22, digSeconds: 3, restSeconds: [10, 22], wallowFade: 30,
      // a kill is butchered where it lies for butcherSeconds; a hit bleeds it, and now and then (dungChance)
      // the scared boar leaves dung
      butcherSeconds: 2, dungChance: 0.12,
      // (#299) one past the frontier (far from the base) moves in steps of farEvery ticks at once, by turns
      farEvery: 8,
      // (#326) how each boar looks, picked once: a coat by weight ([body, head, bristles, weight]; the commoner the
      // heavier), now and then (marksChance) spots or a young one's stripes, a size, and a sow's (femaleChance)
      // short tusks
      looks: {
        coats: [['#8e5a3b', '#7a4b30', '#5d3a24', 40], ['#5b4636', '#4a382b', '#2e231a', 22], ['#a0603a', '#8c522f', '#6b3a1f', 16],
          ['#b08a62', '#9c7752', '#6d5236', 12], ['#4a4a4a', '#3d3d3d', '#232323', 10]],
        marksChance: 0.15, size: [0.88, 1.12], femaleChance: 0.45
      } }
  },

  // apple trees: a rare kind of tree (share of the map's trees, picked by tile, not rand). Woodcutters only
  // fell one the player marked while it had no apples. Every growSeconds it bears apples, which workers
  // with no tool pick (pickSeconds) for `yield`, with bonusChance of an apple sapling.
  appleTrees: { share: 0.1, growSeconds: 45, pickSeconds: 2, yield: { apples: 3 }, bonusChance: { appleSaplings: 0.5 },
    fellBonusChance: { appleSaplings: 0.5 } }, // felled: an apple sapling instead of an ordinary one
  coconutTrees: { growSeconds: 45, pickSeconds: 2, yield: { coconuts: 2 }, bonusChance: { coconutSaplings: 0.5 }, fellBonusChance: { coconutSaplings: 0.5 },
    fallChance: 0.06, fallDamage: 6, stunSeconds: 1.5 },

  map: {
    lakes: { min: 1, max: 4 },
    lakeWidth: { min: 3, max: 9 },
    lakeHeight: { min: 3, max: 9 },
    lakeMinDistance: { min: 1, max: 3 },

    deserts: { min: 0, max: 2 },
    desertRadiusX: { min: 3, max: 5 },
    desertRadiusY: { min: 2, max: 4 },
    desertCactus: { min: 4, max: 8 },
    desertPebbles: { min: 3, max: 7 },

    // Internal small-map terrain settings; the Plague mode enables savannas.
    savannas: { min: 0, max: 0 },
    savannaRadiusX: { min: 3, max: 5 },
    savannaRadiusY: { min: 2, max: 4 },

    // forests: centres placed apart; each gets forestTrees trees within forestRadius tiles
    forests: { min: 3, max: 5 },
    forestTrees: { min: 7, max: 12 },
    forestRadius: 3,
    // share of grass, berry bushes and sticks that spawn (and grow back) in forests
    forestUndergrowthShare: 0.7,
    // lone trees outside forests
    trees: { min: 6, max: 10 },
    palms: { min: 5, max: 9 },
    boulders: { min: 12, max: 18 },
    // small piles of boulders on touching tiles, in addition to the scattered ones
    boulderPiles: { min: 1, max: 3 },
    boulderPileSize: { min: 3, max: 5 },
    // seconds before a harvested resource grows back somewhere
    respawnDelay: { min: 30, max: 60 },
    oreRespawnDelay: { min: 60, max: 120 },
    grass: { min: 12, max: 20 },
    berryBushes: { min: 6, max: 10 },
    sticks: { min: 12, max: 18 },
    pebbles: { min: 10, max: 18 },

    // ore density: 30% is 3–5, 100% is 10–15 sources on the 128×128 reference map; counts scale with map area
    ironSpawners: 30,
    coalSpawners: 30,
    orePerSpawner: { min: 4, max: 6 },
    oreSpawnerRadius: 3,

    boars: { min: 3, max: 8 },
    raftWrecks: { min: 0, max: 2 },

    rockClusters: { min: 1, max: 20 },
    rockClusterWidth: { min: 1, max: 10 },
    rockClusterHeight: { min: 1, max: 10 }
  },

  // (#299) a map this big (tiles a side, the shorter) or bigger is a continent (world.continent.js): a selected
  // seeded outline in the sea, with sea all round (margin: the share of the map's side that's sea at least).
  // Of the land: mountains (rock) the highest `mountains` share, desert the driest `desert`, forest the
  // wettest `forest`, savanna the next-driest `savanna`, the rest grassland; lakes in the low wet hollows (`lakes` of the land). The start: on
  // grassland, as far from the sea as startCoast tiles at least, rock and ore within startNear. grow: the chance
  // of each thing on each biome's tile (the foot of the mountains its own)
  // nearBase (#326): how many of each small thing on top of the rest within nearBaseTiles of the hall
  continent: { from: 96, shape: 'classic', removeIsolatedLandCells: true, guaranteedStartOre: true, guaranteedStartBoars: true, guaranteedStartRuin: true, margin: 0.07, islands: 0.35, mountains: 0.07, desert: 0.16, savanna: 0.18, forest: 0.3, lakes: 0.025, startCoast: 14, startNear: 24,
    nearBase: { grass: 16, berry_bush: 8, stick: 15, pebble: 14 }, nearBaseTiles: 16,
    grow: {
      grassland: { tree: 0.015, grass: 0.014, berry_bush: 0.005, stick: 0.009, pebble: 0.006, boulder: 0.01, boar: 0.0025 },
      forest: { tree: 0.17, grass: 0.02, berry_bush: 0.012, stick: 0.016, boulder: 0.004, boar: 0.003 },
      savanna: { tree: 0.06, grass: 0.025, berry_bush: 0.008, stick: 0.01, pebble: 0.004, boar: 0.002 },
      desert: { cactus: 0.025, pebble: 0.02, boulder: 0.004 },
      foothills: { boulder: 0.05, pebble: 0.02 },
      beach: { palm: 0.10, pebble: 0.025, boulder: 0.01 },
      desertBeach: { palm: 0.10 } } }
};
