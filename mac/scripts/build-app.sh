#!/bin/sh
# Builds Holdfast.app. The default is the public build: no test unlock, address overrides or local http.
# CONFIG=debug builds the test app. IDENTITY="Developer ID Application: ..." signs it for notarization.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
CONFIG=${CONFIG:-release}
IDENTITY=${IDENTITY:--}
SCRATCH=${SCRATCH:-${TMPDIR:-/tmp}/holdfast-build}
OUT=${OUT:-$ROOT/dist}
swift build -c "$CONFIG" --package-path "$ROOT" --scratch-path "$SCRATCH"
APP="$SCRATCH/Holdfast.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$OUT"
cp "$SCRATCH/$CONFIG/Holdfast" "$APP/Contents/MacOS/"
[ "$CONFIG" = debug ] || strip -S -x "$APP/Contents/MacOS/Holdfast"
cp -R "$ROOT/Resources" "$APP/Contents/Resources"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>app.holdfast.agent</string>
<key>CFBundleName</key><string>Holdfast</string>
<key>CFBundleExecutable</key><string>Holdfast</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>0.5.0</string>
<key>CFBundleVersion</key><string>4</string>
<key>CFBundleIconFile</key><string>Holdfast</string>
<key>ATSApplicationFontsPath</key><string>Fonts</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
</dict></plist>
PLIST
plutil -lint "$APP/Contents/Info.plist"
if [ "$IDENTITY" = - ]; then
  codesign --force --sign - "$APP"
else
  codesign --force --options runtime --timestamp --sign "$IDENTITY" "$APP"
fi
codesign --verify --strict "$APP"
rm -f "$OUT/Holdfast.app.zip"
ditto -c -k --keepParent "$APP" "$OUT/Holdfast.app.zip"
echo "App: $APP"
echo "Zip: $OUT/Holdfast.app.zip"
