import { describe, expect, it } from 'vitest';
import raw from '../public/manifest.webmanifest?raw';
import { previewManifest, type WebManifest } from './pwaPreview';

const manifest = JSON.parse(raw) as WebManifest;

describe('web manifests', () => {
  it('keeps the production id, and the light splash colour the manifest can store', () => {
    expect(manifest.id).toBe('./');
    expect(manifest.theme_color).toBe('#f7f5f0');
    expect(manifest.background_color).toBe('#f7f5f0');
    const icons = manifest.icons ?? [];
    expect(icons.map((icon) => icon.src)).toEqual([
      'favicon.svg',
      'apple-touch-icon.png',
      'icon-192.png',
      'icon-512.png',
      'icon-maskable-192.png',
      'icon-maskable-512.png',
    ]);
    expect(icons.filter((icon) => icon.purpose === 'maskable').map((icon) => icon.sizes)).toEqual([
      '192x192',
      '512x512',
    ]);
  });

  it('gives the development app its own icons and no id', () => {
    const preview = previewManifest(manifest);
    expect(preview.id).toBeUndefined();
    expect(manifest.id).toBe('./');
    expect(preview.icons?.map((icon) => icon.src)).toEqual([
      'favicon-dev.svg',
      'apple-touch-icon-dev.png',
      'icon-192-dev.png',
      'icon-512-dev.png',
      'icon-maskable-192-dev.png',
      'icon-maskable-512-dev.png',
    ]);
    expect(preview.theme_color).toBe('#f7f5f0');
  });
});
