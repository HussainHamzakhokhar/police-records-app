#!/bin/sh
# Downloads the Waraq model (2.7 GB, Apache-2.0) from a fixed revision and checks it is exactly the expected file.
set -eu
cd "$(dirname "$0")"; mkdir -p models; cd models
BASE=https://huggingface.co/Hami23/waraq-urdu-ocr/resolve/41fa5250dd63b871d1a4afb7ec8db2c92486f2ca
for f in waraq-urdu-ocr-Q8_0.gguf mmproj-waraq-urdu-ocr-F16.gguf; do curl -fL -C - -o "$f" "$BASE/$f"; done
cat > SHA256SUMS <<'S'
41706a70e5444e8bf7f9a4b35c917ddf26660a48b73728c4e6115c2a7edb8ffa  waraq-urdu-ocr-Q8_0.gguf
8531a610695c040edcc962a0113feacf38744f6aa6a922415640cc64c99927d7  mmproj-waraq-urdu-ocr-F16.gguf
S
if command -v sha256sum >/dev/null; then sha256sum -c SHA256SUMS; else shasum -a 256 -c SHA256SUMS; fi
