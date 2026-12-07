#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v em++ >/dev/null 2>&1; then
  if [ -f "$HOME/emsdk/emsdk_env.sh" ]; then
    # shellcheck disable=SC1091
    source "$HOME/emsdk/emsdk_env.sh" >/dev/null
  fi
fi

if ! command -v em++ >/dev/null 2>&1; then
  echo "Error: em++ not found. Install and activate emsdk first." >&2
  exit 1
fi

mkdir -p src/wasm

em++ -std=c++20 -O3 -Wall -Wextra -Werror -Wno-version-check \
  -Icpp/include -Icpp/third_party \
  cpp/src/crypto.cpp \
  cpp/src/normalizer.cpp \
  cpp/src/bk_tree.cpp \
  cpp/src/game_engine.cpp \
  cpp/src/bindings.cpp \
  -s WASM=1 \
  -s MODULARIZE=1 \
  -s EXPORT_ES6=1 \
  -s ENVIRONMENT=web \
  -s ALLOW_MEMORY_GROWTH=1 \
  -s EXPORT_NAME=createSixerEngine \
  --bind \
  -o src/wasm/sixer_engine.js

echo "Built Wasm artifacts: src/wasm/sixer_engine.js and src/wasm/sixer_engine.wasm"
