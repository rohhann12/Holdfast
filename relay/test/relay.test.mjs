import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { get } from "node:http";
import { after, before, test } from "node:test";
import { startRelay } from "./relay-server.mjs";

const relay = startRelay(8799);
const BASE = relay.base;
const TIMEOUTS = ["--var", "REPLY_TIMEOUT_MS:700", "--var", "STALE_MS:1500"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hex = (n) => randomBytes(n).toString("hex");

before(() => relay.start([...TIMEOUTS, "--var", "ENTITLEMENT_MODE:test"]));
after(() => relay.stop());

const url = (mac, path) => `${BASE}/v1/mac/${mac.id}${path}`;
const newMac = () => ({ id: hex(16), token: hex(32) });

function connect(mac, onRequest, token = mac.token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url(mac, "/socket").replace("http", "ws"), {
      headers: { Authorization: `Bearer ${token}` },
    });
    ws.received = [];
    ws.closed = new Promise((r) => ws.addEventListener("close", (e) => r(e.code)));
    ws.addEventListener("open", () => resolve(ws));
    ws.addEventListener("error", () => reject(new Error("socket refused")));
    ws.addEventListener("message", (event) => {
      if (event.data === "pong") return ws.received.push("pong");
      const request = JSON.parse(event.data);
      ws.received.push(request);
      const answer = onRequest?.(request);
      if (answer) ws.send(JSON.stringify({ type: "response", reqId: request.reqId, ...answer }));
    });
  });
}

const unlock = (mac, entitled = true, token = mac.token) =>
  fetch(url(mac, "/test/entitlement"), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ entitled }),
  });

const ok = () => ({ status: 200, signature: "a".repeat(64), body: '{"held":false}' });

test("unknown Mac is offline with no lastSeen", async () => {
  const res = await fetch(url(newMac(), "/v1/status"));
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: "mac_offline", lastSeen: null });
  assert.equal(res.headers.get("x-holdfast-signature"), null);
});

test("forwards method, path, x-holdfast headers and raw body; returns raw reply", async () => {
  const mac = newMac();
  const reply = { status: 409, signature: "b".repeat(64), body: '{ "error": "not_held" } é' };
  const ws = await connect(mac, () => reply);
  await unlock(mac);
  const body = '{ "minutes": 30, "note": "é" }';
  const res = await fetch(url(mac, "/v1/extend"), {
    method: "POST",
    headers: { "X-Holdfast-Device": "dev", "X-Holdfast-Signature": "sig", Authorization: "secret", "X-Other": "1" },
    body,
  });
  assert.equal(res.status, 409);
  assert.equal(await res.text(), reply.body);
  assert.equal(res.headers.get("x-holdfast-signature"), reply.signature);
  const [request] = ws.received;
  assert.equal(request.method, "POST");
  assert.equal(request.path, "/v1/extend");
  assert.equal(request.body, body);
  assert.deepEqual(request.headers, { "x-holdfast-device": "dev", "x-holdfast-signature": "sig" });
  ws.close();
});

test("an unsigned Mac reply stays unsigned", async () => {
  const mac = newMac();
  const ws = await connect(mac, () => ({ status: 401, signature: null, body: '{"error":"replay"}' }));
  const res = await fetch(url(mac, "/v1/status"));
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("x-holdfast-signature"), null);
  ws.close();
});

test("only the first token may claim a macId", async () => {
  const mac = newMac();
  const ws = await connect(mac, ok);
  await assert.rejects(connect(mac, ok, hex(32)));
  assert.equal((await fetch(url(mac, "/v1/status"))).status, 200);
  ws.close();
  await ws.closed;
  await assert.rejects(connect(mac, ok, hex(32)));
});

test("a new socket replaces the old one", async () => {
  const mac = newMac();
  const first = await connect(mac, ok);
  const second = await connect(mac, ok);
  assert.equal((await fetch(url(mac, "/v1/status"))).status, 200);
  assert.equal(await first.closed, 4000);
  assert.equal(first.received.length, 0);
  assert.equal(second.received.length, 1);
  second.close();
});

test("no reply is mac_timeout and the command is never re-sent", async () => {
  const mac = newMac();
  const ws = await connect(mac);
  const res = await fetch(url(mac, "/v1/release"), { method: "POST" });
  assert.equal(res.status, 504);
  assert.deepEqual(await res.json(), { error: "mac_timeout" });
  ws.close();
  await ws.closed;
  const again = await connect(mac, ok);
  await sleep(200);
  assert.equal(again.received.length, 0);
  again.close();
});

test("disconnect after delivery is mac_timeout, then offline with lastSeen", async () => {
  const mac = newMac();
  let ws;
  ws = await connect(mac, () => void ws.close());
  assert.equal((await fetch(url(mac, "/v1/release"), { method: "POST" })).status, 504);
  const res = await fetch(url(mac, "/v1/status"));
  assert.equal(res.status, 503);
  assert.ok(Math.abs((await res.json()).lastSeen - Date.now() / 1000) < 5);
});

test("a command sent while offline is not queued", async () => {
  const mac = newMac();
  const first = await connect(mac, ok);
  await unlock(mac);
  first.close();
  await first.closed;
  assert.equal((await fetch(url(mac, "/v1/hold"), { method: "POST", body: '{"minutes":5}' })).status, 503);
  const ws = await connect(mac, ok);
  await sleep(200);
  assert.equal(ws.received.length, 0);
  ws.close();
});

test("ping gets pong and keeps the Mac online; silence makes it offline", async () => {
  const mac = newMac();
  const ws = await connect(mac, ok);
  for (let i = 0; i < 4; i++) {
    await sleep(600);
    ws.send("ping");
  }
  assert.equal((await fetch(url(mac, "/v1/status"))).status, 200);
  assert.ok(ws.received.includes("pong"));
  await sleep(1800);
  assert.equal((await fetch(url(mac, "/v1/status"))).status, 503);
  assert.equal(await ws.closed, 4001);
});

test("a malformed Mac reply is not passed on", async () => {
  const mac = newMac();
  const ws = await connect(mac, () => ({ status: 204, signature: null, body: "" }));
  assert.equal((await fetch(url(mac, "/v1/status"))).status, 504);
  ws.close();
});

test("pair, hold and extend are locked until the Mac is entitled; status, release, unpair are not", async () => {
  const mac = newMac();
  const ws = await connect(mac, ok);
  const post = async (path) => (await fetch(url(mac, path), { method: "POST", body: "{}" })).status;
  for (const path of ["/v1/pair", "/v1/hold", "/v1/extend", "/v1/set-end", "/v1/lid"]) assert.equal(await post(path), 403);
  assert.equal(ws.received.length, 0);
  assert.equal((await fetch(url(mac, "/v1/status"))).status, 200);
  for (const path of ["/v1/release", "/v1/unpair"]) assert.equal(await post(path), 200);

  assert.equal((await unlock(mac, true, hex(32))).status, 401);
  assert.equal(await post("/v1/pair"), 403);
  assert.equal((await unlock(mac)).status, 200);
  for (const path of ["/v1/pair", "/v1/hold", "/v1/extend", "/v1/set-end", "/v1/lid"]) assert.equal(await post(path), 200);
  assert.equal((await unlock(mac, false)).status, 200);
  assert.equal(await post("/v1/hold"), 403);
  ws.close();
});

test("routes, methods, body size and socket auth are restricted", async () => {
  const mac = newMac();
  assert.equal((await fetch(url(mac, "/v1/wake"), { method: "POST" })).status, 404);
  assert.equal((await fetch(url(mac, "/v1/hold"))).status, 404);
  assert.equal((await fetch(url(mac, "/v1/status"), { method: "POST" })).status, 404);
  const big = await fetch(url(mac, "/v1/hold"), { method: "POST", body: "x".repeat(4097) });
  assert.equal(big.status, 413);
  assert.equal((await fetch(url(mac, "/v1/release"), { method: "POST", body: new Uint8Array([255]) })).status, 400);
  assert.equal((await fetch(url(mac, "/socket"))).status, 426);
  const unauthorised = await new Promise((resolve, reject) => {
    const headers = { Connection: "Upgrade", Upgrade: "websocket" };
    get(url(mac, "/socket"), { headers }, (res) => resolve(res.resume().statusCode)).on("error", reject);
  });
  assert.equal(unauthorised, 401);
});

test("CORS preflight allows the signed headers", async () => {
  const res = await fetch(url(newMac(), "/v1/hold"), { method: "OPTIONS" });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.match(res.headers.get("access-control-allow-headers"), /X-Holdfast-Signature/);
});

test("one macId is rate limited", async () => {
  const mac = newMac();
  let limited;
  for (let i = 0; i < 300 && !limited; i++) {
    const res = await fetch(url(mac, "/v1/status"));
    if (res.status === 429) limited = res;
    else await res.text();
  }
  assert.ok(limited, "never limited");
  assert.equal(limited.headers.get("retry-after"), "60");
  assert.deepEqual(await limited.json(), { error: "rate_limited" });
});

test("outside the test environment nobody is entitled and the mock cannot be set", async () => {
  await relay.restart(TIMEOUTS);
  const mac = newMac();
  const ws = await connect(mac, ok);
  assert.equal((await unlock(mac)).status, 404);
  assert.equal((await fetch(url(mac, "/v1/pair"), { method: "POST", body: "{}" })).status, 403);
  ws.close();
});
