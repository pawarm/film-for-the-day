/** Production icon file, and the development PWA's own drawing of it. */
export const PREVIEW_ICONS = new Map<string, string>([
  ['favicon.svg', 'favicon-dev.svg'],
  ['apple-touch-icon.png', 'apple-touch-icon-dev.png'],
  ['icon-192.png', 'icon-192-dev.png'],
  ['icon-512.png', 'icon-512-dev.png'],
  ['icon-maskable-192.png', 'icon-maskable-192-dev.png'],
  ['icon-maskable-512.png', 'icon-maskable-512-dev.png'],
]);

export interface ManifestIcon {
  src: string;
  sizes?: string;
  type?: string;
  purpose?: string;
}

export interface WebManifest {
  name?: string;
  short_name?: string;
  id?: string;
  icons?: ManifestIcon[];
  theme_color?: string;
  background_color?: string;
  [key: string]: unknown;
}

/**
 * The development manifest. It keeps no id of its own: a relative id would
 * resolve to the site origin and could be claimed as the production app.
 * Production's id stays "./" and is not rewritten here.
 */
export function previewManifest(manifest: WebManifest): WebManifest {
  const next: WebManifest = { ...manifest, icons: manifest.icons?.map((icon) => ({ ...icon })) };
  next.name = 'Film for the Day Dev';
  next.short_name = 'Film Dev';
  for (const icon of next.icons ?? []) {
    icon.src = PREVIEW_ICONS.get(icon.src) ?? icon.src;
  }
  delete next.id;
  return next;
}
