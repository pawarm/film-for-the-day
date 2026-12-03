import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const previewName = 'Film for the Day Dev';
const previewIcons = new Map([
  ['favicon.svg', 'favicon-dev.svg'],
  ['apple-touch-icon.png', 'apple-touch-icon-dev.png'],
]);

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    mode === 'pages-preview' && {
      name: 'pages-preview-manifest',
      apply: 'build',
      transformIndexHtml(html) {
        let previewHtml = html.replaceAll('Film for the Day', previewName);
        for (const [original, preview] of previewIcons) {
          previewHtml = previewHtml.replaceAll(original, preview);
        }
        return previewHtml;
      },
      generateBundle() {
        const fileName = 'manifest.webmanifest';
        const manifest = JSON.parse(
          readFileSync(new URL(`./public/${fileName}`, import.meta.url), 'utf8')
        );
        manifest.name = previewName;
        manifest.short_name = 'Film Dev';
        for (const icon of manifest.icons) {
          icon.src = previewIcons.get(icon.src) ?? icon.src;
        }
        // A relative id resolves against the origin, not the manifest directory.
        // Without id, the development start URL becomes this app's identity.
        delete manifest.id;
        this.emitFile({ type: 'asset', fileName, source: JSON.stringify(manifest, null, 2) + '\n' });
      },
    },
  ],
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
  test: {
    exclude: ['**/node_modules/**', '**/dist/**', '**/e2e/**'],
  },
}));
