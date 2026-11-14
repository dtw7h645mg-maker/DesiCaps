#!/usr/bin/env bash
# Builds whisper.cpp + desicaps_wasm.cpp to WebAssembly (needs an activated emsdk).
#   usage: web/wasm/build.sh <whisper.cpp dir> <output dir>
set -euo pipefail
WCPP="$1"; OUT="$2"; HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT"
FLAGS="-pthread -msimd128 -O3"
emcmake cmake -S "$WCPP" -B "$WCPP/build-wasm" -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
  -DWHISPER_BUILD_EXAMPLES=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF \
  -DGGML_OPENMP=OFF -DGGML_NATIVE=OFF \
  -DCMAKE_C_FLAGS="$FLAGS" -DCMAKE_CXX_FLAGS="$FLAGS"
cmake --build "$WCPP/build-wasm" -j 4 --target whisper
LIBS=$(find "$WCPP/build-wasm" -name "libwhisper.a" -o -name "libggml*.a" | sort -r | tr '\n' ' ')
echo "linking: $LIBS"
em++ $FLAGS -std=c++17 "$HERE/desicaps_wasm.cpp" -I "$WCPP/include" -I "$WCPP/ggml/include" $LIBS \
  -o "$OUT/whisper.js" \
  -s MODULARIZE=1 -s EXPORT_NAME=createWhisper -s ENVIRONMENT=worker \
  -s 'PTHREAD_POOL_SIZE=Math.min(10,(self.navigator.hardwareConcurrency||4)+1)' -s PTHREAD_POOL_SIZE_STRICT=0 \
  -s INITIAL_MEMORY=268435456 -s ALLOW_MEMORY_GROWTH=1 -s MAXIMUM_MEMORY=4294967296 \
  -s EXPORTED_FUNCTIONS='["_malloc","_free","_dc_init","_dc_start","_dc_progress","_dc_state","_dc_result","_dc_abort","_dc_info"]' \
  -s EXPORTED_RUNTIME_METHODS='["ccall","cwrap","UTF8ToString","stringToNewUTF8","HEAPU8","HEAPF32"]' \
  -s STACK_SIZE=5MB -s FILESYSTEM=0
ls -la "$OUT"
