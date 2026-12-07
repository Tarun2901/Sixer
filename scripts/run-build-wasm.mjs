import { existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

function findBash() {
  const candidates = [
    'bash',
    'C:\\Program Files\\Git\\bin\\bash.exe',
    'C:\\msys64\\usr\\bin\\bash.exe',
  ];
  for (const c of candidates) {
    if (c === 'bash') {
      try {
        execFileSync('bash', ['--version'], { stdio: 'ignore' });
        return 'bash';
      } catch {
        continue;
      }
    }
    if (existsSync(c)) return c;
  }
  return null;
}

mkdirSync(resolve(process.cwd(), 'src/wasm'), { recursive: true });
const scriptPath = resolve(process.cwd(), 'scripts/build-wasm.sh');
const emsdkRoot = process.env.EMSDK || join(homedir(), 'emsdk');
const emppWin = join(emsdkRoot, 'upstream', 'emscripten', 'em++.exe');

if (process.platform === 'win32' && existsSync(emppWin)) {
  const nodeBin = join(emsdkRoot, 'node', '24.19.0_64bit', 'bin');
  const pythonDir = join(emsdkRoot, 'python', '3.13.3_64bit');
  const emscriptenDir = join(emsdkRoot, 'upstream', 'emscripten');
  const env = {
    ...process.env,
    EMSDK: emsdkRoot,
    EMSDK_NODE: existsSync(join(emsdkRoot, 'node', '24.19.0_64bit', 'node.exe'))
      ? join(emsdkRoot, 'node', '24.19.0_64bit', 'node.exe')
      : process.env.EMSDK_NODE,
    EMSDK_PYTHON: existsSync(join(pythonDir, 'python.exe'))
      ? join(pythonDir, 'python.exe')
      : process.env.EMSDK_PYTHON,
    PATH: `${emsdkRoot};${emscriptenDir};${nodeBin};${pythonDir};${process.env.PATH || ''}`,
  };

  execFileSync(
    emppWin,
    [
      '-std=c++20',
      '-O3',
      '-Wall',
      '-Wextra',
      '-Werror',
      '-Wno-version-check',
      '-Icpp/include',
      '-Icpp/third_party',
      'cpp/src/crypto.cpp',
      'cpp/src/normalizer.cpp',
      'cpp/src/bk_tree.cpp',
      'cpp/src/game_engine.cpp',
      'cpp/src/bindings.cpp',
      '-s', 'WASM=1',
      '-s', 'MODULARIZE=1',
      '-s', 'EXPORT_ES6=1',
      '-s', 'ENVIRONMENT=web',
      '-s', 'ALLOW_MEMORY_GROWTH=1',
      '-s', 'EXPORT_NAME=createSixerEngine',
      '--bind',
      '-o', 'src/wasm/sixer_engine.js',
    ],
    { stdio: 'inherit', env }
  );
  console.log('Built Wasm artifacts: src/wasm/sixer_engine.js and src/wasm/sixer_engine.wasm');
} else {
  const bash = findBash();
  if (!bash) {
    console.error('Error: neither emcc nor bash was found to execute scripts/build-wasm.sh.');
    process.exit(1);
  }
  execFileSync(bash, [scriptPath], { stdio: 'inherit' });
}
