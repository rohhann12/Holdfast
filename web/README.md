# Holdfast web

Landing page, sign-in, account page, Pro checkout and the entitlement API that the Mac app and relay use.
Next.js 16, Better Auth, SQLite (`node:sqlite`), Dodo Payments. Needs Node 24.

This site is not deployed; only the download page in `download/` is. Checkout is test mode only: live Dodo keys are refused at start.

## Run locally

Run everything from `web/`. Secrets, accounts and mail stay in `.env.local` and `.data`, which are ignored by git.

    npm ci
    cp .env.example .env.local     # fill in the two secrets, set CHECKOUT_MODE=demo
    npm run build && npm start     # http://127.0.0.1:4310
    npm run seed                   # a Free and a Pro account, written to .data/test-accounts.txt

`npm run seed` and `npm run e2e` drive an installed Google Chrome.

    npm run typecheck && npm test && npm run build && npm run e2e

## The Mac download

    npm run release -- <Holdfast.dmg>     # checks the DMG, copies it in and writes lib/release.json
    npm run build:download                # the public page as plain files, in download/out
    (cd ../relay && npm ci)               # once, for wrangler
    (cd download && ../../relay/node_modules/.bin/wrangler deploy)

That publishes https://download.holdfast-app.workers.dev. The same `wrangler` with `dev --port 4320` previews it locally.

`release` refuses a DMG with a private address, test switch or home folder in it. The version, size, checksum and
"not notarized" notes on both sites come from `lib/release.json`, so the notes go once a stapled DMG is released.
`download/config.ts` holds the phone app link; while it is null, the page says the app is in testing. It also holds the
maker’s name, contact email and governing law for the public Privacy and Terms pages: don’t deploy while any is still in
[brackets]. Check the Privacy page again before releasing a Mac version that goes online or saves anything new. The
storefront’s own `/terms`, `/privacy` and `/refunds` are drafts for Pro and stay local.
`wrangler rollback --name download` puts the previous page and DMG back.

## How Pro is decided

`lib/entitlement.ts` reads `pro_grant`. The return page and the browser are never trusted, and purchases from one
checkout mode don't count in another.

- `CHECKOUT_MODE=demo`: a simulated payment page, on localhost only. No provider, no card, no charge.
- `CHECKOUT_MODE=dodo`: Dodo Payments' hosted checkout, with a `dodo_test_` key only.
- `CHECKOUT_MODE=off` (default): Pro can't be bought.

With Dodo, only a signed `payment.succeeded` webhook turns Pro on. It has to carry the account ID that `start` put in the
checkout's metadata, and `DODO_PRODUCT_ID`. A full `refund.succeeded` turns it off; a partial refund or a dispute doesn't.
Each `webhook-id` is applied once. Restore asks Dodo whether the recorded payments were refunded, but can't add one a
webhook never delivered: replay it from the Dodo dashboard instead.

### Try it with a Dodo test account

1. In the Dodo dashboard, in test mode, make a product with a one-time price and an API key.
2. Put `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY` and `DODO_PRODUCT_ID` in `.env`, and set `CHECKOUT_MODE=dodo`
   where it is set now. `.env.local` wins over `.env`.
3. `npm run build && npm start`, and in another terminal
   `npx dodopayments-cli wh listen http://127.0.0.1:4310/api/dodo/webhook`.
4. Buy Pro with card 4242 4242 4242 4242, 06/32, 123. Refund it from the dashboard to see Pro turn off.

The site shows the product's own price. To sell a subscription instead, handle `subscription.*` in `apply` in
`lib/dodo.ts` and let `oneTimePrice` accept it; until then a recurring product is refused.

## API for the Mac, phone and relay

`POST /api/device/start`, `POST /api/device/token`, `POST /api/device/signout`, `GET /api/entitlement`.
A Pro grant is a one-hour proof signed with `ENTITLEMENT_SECRET`, which the relay checks by itself.

## Mail

Without `RESEND_API_KEY`, password reset mail is written to `.data/outbox` and addresses are not confirmed. That only
works on localhost. With it, new accounts must confirm their address.

## Before hosting it

- Settle the open choices on `/terms`, `/privacy` and `/refunds`, which are drafts, and remove the draft notices.
- Set the secrets, `BASE_URL`, Resend and Dodo, with a webhook endpoint for `payment.succeeded` and `refund.succeeded`.
- SQLite and the rate limits assume one server process with a persistent disk. Use a hosted database and a shared
  limiter for more, and make sure the proxy sets `X-Forwarded-For` itself.
- Delete `public/download/Holdfast-mac.zip`, the local test build with the test unlock. Release a notarized DMG that has
  sign-in, and set `IPHONE_APP_URL` once there is one.
- Live payments need a deliberate code change in `lib/config.ts` and `lib/dodo.ts`.
