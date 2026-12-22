import { allow } from './rate-limit.ts';

const MAX_BODY = 4096;

export const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

export const fail = (status: number, error: string) => json(status, { error });

export function limited(request: Request, route: string, limit: number): Response | null {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  return allow(`${route}:${ip}`, limit) ? null : json(429, { error: 'rate_limited' }, { 'Retry-After': '60' });
}

export async function readObject(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > MAX_BODY) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const bearer = (request: Request) =>
  /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1];
