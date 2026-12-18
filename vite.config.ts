import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function computeFileHash(filePath: string): string | null {
  if (!existsSync(filePath)) return null;
  return createHash('sha256').update(readFileSync(filePath)).digest('hex').slice(0, 12);
}

function collectFilesRecursive(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function sixerBuildManifestPlugin(datHash: string | null): Plugin {
  let outDir = 'dist';
  let rootDir = process.cwd();

  return {
    name: 'sixer-build-manifest',
    apply: 'build',
    configResolved(config) {
      rootDir = config.root;
      outDir = config.build.outDir;
    },
    closeBundle() {
      const distDir = resolve(rootDir, outDir);
      if (!existsSync(distDir)) return;

      const unhashedDat = resolve(distDir, 'data/sixer.dat');
      if (datHash && existsSync(unhashedDat)) {
        const hashedDat = resolve(distDir, `data/sixer.${datHash}.dat`);
        copyFileSync(unhashedDat, hashedDat);
        unlinkSync(unhashedDat);
      }

      const swPath = resolve(distDir, 'sw.js');
      if (existsSync(swPath)) {
        const files = collectFilesRecursive(distDir)
          .map((f) => relative(distDir, f).replace(/\\/g, '/'))
          .filter((rel) => rel !== 'sw.js' && !rel.endsWith('.map'))
          .sort();

        const digest = createHash('sha256');
        for (const rel of files) {
          digest.update(rel);
          digest.update('\0');
          digest.update(readFileSync(resolve(distDir, rel)));
        }
        const buildHash = digest.digest('hex').slice(0, 12);
        const precacheAssets = ['./', ...files.map((rel) => `./${rel}`)];

        const rawSw = readFileSync(swPath, 'utf8');
        const builtSw = rawSw
          .replace(/const CACHE_NAME = '[^']+';/, `const CACHE_NAME = 'sixer-precache-${buildHash}';`)
          .replace(
            /const PRECACHE_ASSETS = \[[\s\S]*?\];/,
            `const PRECACHE_ASSETS = ${JSON.stringify(precacheAssets, null, 2)};`
          );
        writeFileSync(swPath, builtSw, 'utf8');
      }
    },
  };
}

export default defineConfig(({ command }) => {
  const datHash = computeFileHash(resolve(process.cwd(), 'public/data/sixer.dat'));
  const datRelPath =
    command === 'build' && datHash ? `data/sixer.${datHash}.dat` : 'data/sixer.dat';

  return {
    base: './',
    define: {
      __SIXER_DAT_PATH__: JSON.stringify(datRelPath),
    },
    plugins: [react(), tailwindcss(), sixerBuildManifestPlugin(datHash)],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /node_modules[\\/](react|react-dom)[\\/]/,
              },
              {
                name: 'motion-vendor',
                test: /node_modules[\\/]framer-motion[\\/]/,
              },
              {
                name: 'supabase-vendor',
                test: /node_modules[\\/]@supabase[\\/]/,
              },
            ],
          },
        },
      },
    },
  };
});
