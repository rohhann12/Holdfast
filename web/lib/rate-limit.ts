const buckets = new Map<string, { count: number; resetAt: number }>();

/** Per process. Put a shared limiter in front before running more than one instance. */
export function allow(key: string, limit: number, windowMs = 60_000, now = Date.now()): boolean {
  if (buckets.size > 10_000) {
    for (const [name, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(name);
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  return ++bucket.count <= limit;
}
