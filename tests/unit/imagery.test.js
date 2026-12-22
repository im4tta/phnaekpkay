import { expect, test } from 'vitest';
import { brightnessScore, recentScene, mosaicTile } from '../../src/lib/imagery.js';
import { sanitizeProject, NASA_LAYERS } from '../../src/lib/project.js';

const now = Date.parse('2026-01-01T01:00Z');
const sensor = 'VIIRS_NOAA20_CorrectedReflectance_TrueColor';

test('rejects missing coverage and scores bright neutral pixels', () => {
  expect(brightnessScore([0,0,0,255])).toBeNull();
  expect(brightnessScore([255,255,255,0])).toBeNull();
  expect(brightnessScore([200,201,202,255, 55,150,90,255])).toBe(0.5);
});

test('prefers the newest likely clear date, crossing the year boundary', async () => {
  const scores = [null, 0.7, 0.11, 0, 0];
  const scene = await recentScene([sensor], 0, 90, url => {
    expect(url).toContain('/' + sensor + '/default/');
    expect(url).toMatch(/GoogleMapsCompatible_Level9\/9\/256\/384\.jpg$/);
    return scores.shift();
  }, now);
  expect(scene.date).toBe('2025-12-30');
  expect(scores).toHaveLength(2);
});

test('falls back to least bright usable day or no result within seven days', async () => {
  const scores = [0.6, 0.5, null, 0.5, null, 0.7, 0.8, 0];
  expect((await recentScene([sensor], 10, 20, () => scores.shift(), now)).date).toBe('2025-12-31');
  expect(scores).toHaveLength(1);
  expect(await recentScene([sensor], 10, 20, () => null, now)).toBeNull();
});

test('import preserves supported sources and rejects arbitrary tile path segments', () => {
  const map = (mosaicYear, nasaLayer) => sanitizeProject({ version:1, images:[], map:{provider:'eox', mosaicYear, nasaLayer} }).map;
  expect(NASA_LAYERS).toContain(sensor);
  expect(map('2023', sensor)).toMatchObject({provider:'eox', mosaicYear:'2023', nasaLayer:sensor});
  expect(map('../', '../')).toMatchObject({mosaicYear:'2025', nasaLayer:null});
  expect(mosaicTile('2023', 12, 34, 56)).toContain('s2cloudless-2023_3857/default/g/12/56/34.jpg');
});

test('checks every sensor before choosing the clearest recent observation', async () => {
  const scores = [null, 0.6, 0.4, 0.9, null, 0.12, null, 0.5, 0.04, 0.7];
  const result = await recentScene(NASA_LAYERS, 12, 103, () => scores.shift(), now);
  expect(result).toEqual({ layer: NASA_LAYERS[3], date: '2025-12-31', score: 0.04 });
  expect(scores).toHaveLength(0);
});
