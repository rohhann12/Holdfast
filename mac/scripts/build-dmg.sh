#!/bin/sh
# Packs dist/Holdfast.dmg from a Holdfast.app: sh scripts/build-dmg.sh <Holdfast.app> [first-open note]
# Needs uv; it fetches the pinned dmgbuild, which lays out the window without opening Finder.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
APP=$1
NOTE=${2-}
OUT=${OUT:-$ROOT/dist}
TEMP=$(mktemp -d)
trap 'rm -rf "$TEMP"' EXIT
codesign --verify --strict "$APP"
mkdir -p "$OUT"
FONT="$ROOT/Resources/Fonts/SofiaSansExtraCondensed_800ExtraBold.ttf"
if [ -n "$NOTE" ]; then
  swift "$ROOT/scripts/dmg-background.swift" "$FONT" "$TEMP/background.tiff" "$NOTE"
else
  swift "$ROOT/scripts/dmg-background.swift" "$FONT" "$TEMP/background.tiff"
fi
rm -f "$OUT/Holdfast.dmg"
uvx --from dmgbuild==1.6.5 dmgbuild -s "$ROOT/scripts/dmg-settings.py" \
  -D app="$APP" -D background="$TEMP/background.tiff" Holdfast "$OUT/Holdfast.dmg"
echo "DMG: $OUT/Holdfast.dmg"
