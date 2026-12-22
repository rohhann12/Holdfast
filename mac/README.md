# Holdfast for Mac (prototype 0.2)

A menu bar app that holds the Mac awake for a set time. Optionally, a paired phone can see and control
that over the internet through the Holdfast relay. Nothing is sold: the "unlock" is a test switch.

    phone --HTTPS--> relay (../HoldfastRelay) <--WebSocket opened by the Mac-- this app

## Build and test
    swift test
    sh scripts/build-app.sh                 # public build: prints the app path, writes dist/Holdfast.app.zip
    CONFIG=debug sh scripts/build-app.sh    # test build: test unlock, address settings, HOLDFAST_* variables, --headless
    sh scripts/build-dmg.sh <Holdfast.app>  # writes dist/Holdfast.dmg (needs uv)

The public build has no relay or account address, so it is the free timer only. To ship phone control, add
HoldfastRelayURL and HoldfastWebURL (https) to the Info.plist in build-app.sh. Builds are Apple silicon only.

### Sign, notarize and staple
The Account Holder of the Apple Developer team does this once:
1. Xcode > Settings > Accounts: add the Apple Account, select the team, Manage Certificates, +, Developer ID Application.
2. Create an app-specific password at account.apple.com, then run
   `xcrun notarytool store-credentials holdfast --apple-id <email> --team-id <TEAMID>` and paste it when asked.

Then, for each release (this uploads the app to Apple):

    security find-identity -v -p codesigning    # shows the exact identity name
    IDENTITY="Developer ID Application: Name (TEAMID)" NOTARY_PROFILE=holdfast sh scripts/release.sh

## Use
- Click the ring in the menu bar (or Holdfast in the Dock) and pick a time from 15 minutes to 8 hours, or up to 24 hours while the Mac is plugged in. Drag the rope to move the end earlier or later (or use the left and right arrow keys). Unplugging cuts a longer session to 8 hours. Extend or end
  it in the same place. This is free and needs no account or network.
- "Pair phone" shows a QR code and 4 digits; when the phone has entered them, click Allow.
  Phone control must be unlocked first: with a test Pro account, or "Unlock (test)" when no account website is set.
- "Stay reachable when idle" stops idle sleep while the screen is off or locked.
- Each paired phone shows "Connected now" while it keeps asking for the status, or when it was last seen.
- On battery, a mark on the rope shows about how far the charge should last. Longer times are allowed, with a warning.
- Settings opens inside the same popover. Test builds also have Advanced, with the relay and website addresses.

The display face is Sofia Sans Extra Condensed (SIL Open Font License, Resources/Fonts/OFL.txt).

## Limits
- It cannot wake a sleeping Mac. Choosing Sleep, an empty battery or shutdown takes it offline. So does closing the lid,
  unless "Keep going with the lid closed" is on during a session.

## Lid closed
- Off until someone reads the heat warning on this Mac. Then it applies to every session until turned off.
- It uses the kernel's `kPMSetClamshellSleepState` call: no password or helper to install. Apple's header names it, but
  the behaviour is undocumented, so a macOS update could break it.
- The setting is shared by the whole Mac and outlives the process that set it. A second copy of the app (`--lid-guard`) holds
  it and clears it when the session ends, the app goes away, or the app is silent for 20 seconds. The next launch clears
  one left behind, and so does a restart.
- It stops at 10% battery without power, or when macOS reports a serious or critical temperature, and says why.
- Known gap: macOS can clear the setting when the charger or a display is plugged in or removed. With the lid closed, the
  Mac then sleeps at once. The app says so afterwards.
- The built-in screen is told to turn off when the lid closes. Whether it locks follows the Mac's own Lock Screen setting.
- Test builds: `HOLDFAST_FAKE_LID=<file>` records the switch instead of using it, and the files `lid` (open, closed, none)
  and `thermal` (serious) in `HOLDFAST_HOME` stand in for the real ones.
- The relay can read request bodies (hold times, device names) but cannot forge commands: phone and Mac
  sign every message with a key that is never sent.
- The unlock is not tamper-proof and must not be treated as a licence check.
- Secrets are stored owner-only in ~/Library/Application Support/Holdfast/. Delete that folder to reset.

docs/APPLE.md is the research from prototype 0.1 (same-network wake); it is not a promise of wake.
