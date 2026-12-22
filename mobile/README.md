# Holdfast (iPhone controller)

Expo SDK 58 app. Pairs with a Mac through a relay (QR + 4-digit code + Allow on the Mac), then starts, shortens, extends and ends a keep-awake session.

## Run

    npm install
    npx expo start --host localhost --port 8081

Open `exp://127.0.0.1:8081` in the iOS Simulator, or http://127.0.0.1:8081 for the web preview (demo only, no pairing).
To open it on a phone with Expo Go on the same Wi-Fi, run `npx expo start --go --host lan` on a network you trust:
anyone on it can load the app and its source. Development builds also accept an `http://` relay on a private IPv4
address, so a phone can pair through a test relay on that network. Other builds require https.

## Checks

    npm run typecheck && npm run lint && npm test

## Protocol

Contract v2.2 (phone - relay - Mac). Device key is stored in the iOS Keychain; requests and replies are HMAC-signed.

## Design

One rope is the whole interface: slack while you choose a length, taut while a session holds, parted when the Mac can't be
reached. Its knots are the durations, and the ring runs down it as time passes. Drawing is in `src/ui/geometry.ts` and
`src/ui/Rope.tsx`, colors in `src/ui/theme.ts`. Type is Sofia Sans Extra Condensed plus the system font.

## Changing the end

Pull the rope or the timer sideways during a session. The gesture and its limits are in `src/ui/useEndDrag.ts` and
`src/ui/sessionEnd.ts`; one `set-end` goes to the Mac on release, and the screen shows the time the Mac answers with. The
Mac decides the limits: 5 minutes at least, 8 hours at most on battery, 24 on mains power. Macs older than v2.1 can only be
extended. On battery the rope changes color where the Mac's charge should run out (`src/ui/battery.ts`): a warning, never a
limit, and never a time the Mac did not estimate. While the app is open it reads the Mac's status every 10 seconds, so a cut or a change there shows up by itself.

An answer older than 25 seconds fades the countdown and says so. When the Mac is offline or two reads fail, the session
screen gives way to "Your Mac stopped answering", with the time the session was due to end and when the Mac was last seen.

## The lid

Closed-lid mode is one setting on the Mac, switched with `/v1/lid` once its heat warning has been read there. The words are
in `src/ui/lid.ts`: the app says the lid can be closed only while a fresh answer has `lidMode` `active`. With the lid closed,
turning the mode off or ending the session puts the Mac to sleep, so both ask first. Macs without the fields get the old line.

## Limits

- No remote wake. An asleep or offline Mac is reported as such.
- The relay is not deployed. A relay on 127.0.0.1 is reachable from the Simulator only.
- "Remote control locked" is a test entitlement; there is no billing.

## Before TestFlight

Apple Developer Program membership and a signing identity, an EAS project or local archive, a deployed https relay, the export-compliance answer, privacy policy and App Privacy
answers, and review notes (demo mode covers review without a Mac).
