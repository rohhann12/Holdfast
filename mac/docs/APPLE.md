# Apple constraints for Holdfast (checked 2026-12-22)

Tags: **[doc]** = source fetched; **[local]** = read-only check on this Mac; **[unverified]** = no fetched primary source, or not tested. No sleep or wake behaviour was tested.

## Bottom line
- Holdfast can stop **idle** sleep, and lid-close sleep through an undocumented kernel call (see "Lid closed" in the README). It cannot stop explicit sleep.
- Do not promise remote wake. It depends on settings, hardware, network and power state, and is untested here.
- No Amphetamine integration.

## This Mac [local]
MacBookPro18,1 (M1 Pro), macOS 27.2.1, on battery at check time. `pmset -g`: `womp 0`, `powernap 1`, `tcpkeepalive 1`, `lowpowermode 1`, `sleep 1` (held off by powerd, caffeinate, coreaudiod). `pmset -g cap` (Battery) lists `womp`, so the setting exists; it is off. `pmset -g sched` showed two system-owned wake events.

## Keeping awake
- `PreventUserIdleSystemSleep` prevents idle sleep only. The system "may still sleep for lid close, Apple menu, low battery, or other sleep reasons". The display may still sleep. [doc] <https://developer.apple.com/documentation/iokit/kiopmassertiontypepreventuseridlesystemsleep>
- Forced sleep (lid, Apple menu, thermal, low battery) cannot be prevented, only delayed via power notifications. [doc, archived] <https://developer.apple.com/library/archive/qa/qa1340/_index.html>
- `caffeinate -s` is valid only on AC. [local: `man caffeinate`]
- Lid closed with external display and power (closed-display mode) is an exception we did not confirm with an Apple page. [unverified]
- UI copy while closed-lid mode is not active: "Closing the lid, choosing Sleep or a low battery still puts it to sleep."

## Wake from sleep
- "Wake for network access" wakes the Mac when another computer uses its shared resources, and at intervals to re-advertise them. On laptops: System Settings > Battery > Options. The page says an Apple wireless device supporting 802.11n is required (Bonjour sleep proxy). [doc] <https://support.apple.com/guide/mac-help/share-your-mac-resources-when-its-in-sleep-mh27905/mac>
- Historical (2009, Snow Leopard, Intel): portables wake on demand only if on power **and** lid open or external display attached; the sleep proxy was AirPort/Time Capsule; maintenance wakes keep the screen dark, then the Mac sleeps again. [doc, archived Apple page; current applicability unverified] <https://web.archive.org/web/20090831113247/http:/support.apple.com/kb/HT3774>
- Apple TV / HomePod acting as sleep proxy: commonly reported, only a secondary source seen. [unverified] <https://en.wikipedia.org/wiki/Bonjour_Sleep_Proxy>
- `womp` is described as "wake on ethernet magic packet", same setting as Wake for network access. [local: `man pmset`]
- Magic packet over **Wi-Fi** on Apple silicon, lid closed or on battery: no primary source found. Treat as unsupported until tested. Ethernet (adapter/dock) is the better candidate, also untested. [unverified]
- Private Wi-Fi address: macOS may present a per-network MAC. "Fixed" (default on WPA2+) does not rotate; "Rotating" changes every 2 weeks. [doc] <https://support.apple.com/en-us/102509>. So a stored hardware MAC may be wrong for Wi-Fi; which address wakes a sleeping Mac is [unverified].
- Tailscale/VPN cannot wake a sleeping device by itself; an awake device on the same LAN must send the packet. [doc, vendor] <https://tailscale.com/blog/wake-on-lan-tailscale-upsnap>
- Wi-Fi client/AP isolation can block helper-to-Mac traffic and Bonjour. General networking behaviour; no source fetched. [unverified] The observed address is in a /21 (broadcast would be 10.10.15.255), which suggests a shared network; whether it isolates clients is unknown.
- After a network wake the Mac may re-sleep quickly. Whether a Holdfast assertion taken during a dark wake keeps it up is [unverified]; Apple notes the idle-sleep assertion does not itself put the system into dark wake (link above). A helper must treat "packet sent" and "Mac answered /v1/status" as separate results.

## Scheduled wake
- `IOPMSchedulePowerEvent` schedules wake/power-on and "must be called as root". [doc] <https://developer.apple.com/documentation/iokit/1557076-iopmschedulepowerevent>
- `pmset schedule wake` likewise modifies settings; `pmset` must be root to modify any. [local: `man pmset`]
- So an unprivileged app cannot pre-schedule a wake through these. It would need an admin-approved privileged daemon. Behaviour with the lid closed or on battery is [unverified]. **Recommendation: leave out of the prototype.**

## Launch at login
- `SMAppService` (macOS 13+) registers login items and agents; `register()` is subject to user approval, so show `.requiresApproval`. [doc] <https://developer.apple.com/documentation/servicemanagement/smappservice> <https://developer.apple.com/documentation/servicemanagement/smappservice/register()>
- `Sources/Holdfast/main.swift` uses `SMAppService.mainApp`, which expects an app bundle. Behaviour from a bare `swift run` binary is [unverified]; not registered or tested.

## Distribution
- Outside the App Store: sign with Developer ID and notarize; this is automated scanning, not App Review. [doc] <https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution>
- Gatekeeper expects identified-developer and notarized software. [doc] <https://support.apple.com/en-us/102445> A blocked app can be allowed via Privacy & Security > Open Anyway. [doc] <https://support.apple.com/guide/mac-help/open-an-app-by-overriding-security-settings-mh40617/mac> An ad-hoc build copied to another Mac should be expected to need this. [unverified, not tested]
- Mac App Store requires App Sandbox; a listener needs `com.apple.security.network.server`. [doc] <https://developer.apple.com/documentation/security/app-sandbox> Whether review would accept Holdfast is [unverified].
- Local network privacy (macOS 15+): user is prompted per app; command-line tools run from Terminal/SSH and launchd daemons are allowed automatically, launchd agents and apps are not. So a Terminal test can pass while the bundled app is blocked. [doc] <https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy> Add `NSLocalNetworkUsageDescription` and `NSBonjourServices` when bundling; whether an incoming-only listener triggers the prompt is [unverified].

## Amphetamine
- [local] Installed: 5.3.2. Its scripting dictionary (`Amphetamine.sdef`) has `start new session`, `end session`, `session is active`, `session time remaining`, `session is Trigger`. No script was run.
- Per the dictionary, `start new session` "ends any existing sessions", and `end session` takes no session identifier. There is no way to scope an end to a session we started; checking first is racy, since the user can replace the session in between.
- Author README: <https://github.com/x74353/Amphetamine/blob/main/README.md>
- **Recommendation: no integration.** Holdfast's own assertion coexists with Amphetamine's and releases only its own. Say in the UI that releasing Holdfast may leave the Mac awake because of another app.

## REA_Skill README (untrusted reference)
<https://github.com/smartworldarafath/REA_Skill> describes a library of reverse-engineering and security skills. Its headings and a keyword scan (wake, sleep, caffeinate, menu bar) showed no keep-awake or wake feature. Nothing to adopt; nothing installed, cloned or run.

Our own ideas, not from that README, using public interfaces only: show other apps' active assertions ("also kept awake by ...", via `IOPMCopyAssertionsByProcess` or `pmset -g assertions`); show AC/battery state and the womp setting read-only; a "wake readiness" checklist that never changes settings.
