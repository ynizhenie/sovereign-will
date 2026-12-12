import { test, expect } from './helpers.mjs';
import { openGame } from './helpers.mjs';

// The friend's #308: weather
test('the weather changes by spells, comes on and goes off; rain waters the crops and burns the fires faster; the wind sways the grass; every kind drawn (#308)', async ({ page }) => {
  const errors = await openGame(page);
  await page.fill('#seed-input', 'weather-spells-and-effects');
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    const kinds = new Set(), levels = new Set();
    for (let s = 0; s < 7200; s++) { tickWeather(1); kinds.add(weather.kind); levels.add(Math.round(weather.level * 10)); }
    // rain: crops grow as if watered, a fire burns faster
    const grow = wet => {
      weather = { ...weather, kind: wet ? 'rain' : 'clear', level: wet ? 1 : 0, left: 999 };
      const plot = { x: 0, y: 0, growth: 0 }; farmPlots = [plot];
      for (let f = 0; f < 60 * 5; f++) { update(1 / 60); waveTimer = 999; }
      return plot.growth;
    };
    const dry = grow(false), wet = grow(true);
    const fire = { type: 'campfire', x: townHall.x + 90, y: townHall.y, fuelLeft: 5 }; buildings.push(fire);
    tickCampfires(6);
    const burntWet = 5 - fire.fuelLeft;
    weather = { ...weather, kind: 'clear', level: 0 }; fire.fuelLeft = 5; tickCampfires(6);
    const burntDry = 5 - fire.fuelLeft;
    weather = { ...weather, wind: 1, windAngle: 0 };
    const sways = new Set(Array.from({ length: 20 }, (_, i) => Math.round(windSway(i * 37, 0, 10, 0) * 10)));
    isPaused = true;
    for (const kind of ['rain', 'fog', 'storm']) {
      weather = { ...weather, kind, level: 1, flash: kind === 'storm' ? 1 : 0, bolt: { x: 0.5, seed: 7 } };
      setZoom(99); render(); setZoom(-99); render();
    }
    return { kinds: [...kinds].sort(), ramps: levels.size > 3, wetGrows: wet > dry * 1.2, wetBurns: burntWet > burntDry * 1.2, sways: sways.size > 3 };
  });
  expect(r.kinds.length).toBeGreaterThanOrEqual(3);
  expect(r).toMatchObject({ ramps: true, wetGrows: true, wetBurns: true, sways: true });
  expect(errors).toEqual([]);
});

test('weather spells use their duration ranges and consecutive limits', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    setStartingWeather('clear');
    const sequence = [weather.kind], durations = [{ kind: weather.kind, seconds: weather.left }];
    for (let i = 0; i < 200; i++) {
      weather.left = 0;
      tickWeather(0);
      sequence.push(weather.kind);
      durations.push({ kind: weather.kind, seconds: weather.left });
    }
    const maxRuns = { clear: 0, rain: 0, fog: 0, storm: 0 };
    let previous = null, run = 0;
    for (const kind of sequence) {
      run = kind === previous ? run + 1 : 1;
      previous = kind;
      maxRuns[kind] = Math.max(maxRuns[kind] || 0, run);
    }
    const durationsValid = durations.every(({ kind, seconds }) =>
      kind === 'clear' ? seconds >= 300 && seconds <= 600 : seconds >= 180 && seconds <= 360);
    return { durationsValid, maxClear: maxRuns.clear, maxRain: maxRuns.rain, maxFog: maxRuns.fog, maxStorm: maxRuns.storm };
  });
  expect(result.durationsValid).toBe(true);
  expect(result.maxClear).toBeLessThanOrEqual(5);
  expect(result.maxRain).toBeLessThanOrEqual(2);
  expect(result.maxFog).toBeLessThanOrEqual(2);
  expect(result.maxStorm).toBeLessThanOrEqual(2);
});

test('wind turns gradually, can calm, and follows the Endless weather setting', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    const old = { mode: game.gameMode, enabled: game.weatherEnabled, weather };
    game.gameMode = 'battle';
    game.weatherEnabled = true;
    weather = { ...weather, kind: 'rain', level: 1, left: 100, wind: 0.6, windTo: 0.6, windAngle: 0, windAngleTo: Math.PI / 2, windTurnIn: 20, windSpeedIn: 20 };
    tickWeather(1);
    const angle = weather.windAngle;
    weather.windAngle = 0;
    const east = windVector(30, 40, 20, 1).x;
    weather.windAngle = Math.PI;
    const west = windVector(30, 40, 20, 1).x;
    weather.wind = 1; weather.windTo = 0; weather.windSpeedIn = 10;
    tickWeather(1);
    const calming = weather.wind > 0 && weather.wind < 1;
    game.gameMode = 'endless';
    game.weatherEnabled = false;
    const disabledWind = windNow().wind;
    game.gameMode = old.mode;
    game.weatherEnabled = old.enabled;
    weather = old.weather;
    return { smoothTurn: angle > 0 && angle < Math.PI / 2, direction: east > 0 && west < 0, calming, disabledWind };
  });
  expect(result).toMatchObject({ smoothTurn: true, direction: true, calming: true, disabledWind: 0 });
});

test('starting wind varies, favors a light breeze, and reaches menu scenes', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(() => {
    const old = { mode: game.gameMode, weather };
    const starts = [];
    for (let i = 0; i < 24; i++) {
      setStartingWeather('clear');
      starts.push({ speed: weather.wind, direction: weather.windAngle });
    }
    game.gameMode = 'menu';
    setMenuWind();
    const menuStart = windNow().wind;
    weather.wind = 0;
    weather.windTo = 0.4;
    weather.windSpeedIn = 10;
    tickWeather(1);
    const menuWindMoves = windNow().wind > 0;
    const menuStaysClear = getWeather().kind === 'clear' && rainLevel() === 0;
    game.gameMode = old.mode;
    weather = old.weather;
    return {
      mostlyLight: starts.filter(start => start.speed < 0.285).length > starts.length / 2,
      variedDirections: new Set(starts.map(start => Math.round(start.direction * 100))).size > 1,
      menuStartsWithWind: menuStart > 0,
      menuWindMoves,
      menuStaysClear
    };
  });
  expect(result).toMatchObject({ mostlyLight: true, variedDirections: true, menuStartsWithWind: true, menuWindMoves: true, menuStaysClear: true });
});

test('heavy wind cannot make rain streaks rise', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const streaksFall = await page.evaluate(() => {
    const previous = { mode: game.gameMode, weather };
    game.gameMode = 'battle';
    weather = { ...weather, kind: 'storm', level: 1, wind: 20, windAngle: Math.PI / 2, flash: 0 };
    const segments = [];
    let startY;
    const moveTo = ctx.moveTo, lineTo = ctx.lineTo;
    ctx.moveTo = function (x, y) { startY = y; return moveTo.call(this, x, y); };
    ctx.lineTo = function (x, y) { segments.push(y - startY); return lineTo.call(this, x, y); };
    try { drawWeatherScreen(); } finally {
      ctx.moveTo = moveTo;
      ctx.lineTo = lineTo;
      game.gameMode = previous.mode;
      weather = previous.weather;
    }
    return segments.length > 0 && segments.every(length => length > 0);
  });
  expect(streaksFall).toBe(true);
});

test('rain rings are batched and thin out as the camera zooms out', async ({ page }) => {
  await openGame(page);
  await page.click('#play-button');
  const result = await page.evaluate(() => {
    const previous = { water: game.waterTiles, weather, zoom: camera.zoom, paused: isPaused, mode: game.gameMode };
    const proto = Path2D.prototype, pathMoveTo = proto.moveTo, pathEllipse = proto.ellipse, stroke = ctx.stroke;
    const subpaths = new WeakMap();
    let ellipses = 0, strokes = 0, connectedRings = 0;
    try {
      setZoom(getMaxZoom());
      const view = getViewRect();
      const tiles = [];
      for (let y = Math.max(0, Math.ceil(view.y0 / TILE_SIZE) * TILE_SIZE); y <= Math.min(game.WORLD_HEIGHT, view.y1); y += TILE_SIZE) {
        for (let x = Math.max(0, Math.ceil(view.x0 / TILE_SIZE) * TILE_SIZE); x <= Math.min(game.WORLD_WIDTH, view.x1); x += TILE_SIZE) {
          tiles.push({ x, y });
        }
      }
      game.waterTiles = tiles;
      game.gameMode = 'battle';
      weather = { ...weather, kind: 'rain', level: 1, wind: 0 };
      isPaused = true;
      proto.moveTo = function (x, y) { subpaths.set(this, [x, y]); return pathMoveTo.call(this, x, y); };
      proto.ellipse = function (x, y, radiusX, radiusY, ...args) {
        ellipses++;
        const start = subpaths.get(this);
        if (!start || start[0] !== x + radiusX || start[1] !== y) connectedRings++;
        subpaths.delete(this);
        return pathEllipse.call(this, x, y, radiusX, radiusY, ...args);
      };
      ctx.stroke = function (...args) { strokes++; return stroke.apply(this, args); };
      drawWeatherWorld();
      const close = { ellipses, strokes };
      ellipses = 0; strokes = 0;
      setZoom(0.8 / getBaseScale());
      drawWeatherWorld();
      return { close, far: { ellipses, strokes }, connectedRings, zoomedOut: getViewScale() < 0.9 };
    } finally {
      proto.moveTo = pathMoveTo;
      proto.ellipse = pathEllipse;
      ctx.stroke = stroke;
      game.waterTiles = previous.water;
      weather = previous.weather;
      camera.zoom = previous.zoom;
      isPaused = previous.paused;
      game.gameMode = previous.mode;
    }
  });
  expect(result.zoomedOut).toBe(true);
  expect(result.close.ellipses).toBeGreaterThan(0);
  expect(result.far.ellipses).toBeLessThan(result.close.ellipses);
  expect(result.close.strokes).toBeLessThanOrEqual(14);
  expect(result.connectedRings).toBe(0);
});

test('wind leaves start in the crown and settle below the tree', async ({ page }) => {
  await openGame(page);
  const result = await page.evaluate(async () => {
    window.sim.start('wind-leaf-settle');
    const previous = { mode: game.gameMode, paused: isPaused, weather, trees: game.trees };
    game.gameMode = 'battle';
    isPaused = true;
    weather = { ...weather, kind: 'storm', level: 1, wind: 1.2, windAngle: 0, flash: 0 };
    const view = getViewRect(60), time = animationTime();
    let canopy = null, grounded = null;
    for (let x = Math.floor((view.x0 + view.x1) / 2) - 150; x <= (view.x0 + view.x1) / 2 + 150; x += 3) {
      for (let y = Math.floor((view.y0 + view.y1) / 2) - 150; y <= (view.y0 + view.y1) / 2 + 150; y += 3) {
        const seed = tileVariantHash(Math.round(x), Math.round(y));
        const interval = 7 + (seed % 31) / 10, phase = ((seed >>> 8) / 0x1000000) * interval;
        const age = (time + phase) % interval, sourceOffset = (seed >>> 4) % 25 - 12;
        if (!canopy && age < 0.06 && Math.abs(sourceOffset) <= 5) canopy = { x, y };
        if (!grounded && age > 3 && age < interval - 1) grounded = { x, y };
        if (canopy && grounded) break;
      }
      if (canopy && grounded) break;
    }

    const positions = [];
    let capture = false;
    const translate = ctx.translate;
    ctx.translate = function (x, y) {
      if (capture) positions.push({ x, y });
      return translate.call(this, x, y);
    };
    const drawLeaf = () => {
      positions.length = 0;
      capture = true;
      try { drawWindLeaves(); } finally { capture = false; }
      return positions[0] || null;
    };
    try {
      if (!canopy || !grounded) return { foundBoth: false };
      game.trees = [{ ...canopy, isGrowing: false, fallen: false }];
      const onCanopy = drawLeaf();
      game.trees = [{ ...grounded, isGrowing: false, fallen: false }];
      const first = drawLeaf();
      await new Promise(resolve => setTimeout(resolve, 550));
      const second = drawLeaf();
      return {
        foundBoth: true,
        startsInCrown: !!onCanopy && Math.abs(onCanopy.x - canopy.x) < 10,
        landsBelowTrunk: !!first && first.y > grounded.y + 13,
        restsInPlace: !!first && !!second && Math.hypot(first.x - second.x, first.y - second.y) < 0.1
      };
    } finally {
      ctx.translate = translate;
      game.gameMode = previous.mode;
      isPaused = previous.paused;
      weather = previous.weather;
      game.trees = previous.trees;
    }
  });
  expect(result).toEqual({ foundBoth: true, startsInCrown: true, landsBelowTrunk: true, restsInPlace: true });
});

test('fog drifts and changes shape as a mottled pale veil (#308)', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const texture = await page.evaluate(async () => {
    weather = { ...weather, kind: 'fog', level: 1, wind: 0.3 };
    isPaused = true;
    const sample = () => {
      let alpha = null;
      const positions = [];
      const draw = ctx.drawImage;
      ctx.drawImage = function (...args) {
        const source = args[0];
        if (source.width === 128 && source.height === 128 && args[3] === 900 && args[4] === 900) {
          if (alpha === null) alpha = source.getContext('2d').getImageData(0, 0, 128, 128).data.filter((_, i) => i % 4 === 3);
          positions.push([args[1], args[2]]);
        }
        return draw.apply(this, args);
      };
      try { render(); } finally { ctx.drawImage = draw; }
      return { alpha, positions };
    };
    const first = sample();
    await new Promise(resolve => setTimeout(resolve, 600));
    const second = sample();
    if (!first.alpha || !second.alpha) return null;
    const values = new Set(first.alpha);
    return {
      clear: first.alpha.some(value => value === 0),
      covered: first.alpha.some(value => value > 0),
      shades: values.size,
      moved: first.positions[0][0] !== second.positions[0][0] || first.positions[0][1] !== second.positions[0][1],
      reshaped: first.alpha.some((value, index) => value !== second.alpha[index])
    };
  });
  expect(texture).toMatchObject({ clear: true, covered: true, moved: true, reshaped: true });
  expect(texture.shades).toBeGreaterThan(8);
  expect(errors).toEqual([]);
});
