/** In-memory token bucket per project for plan `maxIngestRps` (single-process; sufficient for self-host v1). */
const INACTIVE_MS = 60_000;
let nextSweepAt = 0;
const buckets = new Map<string, { tokens: number; lastRefillMs: number }>();

export function consumeIngestRps(projectId: string, maxRps: number): boolean {
  if (!Number.isFinite(maxRps) || maxRps <= 0) return true;
  const now = Date.now();
  if (now >= nextSweepAt) {
    nextSweepAt = now + INACTIVE_MS;
    // A project unused this long would refill to its full allowance anyway.
    for (const [id, bucket] of buckets) {
      if (now - bucket.lastRefillMs >= INACTIVE_MS) buckets.delete(id);
    }
  }
  let bucket = buckets.get(projectId);
  if (!bucket) {
    bucket = { tokens: maxRps, lastRefillMs: now };
    buckets.set(projectId, bucket);
  }
  const elapsedSec = (now - bucket.lastRefillMs) / 1000;
  if (elapsedSec > 0) {
    bucket.tokens = Math.min(maxRps, bucket.tokens + elapsedSec * maxRps);
    bucket.lastRefillMs = now;
  }
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

/** Test helper */
export function resetIngestRpsBucketsForTests(): void {
  buckets.clear();
  nextSweepAt = 0;
}
