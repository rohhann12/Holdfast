# Holdfast relay

Cloudflare Worker that tunnels the phone's HTTPS requests to the Mac over a WebSocket the Mac opens.
One Durable Object per `macId`. Phone and Mac sign with HMAC end to end; the relay holds no device key,
queues nothing and retries nothing. It cannot wake a sleeping Mac. It does not log bodies.

Not deployed.

## Run locally

    npm install
    npm run dev:test   # http://127.0.0.1:8787, mock entitlement enabled
    npm run dev        # same, everything remote stays locked
    npm run typecheck && npm test

`127.0.0.1` is reachable from this Mac and its iOS Simulator only, not from a physical phone.

## Phone on the same Wi-Fi (test only)

    npm run dev:lan   # http://<this Mac's Wi-Fi address>:8789, demo mode

Set that URL as the relay in the Mac app, so the QR carries it. It is plain HTTP: use a trusted network only.
Commands stay HMAC-signed, but anyone on the network can read them.
Always start it through the script: it turns off wrangler's local explorer, which a spoofed `Host`
header otherwise opens to the whole network. The address changes if Wi-Fi changes.

## Mac

- `GET /v1/mac/<macId>/socket` (WebSocket), `Authorization: Bearer <macToken>`. `macId` is 32 hex,
  `macToken` 64 hex. The first token used for a `macId` claims it.
- Send the text `ping` every 25 s; the relay answers `pong`. Silent for 60 s means offline.
- Receives `{"type":"request","reqId","method","path","headers","body"}`, answers
  `{"type":"response","reqId","status","signature","body"}` within 10 s.
- Close codes: 4000 replaced by a newer socket, 4001 stale.

## Phone

`GET|POST /v1/mac/<macId>/v1/{status,pair,hold,extend,set-end,lid,release,unpair}`, signing only the inner path.

Unsigned relay errors:

| Status | `error` | Meaning |
|---|---|---|
| 403 | `remote_locked` | `pair`, `hold`, `extend`, `set-end`, `lid` on a Mac without entitlement |
| 503 | `mac_offline` (+`lastSeen`) | Not delivered to the Mac |
| 504 | `mac_timeout` | Delivered, outcome unknown; re-read status |
| 429 | `rate_limited` (+`Retry-After`) | 120/min per Mac, 600/min per IP, 8 in flight |
| 413 / 400 / 404 | `too_large` / `bad_request` / `not_found` | Body over 4 KB, not UTF-8, unknown route |

## Entitlement (`ENTITLEMENT_MODE`)

`pair`, `hold`, `extend`, `set-end` and `lid` are gated. Durations and AC power are enforced by the Mac only. `status`, `release` and `unpair` are not. No real payments exist.

| Mode | Who decides |
|---|---|
| `locked` (default) | Nobody is entitled |
| `web` (`npm run dev:web`, port 8788) | A grant signed by the account server |
| `test` (`npm run dev:test`, port 8787) | Isolated demo: the Mac sets it with `POST /v1/mac/<macId>/test/entitlement` `{"entitled":true}` |

In `web` mode the Mac posts `{"grant":"..."|null}` to `/v1/mac/<macId>/entitlement` with
`Authorization: Bearer <macToken>`, after it has connected once, and gets `{"entitled":bool}`.

`grant` is `base64url({"macId","plan":"pro","mode":"test","exp"})`, a `.`, then the hex HMAC-SHA256 of that
base64url string keyed with `ENTITLEMENT_SECRET`. `exp` is at most an hour ahead. The relay locks at `exp`,
or at once on `null` or an invalid grant. It never calls the account server, so a cancelled plan can stay
usable until the last grant expires if the Mac does not post `null`.

For local runs `ENTITLEMENT_SECRET` lives in the untracked `.dev.vars`, shared with the account server only.

## Deploying (not done; needs Rohan's go-ahead)

1. `npx wrangler login` with the Cloudflare account that will own it.
2. `npm run typecheck && npm test`
3. `npm run deploy`. SQLite-backed Durable Objects and rate limit bindings are used; check current plan limits
   and pricing before deploying, so nothing paid is enabled by accident.
4. Put the printed `https://holdfast-relay.<subdomain>.workers.dev` origin in the Mac app; the QR carries it to the phone.

The deployed config has `ENTITLEMENT_MODE=locked`, so pair, hold and extend are refused. `web` mode would
also need a deployed account server and `npx wrangler secret put ENTITLEMENT_SECRET`. To try a phone over mobile data before real entitlement exists, a separate throwaway test
deployment would be needed: `npx wrangler deploy --name holdfast-relay-test --var ENTITLEMENT_MODE:test`.
There anyone can unlock their own Mac, which is why it must not be the production Worker.

## Before a real deployment

The account server needs a real payment provider and production hardening. Anyone can claim an unused `macId`, and rate limits
are Cloudflare's per-location approximate limits.
