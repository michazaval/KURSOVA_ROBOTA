#!/usr/bin/env bash
# Builds the Windows portable zip (no installer): Electron + bundled JRE + Java API jar.
# Runs on Linux (GNU userland) with: JDK 21, Maven, Node 22, curl, unzip, zip, sha256sum, python3. Not supported on macOS.
# Usage: packaging/build-portable.sh [version-label]     (default: 0.1-preview)
# Downloads (cached in packaging/.cache, SHA-256 verified before use): Temurin JRE for Windows (pinned release,
# override with JRE_RELEASE) and Electron for win32-x64 (version from desktop/package-lock.json). The expected checksums
# come from the same publishers (Adoptium API, Electron release SHASUMS256.txt) over HTTPS: this detects corruption,
# not a compromised release.
# The UI must be wired to the Java API (renderer uses forgeBridge.apiRequest). Otherwise the build is refused, unless
# ALLOW_UNWIRED_UI=1 is set for an internal build; that zip is named ...-unwired and its README says so.
set -euo pipefail

VERSION="${1:-0.1-preview}"
JRE_RELEASE="${JRE_RELEASE:-jdk-21.0.13.1+2}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CACHE="$ROOT/packaging/.cache"
OUT="$ROOT/packaging/out"
NAME_SUFFIX=""
mkdir -p "$CACHE" "$OUT"

if grep -rqE 'forgeBridge\??\.apiRequest|apiRequest\(' "$ROOT/desktop/src" --include='*.ts' --include='*.tsx' --exclude-dir=__tests__; then
  UI_STATUS="wired"
elif [ "${ALLOW_UNWIRED_UI:-0}" = "1" ]; then
  UI_STATUS="unwired"
  NAME_SUFFIX="-unwired"
  echo "WARNING: the UI does not call the Java API yet; building an INTERNAL zip (-unwired)."
else
  echo "REFUSED: desktop/src does not use forgeBridge.apiRequest, so the UI would show demo fixtures instead of Java data." >&2
  echo "         Set ALLOW_UNWIRED_UI=1 to build an internal (not for release) zip." >&2
  exit 2
fi
NAME="FORGE-$VERSION-win-x64$NAME_SUFFIX"
STAGE="$OUT/$NAME"

# Downloads to a temporary name, verifies SHA-256, and only then keeps the file. A cached file that fails the check
# is deleted and fetched again once; a second mismatch aborts.
download_verified() {
  local url="$1" dest="$2" sha="$3"
  if [ -f "$dest" ] && ! echo "$sha  $dest" | sha256sum -c --status -; then
    echo "cached $(basename "$dest") fails its checksum, downloading again"
    rm -f "$dest"
  fi
  if [ ! -f "$dest" ]; then
    curl -fL --progress-bar -o "$dest.part" "$url"
    if ! echo "$sha  $dest.part" | sha256sum -c --status -; then
      rm -f "$dest.part"
      echo "CHECKSUM MISMATCH for $url" >&2
      exit 1
    fi
    mv "$dest.part" "$dest"
  fi
  echo "$sha  $dest" | sha256sum -c -
}

echo "==> 1/6 Java API (mvn clean install, tests included)"
(cd "$ROOT" && mvn -B -q clean install)
JAR="$(ls "$ROOT"/desktop-api/target/forge-desktop-api-*-SNAPSHOT.jar | head -1)"

echo "==> 2/6 UI (npm ci, typecheck, tests, build)"
(cd "$ROOT/desktop" && npm ci --no-audit --no-fund && npm run typecheck && npx vitest run && npm run build)

echo "==> 3/6 Windows JRE (Temurin 21)"
JRE_ENC="${JRE_RELEASE//+/%2B}"
JRE_META="$(curl -fsSL "https://api.adoptium.net/v3/assets/release_name/eclipse/$JRE_ENC?architecture=x64&image_type=jre&os=windows&project=jdk")"
JRE_PKG="$(printf '%s' "$JRE_META" | python3 -c 'import json,sys;d=json.load(sys.stdin);d=d if isinstance(d,list) else [d];p=d[0]["binaries"][0]["package"];print(p["link"],p["checksum"])')"
JRE_URL="${JRE_PKG% *}"
JRE_SHA="${JRE_PKG#* }"
JRE_ZIP="$CACHE/$(basename "$JRE_URL")"
download_verified "$JRE_URL" "$JRE_ZIP" "$JRE_SHA"

echo "==> 4/6 Electron for win32-x64"
EV="$(node -p "require('$ROOT/desktop/node_modules/electron/package.json').version")"
EZ="$CACHE/electron-v$EV-win32-x64.zip"
BASE="https://github.com/electron/electron/releases/download/v$EV"
curl -fsSL -o "$CACHE/SHASUMS256-$EV.txt" "$BASE/SHASUMS256.txt"
E_SHA="$(grep -E " \*?electron-v$EV-win32-x64.zip\$" "$CACHE/SHASUMS256-$EV.txt" | awk '{print $1}')"
[ -n "$E_SHA" ] || { echo "no checksum for electron-v$EV-win32-x64.zip" >&2; exit 1; }
download_verified "$BASE/electron-v$EV-win32-x64.zip" "$EZ" "$E_SHA"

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
if [ "$UI_STATUS" = "wired" ]; then
  UI_NOTE="Інтерфейс працює з Java-сервісом: сумісність, ціни й рекомендації рахує Java."
else
  UI_NOTE="УВАГА (внутрішня збірка): інтерфейс поки показує демонстраційні дані та ще не підключений до Java-сервісу; Java запускається, але її результати в інтерфейсі не використовуються."
fi
cp "$ROOT/packaging/README-preview.txt" "$STAGE/README.txt"
sed -i "s/@VERSION@/$VERSION/g" "$STAGE/README.txt"
python3 - "$STAGE/README.txt" "$UI_NOTE" <<'PY'
import sys
path, note = sys.argv[1], sys.argv[2]
text = open(path, encoding="utf-8").read().replace("@UI_STATUS@", note)
open(path, "w", encoding="utf-8").write(text)
PY
GIT_REV="$(git -C "$ROOT" describe --always --dirty --abbrev=8 2>/dev/null || echo unknown)"
printf 'version=%s\ncommit=%s\nelectron=%s\njre=%s\nui=%s\n' "$VERSION" "$GIT_REV" "$EV" "$(basename "$JRE_URL")" "$UI_STATUS" > "$STAGE/BUILD-INFO.txt"

echo "==> 6/6 Zip"
rm -f "$OUT/$NAME.zip"
(cd "$OUT" && zip -qr -9 "$NAME.zip" "$NAME")
(cd "$OUT" && sha256sum "$NAME.zip" | tee "$NAME.zip.sha256")
ls -lh "$OUT/$NAME.zip"
