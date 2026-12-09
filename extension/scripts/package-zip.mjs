import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const extensionDir = resolve(scriptDir, '..');
const distDir = resolve(extensionDir, 'dist');
const artifactsDir = resolve(extensionDir, 'artifacts');

if (!existsSync(distDir)) {
  process.stderr.write('Missing extension/dist directory. Run build first.\n');
  process.exit(1);
}

function collectFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      results.push(...collectFiles(fullPath));
    } else {
      results.push(fullPath);
    }
  }
  return results;
}

const zip = new JSZip();
for (const filePath of collectFiles(distDir)) {
  const relPath = relative(distDir, filePath).replaceAll('\\', '/');
  zip.file(relPath, readFileSync(filePath));
}

mkdirSync(artifactsDir, { recursive: true });
const outZipPath = resolve(artifactsDir, 'cross-system-transfer-extension.zip');
const buffer = await zip.generateAsync({
  type: 'nodebuffer',
  compression: 'DEFLATE',
  compressionOptions: { level: 9 },
});

writeFileSync(outZipPath, buffer);
process.stdout.write(
  `Packaged MV3 extension archive: ${outZipPath} (${buffer.byteLength} bytes)\n`,
);
