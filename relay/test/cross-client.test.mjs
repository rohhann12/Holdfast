import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { startRelay } from "./relay-server.mjs";

const relay = startRelay(8798);
before(() => relay.start(["--var", "ENTITLEMENT_MODE:test"]));
after(() => relay.stop());

const hex = (n) => randomBytes(n).toString("hex");
const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const hmac = (key, ...parts) => createHmac("sha256", key).update(parts.join("\n")).digest("hex");

test("the fake clients reproduce the contract's test vectors", () => {
  const secret = "00112233445566778899aabbccddeeff";
  const deviceId = "0123456789abcdef0123456789abcdef";
  assert.equal(hmac(secret, "pair", "4821", deviceId), "a23983dbb3253946f4a4885f9c08b97d2bc6c0046d9c19167132abf20dc7a3fc");
  const key = hmac(secret, "holdfast-device-v1", deviceId);
  assert.equal(key, "8e08b8d74bafd5f4f91aae69aacfe4d181e3f99402161e7062a45abba03bc3f8");
  assert.equal(
    hmac(key, "req", "GET", "/v1/status", "1800000000", "ffeeddccbbaa99887766554433221100", sha256("")),
    "513bdb59ca66b102de7d7a59d7fefd820c5187fba49d4838b04f2f574e494c5a",
  );
});

function fakeMac(secret, code) {
  const devices = new Map();
  const nonces = new Set();
  const mac = { approved: false, remaining: 0 };
  const unsigned = (status, error) => ({ status, signature: null, body: JSON.stringify({ error }) });

  mac.handle = ({ method, path, headers, body }) => {
    if (path === "/v1/pair") {
      const { deviceId, proof } = JSON.parse(body);
      if (proof !== hmac(secret, "pair", code, deviceId)) return unsigned(403, "wrong_code");
      if (!mac.approved) return unsigned(202, "approval_pending");
      const key = hmac(secret, "holdfast-device-v1", deviceId);
      devices.set(deviceId, key);
      const reply = JSON.stringify({ name: "Fake Mac" });
      return { status: 200, body: reply, signature: hmac(key, "pair-ok", deviceId, sha256(reply)) };
    }
    const id = headers["x-holdfast-device"];
    const key = devices.get(id);
    if (!key) return unsigned(401, "unknown_device");
    const time = headers["x-holdfast-time"];
    const nonce = headers["x-holdfast-nonce"];
    if (headers["x-holdfast-signature"] !== hmac(key, "req", method, path, time, nonce, sha256(body))) {
      return unsigned(401, "bad_signature");
    }
    if (Math.abs(Date.now() / 1000 - Number(time)) > 60) return unsigned(401, "clock_skew");
    if (nonces.has(nonce)) return unsigned(401, "replay");
    nonces.add(nonce);
    if (path === "/v1/hold") mac.remaining = JSON.parse(body).minutes * 60;
    if (path === "/v1/extend") mac.remaining += JSON.parse(body).minutes * 60;
    if (path === "/v1/set-end") mac.remaining = JSON.parse(body).remainingSeconds;
    if (path === "/v1/release") mac.remaining = 0;
    if (path === "/v1/unpair") devices.delete(id);
    const reply = JSON.stringify({ held: mac.remaining > 0, remainingSeconds: mac.remaining });
    return { status: 200, body: reply, signature: hmac(key, "res", nonce, "200", sha256(reply)) };
  };
  return mac;
}

test("phone pairs, controls and is revoked through the relay with end-to-end signatures", async () => {
  const id = hex(16);
  const token = hex(32);
  const secret = hex(16);
  const deviceId = hex(16);
  const mac = fakeMac(secret, "4821");
  const base = `${relay.base}/v1/mac/${id}`;

  const socket = new WebSocket(`${base.replace("http", "ws")}/socket`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  socket.addEventListener("message", ({ data }) => {
    const request = JSON.parse(data);
    socket.send(JSON.stringify({ type: "response", reqId: request.reqId, ...mac.handle(request) }));
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve);
    socket.addEventListener("error", reject);
  });
  await fetch(`${base}/test/entitlement`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: '{"entitled":true}',
  });

  const pair = (code) =>
    fetch(`${base}/v1/pair`, {
      method: "POST",
      body: JSON.stringify({ deviceId, proof: hmac(secret, "pair", code, deviceId) }),
    });
  assert.equal((await pair("0000")).status, 403);
  assert.equal((await pair("4821")).status, 202);
  mac.approved = true;
  const paired = await pair("4821");
  const key = hmac(secret, "holdfast-device-v1", deviceId);
  assert.equal(paired.headers.get("x-holdfast-signature"), hmac(key, "pair-ok", deviceId, sha256(await paired.text())));

  async function call(method, path, body = "", { nonce = hex(16), time = Math.floor(Date.now() / 1000), sent = body } = {}) {
    const res = await fetch(base + path, {
      method,
      body: method === "POST" ? sent : undefined,
      headers: {
        "X-Holdfast-Device": deviceId,
        "X-Holdfast-Time": String(time),
        "X-Holdfast-Nonce": nonce,
        "X-Holdfast-Signature": hmac(key, "req", method, path, time, nonce, sha256(body)),
      },
    });
    const text = await res.text();
    const signed = res.headers.get("x-holdfast-signature") === hmac(key, "res", nonce, res.status, sha256(text));
    return { status: res.status, signed, ...JSON.parse(text) };
  }

  assert.deepEqual(await call("GET", "/v1/status"), { status: 200, signed: true, held: false, remainingSeconds: 0 });
  assert.equal((await call("POST", "/v1/hold", '{"minutes":30}')).remainingSeconds, 1800);
  assert.equal((await call("POST", "/v1/extend", '{"minutes":60}')).remainingSeconds, 5400);
  const setEnd = '{"remainingSeconds":86400}';
  const once = hex(16);
  const moved = await call("POST", "/v1/set-end", setEnd, { nonce: once });
  assert.deepEqual([moved.status, moved.signed, moved.remainingSeconds], [200, true, 86400]);
  assert.equal((await call("POST", "/v1/set-end", setEnd, { nonce: once })).error, "replay");
  const forged = await call("POST", "/v1/set-end", setEnd, { sent: '{"remainingSeconds":1}' });
  assert.equal(forged.error, "bad_signature");
  assert.equal(mac.remaining, 86400);
  assert.equal((await call("POST", "/v1/release", "{}")).held, false);

  const nonce = hex(16);
  await call("GET", "/v1/status", "", { nonce });
  assert.equal((await call("GET", "/v1/status", "", { nonce })).error, "replay");
  assert.equal((await call("GET", "/v1/status", "", { time: 1800000000 - 1e8 })).error, "clock_skew");
  const tampered = await call("POST", "/v1/hold", '{"minutes":1}', { sent: '{"minutes":480}' });
  assert.equal(tampered.error, "bad_signature");
  assert.equal(mac.remaining, 0);

  assert.equal((await call("POST", "/v1/unpair", "{}")).status, 200);
  assert.equal((await call("GET", "/v1/status")).error, "unknown_device");
  socket.close();
});
