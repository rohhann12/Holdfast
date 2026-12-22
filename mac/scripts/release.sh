#!/bin/sh
# Builds, signs, notarizes and staples dist/Holdfast.dmg. This uploads the app to Apple's notary service.
#   IDENTITY="Developer ID Application: Name (TEAMID)" NOTARY_PROFILE=holdfast sh scripts/release.sh
# NOTARY_PROFILE is a keychain profile made once with: xcrun notarytool store-credentials holdfast
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
: "${IDENTITY:?set IDENTITY to your Developer ID Application identity}"
: "${NOTARY_PROFILE:?set NOTARY_PROFILE to your notarytool keychain profile}"
export IDENTITY
export SCRATCH="${SCRATCH:-${TMPDIR:-/tmp}/holdfast-release}"
export OUT="${OUT:-$ROOT/dist}"
APP="$SCRATCH/Holdfast.app"
DMG="$OUT/Holdfast.dmg"

case "$IDENTITY" in
  "Developer ID Application: "*) ;;
  *) echo "IDENTITY must be a \"Developer ID Application: ...\" identity" >&2; exit 1 ;;
esac
if ! security find-identity -v -p codesigning | grep -qF "\"$IDENTITY\""; then
  echo "Not in your keychain: $IDENTITY" >&2
  exit 1
fi

notarize() {
  RESULT=$(xcrun notarytool submit "$1" --keychain-profile "$NOTARY_PROFILE" --wait --output-format json) || true
  if [ "$(printf '%s' "$RESULT" | plutil -extract status raw -o - - 2>/dev/null)" != Accepted ]; then
    echo "Apple did not accept $1: $RESULT" >&2
    echo "Details: xcrun notarytool log <id> --keychain-profile $NOTARY_PROFILE" >&2
    exit 1
  fi
}

# The app is stapled before it is packed, so a copy opens without asking Apple online.
sh "$ROOT/scripts/build-app.sh"
notarize "$OUT/Holdfast.app.zip"
xcrun stapler staple "$APP"
rm -f "$OUT/Holdfast.app.zip"
ditto -c -k --keepParent "$APP" "$OUT/Holdfast.app.zip"

sh "$ROOT/scripts/build-dmg.sh" "$APP"
codesign --force --timestamp --sign "$IDENTITY" "$DMG"
notarize "$DMG"
xcrun stapler staple "$DMG"

xcrun stapler validate "$APP"
xcrun stapler validate "$DMG"
spctl --assess --type execute --verbose "$APP"
spctl --assess --type open --context context:primary-signature --verbose "$DMG"
stat -f "%z bytes" "$DMG"
shasum -a 256 "$DMG"
