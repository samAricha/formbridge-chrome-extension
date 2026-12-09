import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, defineConfig, type Plugin } from 'vite';

const extensionRoot = dirname(fileURLToPath(import.meta.url));
const srcRoot = resolve(extensionRoot, 'src');
const distRoot = resolve(extensionRoot, 'dist');

function copyStaticAssets(outDir: string): void {
  copyFileSync(
    resolve(extensionRoot, 'manifest.json'),
    resolve(outDir, 'manifest.json'),
  );

  const iconsSrc = resolve(extensionRoot, 'icons');
  const iconsDest = resolve(outDir, 'icons');
  mkdirSync(iconsDest, { recursive: true });
  for (const file of readdirSync(iconsSrc)) {
    copyFileSync(resolve(iconsSrc, file), resolve(iconsDest, file));
  }

  const contentDest = resolve(outDir, 'content');
  mkdirSync(contentDest, { recursive: true });
  copyFileSync(
    resolve(srcRoot, 'content/content.css'),
    resolve(contentDest, 'content.css'),
  );
}

async function bundleContentScript(
  entryRelative: string,
  outFileName: string,
  globalName: string,
  outDir: string,
): Promise<void> {
  await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      emptyOutDir: false,
      outDir: resolve(outDir, 'content'),
      sourcemap: false,
      lib: {
        entry: resolve(srcRoot, entryRelative),
        formats: ['iife'],
        name: globalName,
        fileName: () => outFileName,
      },
      rollupOptions: {
        output: {
          extend: false,
        },
      },
    },
  });
}

function mv3ExtensionPlugin(): Plugin {
  return {
    name: 'mv3-extension-bundler',
    async closeBundle() {
      await bundleContentScript('content/source.ts', 'source.js', 'CstSource', distRoot);
      await bundleContentScript('content/target.ts', 'target.js', 'CstTarget', distRoot);
      copyStaticAssets(distRoot);
    },
  };
}

const inputEntries: Record<string, string> = {
  'background/service-worker': resolve(srcRoot, 'background/service-worker.ts'),
};

const popupHtmlPath = resolve(srcRoot, 'popup/popup.html');
if (existsSync(popupHtmlPath)) {
  inputEntries['popup/popup'] = popupHtmlPath;
}

export default defineConfig({
  root: srcRoot,
  base: './',
  plugins: [mv3ExtensionPlugin()],
  build: {
    outDir: distRoot,
    emptyOutDir: true,
    rollupOptions: {
      input: inputEntries,
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});

