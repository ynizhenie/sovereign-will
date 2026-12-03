import { test } from 'node:test';
import { expect } from './expect.mjs';
import { sim } from './game.mjs';

test('distant buildings influence a narrow base-zone sector, capped by player territory', () => {
  expect(sim.baseZoneReach({})).toEqual({
    farBuildingInfluencesNarrowSector: true,
    radiusCappedAtTerritory: true,
    boundaryInsideTerritory: true,
    beyondBoundaryOutsideTerritory: true
  });
});

test('all player buildings expand territory but active enemy camp territory remains blocked', () => {
  expect(sim.allPlayerBuildingsExpandZoneWithoutClaimingLiveEnemyCamp({})).toEqual({
    allClaim: true,
    whileCampIsAlive: {
      tileExcluded: true,
      maskExcluded: true,
      outsideEdgeStillClaimed: true
    },
    campDestroyed: true,
    enemyZoneRemoved: true,
    formerCampTileClaimed: true,
    formerCampMaskClaimed: true
  });
});
