const MAX_LIFETIME = 3600;
const CLOCK_SLACK = 60;

export async function grantExpiry(env: Env, macId: string, grant: string): Promise<number | null> {
  const secret = (env as Env & { ENTITLEMENT_SECRET?: string }).ENTITLEMENT_SECRET;
  const match = /^([A-Za-z0-9_-]+)\.([0-9a-f]{64})$/.exec(grant);
  if (!secret || !match) return null;
  const [, payload, signature] = match;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const bytes = new Uint8Array(signature.match(/../g)!.map((pair) => parseInt(pair, 16)));
  if (!(await crypto.subtle.verify("HMAC", key, bytes, new TextEncoder().encode(payload)))) return null;

  try {
    const data = JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/")));
    const now = Date.now() / 1000;
    if (data.macId !== macId || data.plan !== "pro" || data.mode !== "test") return null;
    if (typeof data.exp !== "number" || data.exp <= now || data.exp > now + MAX_LIFETIME + CLOCK_SLACK) return null;
    return data.exp * 1000;
  } catch {
    return null;
  }
}
