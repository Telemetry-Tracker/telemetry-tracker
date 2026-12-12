/** Separate from ingest quota. Per-process limits, matching existing ingest
 * throttling; shared rate limiting is needed for strict multi-replica caps. */
const WINDOW_MS = 60_000;

export class CheckInRateLimiter {
  private nextSweepAt = 0;
  private buckets = new Map<string, { count: number; until: number }>();
  consume(monitorId: string, projectId: string, now = Date.now()): boolean {
    // Expire buckets periodically; only authenticated monitor/project IDs enter.
    if (now >= this.nextSweepAt) {
      this.nextSweepAt = now + WINDOW_MS;
      for (const [key, bucket] of this.buckets) {
        if (bucket.until <= now) this.buckets.delete(key);
      }
    }
    const keys = [[`m:${monitorId}`, 12], [`p:${projectId}`, 600]] as const;
    for (const [key, max] of keys) {
      const bucket = this.buckets.get(key);
      if (bucket && bucket.until <= now) this.buckets.delete(key);
      else if (bucket && bucket.count >= max) return false;
    }
    for (const [key] of keys) {
      const bucket = this.buckets.get(key) ?? { count: 0, until: now + WINDOW_MS };
      bucket.count++;
      this.buckets.set(key, bucket);
    }
    return true;
  }
}
export function isCheckInPreviewBot(agent: string): boolean {
  return /slackbot|discordbot|twitterbot|facebookexternalhit|linkedinbot|telegrambot|whatsapp|skypeuripreview|microsoftpreview|googlebot|bingbot|applebot|mattermost|iframely|embedly/i.test(agent);
}
