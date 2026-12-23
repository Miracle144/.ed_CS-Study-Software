import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function readPngDimensions(path) {
  const image = readFileSync(path);
  expect(image.subarray(0, 8)).toEqual(pngSignature);
  return {
    width: image.readUInt32BE(16),
    height: image.readUInt32BE(20),
  };
}

describe('PWA launch branding', () => {
  it('uses the supplied icon artwork at the required PNG sizes', () => {
    expect(readPngDimensions('public/pwa-192x192.png')).toEqual({ width: 192, height: 192 });
    expect(readPngDimensions('public/pwa-512x512.png')).toEqual({ width: 512, height: 512 });
    expect(readPngDimensions('public/apple-touch-icon.png')).toEqual({ width: 180, height: 180 });
  });

  it('contains the supplied splash artwork as a vertical PNG', () => {
    const { width, height } = readPngDimensions('public/splash.png');
    expect(height).toBeGreaterThan(width);
  });

  it('uses pure black for the PWA and initial HTML launch surface', () => {
    const config = readFileSync('vite.config.js', 'utf8');
    const html = readFileSync('index.html', 'utf8');

    expect(config).toMatch(/theme_color:\s*'#000000'/);
    expect(config).toMatch(/background_color:\s*'#000000'/);
    expect(config).toMatch(/'splash\.png'/);
    expect(html).toMatch(/name="theme-color"\s+content="#000000"/);
    expect(html).toMatch(/html,\s*body\s*\{[^}]*background(?:-color)?:\s*#000000/s);
    expect(html).toMatch(/id="startup-splash"[\s\S]*src="\/splash\.png"/);
  });
});
