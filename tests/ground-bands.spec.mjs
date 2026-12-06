import { test, expect, openGame } from './helpers.mjs';

// A ground piece painted in bands (a phone paints one a few milliseconds a frame) is the picture painted whole: a band
// ending part way down a pixel left that row half covered by both bands, a thin dark line across the water and the
// savanna (Lima, 23.11, 3)
test.use({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 2 });
test('ground pieces painted in bands of a part of a pixel have no see-through rows', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => window.sim.start('bands-rows'));
  const rows = () => page.evaluate(() => {
    const out = {};
    for (const layer of ['grass', 'terrain']) for (const [key, p] of chunkPictures(layer)) {
      const d = p.canvas.getContext('2d').getImageData(p.pad, p.pad, p.pw, p.ph).data;
      out[`${layer}${key}`] = Array.from({ length: p.ph }, (_, y) => {
        let alpha = 0;
        for (let x = 0; x < p.pw; x++) alpha += d[(y * p.pw + x) * 4 + 3];
        return alpha;
      });
    }
    return out;
  });
  const painted = () => page.waitForFunction(() => chunkPictures('grass').size > 0 && chunkStats().holes === 0 && chunkStats().pending === 0);
  await page.evaluate(() => { chunkBands.always = true; chunkBands.rows = 37.3; newWorldEpoch(); });
  await page.waitForTimeout(300);
  await painted();
  const banded = await rows();
  await page.evaluate(() => { chunkBands.always = false; chunkBands.rows = 0; newWorldEpoch(); });
  await page.waitForTimeout(300);
  await painted();
  const whole = await rows();
  const keys = Object.keys(banded).filter(key => whole[key] && whole[key].length === banded[key].length);
  expect(keys.length).toBeGreaterThan(2);
  // (a see-through row is short across its whole width; a rock's rounded corner on a band's edge comes out a shade
  // fainter in Chrome, the band's clip over the corner's, a few pixels in all: not that)
  const short = keys.flatMap(key => banded[key].map((alpha, y) => ({ key, y, px: (whole[key][y] - alpha) / 255, of: whole[key][y] / 255 }))
    .filter(row => row.px > 4 && row.px > row.of * 0.05));
  expect(short).toEqual([]);
});
