import { MacRelay } from "./mac-relay";
import { cors, fail } from "./reply";

export { MacRelay };

const ROUTE = /^\/v1\/mac\/([0-9a-f]{32})(\/socket|\/test\/entitlement|\/entitlement|\/v1\/(?:status|pair|hold|extend|set-end|lid|release|unpair))$/;
const MAX_BODY = 4096;

async function readBody(request: Request): Promise<Uint8Array<ArrayBuffer> | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    for await (const chunk of request.body) {
      size += chunk.byteLength;
      if (size <= MAX_BODY) chunks.push(chunk);
    }
  }
  if (size > MAX_BODY) return null;
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export default {
  async fetch(request, env): Promise<Response> {
    const match = ROUTE.exec(new URL(request.url).pathname);
    if (!match) return fail(404, "not_found");
    const [, macId, path] = match;
    const socket = path === "/socket";
    const testOnly = path === "/test/entitlement";
    if (testOnly && env.ENTITLEMENT_MODE !== "test") return fail(404, "not_found");
    const grant = path === "/entitlement";
    if (grant && env.ENTITLEMENT_MODE !== "web") return fail(404, "not_found");

    if (request.method === "OPTIONS" && !socket) return new Response(null, { status: 204, headers: cors });
    if (request.method !== (socket || path === "/v1/status" ? "GET" : "POST")) return fail(404, "not_found");

    const ip = request.headers.get("cf-connecting-ip") ?? "local";
    const allowed =
      (await env.IP_LIMIT.limit({ key: ip })).success &&
      (socket || testOnly || (await env.MAC_LIMIT.limit({ key: macId })).success);
    if (!allowed) return fail(429, "rate_limited", {}, { "Retry-After": "60" });

    let body: Uint8Array<ArrayBuffer> | null = null;
    if (request.method === "POST") {
      body = await readBody(request);
      if (!body) return fail(413, "too_large");
    }

    const stub = env.MAC.get(env.MAC.idFromName(macId));
    return stub.fetch(new Request(`https://relay/${macId}${path}`, { method: request.method, headers: request.headers, body }));
  },
} satisfies ExportedHandler<Env>;
