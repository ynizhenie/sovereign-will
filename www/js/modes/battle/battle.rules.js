// The fight: started, called off, and over when a side has nobody left

import { t } from '../../engine/platform/index.js';
import { game, rand } from '../../engine/world/index.js';
import { showNotification } from '../../ui/index.js';
import { BATTLE_RESULT_SECONDS, battle, resetBattleUnits } from './battle.setup.js';
import { renderBattlePanel, updateBattleTop } from './battle.panel.js';

let fightStartProgression = null;

function captureFightStartProgression() {
  fightStartProgression = new Map(battle.lineup.filter(entry => !entry.building).map(entry => [entry, {
    level: entry.level,
    experience: entry.experience,
    progression: entry.progression ? { ...entry.progression } : undefined
  }]));
}

function restoreFightStartProgression() {
  if (!fightStartProgression) return;
  for (const [entry, initial] of fightStartProgression) {
    if (!battle.lineup.includes(entry)) continue;
    if (initial.level === undefined) delete entry.level;
    else entry.level = initial.level;
    if (initial.experience === undefined) delete entry.experience;
    else entry.experience = initial.experience;
    if (initial.progression) entry.progression = { ...initial.progression };
    else delete entry.progression;
  }
  fightStartProgression = null;
}

// Stop a fight and put the line-up back as it was placed
export function cancelBattleFight() {
  if (battle.phase !== 'fight' && battle.phase !== 'result') return;
  battle.phase = 'setup';
  battle.winner = null;
  battle.resultTimer = 0;
  restoreFightStartProgression();
  game.settlers.forEach(s => { s.isPossessed = false; });
  resetBattleUnits(true);
  renderBattlePanel();
}

export function startBattleFight() {
  if (battle.phase !== 'setup' || game.settlers.length === 0 || game.enemies.length === 0) {
    showNotification(t('battle.needBoth'), true);
    return;
  }
  for (const unit of [...game.settlers, ...game.enemies]) unit.battleAttackSpeed = 0.9 + rand() * 0.2;
  captureFightStartProgression();
  battle.phase = 'fight';
  renderBattlePanel();
}

function activeBattleUnits(units) {
  return units.filter(unit => unit.hp > 0 && !(unit.ghostly && unit.ghostGone > 0));
}

// Called every update in battle mode: the fight ends when a side has nobody left
export function updateBattle(dt) {
  updateBattleTop();
  if (battle.phase === 'fight') {
    const settlers = activeBattleUnits(game.settlers), enemies = activeBattleUnits(game.enemies);
    if (settlers.length === 0 || enemies.length === 0) {
      battle.winner = settlers.length > 0 ? 'green' : enemies.length > 0 ? 'red' : 'draw';
      battle.phase = 'result';
      battle.resultTimer = BATTLE_RESULT_SECONDS;
    }
  } else if (battle.phase === 'result') {
    battle.resultTimer -= dt;
    if (battle.resultTimer <= 0) {
      battle.phase = 'setup';
      battle.winner = null;
      restoreFightStartProgression();
      resetBattleUnits(true);
      renderBattlePanel();
    }
  }
}
