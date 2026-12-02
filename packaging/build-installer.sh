#!/usr/bin/env bash
# Builds a per-user Windows installer (NSIS, no administrator rights) from a portable stage produced by
# packaging/build-portable.sh. Runs on Linux. Unsigned; NOT yet verified on Windows (see docs/PACKAGING.md).
# Usage: packaging/build-installer.sh <stage-dir> [version-label] [output-file]
#   stage-dir   e.g. packaging/out/FORGE-0.1-preview-win-x64 (must contain FORGE.exe, jre/, api/, resources/)
# Needs NSIS 3.x (Unicode) `makensis`: `apt install nsis`, or NSIS_HOME=<dir> pointing at an unpacked NSIS tree that has
# linux/makensis (the tree electron-builder downloads into ~/.cache/electron-builder/nsis-3.0.4.1/ works).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAGE="${1:?usage: build-installer.sh <stage-dir> [version] [output-file]}"
VERSION="${2:-0.1-preview}"
OUT_FILE="${3:-$ROOT/packaging/out/FORGE-Setup-$VERSION.exe}"

STAGE="$(cd "$STAGE" && pwd)"
for required in FORGE.exe jre/bin/java.exe api/forge-desktop-api.jar resources/app/package.json; do
  [ -e "$STAGE/$required" ] || { echo "stage is incomplete, missing $required" >&2; exit 1; }
done

if [ -n "${NSIS_HOME:-}" ]; then
  MAKENSIS="$NSIS_HOME/linux/makensis"
  export NSISDIR="$NSIS_HOME" NSISCONFDIR="$NSIS_HOME"
else
  MAKENSIS="$(command -v makensis || true)"
fi
[ -n "$MAKENSIS" ] && [ -x "$MAKENSIS" ] || { echo "makensis not found (apt install nsis, or set NSIS_HOME)" >&2; exit 1; }

mkdir -p "$(dirname "$OUT_FILE")"
rm -f "$OUT_FILE"
"$MAKENSIS" -V2 -DSTAGE="$STAGE" -DVERSION="$VERSION" -DOUTFILE="$OUT_FILE" "$ROOT/packaging/installer/forge.nsi"
[ -s "$OUT_FILE" ] || { echo "installer was not produced" >&2; exit 1; }
file "$OUT_FILE" 2>/dev/null | grep -q 'Nullsoft Installer' || { echo "output is not an NSIS installer" >&2; exit 1; }
( cd "$(dirname "$OUT_FILE")" && sha256sum "$(basename "$OUT_FILE")" | tee "$(basename "$OUT_FILE").sha256" )
ls -lh "$OUT_FILE"
