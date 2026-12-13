import { expect, it } from "vitest";
import { resolveBriefServedMetaOptions, resolveRequestUntilBucketMs } from "./brief-runtime-config.js";

it("keeps local snapshot and acknowledgement configuration", () => {
  const env = {
    BRIEF_REQUEST_UNTIL_BUCKET_MS: "120000",
    TELEMETRY_BRIEF_SERVED_META_TTL_MS: "30000",
    TELEMETRY_BRIEF_SERVED_META_MAX_PER_USER_ORG: "3",
  };
  expect(resolveRequestUntilBucketMs(env)).toBe(120000);
  expect(resolveBriefServedMetaOptions(env)).toEqual({ ttlMs: 30000, maxPerUserOrg: 3 });
  expect(resolveRequestUntilBucketMs({ BRIEF_REQUEST_UNTIL_BUCKET_MS: "-1" })).toBe(60000);
});
