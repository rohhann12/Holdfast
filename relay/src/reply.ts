export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST",
  "Access-Control-Allow-Headers":
    "Content-Type, X-Holdfast-Device, X-Holdfast-Time, X-Holdfast-Nonce, X-Holdfast-Signature",
  "Access-Control-Expose-Headers": "X-Holdfast-Signature, Retry-After",
  "Cache-Control": "no-store",
};

export function reply(status: number, body: string, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { ...cors, "Content-Type": "application/json", ...headers },
  });
}

export function fail(
  status: number,
  error: string,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Response {
  return reply(status, JSON.stringify({ error, ...extra }), headers);
}
