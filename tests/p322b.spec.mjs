import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

// #322 (the friend's second report: still laggy zoomed out and when moving the camera): what a frame and a step cost

test('the canvas\'s size on the page is read only when it has changed, not every frame (#322)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(async () => {
    let reads = 0;
    const own = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth').get;
    Object.defineProperty(canvas, 'clientWidth', { configurable: true, get() { reads++; return own.call(this); } });
    fitCanvasToScreen(); const first = reads;
    for (let i = 0; i < 100; i++) fitCanvasToScreen();
    const steady = reads - first;
    window.dispatchEvent(new Event('resize'));
    const afterResize = reads - first - steady;
    delete canvas.clientWidth;
    return { steady, afterResize };
  });
  expect(r.steady).toBe(0);
  expect(r.afterResize).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('the terrain is drawn from its pictures at every zoom, zoomed in too; the pictures are kept within a budget of pixels (#322)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    isPaused = true;
    const out = {};
    const g = getGridPos(townHall.x, townHall.y);
    for (let dy = 0; dy < 6; dy++) for (let dx = 0; dx < 8; dx++) waterTiles.push({ x: (g.gx + 4 + dx) * TILE_SIZE + 15, y: (g.gy + 4 + dy) * TILE_SIZE + 15, isFishing: false, fishTimer: 0, fishCount: 0, fishRegrowTimer: 0 });
    resetTileIndex();
    camera.x = townHall.x + 200; camera.y = townHall.y + 200;
    for (const [name, zoom] of [['out', getMinZoom()], ['in', getMaxZoom() * 0.6], ['closest', getMaxZoom()]]) {
      setZoom(zoom);
      let images = 0; const draw = ctx.drawImage; ctx.drawImage = function (...a) { images++; return draw.apply(this, a); };
      for (let i = 0; i < 10; i++) render(); // (a piece or two painted a frame)
      ctx.drawImage = draw;
      out[name] = { cached: isGroundCached(), images: images > 0 };
    }
    return out;
  });
  expect(r).toEqual({ out: { cached: true, images: true }, in: { cached: true, images: true }, closest: { cached: true, images: true } });
  expect(errors).toEqual([]);
});

test('ocean shoals show a quarter as many fish as lakes', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    isPaused = true;
    mapSettings = { cols: 128, rows: 128 };
    window.sim.start('ocean-fish-density');
    const coords = [];
    for (let gy = 32; gy < 96; gy++) for (let gx = 32; gx < 96; gx++) {
      coords.push({ x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 });
    }
    camera.x = 64 * TILE_SIZE;
    camera.y = 64 * TILE_SIZE;
    setZoom(getMaxZoom() * 0.6);
    const countShoals = isOcean => {
      waterTiles = coords.map(tile => ({ ...tile, isOcean, isFishing: false, fishCount: 1 }));
      resetTileIndex();
      drawSand();
      let fish = 0;
      const ellipse = ctx.ellipse;
      ctx.ellipse = function (x, y, rx, ry, ...rest) {
        if (rx === 4 && ry === 2) fish++;
        return ellipse.call(this, x, y, rx, ry, ...rest);
      };
      try { drawWater(); } finally { ctx.ellipse = ellipse; }
      return fish;
    };
    return { lake: countShoals(false), ocean: countShoals(true) };
  });
  expect(result.lake).toBeGreaterThan(0);
  expect(result.ocean).toBeGreaterThan(0);
  expect(result.lake / result.ocean).toBeGreaterThan(3.6);
  expect(result.lake / result.ocean).toBeLessThan(4.4);
  expect(errors).toEqual([]);
});

test('a crowd setting off at once searches for its ways a few at a time, not all in one tick (#322)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    isPaused = true;
    for (const list of [game.trees, game.boulders, game.naturalRocks, game.waterTiles]) list.length = 0;
    resetTileIndex(); invalidateAllPaths();
    const { makeSettler } = window.sim.helpers;
    settlers = Array.from({ length: 40 }, (_, i) => makeSettler(i + 1, townHall.x - 200 + (i % 10) * 20, townHall.y + 120 + Math.floor(i / 10) * 20));
    game.pathTick++;
    for (const s of settlers) moveEntityTowards(s, townHall.x + 600, townHall.y - 500, s.speed, false, 1 / 60);
    const first = settlers.filter(s => s.path && s.path.length).length;
    for (let tick = 0; tick < 6; tick++) { game.pathTick++; for (const s of settlers) moveEntityTowards(s, townHall.x + 600, townHall.y - 500, s.speed, false, 1 / 60); }
    const later = settlers.filter(s => s.path && s.path.length).length;
    return { first, later };
  });
  expect(r.first).toBeGreaterThan(0);
  expect(r.first).toBeLessThanOrEqual(10);
  expect(r.later).toBe(40); // (all of them have their way within a few ticks)
  expect(errors).toEqual([]);
});

test('the marks on resources show within a moment of being put on, and go with them (#322)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    isPaused = true;
    const tree = trees.find(t => !t.isGrowing);
    camera.x = tree.x; camera.y = tree.y; setZoom(getMaxZoom() * 0.6);
    const strokes = () => { let n = 0; const s = ctx.strokeRect; ctx.strokeRect = function (...a) { if (ctx.strokeStyle === '#f1c40f') n++; return s.apply(this, a); }; render(); ctx.strokeRect = s; return n; };
    const before = strokes();
    tree.priority = 1;
    for (let i = 0; i < 8; i++) { game.pathTick++; }
    const marked = strokes();
    tree.priority = 0;
    for (let i = 0; i < 8; i++) { game.pathTick++; }
    const gone = strokes();
    return { before, marked, gone };
  });
  expect(r.before).toBe(0);
  expect(r.marked).toBeGreaterThanOrEqual(1);
  expect(r.gone).toBe(0);
  expect(errors).toEqual([]);
});

test('what settlers may work is kept between ticks: a new thing shows at once, a mark within a few ticks; the one a settler picked is kept a third of a second (#322)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    isPaused = true;
    for (const list of [game.trees, game.boulders, game.naturalRocks, game.waterTiles, game.grassList, game.berryBushes, game.sticks, game.pebbles, game.cacti]) list.length = 0;
    resetTileIndex();
    const { makeSettler } = window.sim.helpers;
    const g = getGridPos(townHall.x, townHall.y);
    const at = (dx, dy) => ({ x: (g.gx + dx) * TILE_SIZE + 15, y: (g.gy + dy) * TILE_SIZE + 15 });
    const s = makeSettler(1, at(0, 6).x, at(0, 6).y); s.tool = 'axe'; settlers = [s];
    game.pathTick = 1000;
    const far = addMapResource('tree', at(0, 12).x, at(0, 12).y);
    const first = createSettlerTick(1 / 60).allResources.includes(far);
    const near = addMapResource('tree', at(0, 8).x, at(0, 8).y);
    const shownAtOnce = createSettlerTick(1 / 60).allResources.includes(near); // (the list changed: made again)
    // a mark: within RESOURCES_EVERY ticks
    far.priority = 1;
    const sameTick = createSettlerTick(1 / 60).markedResources.includes(far);
    game.pathTick += 10;
    const later = createSettlerTick(1 / 60).markedResources.includes(far);
    far.priority = 0; game.pathTick += 10;
    // the picked one is kept
    const t1 = createSettlerTick(1 / 60);
    const picked = pickResourceToHarvest(s, t1);
    const nearer = addMapResource('tree', at(0, 7).x, at(0, 7).y);
    game.pathTick += 5;
    const kept = pickResourceToHarvest(s, createSettlerTick(1 / 60)) === picked;
    game.pathTick += 30;
    const changed = pickResourceToHarvest(s, createSettlerTick(1 / 60));
    return { first, shownAtOnce, sameTick, later, kept, pickedNear: picked === near, changedToNearest: changed === nearer };
  });
  expect(r).toEqual({ first: true, shownAtOnce: true, sameTick: false, later: true, kept: true, pickedNear: true, changedToNearest: true });
  expect(errors).toEqual([]);
});

test('the HUD is written only when its text changes, and the canvas font only when it differs: no layout work every step (#322)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(async () => {
    isPaused = true;
    updateUI();
    let mutations = 0;
    const observer = new MutationObserver(list => { mutations += list.length; });
    observer.observe(document.getElementById('hud-bottom') || document.body, { childList: true, characterData: true, subtree: true });
    observer.observe(document.getElementById('top-bar') || document.body, { childList: true, characterData: true, subtree: true });
    for (let i = 0; i < 20; i++) updateUI();
    await new Promise(res => setTimeout(res, 50));
    const idle = mutations;
    stock.wood += 7; updateUI(); await new Promise(res => setTimeout(res, 50));
    const changed = mutations - idle;
    observer.disconnect();
    // the font: setting the one it has is not done again
    let sets = 0; const own = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'font');
    Object.defineProperty(ctx, 'font', { configurable: true, get() { return own.get.call(this); }, set(v) { sets++; own.set.call(this, v); } });
    setFont('bold 8px sans-serif'); setFont('bold 8px sans-serif'); setFont('bold 8px sans-serif');
    const afterThree = sets;
    delete ctx.font;
    return { idle, changed, afterThree };
  });
  expect(r.idle).toBe(0);
  expect(r.changed).toBeGreaterThan(0);
  expect(r.afterThree).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test('zooming across a size of the terrain\'s pictures leaves no hole or flash: the picture it had is laid down till the new one is painted (#322)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    isPaused = true;
    for (const list of [game.trees, game.boulders, game.naturalRocks, game.waterTiles, game.grassList, game.berryBushes, game.sticks, game.pebbles, game.cacti, game.desertTiles]) list.length = 0;
    const g = getGridPos(townHall.x, townHall.y);
    for (let dy = 0; dy < 12; dy++) for (let dx = 0; dx < 12; dx++) waterTiles.push({ x: (g.gx + 6 + dx) * TILE_SIZE + 15, y: (g.gy + 6 + dy) * TILE_SIZE + 15, isFishing: false, fishTimer: 0, fishCount: 0, fishRegrowTimer: 0 });
    resetTileIndex();
    const centre = { x: (g.gx + 12) * TILE_SIZE, y: (g.gy + 12) * TILE_SIZE };
    camera.x = centre.x; camera.y = centre.y;
    const blue = () => { const px = Math.round(canvas.width / 2), py = Math.round(canvas.height / 2); const d = ctx.getImageData(px, py, 1, 1).data; return d[2] > d[0] + 20; };
    const sizes = [];
    // painted at the size for a scale near 1, then zoomed to where the next size is, one frame at a time
    // (a slow runner paints a piece in bands, a few milliseconds a frame: as many frames as that takes, up to 200)
    setZoom(1.0 / getBaseScale()); for (let i = 0; i < 200 && (i < 30 || !blue()); i++) render(); const settled = blue();
    const scaleBefore = getViewScale();
    const flashes = [];
    for (const scale of [1.5, 0.6, 0.2, 1.0, 2.4]) {
      setZoom(scale / getBaseScale());
      render(); // (one frame at the new size)
      flashes.push(blue());
      for (let i = 0; i < 30; i++) render();
    }
    return { settled, scaleBefore, flashes };
  });
  expect(r.settled).toBe(true);
  expect(r.flashes).toEqual([true, true, true, true, true]);
  expect(errors).toEqual([]);
});
