#!/usr/bin/env bash
# Builds the Slate 7 firmware on Linux. Usage: scripts/build.sh [work-directory]
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
WORK=${1:-$ROOT/build}
PORT=https://github.com/fivefold3/openwrt-gl-be3600.git
# The exact port revision its author built and tested the v1.0 images from.
REV=5159929

[ -d "$WORK/.git" ] || git clone --filter=blob:none -b gl-be3600 "$PORT" "$WORK"
cd "$WORK"
git checkout --detach "$REV"
echo "Port revision: $(git rev-parse HEAD)"
rm -rf package/umbra
cp -r "$ROOT/package/umbra" package/umbra
./scripts/feeds update -a
./scripts/feeds install -a
cat configs/be3600.config "$ROOT/configs/umbra.config" >.config
make defconfig
# defconfig silently drops unknown packages, so stop if anything is missing.
while read -r want; do
	grep -qxF "$want" .config || { echo "Missing from the build: $want" >&2; exit 1; }
done < <(grep '^CONFIG' "$ROOT/configs/umbra.config")
make -j"$(nproc)" download
make -j"$(nproc)" EXTRA_IMAGE_NAME=umbra || make -j1 V=s EXTRA_IMAGE_NAME=umbra
mkdir -p "$ROOT/out"
cp bin/targets/qualcommbe/ipq53xx/*umbra*gl-be3600*{factory.bin,sysupgrade.bin,.manifest} "$ROOT/out/"
(cd "$ROOT/out" && sha256sum ./* >SHA256SUMS && cat SHA256SUMS)
