export const ruinsConfig = {
  ruins: {
    maxCount: 6,
    defaultCount: 4,
    loot: {
      equipmentChance: 0.5,
      valuablesChance: 0.5,
      valuableTypeCount: { min: 1, max: 2 },
      valuableAmount: { min: 2, max: 6 },
      valuables: ['iron', 'coal', 'leather', 'torches', 'rope', 'arrows'],
      ironEquipment: ['tools:iron_axe', 'tools:iron_pickaxe', 'weapons:iron_sword', 'weapons:iron_spear',
        'weapons:crossbow', 'gear:shield', 'gear:helmet', 'gear:armor']
    }
  }
};
