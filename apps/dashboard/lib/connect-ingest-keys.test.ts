import { expect, it } from "vitest";
import { canSuggestConnectIngestKey } from "./connect-ingest-keys";

it("keeps live ingest keys but rejects expired, revoked, malformed-expiry and source-map-only keys", () => {
  const now = Date.parse("2026-12-22T11:00:00Z");
  const cases = [
    { revokedAt: null },
    { revokedAt: null, expiresAt: "2026-12-22T11:00:01Z" },
    { revokedAt: null, sourceMapUpload: true },
    { revokedAt: null, expiresAt: "2026-12-22T10:59:59Z" },
    { revokedAt: null, expiresAt: "2026-12-22T11:00:00Z" },
    { revokedAt: null, expiresAt: "invalid" },
    { revokedAt: "2026-12-22T10:59:59Z" },
  ];
  expect(cases.map(key => canSuggestConnectIngestKey(key, now))).toEqual([true, true, false, false, false, false, false]);
});
