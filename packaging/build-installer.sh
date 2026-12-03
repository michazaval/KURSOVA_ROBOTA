#!/usr/bin/env bash
# Builds a per-user Windows installer (NSIS, no administrator rights) from a portable stage produced by
# packaging/build-portable.sh. Runs on Linux. Unsigned; NOT yet verified on Windows (see docs/PACKAGING.md).
# Usage: packaging/build-installer.sh <stage-dir> [version-label] [output-file]
#   stage-dir   e.g. packaging/out/FORGE-0.1-preview-win-x64 (must contain FORGE.exe, jre/, api/, resources/)
# Needs Python 3 and NSIS 3.x (Unicode) `makensis`: `apt install nsis`, or NSIS_HOME=<dir> pointing at an unpacked NSIS tree that has
# linux/makensis (the tree electron-builder downloads into ~/.cache/electron-builder/nsis-3.0.4.1/ works).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAGE="${1:?usage: build-installer.sh <stage-dir> [version] [output-file]}"
VERSION="${2:-0.1-preview}"
OUT_FILE="${3:-$ROOT/packaging/out/FORGE-Setup-$VERSION.exe}"

if [[ ! "$VERSION" =~ ^[0-9][0-9A-Za-z._-]*$ ]]; then
  echo "Invalid version label" >&2
  exit 2
fi
STAGE="$(cd "$STAGE" && pwd -P)"
for required in FORGE.exe jre/bin/java.exe api/forge-desktop-api.jar resources/app/package.json resources/app/dist/index.html BUILD-INFO.txt; do
  [ -s "$STAGE/$required" ] || { echo "stage is incomplete, missing $required" >&2; exit 1; }
done
grep -qx 'ui=wired' "$STAGE/BUILD-INFO.txt" || { echo "stage has no verified renderer integration" >&2; exit 1; }

if [ -n "${NSIS_HOME:-}" ]; then
  MAKENSIS="$NSIS_HOME/linux/makensis"
  export NSISDIR="$NSIS_HOME" NSISCONFDIR="$NSIS_HOME"
else
  MAKENSIS="$(command -v makensis || true)"
fi
[ -n "$MAKENSIS" ] && [ -x "$MAKENSIS" ] || { echo "makensis not found (apt install nsis, or set NSIS_HOME)" >&2; exit 1; }

mkdir -p "$(dirname "$OUT_FILE")"
OUT_DIR="$(cd "$(dirname "$OUT_FILE")" && pwd -P)"
case "$OUT_DIR/" in
  "$STAGE/"*) echo "installer output must be outside the portable stage" >&2; exit 1 ;;
esac
WORK_DIR="$(mktemp -d "$OUT_DIR/.forge-installer.XXXXXXXX")"
trap 'rm -rf -- "$WORK_DIR"' EXIT
INSTALLER="$WORK_DIR/installer.exe"
python3 "$ROOT/packaging/installer/uninstall-manifest.py" "$STAGE" "$WORK_DIR/uninstall-files.nsh"
"$MAKENSIS" -V2 -DSTAGE="$STAGE" -DVERSION="$VERSION" -DOUTFILE="$INSTALLER" \
  -DUNINSTALL_FILES="$WORK_DIR/uninstall-files.nsh" "$ROOT/packaging/installer/forge.nsi"
[ -s "$INSTALLER" ] || { echo "installer was not produced" >&2; exit 1; }
if command -v file >/dev/null 2>&1; then
  file -b "$INSTALLER" | grep -q 'Nullsoft Installer' || { echo "output is not an NSIS installer" >&2; exit 1; }
else
  echo "WARNING: 'file' is not installed, skipping the installer type check" >&2
fi
OUT_NAME="$(basename "$OUT_FILE")"
printf '%s  %s\n' "$(sha256sum "$INSTALLER" | cut -d ' ' -f1)" "$OUT_NAME" > "$WORK_DIR/installer.sha256"
mv -- "$INSTALLER" "$OUT_DIR/$OUT_NAME"
mv -- "$WORK_DIR/installer.sha256" "$OUT_DIR/$OUT_NAME.sha256"
cat "$OUT_DIR/$OUT_NAME.sha256"
ls -lh "$OUT_DIR/$OUT_NAME"
