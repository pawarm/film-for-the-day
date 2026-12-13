import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, runnerImport, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import type { DatesDataset } from './src/engine/types';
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

/**
 * Serves two modules worked out from the schedule engine in this build, so a
 * page builds only the years it shows, not every year since the schedule began:
 * - `virtual:collection-picks`: the collection's picks for each home;
 * - `virtual:schedule-version`: a hash of the engine's code and data, so picks
 *   a browser kept for a personal list are not used after the engine changes.
 */
function schedulePlugin(): Plugin {
  const root = fileURLToPath(new URL('.', import.meta.url));
  const datesFile = join(root, 'lists/collection/dates.json');
  /** The engine module and every file it loads (runnerImport leaves the module out). */
  const importEngine = async <T>(path: string) => {
    const entry = join(root, path);
    const options = { root, configFile: false as const, logLevel: 'error' as const };
    const { module, dependencies } = await runnerImport<T>(entry, options);
    return { module, files: [entry, ...dependencies].sort() };
  };
  const modules: Record<string, () => Promise<{ code: string; files: string[] }>> = {
    'virtual:collection-picks': async () => {
      const { module, files } = await importEngine<
        typeof import('./src/engine/collectionSchedule')
      >('src/engine/collectionSchedule.ts');
      const { titles } = JSON.parse(readFileSync(datesFile, 'utf8')) as DatesDataset;
      const picks = module.collectionPicks(titles, new Date().getFullYear());
      return { code: `export default ${JSON.stringify(picks)};`, files: [datesFile, ...files] };
    },
    'virtual:schedule-version': async () => {
      const { files } = await importEngine('src/engine/schedule.ts');
      const hash = createHash('sha256');
      for (const file of files) hash.update(relative(root, file)).update(readFileSync(file));
      return { code: `export default ${JSON.stringify(hash.digest('hex').slice(0, 16))};`, files };
    },
  };
  return {
    name: 'schedule-modules',
    resolveId: (source) => (Object.hasOwn(modules, source) ? `\0${source}` : undefined),
    async load(id) {
      const make = id.startsWith('\0') ? modules[id.slice(1)] : undefined;
      if (!make) return;
      const { code, files } = await make();
      // The dev server works the module out again when one of these files changes.
      for (const file of files) this.addWatchFile(file);
      return code;
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    appShellPlugin(mode),
    schedulePlugin(),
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
