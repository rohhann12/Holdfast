import { DurableObject } from "cloudflare:workers";
import { isPrivate, privateMac } from "./access";
import { fail, reply } from "./reply";
import { grantExpiry } from "./grant";

type Attachment = { id: string; connectedAt: number; dead?: boolean };
type Pending = { socketId: string; settle: (response: Response) => void };

const MAX_PENDING = 8;
const MAX_REPLY = 16384;
const HEADER_PREFIX = "x-holdfast-";
const NEEDS_ENTITLEMENT = new Set(["/v1/pair", "/v1/hold", "/v1/extend", "/v1/set-end", "/v1/lid"]);

export class MacRelay extends DurableObject<Env> {
  private pending = new Map<string, Pending>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request: Request): Promise<Response> {
    const [, macId, path] = /^\/([0-9a-f]{32})(\/.*)$/.exec(new URL(request.url).pathname)!;
    if (path === "/socket") return this.openSocket(request);
    if (path === "/test/entitlement") return this.setTestEntitlement(request);
    if (path === "/entitlement") return this.setGrant(request, macId);
    if (NEEDS_ENTITLEMENT.has(path) && !(await this.entitled())) return fail(403, "remote_locked");
    return this.forward(request, path);
  }

  private async entitled(): Promise<boolean> {
    if (this.env.ENTITLEMENT_MODE === "web") {
      return Date.now() < ((await this.ctx.storage.get<number>("grantExpiresAt")) ?? 0);
    }
    if (this.env.ENTITLEMENT_MODE !== "test") return false;
    return (await this.ctx.storage.get<boolean>("testEntitled")) === true;
  }

  private async tokenHash(request: Request): Promise<string | null> {
    const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!token) return null;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  private async isMac(request: Request): Promise<boolean> {
    const hash = await this.tokenHash(request);
    if (hash === null) return false;
    if (isPrivate(this.env) && hash !== privateMac(this.env)?.tokenHash) return false;
    return hash === (await this.ctx.storage.get<string>("tokenHash"));
  }

  private async setGrant(request: Request, macId: string): Promise<Response> {
    if (!(await this.isMac(request))) return fail(401, "unauthorized");
    const data = await request.json<{ grant?: unknown }>().catch(() => null);
    const grant = data?.grant;
    if (grant !== null && typeof grant !== "string") return fail(400, "bad_request");
    const expiresAt = grant === null ? null : await grantExpiry(this.env, macId, grant);
    await this.ctx.storage.put("grantExpiresAt", expiresAt ?? 0);
    return reply(200, JSON.stringify({ entitled: expiresAt !== null }));
  }

  private async setTestEntitlement(request: Request): Promise<Response> {
    if (!(await this.isMac(request))) return fail(401, "unauthorized");
    const data = await request.json<{ entitled?: unknown }>().catch(() => null);
    if (typeof data?.entitled !== "boolean") return fail(400, "bad_request");
    await this.ctx.storage.put("testEntitled", data.entitled);
    return reply(200, JSON.stringify({ entitled: data.entitled }));
  }

  private async openSocket(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return fail(426, "upgrade_required");
    const hash = await this.tokenHash(request);
    if (!hash) return fail(401, "unauthorized");

    const expected = isPrivate(this.env)
      ? privateMac(this.env)?.tokenHash
      : ((await this.ctx.storage.get<string>("tokenHash")) ?? hash);
    if (expected !== hash) return fail(401, "unauthorized");

    for (const old of this.ctx.getWebSockets()) this.drop(old, 4000, "replaced");
    const now = Date.now();
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ id: crypto.randomUUID(), connectedAt: now } satisfies Attachment);
    await this.ctx.storage.put({ tokenHash: hash, lastSeen: now });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private lastPing(ws: WebSocket): number {
    const { connectedAt } = ws.deserializeAttachment() as Attachment;
    return Math.max(connectedAt, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0);
  }

  private async liveSocket(): Promise<WebSocket | null> {
    for (const ws of this.ctx.getWebSockets()) {
      if ((ws.deserializeAttachment() as Attachment).dead) continue;
      const seen = this.lastPing(ws);
      if (Date.now() - seen <= Number(this.env.STALE_MS)) return ws;
      await this.ctx.storage.put("lastSeen", seen);
      this.drop(ws, 4001, "stale");
    }
    return null;
  }

  private drop(ws: WebSocket, code: number, reason: string): void {
    const attachment = ws.deserializeAttachment() as Attachment;
    ws.serializeAttachment({ ...attachment, dead: true } satisfies Attachment);
    this.abandon(attachment.id);
    try {
      ws.close(code, reason);
    } catch {}
  }

  private abandon(socketId: string): void {
    for (const entry of this.pending.values()) {
      if (entry.socketId === socketId) entry.settle(fail(504, "mac_timeout"));
    }
  }

  private async offline(): Promise<Response> {
    const seen = await this.ctx.storage.get<number>("lastSeen");
    return fail(503, "mac_offline", { lastSeen: seen ? Math.floor(seen / 1000) : null });
  }

  private async forward(request: Request, path: string): Promise<Response> {
    let body: string;
    try {
      body = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await request.arrayBuffer());
    } catch {
      return fail(400, "bad_request");
    }

    const ws = await this.liveSocket();
    if (!ws) return this.offline();
    if (this.pending.size >= MAX_PENDING) return fail(429, "rate_limited", {}, { "Retry-After": "5" });

    const headers = Object.fromEntries([...request.headers].filter(([name]) => name.startsWith(HEADER_PREFIX)));
    const reqId = crypto.randomUUID();
    const { id: socketId } = ws.deserializeAttachment() as Attachment;

    return new Promise<Response>((resolve) => {
      const settle = (response: Response) => {
        clearTimeout(timer);
        this.pending.delete(reqId);
        resolve(response);
      };
      const timer = setTimeout(() => settle(fail(504, "mac_timeout")), Number(this.env.REPLY_TIMEOUT_MS));
      this.pending.set(reqId, { socketId, settle });
      try {
        ws.send(JSON.stringify({ type: "request", reqId, method: request.method, path, headers, body }));
      } catch {
        this.pending.delete(reqId);
        clearTimeout(timer);
        resolve(this.offline());
      }
    });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message !== "string") return;
    let data: { type?: unknown; reqId?: unknown; status?: unknown; signature?: unknown; body?: unknown };
    try {
      data = JSON.parse(message) ?? {};
    } catch {
      return;
    }
    if (data.type !== "response" || typeof data.reqId !== "string") return;
    const entry = this.pending.get(data.reqId);
    if (!entry || entry.socketId !== (ws.deserializeAttachment() as Attachment).id) return;

    const { status, signature, body } = data;
    const valid =
      typeof status === "number" &&
      Number.isInteger(status) &&
      status >= 200 &&
      status <= 599 &&
      ![204, 205, 304].includes(status) &&
      typeof body === "string" &&
      body.length <= MAX_REPLY &&
      (signature == null || (typeof signature === "string" && /^[0-9a-f]{64}$/.test(signature)));
    if (!valid) return entry.settle(fail(504, "mac_timeout"));

    entry.settle(reply(status, body, typeof signature === "string" ? { "X-Holdfast-Signature": signature } : {}));
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.closed(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.closed(ws);
  }

  private async closed(ws: WebSocket): Promise<void> {
    if ((ws.deserializeAttachment() as Attachment).dead) return;
    const seen = this.lastPing(ws);
    this.drop(ws, 1000, "closed");
    await this.ctx.storage.put("lastSeen", seen);
  }
}
