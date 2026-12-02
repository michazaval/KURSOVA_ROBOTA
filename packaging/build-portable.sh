#!/usr/bin/env bash
# Builds the Windows portable zip (no installer): Electron + bundled JRE + Java API jar.
# Runs on Linux/macOS with: JDK 21, Maven, Node 22, curl, unzip, zip, sha256sum, python3.
# Usage: packaging/build-portable.sh [version-label]     (default: 0.1-preview)
# Downloads (cached in packaging/.cache, checksum-verified): Temurin 21 JRE for Windows, Electron for win32-x64.
set -euo pipefail

VERSION="${1:-0.1-preview}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CACHE="$ROOT/packaging/.cache"
OUT="$ROOT/packaging/out"
NAME="FORGE-$VERSION-win-x64"
STAGE="$OUT/$NAME"
mkdir -p "$CACHE" "$OUT"

echo "==> 1/6 Java API (mvn clean install, tests included)"
(cd "$ROOT" && mvn -B -q clean install)
JAR="$(ls "$ROOT"/desktop-api/target/forge-desktop-api-*-SNAPSHOT.jar | head -1)"

echo "==> 2/6 UI (npm ci, typecheck, tests, build)"
(cd "$ROOT/desktop" && npm ci --no-audit --no-fund && npm run typecheck && npx vitest run && npm run build)

echo "==> 3/6 Windows JRE (Temurin 21)"
JRE_META="$(curl -fsSL 'https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jre&os=windows&vendor=eclipse')"
JRE_URL="$(printf '%s' "$JRE_META" | python3 -c 'import json,sys;print(json.load(sys.stdin)[0]["binary"]["package"]["link"])')"
JRE_SHA="$(printf '%s' "$JRE_META" | python3 -c 'import json,sys;print(json.load(sys.stdin)[0]["binary"]["package"]["checksum"])')"
JRE_ZIP="$CACHE/$(basename "$JRE_URL")"
[ -f "$JRE_ZIP" ] || curl -fL --progress-bar -o "$JRE_ZIP" "$JRE_URL"
echo "$JRE_SHA  $JRE_ZIP" | sha256sum -c -

echo "==> 4/6 Electron for win32-x64"
EV="$(node -p "require('$ROOT/desktop/node_modules/electron/package.json').version")"
EZ="$CACHE/electron-v$EV-win32-x64.zip"
BASE="https://github.com/electron/electron/releases/download/v$EV"
[ -f "$EZ" ] || curl -fL --progress-bar -o "$EZ" "$BASE/electron-v$EV-win32-x64.zip"
curl -fsSL -o "$CACHE/SHASUMS256-$EV.txt" "$BASE/SHASUMS256.txt"
(cd "$CACHE" && grep " \*\?electron-v$EV-win32-x64.zip\$" "SHASUMS256-$EV.txt" | sed 's/ \*/  /' | sha256sum -c -)

echo "==> 5/6 Assemble $STAGE"
rm -rf "$STAGE" && mkdir -p "$STAGE"
unzip -q "$EZ" -d "$STAGE"
mv "$STAGE/electron.exe" "$STAGE/FORGE.exe"
rm -f "$STAGE/resources/default_app.asar"
APP="$STAGE/resources/app"
mkdir -p "$APP/out" "$STAGE/api"
cp -r "$ROOT/desktop/out/electron" "$APP/out/electron"
cp -r "$ROOT/desktop/dist" "$APP/dist"
cat > "$APP/package.json" <<JSON
{ "name": "forge", "productName": "FORGE", "version": "$VERSION", "type": "module", "main": "out/electron/main.js" }
JSON
cp "$JAR" "$STAGE/api/forge-desktop-api.jar"
JRE_TMP="$(mktemp -d)"
unzip -q "$JRE_ZIP" -d "$JRE_TMP"
mv "$JRE_TMP"/jdk-*-jre "$STAGE/jre"
rm -rf "$JRE_TMP"
cp "$ROOT/packaging/README-preview.txt" "$STAGE/README.txt"
sed -i "s/@VERSION@/$VERSION/g" "$STAGE/README.txt"
GIT_REV="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)"
printf 'version=%s\ncommit=%s\nelectron=%s\njre=%s\n' "$VERSION" "$GIT_REV" "$EV" "$(basename "$JRE_URL")" > "$STAGE/BUILD-INFO.txt"

echo "==> 6/6 Zip"
rm -f "$OUT/$NAME.zip"
(cd "$OUT" && zip -qr -9 "$NAME.zip" "$NAME")
(cd "$OUT" && sha256sum "$NAME.zip" | tee "$NAME.zip.sha256")
ls -lh "$OUT/$NAME.zip"
