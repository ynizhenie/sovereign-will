// Lima, 30.11: a necromancer's staff's light where its stone is drawn, and figures moving with the ground as the camera does
import { test, expect, openGame } from './helpers.mjs';

test('a necromancer\'s staff light is on its stone, in every pose and facing, a settler\'s and an enemy\'s', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const worst = await page.evaluate(() => {
    window.sim.helpers.clearResources();
    unitPictures.on = false; // (drawn straight on the screen: where the stone is drawn is caught as it's drawn)
    isPaused = true;
    dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 20;
    const { makeSettler } = window.sim.helpers;
    const cx = townHall.x + 200, cy = townHall.y + 100;
    camera.x = cx; camera.y = cy;
    const poses = [
      () => {},
      u => { u.isIdle = true; u.idle = { act: 'wander' }; }, // (its staff on its back)
      u => { u.swingT = 0.2; u.swingLen = 0.3; },
      u => { u.swingT = 0.05; u.swingLen = 0.3; },
      u => { u.working = 10; u.workKind = 'raise'; }
    ];
    let most = 0;
    for (const who of ['settler', 'enemy']) for (const set of poses) for (const f of [0, Math.PI / 2, 2.6, Math.PI, -Math.PI / 2]) {
      const u = who === 'settler' ? makeSettler(3, cx, cy, { tool: 'necro_staff', facing: f })
        : Object.assign(createNormalEnemy({ x: cx, y: cy }, 'undead_necromancer'), { facing: f });
      set(u);
      settlers = who === 'settler' ? [u] : []; enemies = who === 'enemy' ? [u] : [];
      let stone = null;
      const arc = ctx.arc;
      ctx.arc = function (x, y, r, ...rest) { if (x === 21 && y === 0 && r === 3.2) stone = this.getTransform().transformPoint({ x, y }); return arc.call(this, x, y, r, ...rest); };
      try { render(); } finally { ctx.arc = arc; }
      const light = getLights().find(l => l.color && l.r === GAME_CONFIG.daytime.staffLightTiles * TILE_SIZE);
      const s = getViewScale(), o = viewOrigin(s);
      if (!stone || !light) return { missing: who };
      most = Math.max(most, Math.hypot(stone.x - (o.x + light.x * s), stone.y - (o.y + light.y * s)) / s);
    }
    return most;
  });
  expect(worst).toBeLessThan(0.5); // (world px; it was up to ~59 off: the light had its own copy of a club's swing)
  expect(errors).toEqual([]);
});

test('a figure moves with the ground as the camera pans: no pixel of shaking against it', async ({ page }) => {
  const errors = await openGame(page);
  await page.click('#play-button');
  const r = await page.evaluate(() => {
    isPaused = true;
    const sx = townHall.x + 700.37, sy = townHall.y + 300.61;
    settlers = [window.sim.helpers.makeSettler(3, sx, sy, { tool: 'axe', facing: 0.4 })]; enemies = [];
    camera.zoom = 1; camera.x = sx - 3.1; camera.y = sy - 2.3;
    const calls = [];
    const drawImage = ctx.drawImage;
    ctx.drawImage = function (...a) {
      const t = this.getTransform(), [dx, dy, dw, dh] = a.length === 9 ? a.slice(5) : a.slice(1);
      calls.push({ src: a[0], n: a.length, x: t.a * dx + t.e, y: t.d * dy + t.f, w: t.a * dw, h: t.d * dh });
      return drawImage.apply(this, a);
    };
    const gaps = [];
    let ground = null;
    try {
      render(); render();
      for (let i = 0; i < 40; i++) {
        camera.x += 0.37 / getViewScale(); camera.y += 0.13 / getViewScale();
        calls.length = 0;
        render();
        const s = getViewScale(), ux = canvas.width / 2 + (sx - camera.x) * s, uy = canvas.height / 2 + (sy - camera.y) * s;
        const near = c => Math.hypot(c.x + c.w / 2 - ux, c.y + c.h / 2 - uy);
        const figure = calls.filter(c => c.n !== 9 && c.w < 400).sort((p, q) => near(p) - near(q))[0];
        ground = ground || calls.find(c => c.n === 9 && c.x <= ux && c.x + c.w >= ux && c.y <= uy && c.y + c.h >= uy)?.src;
        const piece = calls.find(c => c.src === ground);
        if (figure && piece) gaps.push(`${figure.x - piece.x},${figure.y - piece.y}`);
      }
    } finally { ctx.drawImage = drawImage; }
    return { frames: gaps.length, distinct: new Set(gaps).size };
  });
  // (it shook by up to 0.9 px on a fifth to a third of the frames: the ground's pieces and the figures' pictures rounded to
  // whole pixels each at its own moment)
  expect(r).toEqual({ frames: 40, distinct: 1 });
  expect(errors).toEqual([]);
});
