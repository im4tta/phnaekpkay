import { test, expect } from '@playwright/test';
import { openDrawer, watchPage, expectNoProblems } from './helpers.js';

test('searches recent NASA imagery and captures an annual EOX mosaic without keys', async ({ page }) => {
  const watcher = await watchPage(page);
  await page.goto('/');
  const tile = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#416342';
    ctx.fillRect(0, 0, 256, 256);
    return canvas.toDataURL().split(',')[1];
  }), 'base64');
  const paths = [];
  await page.route(/^https:\/\/(gibs\.earthdata\.nasa\.gov|tiles\.maps\.eox\.at|sh\.dataspace\.copernicus\.eu)\//, route => {
    paths.push(route.request().url());
    return route.fulfill({ body: tile, contentType:'image/png', headers:{'Access-Control-Allow-Origin':'*'} });
  });
  await openDrawer(page);
  await page.click('#addTabSatellite');
  await page.selectOption('#providerSelect', 'nasa');
  await page.selectOption('#nasaLayer', 'VIIRS_NOAA20_CorrectedReflectance_TrueColor');
  await page.click('#recentNasa');
  await expect(page.locator('#nasaStatus')).toContainText('Likely clear');
  await expect(page.locator('#nasaDate')).toHaveValue(new Date().toISOString().slice(0,10));
  expect(paths.some(path => path.includes('/VIIRS_NOAA20_CorrectedReflectance_TrueColor/'))).toBe(true);
  await page.click('#searchImagery');
  await expect(page.locator('#imageryStatus')).toContainText('Add a Copernicus');
  await expect(page.locator('#imageryResults button')).toHaveCount(2);
  for (const sensor of ['VIIRS_NOAA21','VIIRS_NOAA20','VIIRS_SNPP','MODIS_Terra','MODIS_Aqua']) {
    expect(paths.some(path => path.includes('/' + sensor + '_CorrectedReflectance_TrueColor/'))).toBe(true);
  }
  await page.selectOption('#providerSelect', 'sentinel');
  await page.fill('#sentinelId', 'test-instance');
  await page.selectOption('#sentinelWindow', '30');
  await page.click('#searchImagery');
  const results = page.locator('#imageryResults button');
  await expect(results).toHaveCount(3);
  await results.filter({hasText:'Sentinel-2'}).click();
  await expect(page.locator('#sentinelWindow')).toHaveValue('1');
  const today = new Date().toISOString().slice(0,10);
  await expect(page.locator('#sentinelDate')).toHaveValue(today);
  expect(paths.some(path => path.includes('TIME=' + today + '/' + today))).toBe(true);
  await results.filter({hasText:'NOAA-21'}).click();
  await expect(page.locator('#nasaLayer')).toHaveValue('VIIRS_NOAA21_CorrectedReflectance_TrueColor');
  await results.filter({hasText:'EOX'}).click();
  await expect(page.locator('#providerSelect')).toHaveValue('eox');
  await expect(page.locator('#mosaicYear')).toHaveValue('2025');
  await page.selectOption('#mosaicYear', '2023');
  await page.click('#captureMapBtn');
  await expect(page.locator('#imageList .img-row')).toHaveCount(1, { timeout: 10000 });
  expect(paths.some(path => path.includes('/s2cloudless-2023_3857/'))).toBe(true);
  await expectNoProblems(page, watcher);
});
