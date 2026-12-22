export type PrivateMac = { macId: string; tokenHash: string };

type PrivateEnv = Env & { ACCESS?: string; ALLOWED_MAC_ID?: string; ALLOWED_MAC_TOKEN_SHA256?: string };

export const isPrivate = (env: Env) => (env as PrivateEnv).ACCESS === "private";

export function privateMac(env: Env): PrivateMac | null {
  const { ALLOWED_MAC_ID: macId, ALLOWED_MAC_TOKEN_SHA256: tokenHash } = env as PrivateEnv;
  if (!/^[0-9a-f]{32}$/.test(macId ?? "") || !/^[0-9a-f]{64}$/.test(tokenHash ?? "")) return null;
  return { macId: macId!, tokenHash: tokenHash! };
}

export function secureTransport(url: URL): boolean {
  return url.protocol === "https:" || url.hostname === "127.0.0.1" || url.hostname === "localhost";
}
