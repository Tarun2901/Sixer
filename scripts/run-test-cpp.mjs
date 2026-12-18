import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const compiler = process.env.CXX || 'g++';
const outBin = resolve(
  process.cwd(),
  process.platform === 'win32' ? 'cpp/tests/test_engine.exe' : 'cpp/tests/test_engine'
);

mkdirSync(resolve(process.cwd(), 'cpp/tests'), { recursive: true });

execFileSync(
  compiler,
  [
    '-std=c++20',
    '-Wall',
    '-Wextra',
    '-Werror',
    '-O2',
    '-DSIXER_ALLOW_TEST_FALLBACK_KEY',
    '-Icpp/include',
    '-Icpp/third_party',
    'cpp/src/crypto.cpp',
    'cpp/src/normalizer.cpp',
    'cpp/src/bk_tree.cpp',
    'cpp/src/game_engine.cpp',
    'cpp/tests/test_engine.cpp',
    '-o',
    outBin,
  ],
  { stdio: 'inherit' }
);

execFileSync(outBin, [], { stdio: 'inherit' });
