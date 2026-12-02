export const ruinsConfig = {
  ruins: {
    maxCount: 6,
    defaultCount: 4,
    loot: {
      wood: { min: 2, max: 4 },
      extraResourceCount: { min: 1, max: 2 },
      resourceAmount: { min: 2, max: 6 },
      resources: ['stone', 'ironOre', 'coal', 'herbs', 'leather', 'torches',
        'saplings', 'appleSaplings', 'rope', 'arrows', 'firewood'],
      ironEquipmentChance: 0.1,
      ironEquipment: ['tools:iron_axe', 'tools:iron_pickaxe', 'weapons:iron_sword', 'weapons:iron_spear',
        'gear:shield', 'gear:helmet', 'gear:armor']
    }
  }
};
