// The patrol and night-work zone stays narrow around distant buildings and within the player's land.
Object.assign(window.sim, (() => {
  const { start } = window.sim;

  function baseZoneReach({ seed = 'base-zone-reach' } = {}) {
    game.mapSettings = { cols: 128, rows: 128 };
    start(seed);
    game.gameMode = 'endless';
    game.enemyCamp = null;
    game.enemyCamps = [];
    buildings.length = 0;
    buildings.push({
      x: townHall.x + 18 * TILE_SIZE, y: townHall.y, side: 'blue', type: 'warehouse'
    });

    const alongBuilding = baseRadiusToward(0, TILE_SIZE);
    const offAxis = baseRadiusToward(Math.PI / 12, TILE_SIZE);
    const camp = { x: townHall.x + 16 * TILE_SIZE, y: townHall.y, radius: 2 };
    game.enemyCamp = camp;
    game.enemyCamps = [camp];
    const capped = baseRadiusToward(0, TILE_SIZE);
    const boundary = { x: townHall.x + capped + TILE_SIZE, y: townHall.y };

    return {
      farBuildingInfluencesNarrowSector: alongBuilding > 15 * TILE_SIZE && offAxis <= 5 * TILE_SIZE,
      radiusCappedAtTerritory: capped < alongBuilding,
      boundaryInsideTerritory: inTerritory(boundary.x, boundary.y),
      beyondBoundaryOutsideTerritory: !inTerritory(boundary.x + TILE_SIZE, boundary.y)
    };
  }

  function allPlayerBuildingsExpandZoneWithoutClaimingLiveEnemyCamp({ seed = 'all-buildings-respect-camp-zone' } = {}) {
    game.mapSettings = { cols: 128, rows: 128 };
    start(seed);
    game.gameMode = 'endless';
    game.buildings = [];
    game.enemyCamps = [];
    game.enemyCamp = null;
    const hall = getGridPos(townHall.x, townHall.y);
    const building = { gx: hall.gx + 24, gy: hall.gy };
    const camp = {
      id: 900,
      x: (hall.gx + 27) * TILE_SIZE + 15,
      y: hall.gy * TILE_SIZE + 15,
      radius: 2
    };
    game.enemyCamps = [camp];
    game.enemyCamp = camp;
    game.raidCampId = camp.id;
    const campIndex = hall.gy * game.COLS + hall.gx + 27;
    const formerlySkippedTypes = [
      'wall_wood', 'wall_stone', 'door', 'iron_door', 'spikes', 'iron_trap',
      'torch', 'wheat', 'sapling', 'apple_sapling'
    ];
    const allClaim = formerlySkippedTypes.every(type => {
      game.buildings = [{
        x: building.gx * TILE_SIZE + 15,
        y: building.gy * TILE_SIZE + 15,
        side: 'blue',
        type
      }];
      return inTerritory((hall.gx + 30) * TILE_SIZE + 15, camp.y);
    });
    const whileCampIsAlive = {
      tileExcluded: !inTerritory(camp.x, camp.y),
      maskExcluded: getTerritoryMask()[campIndex] === 0,
      outsideEdgeStillClaimed: inTerritory((hall.gx + 30) * TILE_SIZE + 15, camp.y)
    };
    game.gameStarted = true;
    game.enemyTents = [];
    tickRaidCamp(0);
    return {
      allClaim,
      whileCampIsAlive,
      campDestroyed: game.enemyCamps.length === 0 && game.enemyCamp === null,
      enemyZoneRemoved: !inEnemyTerritory(camp.x, camp.y),
      formerCampTileClaimed: inTerritory(camp.x, camp.y),
      formerCampMaskClaimed: getTerritoryMask()[campIndex] === 1
    };
  }

  return { baseZoneReach, allPlayerBuildingsExpandZoneWithoutClaimingLiveEnemyCamp };
})());
