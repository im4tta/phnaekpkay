import { lat2tileY, lon2tileX, wrapTileX } from './geo.js';

export const NASA_SENSORS = {
  VIIRS_NOAA21_CorrectedReflectance_TrueColor: 'NOAA-21 VIIRS',
  VIIRS_NOAA20_CorrectedReflectance_TrueColor: 'NOAA-20 VIIRS',
  VIIRS_SNPP_CorrectedReflectance_TrueColor: 'Suomi NPP VIIRS',
  MODIS_Terra_CorrectedReflectance_TrueColor: 'Terra MODIS',
  MODIS_Aqua_CorrectedReflectance_TrueColor: 'Aqua MODIS',
};

export const MOSAIC_YEARS = ['2025', '2024', '2023', '2022', '2021', '2020', '2019'];

export function nasaTile(layer, date, z, x, y) {
  return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${date}/GoogleMapsCompatible_Level9/${z}/${y}/${x}.jpg`;
}

export function mosaicTile(year, z, x, y) {
  return `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-${year}_3857/default/g/${z}/${y}/${x}.jpg`;
}

// Bright, nearly neutral pixels are a rough visual proxy. Snow and bright
// surfaces can score as cloudy. Missing observations are often solid black.
export function brightnessScore(rgba) {
  let blank = 0, bright = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (!rgba[i + 3] || max < 12) blank++;
    else if (min > 175 && max - min < 48) bright++;
  }
  const count = rgba.length / 4;
  return blank >= count * 0.1 ? null : (bright + blank) / count;
}

function sampleTile(url, x, y) {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => finish(null), 8000);
    function finish(score) {
      clearTimeout(timer);
      img.onload = img.onerror = null;
      resolve(score);
    }
    img.crossOrigin = 'anonymous';
    img.onerror = () => finish(null);
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 32;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, Math.max(0, Math.min(192, x - 32)), Math.max(0, Math.min(192, y - 32)), 64, 64, 0, 0, 32, 32);
        finish(brightnessScore(ctx.getImageData(0, 0, 32, 32).data));
      } catch { finish(null); }
    };
    img.src = url;
  });
}

// Sample one tile per source at its native scale, independent of display zoom.
export function centerScore(lat, lng, zoom, urlFor, sample = sampleTile) {
  const x = lon2tileX(lng, zoom), y = lat2tileY(lat, zoom);
  const url = urlFor(zoom, wrapTileX(Math.floor(x), zoom), Math.floor(y));
  return sample(url, (x % 1) * 256, (y % 1) * 256);
}

// Stop on the first likely clear day. Among sensors on that day prefer
// the least bright sample. Preserve newer dates on ties.
export async function recentScene(layers, lat, lng, sample = sampleTile, now = Date.now(), current = () => true) {
  let best = null;
  for (let offset = 0; offset < 7 && current(); offset++) {
    const date = new Date(now - offset * 86400000).toISOString().slice(0, 10);
    const scenes = await Promise.all(layers.map(async layer => {
      const score = await centerScore(lat, lng, 9, (z, x, y) => nasaTile(layer, date, z, x, y), sample);
      return { layer, date, score };
    }));
    for (const scene of scenes) {
      if (scene.score !== null && (!best || scene.score < best.score)) best = scene;
    }
    if (best && best.score <= 0.15) break;
  }
  return best;
}
