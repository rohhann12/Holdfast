import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { startRelay } from "./relay-server.mjs";

const SECRET = "test-grant-secret";
const relay = startRelay(8797);
const hex = (n) => randomBytes(n).toString("hex");
const now = () => Math.floor(Date.now() / 1000);

before(() => relay.start(["--var", "ENTITLEMENT_MODE:web", "--var", `ENTITLEMENT_SECRET:${SECRET}`]));
after(() => relay.stop());

function sign(claims, secret = SECRET) {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${createHmac("sha256", secret).update(payload).digest("hex")}`;
}

async function fakeMac() {
  const id = hex(16);
  const token = hex(32);
  const base = `${relay.base}/v1/mac/${id}`;
  const ws = new WebSocket(`${base.replace("http", "ws")}/socket`, { headers: { Authorization: `Bearer ${token}` } });
  const delivered = [];
  ws.addEventListener("message", ({ data }) => {
    const request = JSON.parse(data);
    delivered.push(request.path);
    ws.send(JSON.stringify({ type: "response", reqId: request.reqId, status: 200, signature: null, body: "{}" }));
  });
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });
  const post = (path, body = "{}", headers) => fetch(base + path, { method: "POST", body, headers });
  return {
    id,
    delivered,
    post,
    close: () => ws.close(),
    status: () => fetch(`${base}/v1/status`),
    claims: (extra) => ({ macId: id, plan: "pro", mode: "test", exp: now() + 3600, ...extra }),
    grant: (grant, bearer = token) =>
      post("/entitlement", JSON.stringify({ grant }), { Authorization: `Bearer ${bearer}` }),
  };
}

const GATED = ["/v1/pair", "/v1/hold", "/v1/extend", "/v1/set-end"];
const entitled = async (response) => (await response.json()).entitled;

test("a signed grant unlocks pair and commands until it is cleared", async () => {
  const mac = await fakeMac();
  for (const path of GATED) assert.equal((await mac.post(path)).status, 403);
  assert.deepEqual(mac.delivered, []);
  assert.equal(await entitled(await mac.grant(sign(mac.claims()))), true);
  for (const path of GATED) assert.equal((await mac.post(path)).status, 200);
  assert.equal(await entitled(await mac.grant(null)), false);
  assert.equal((await mac.post("/v1/hold")).status, 403);
  assert.equal((await mac.status()).status, 200);
  assert.equal((await mac.post("/v1/release")).status, 200);
  assert.equal((await mac.post("/v1/unpair")).status, 200);
  mac.close();
});

test("forged, foreign, free, stale and over-long grants lock the Mac", async () => {
  const mac = await fakeMac();
  const bad = {
    forged: sign(mac.claims(), "other-secret"),
    foreign: sign(mac.claims({ macId: hex(16) })),
    free: sign(mac.claims({ plan: "free" })),
    live: sign(mac.claims({ mode: "live" })),
    expired: sign(mac.claims({ exp: now() - 1 })),
    overlong: sign(mac.claims({ exp: now() + 7200 })),
    garbage: "not-a-grant",
  };
  for (const [name, grant] of Object.entries(bad)) {
    await mac.grant(sign(mac.claims()));
    assert.equal(await entitled(await mac.grant(grant)), false, name);
    assert.equal((await mac.post("/v1/hold")).status, 403, name);
  }
  mac.close();
});

test("the lock returns when the grant expires", async () => {
  const mac = await fakeMac();
  await mac.grant(sign(mac.claims({ exp: now() + 2 })));
  assert.equal((await mac.post("/v1/hold")).status, 200);
  await new Promise((resolve) => setTimeout(resolve, 2100));
  assert.equal((await mac.post("/v1/hold")).status, 403);
  mac.close();
});

test("only the Mac can post a grant, and the demo unlock does not exist", async () => {
  const mac = await fakeMac();
  assert.equal((await mac.grant(sign(mac.claims()), hex(32))).status, 401);
  assert.equal((await mac.post("/v1/hold")).status, 403);
  assert.equal((await mac.grant(7)).status, 400);
  assert.equal((await mac.post("/test/entitlement", '{"entitled":true}')).status, 404);
  mac.close();
});
