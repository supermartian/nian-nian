#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p build public
export ZIG_GLOBAL_CACHE_DIR="$PWD/build/cache"
export ZIG_LOCAL_CACHE_DIR="$PWD/build/local"
zig=${ZIG:-zig}
"$zig" c++ -target wasm32-freestanding -nostdlib -msimd128 -O3 -std=c++20 -ffast-math -fno-exceptions -fno-rtti -Wl,--no-entry -Wl,--strip-all src/groom.cpp -o public/groom.wasm
py=${PYTHON:-python3}
"$py" tools/face.py
"$py" -c 'from pathlib import Path; from tools.body import body; Path("public/calico.skin").write_bytes(body(Path("build/face.skin").read_bytes()))'
"$py" tools/fold.py
"$py" tools/paws.py
if [ "${1:-}" != --geometry ]; then
    "$py" tools/coat.py
    cwebp -quiet -q 97 -crop 256 464 736 352 art/lids.png -o public/lids.webp
fi
"$py" tools/retro.py
