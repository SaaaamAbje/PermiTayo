/**
 * In-memory sliding-window rate limiter for sensitive server actions (e.g., AI assistant).
 * Note: In serverless deployments, each instance maintains its own window;
 * this provides effective burst protection alongside AI provider and database limits.
 */
const buckets = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  options: { maxRequests: number; windowMs: number },
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const now = Date.now();
  const cutoff = now - options.windowMs;
  const existing = (buckets.get(key) ?? []).filter((ts) => ts > cutoff);

  if (existing.length >= options.maxRequests) {
    const oldest = existing[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
    buckets.set(key, existing);
    return { allowed: false, retryAfterSeconds };
  }

  existing.push(now);
  buckets.set(key, existing);

  // Prevent unbounded memory growth across many keys
  if (buckets.size > 5000) {
    for (const [k, timestamps] of buckets.entries()) {
      if (timestamps.every((ts) => ts <= cutoff)) buckets.delete(k);
    }
  }

  return { allowed: true };
}

export function resetRateLimitBuckets() {
  buckets.clear();
}
