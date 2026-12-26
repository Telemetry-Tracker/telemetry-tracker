type ConnectIngestKey = {
  revokedAt: string | null;
  expiresAt?: string | null;
  sourceMapUpload?: boolean;
};

/** Connect never suggests higher-privilege CI/source-map keys; ingest API permissions are unchanged. */
export function canSuggestConnectIngestKey(key: ConnectIngestKey, now: number): boolean {
  return !key.revokedAt && !key.sourceMapUpload &&
    (key.expiresAt == null || Date.parse(key.expiresAt) > now);
}
