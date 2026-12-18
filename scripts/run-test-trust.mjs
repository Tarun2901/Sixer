import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const esbuildBin = path.resolve('node_modules/.bin/esbuild');
const outFile = path.join(os.tmpdir(), 'sixer-phase2-trust.mjs');

try {
  execFileSync(
    esbuildBin,
    [
      'tests/unit/phase2-trust.ts',
      '--bundle',
      '--platform=node',
      '--format=esm',
      '--define:import.meta.env={}',
      `--outfile=${outFile}`,
    ],
    { stdio: 'inherit' }
  );

  execFileSync(process.execPath, [outFile], { stdio: 'inherit' });
} finally {
  if (fs.existsSync(outFile)) {
    fs.unlinkSync(outFile);
  }
}
