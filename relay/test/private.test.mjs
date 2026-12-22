import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { get } from "node:http";
import { after, before, test } from "node:test";
import { startRelay } from "./relay-server.mjs";

const relay = startRelay(8795);
const hex = (n) => randomBytes(n).toString("hex");
const owner = { id: hex(16), token: hex(32) };
const PRIVATE = ["--var", "ACCESS:private", "--var", "ENTITLEMENT_MODE:test"];
const secrets = [
  "--var", `ALLOWED_MAC_ID:${owner.id}`,
  "--var", `ALLOWED_MAC_TOKEN_SHA256:${createHash("sha256").update(owner.token).digest("hex")}`,
];

before(() => relay.start([...PRIVATE, ...secrets]));
after(() => relay.stop());

const socketStatus = (id, token) =>
  new Promise((resolve, reject) => {
    const headers = { Connection: "Upgrade", Upgrade: "websocket", Authorization: `Bearer ${token}`,
      "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": randomBytes(16).toString("base64") };
    const req = get(`${relay.base}/v1/mac/${id}/socket`, { headers }, (res) => resolve(res.resume().statusCode));
    req.on("upgrade", (res, socket) => {
      socket.destroy();
      resolve(res.statusCode);
    });
    req.on("error", reject);
  });

const unlock = (id, token) =>
  fetch(`${relay.base}/v1/mac/${id}/test/entitlement`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: '{"entitled":true}',
  });

test("another Mac can neither register, unlock nor be reached", async () => {
  const id = hex(16);
  const token = hex(32);
  assert.equal(await socketStatus(id, token), 404);
  assert.equal((await unlock(id, token)).status, 404);
  assert.equal((await unlock(id, owner.token)).status, 404);
  assert.equal((await fetch(`${relay.base}/v1/mac/${id}/v1/status`)).status, 404);
  assert.equal((await fetch(`${relay.base}/v1/mac/${id}/v1/pair`, { method: "POST", body: "{}" })).status, 404);
});

test("only the owner's token opens the owner's socket, even before the owner ever connected", async () => {
  assert.equal(await socketStatus(owner.id, hex(32)), 401);
  assert.equal(await socketStatus(owner.id, owner.token), 101);
  assert.equal(await socketStatus(owner.id, hex(32)), 401);
  assert.equal((await unlock(owner.id, hex(32))).status, 401);
  assert.equal((await unlock(owner.id, owner.token)).status, 200);
});

test("repeated pairing attempts are cut off", async () => {
  let limited = false;
  for (let i = 0; i < 100 && !limited; i++) {
    const res = await fetch(`${relay.base}/v1/mac/${owner.id}/v1/pair`, { method: "POST", body: "{}" });
    limited = res.status === 429;
    await res.text();
  }
  assert.ok(limited);
});

test("with a secret missing everything is refused", async () => {
  await relay.restart([...PRIVATE, ...secrets.slice(0, 2)]);
  assert.equal(await socketStatus(owner.id, owner.token), 404);
  assert.equal((await unlock(owner.id, owner.token)).status, 404);
  assert.equal((await fetch(`${relay.base}/v1/mac/${owner.id}/v1/status`)).status, 404);
});
