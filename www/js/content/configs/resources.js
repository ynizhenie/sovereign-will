// Resources: what the colony stocks, how the HUD groups them, kinds of food, the start

export const resourcesConfig = {
  resources: {
    // food: ready to eat (berries, apples, and anything cooked); the raw kinds need a campfire (cooking)
    food: { id: 'food', icon: 'food', type: 'resource' },
    coins: { id: 'coins', icon: 'coin', type: 'resource', currency: true, intangible: true },
    rawMeat: { id: 'rawMeat', icon: 'rawMeat', type: 'resource' },
    rawFish: { id: 'rawFish', icon: 'rawFish', type: 'resource' },
    wheat: { id: 'wheat', icon: 'wheat', type: 'resource' },
    rice: { id: 'rice', icon: 'rice', type: 'resource' },
    wood: { id: 'wood', icon: 'wood', type: 'resource' },
    stone: { id: 'stone', icon: 'stone', type: 'resource' },
    coal: { id: 'coal', icon: 'coal', type: 'resource' },
    ironOre: { id: 'ironOre', icon: 'ironOre', type: 'resource' },
    iron: { id: 'iron', icon: 'iron', type: 'resource' },
    leather: { id: 'leather', icon: 'leather', type: 'resource' },
    arrows: { id: 'arrows', icon: 'arrows', type: 'resource' },
    wheatSeeds: { id: 'wheatSeeds', icon: 'wheatSeeds', type: 'resource' },
    riceSeeds: { id: 'riceSeeds', icon: 'riceSeeds', type: 'resource' },
    saplings: { id: 'saplings', icon: 'saplings', type: 'resource' },
    herbs: { id: 'herbs', icon: 'herbs', type: 'resource' },
    rope: { id: 'rope', icon: 'rope', type: 'resource' },
    torches: { id: 'torches', icon: 'torch', type: 'resource', factions: ['humans', 'demons'] },
    // campfire fuel (#199): a woodcutter chops it from wood; campfires burn it (or coal), not the wood
    // (#326) every faction's now: the undead's torch posts burn it too; crafted by hand (Craft: supplies) as well as chopped
    firewood: { id: 'firewood', icon: 'firewood', type: 'resource' },
    worms: { id: 'worms', icon: 'worms', type: 'resource' },
    appleSaplings: { id: 'appleSaplings', icon: 'appleSaplings', type: 'resource' },
    coconutSaplings: { id: 'coconutSaplings', icon: 'coconutSaplings', type: 'resource' },
    // factions: only shown to these factions
    bones: { id: 'bones', icon: 'bones', type: 'resource', factions: ['undead'] },
    // the undead's other hiring resource: food brought in turns into it (meat and fish into bones)
    rot: { id: 'rot', icon: 'rot', type: 'resource', factions: ['undead'] },
    // (#326) souls: each zombie a necromancer raises gives one into its soul lantern; the lantern lets them out by a grave
    // or the hall; a ghost costs one. Not a thing: it lies in no storage, it's only counted (intangible)
    souls: { id: 'souls', icon: 'soul', type: 'resource', factions: ['undead'], intangible: true }
  },

  // how the HUD groups resources: a tile per group with its total, tapped to show what's in it. A group
  // of one shows as that resource; resources in no group get their own tile.
  // `held` groups count what settlers carry instead (a category's items, 'all' but the bare fist, or listed ids).
  resourceGroups: [
    // factions: only these factions see it (the undead have no food); pinned resources appear on the strip under the top bar
    { id: 'bones', members: ['bones'], factions: ['undead'], pinned: true }, // the undead's own, first
    { id: 'rot', members: ['rot'], factions: ['undead'] },
    { id: 'souls', members: ['souls'], factions: ['undead'] }, // (#326)
    { id: 'food', members: ['food'], kinds: 'foodKinds', factions: ['humans', 'demons'], pinned: true }, // Food, opening onto what it's made of
    { id: 'raw', icon: 'rawMeat', members: ['rawMeat', 'rawFish', 'wheat', 'rice', 'worms'], factions: ['humans', 'demons'] }, // right after Food
    { id: 'materials', icon: 'stone', members: ['wood', 'stone', 'coal', 'ironOre', 'iron', 'leather'], pinnedMembers: ['wood', 'stone'] },
    { id: 'plants', icon: 'saplings', members: ['wheatSeeds', 'riceSeeds', 'saplings', 'appleSaplings', 'coconutSaplings', 'herbs'] },
    { id: 'supplies', icon: 'arrows', members: ['arrows', 'torches', 'rope', 'firewood'] },
    // not stock: how many settlers hold each tool, weapon, or piece of equipment
    { id: 'toolsHeld', members: [], held: { tools: 'all' } },
    { id: 'weaponsHeld', members: [], held: { weapons: 'all', gear: ['shield'] } },
    { id: 'equipmentHeld', members: [], held: { gear: ['armor', 'leather_armor', 'bone_armor', 'helmet', 'horned_helmet', 'banner', 'backpack', 'whistle', 'wateringCan'] } }
  ],

  // kinds of ready food. All of it is Food (what hiring costs and the colony eats); the HUD just shows
  // what it's made of. The start's food is a random mix of these; food that comes in without a kind
  // (loot) goes to whichever kind there's least of; food spent or eaten comes off in this order.
  foodKinds: {
    berries: { id: 'berries', icon: 'berries' }, apples: { id: 'apples', icon: 'apples' }, coconuts: { id: 'coconuts', icon: 'coconuts' },
    bread: { id: 'bread', icon: 'bread' }, cookedFish: { id: 'cookedFish', icon: 'cookedFish' }, cookedMeat: { id: 'cookedMeat', icon: 'cookedMeat' },
    cookedRice: { id: 'cookedRice', icon: 'cookedRice' }, rot: { id: 'rot', icon: 'rot', factions: ['demons'] }
  },

  // ---- Colony

  // builders bring a building's cost from the nearest storage, carryMaterials at a time. capacity (#248): how
  // much the town hall and a warehouse hold, all resources together; more lies on the ground by them, in packs
  // (#279) of pack.size, pack.perTile to a tile round the storage, `layers` deep; haulersFrom: more packs than
  // this that could go into a storage with room, two workers carry them in, otherwise one (storage.stores.js)
  storage: { carryMaterials: 10, capacity: { hall: 300, warehouse: 120 }, pack: { size: 10, perTile: 9, layers: 2 }, haulersFrom: 6 },

  start: {
    // stock at the start of a game (ids from `resources`)
    resources: { wood: 30, stone: 20, firewood: 10, coal: 0, ironOre: 0, iron: 0, leather: 0, arrows: 0, torches: 0, rope: 0, food: 25, rice: 0, wheatSeeds: 3, riceSeeds: 0, saplings: 0 },
    // population limit before tents (each tent adds buildings.tent.population)
    population: 5
  }
};
