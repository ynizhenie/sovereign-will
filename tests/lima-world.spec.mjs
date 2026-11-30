import { test, expect, openGame, started } from './helpers.mjs';

// Lima's bugs with how the world is drawn (30.11)

// The shadows' picture is kept while nothing in it changes; in the editor the clock stands still, so it was made again only when
// the view moved: a hall moved or turned into another faction's left its old shadow on the ground
test('in the editor the hall\'s shadow follows the hall when it is moved or becomes another faction\'s', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => newEditorMap(false));
  await started(page);
  const r = await page.evaluate(() => {
    setZoom(getMaxZoom() * 0.5); camera.x = townHall.x + 60; camera.y = townHall.y;
    const frames = n => { for (let i = 0; i < n; i++) render(); };
    // the screen round where the hall stood, as drawn now, and as drawn with the shadows' picture surely made afresh (the view
    // moved a pixel and back)
    const area = () => {
      const s = getViewScale(), x = canvas.width / 2 + (spot.x - 80 - camera.x) * s, y = canvas.height / 2 + (spot.y - 70 - camera.y) * s;
      return Array.from(ctx.getImageData(Math.round(x), Math.round(y), Math.round(160 * s), Math.round(140 * s)).data);
    };
    const same = () => {
      frames(5);
      const now = area();
      camera.x += 1; frames(1); camera.x -= 1; frames(5);
      const fresh = area();
      return now.every((v, i) => v === fresh[i]);
    };
    const spot = { x: townHall.x, y: townHall.y };
    frames(80); // (past the half second the picture is made again for after the map came)
    editor.hallFaction = 'undead';
    const faction = same();
    townHall.x += 120; townHall.y += 30;
    const moved = same();
    return { faction, moved, still: game.pathTick };
  });
  expect(r.faction).toBe(true);
  expect(r.moved).toBe(true);
  expect(errors).toEqual([]);
});

// With WebGL the ground is on the card's canvas, under the game's: a path drawn on the game's canvas lay over the rocks, sand, water,
// bushes and trees there. It goes to the card, between the grass and the rest of the ground
test('with WebGL on, a path is laid on the card between the grass and the sand, water and rock, not over them', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('sovereign-will-gl', 'on'); } catch (e) { /* none */ } });
  const errors = await openGame(page);
  await page.click('#play-button');
  await page.waitForFunction(() => glReady());
  const r = await page.evaluate(() => {
    isPaused = true;
    setZoom(getMaxZoom() * 0.5);
    const frame = () => {
      let onGame = 0;
      const stroke = ctx.stroke;
      ctx.stroke = function (...args) { if (String(ctx.strokeStyle).includes('86, 82, 54')) onGame++; return stroke.apply(this, args); };
      try { render(); } finally { ctx.stroke = stroke; }
      return { onGame, band0: glPoolStats()[0].shown };
    };
    game.pathZones = [];
    for (let i = 0; i < 10; i++) frame();
    const without = frame();
    const g = getGridPos(camera.x, camera.y);
    for (let dx = -5; dx <= 5; dx++) game.pathZones.push({ x: (g.gx + dx) * TILE_SIZE + 15, y: g.gy * TILE_SIZE + 15 });
    game.pathTick += 20;
    const withPath = frame();
    return { without, withPath, shown: isPathTile(camera.x, camera.y) };
  });
  expect(r.shown).toBe(true);
  expect(r.withPath.onGame).toBe(0); // (none of it on the game's canvas)
  expect(r.withPath.band0).toBe(r.without.band0 + 1); // (one layer more on the card's ground)
  expect(errors).toEqual([]);
});

// The card's canvas isn't clipped to the map: its pieces land on the nearest pixel, the map's edge on the game's canvas on the pixel
// inside it, so a pixel of sea showed past the edge round the map (Lima: "visible if you move the camera past the edge")
test('with WebGL on, past the map\'s edge is the dark, with no line of sea along it', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.addInitScript(() => { try { localStorage.setItem('sovereign-will-gl', 'on'); } catch (e) { /* none */ } });
  const errors = await openGame(page);
  await page.click('#play-button');
  await page.waitForFunction(() => glReady());
  for (const corner of ['top-left', 'bottom-right']) {
    const at = await page.evaluate(corner => {
      isPaused = true;
      setZoom(getMinZoom() + (getMaxZoom() - getMinZoom()) * 0.08);
      const s = getViewScale(), far = corner === 'bottom-right';
      // (the edge 0.4 of a pixel past a pixel's edge: the card's pieces rounded out to the pixel beyond, see above)
      camera.x = far ? game.WORLD_WIDTH - 0.6 / s : 0.6 / s; camera.y = far ? game.WORLD_HEIGHT - 0.6 / s : 0.6 / s;
      for (let i = 0; i < 40; i++) render();
      const rect = canvas.getBoundingClientRect(), k = rect.width / canvas.width;
      const ex = canvas.width / 2 + ((far ? game.WORLD_WIDTH : 0) - camera.x) * s, ey = canvas.height / 2 + ((far ? game.WORLD_HEIGHT : 0) - camera.y) * s;
      return { x: rect.left + ex * k, y: rect.top + ey * k, far };
    }, corner);
    // a line across the edge, half way along the screen's side of the map: no bluish pixel (the sea) outside the map
    const y = Math.round(at.far ? at.y - 150 : at.y + 150), x0 = at.far ? Math.floor(at.x) : Math.ceil(at.x) - 6; // (the pixels not wholly in the map)
    const shot = await page.screenshot({ clip: { x: x0, y, width: 6, height: 1 } });
    const pixels = await page.evaluate(async data => {
      const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
      const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
      const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); g.drawImage(image, 0, 0);
      return Array.from(g.getImageData(0, 0, image.width, image.height).data);
    }, shot.toString('base64'));
    for (let i = 0; i < pixels.length; i += 4) expect(pixels[i + 2] - pixels[i], `${corner} x=${x0 + i / 4}`).toBeLessThan(30);
  }
  expect(errors).toEqual([]);
});
