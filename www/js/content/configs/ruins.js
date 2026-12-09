export const ruinsConfig = {
  ruins: {
    maxCount: 6,
    defaultCount: 4,
    golem: { enemyKey: 'ancient_stone_golem', activationRadiusTiles: 7, strikeDamage: 40, strikeCooldown: 1.2, regenerationPerSecond: 1,
      stunChance: 0.33, stunSeconds: 2 },
    loot: {
      openSeconds: 2,
      equipmentChance: 0.5,
      valuablesChance: 0.5,
      valuableTypeCount: { min: 1, max: 2 },
      valuableAmount: { min: 2, max: 6 },
      coins: { min: 2, max: 5 },
      valuables: ['iron', 'coal', 'leather', 'torches', 'rope', 'arrows'],
      ironEquipment: ['tools:iron_axe', 'tools:iron_pickaxe', 'weapons:iron_sword', 'weapons:iron_spear',
        'weapons:crossbow', 'gear:shield', 'gear:helmet', 'gear:armor']
    }
  }
};
