import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGETS = {
  entryJsGzipBytes: 105 * 1024,
  criticalJsGzipBytes: 225 * 1024,
  cssGzipBytes: 20 * 1024,
  wasmRawBytes: 450 * 1024,
  datRawBytes: 180 * 1024,
  fontsRawBytes: 140 * 1024,
};

function collectFilesRecursive(dir, out = []) {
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

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function fail(message) {
  console.error(`[bundle-budget] FAIL: ${message}`);
  process.exit(1);
}

function main() {
  const distDir = resolve(process.cwd(), 'dist');
  const indexPath = resolve(distDir, 'index.html');
  const swPath = resolve(distDir, 'sw.js');
  if (!existsSync(indexPath)) fail('dist/index.html missing — run vite build first.');
  if (!existsSync(swPath)) fail('dist/sw.js missing.');

  const indexHtml = readFileSync(indexPath, 'utf8');
  const allFiles = collectFilesRecursive(distDir).map((f) => relative(distDir, f).replace(/\\/g, '/'));

  const entryMatch = indexHtml.match(/<script\s+type="module"[^>]*\ssrc="\.\/([^"]+)"/);
  if (!entryMatch) fail('Could not locate module entry script in dist/index.html.');
  const entryRel = entryMatch[1];

  const modulePreloads = [...indexHtml.matchAll(/<link\s+rel="modulepreload"[^>]*\shref="\.\/([^"]+)"/g)].map(
    (m) => m[1]
  );
  const stylesheetMatches = [...indexHtml.matchAll(/<link\s+rel="stylesheet"[^>]*\shref="\.\/([^"]+)"/g)].map(
    (m) => m[1]
  );

  const entryBytes = readFileSync(resolve(distDir, entryRel));
  const entryGzip = gzipSync(entryBytes, { level: 9 }).length;

  let criticalJsGzip = entryGzip;
  for (const preloadRel of modulePreloads) {
    if (preloadRel.includes('supabase')) {
      fail(`Supabase chunk must stay lazy, but was modulepreloaded: ${preloadRel}`);
    }
    const buf = readFileSync(resolve(distDir, preloadRel));
    criticalJsGzip += gzipSync(buf, { level: 9 }).length;
  }

  // Ensure Supabase client runtime is NOT bundled into the main entry script
  const entryText = entryBytes.toString('utf8');
  if (entryText.includes('supabase-js') || entryText.includes('RealtimeChannel')) {
    fail(`@supabase/supabase-js leaked synchronously into entry bundle ${entryRel}`);
  }

  let cssGzip = 0;
  for (const cssRel of stylesheetMatches) {
    const buf = readFileSync(resolve(distDir, cssRel));
    cssGzip += gzipSync(buf, { level: 9 }).length;
  }

  const wasmFiles = allFiles.filter((f) => f.endsWith('.wasm'));
  if (wasmFiles.length !== 1) fail(`Expected exactly 1 .wasm file in dist/, got ${wasmFiles.length}`);
  const wasmRaw = readFileSync(resolve(distDir, wasmFiles[0])).length;

  if (allFiles.includes('data/sixer.dat')) {
    fail('Unhashed dist/data/sixer.dat found — expected content-hashed data/sixer.<hash>.dat');
  }
  const datFiles = allFiles.filter((f) => /^data\/sixer\.[0-9a-f]{8,}\.dat$/i.test(f));
  if (datFiles.length !== 1) fail(`Expected 1 hashed data/sixer.<hash>.dat in dist/, got ${datFiles.length}`);
  const datRaw = readFileSync(resolve(distDir, datFiles[0])).length;

  const fontFiles = allFiles.filter((f) => f.endsWith('.woff2'));
  if (fontFiles.length < 3) fail(`Expected self-hosted .woff2 fonts in dist/, got ${fontFiles.length}`);
  const fontsRaw = fontFiles.reduce((sum, f) => sum + readFileSync(resolve(distDir, f)).length, 0);

  // Zero external Google Fonts references anywhere in dist HTML/CSS/JS
  for (const rel of allFiles) {
    if (!/\.(html|css|js)$/i.test(rel)) continue;
    const text = readFileSync(resolve(distDir, rel), 'utf8');
    if (text.includes('fonts.googleapis.com') || text.includes('fonts.gstatic.com')) {
      fail(`External Google Fonts reference left in dist/${rel}`);
    }
  }

  // Verify service worker precache covers every built JS, CSS, Wasm, font, and hashed .dat file
  const swText = readFileSync(swPath, 'utf8');
  if (!/const CACHE_NAME = 'sixer-precache-[0-9a-f]{8,}';/.test(swText)) {
    fail('dist/sw.js is missing content-hashed CACHE_NAME.');
  }
  const precacheMatch = swText.match(/const PRECACHE_ASSETS = (\[[\s\S]*?\]);/);
  if (!precacheMatch) fail('Could not parse PRECACHE_ASSETS from dist/sw.js.');
  const precacheSet = new Set(JSON.parse(precacheMatch[1]));

  const requiredInSw = allFiles.filter(
    (f) =>
      f !== 'sw.js' &&
      !f.endsWith('.map') &&
      (/\.(js|css|wasm|woff2|html|png|svg|json)$/i.test(f) || /^data\/sixer\.[0-9a-f]+\.dat$/i.test(f))
  );
  for (const rel of requiredInSw) {
    if (!precacheSet.has(`./${rel}`)) {
      fail(`dist/sw.js PRECACHE_ASSETS missing ./${rel}`);
    }
  }

  const checks = [
    ['Entry JS (gzip)', entryGzip, BUDGETS.entryJsGzipBytes],
    ['Critical Initial JS (gzip)', criticalJsGzip, BUDGETS.criticalJsGzipBytes],
    ['Initial CSS (gzip)', cssGzip, BUDGETS.cssGzipBytes],
    ['Wasm Binary (raw)', wasmRaw, BUDGETS.wasmRawBytes],
    ['Encrypted Data .dat (raw)', datRaw, BUDGETS.datRawBytes],
    ['Self-Hosted Fonts (raw)', fontsRaw, BUDGETS.fontsRawBytes],
  ];

  for (const [label, actual, limit] of checks) {
    console.log(`[bundle-budget] ${label}: ${formatKb(actual)} / ${formatKb(limit)}`);
    if (actual > limit) {
      fail(`${label} exceeded budget (${formatKb(actual)} > ${formatKb(limit)})`);
    }
  }

  console.log(
    `[bundle-budget] PASS: SW precaches ${precacheSet.size} assets, zero Google Fonts requests, hashed ${datFiles[0]}`
  );
}

main();
