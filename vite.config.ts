import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const previewName = 'Film for the Day Dev';

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    mode === 'pages-preview' && {
      name: 'pages-preview-manifest',
      apply: 'build',
      transformIndexHtml: (html) => html.replaceAll('Film for the Day', previewName),
      generateBundle() {
        const fileName = 'manifest.webmanifest';
        const manifest = JSON.parse(
          readFileSync(new URL(`./public/${fileName}`, import.meta.url), 'utf8')
        );
        manifest.name = previewName;
        manifest.short_name = 'Film Dev';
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
