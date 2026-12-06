import { test, expect } from './helpers.mjs';
import { openGame, started } from './helpers.mjs';

// Battles and the editor (#255, a comment on it): a battle's difficulty and orders; the editor's brush, undo
// and redo, clearing and playing a map
const openBattle = async page => {
  await openGame(page);
  await page.evaluate(() => showMenuScreen('home'));
  await page.evaluate(() => showMenuScreen('modes')); await page.click('#mode-battles');
  await page.click('#battle-play');
};
const at = (gx, gy) => ({ x: gx * 30 + 15, y: gy * 30 + 15 });

test('battle difficulty hints describe the opposing side independently of its color (#255)', async ({ page }) => {
  await openBattle(page);
  const place = () => page.evaluate(([p]) => { battle.category = 'units'; battle.preset = 'humans:sword'; battle.lineup = []; battleTap(p.x, p.y); return [enemies[0].maxHp, enemies[0].damage]; }, [at(30, 10)]);
  expect(await place()).toEqual([75, 50]);
  await page.click('[data-dock="battle-settings"]');
  await expect(page.locator('#battle-difficulty-hint')).toHaveText('У противников на 25% меньше здоровья, чем у вашего отряда.');
  await page.locator('[data-battle-difficulty="hard"]:visible').click();
  await expect(page.locator('#battle-difficulty-hint')).toHaveText('У противников столько же здоровья, сколько у вашего отряда.');
  expect(await page.evaluate(() => [enemies[0].maxHp, enemies[0].damage])).toEqual([100, 50]); // (made again at once)
  await page.evaluate(() => { closeSheet(); setBattleCategory('units'); });
  expect(await page.locator('#battle-presets [data-preset="humans:sword"] .tile-cost').innerText()).toContain('100'); // (a tile shows the unit as one of yours, #326)
  expect(await page.evaluate(() => { leaveBattleMode(); return gameDifficulty; })).toBe('normal');
});

test('battles always use automatic combat; the auto-battle option is absent (#255)', async ({ page }) => {
  await openBattle(page);
  await page.click('[data-dock="battle-settings"]');
  await expect(page.locator('[data-battle-auto], #battle-auto')).toHaveCount(0);
  const r = await page.evaluate(([a, b, c]) => {
    battle.preset = 'humans:sword'; battleTap(a.x, a.y); battleTap(b.x, b.y);
    battle.category = 'units'; battle.preset = 'humans:sword'; battleTap(c.x, c.y);
    startBattleFight();
    return { phase: battle.phase, hasAutoFlag: Object.hasOwn(battle, 'auto') };
  }, [at(8, 6), at(8, 18), at(32, 12)]);
  expect(r).toEqual({ phase: 'fight', hasAutoFlag: false });
});

test('the editor: a 5×5 brush; undo and redo; clearing asks first (#255)', async ({ page }) => {
  await openGame(page);
  const r = await page.evaluate(async ([p]) => {
    await startEditor({ cols: 40, rows: 40, generate: false });
    const trees = () => game.trees.length;
    editor.tool = 'tree'; editor.brush = 5;
    editorTap(p.x, p.y);
    const brushed = trees();
    undoEditor();
    const undone = trees();
    redoEditor();
    const redone = trees();
    const asked = clearEditorMap(), cleared = clearEditorMap();
    return { brushed, undone, redone, asked, cleared, left: trees() + naturalRocks.length };
  }, [at(10, 10)]);
  expect(r).toEqual({ brushed: 25, undone: 0, redone: 25, asked: false, cleared: true, left: 0 });
});

test('opening the editor always selects the move tool', async ({ page }) => {
  await openGame(page);
  await page.evaluate(async () => {
    editor.tool = 'tree';
    await startEditor({ cols: 40, rows: 40, generate: false });
  });
  expect(await page.evaluate(() => editor.tool)).toBe('pan');
  await expect(page.locator('#editor-hand')).toHaveClass(/active/);
});

test('the editor\'s Play: saved, then Endless on that map (#255)', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => localStorage.removeItem('sovereign-will-maps'));
  await page.evaluate(async ([p]) => {
    await startEditor({ cols: 30, rows: 30, generate: false });
    editor.tool = 'boulder'; editorTap(p.x, p.y);
    document.getElementById('editor-name').value = 'Play test';
    playEditorMap();
  }, [at(8, 8)]);
  await started(page);
  const r = await page.evaluate(([p]) => {
    return { mode: gameMode, started: gameStarted, cols: COLS, boulder: boulders.some(b => b.x === p.x && b.y === p.y), settlers: settlers.length > 0 };
  }, [at(8, 8)]);
  expect(r).toEqual({ mode: 'endless', started: true, cols: 30, boulder: true, settlers: true });
  expect(errors).toEqual([]);
});
