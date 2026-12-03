import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { PREVIEW_ICONS, previewManifest, type WebManifest } from './src/pwaPreview';
import { serviceWorkerSource, shellCacheName, shellCachePrefix } from './src/swSource';

const previewName = 'Film for the Day Dev';

/** Built files the shell should keep, except the worker and its source maps. */
function shellFiles(outDir: string): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else files.push(path);
    }
  };
  walk(outDir);
  return files
    .map((file) => `./${relative(outDir, file).split(sep).join('/')}`)
    .filter((file) => file !== './sw.js' && !file.endsWith('.map'));
}

/** Writes the app-shell worker after the build, including files copied from public/. */
function appShellPlugin(mode: string): Plugin {
  let outDir = 'dist';
  return {
    name: 'app-shell-sw',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = shellFiles(outDir);
      const prefix = shellCachePrefix(mode);
      const source = serviceWorkerSource(shellCacheName(prefix, files), prefix, files);
      writeFileSync(join(outDir, 'sw.js'), source);
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    appShellPlugin(mode),
    mode === 'pages-preview' && {
      name: 'pages-preview-manifest',
      apply: 'build' as const,
      transformIndexHtml(html: string) {
        let previewHtml = html.replaceAll('Film for the Day', previewName);
        for (const [original, preview] of PREVIEW_ICONS) {
          previewHtml = previewHtml.replaceAll(original, preview);
        }
        return previewHtml;
      },
      generateBundle() {
        const fileName = 'manifest.webmanifest';
        const manifest = JSON.parse(
          readFileSync(new URL(`./public/${fileName}`, import.meta.url), 'utf8')
        ) as WebManifest;
        const preview = previewManifest(manifest);
        this.emitFile({ type: 'asset', fileName, source: JSON.stringify(preview, null, 2) + '\n' });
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
