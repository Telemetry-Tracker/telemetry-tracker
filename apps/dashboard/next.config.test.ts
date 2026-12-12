import { expect, it } from "vitest";
import nextConfig from "./next.config";

it("keeps the password-reset query credential out of referrers", async () => {
  const policies = await nextConfig.headers?.();
  expect(policies).toContainEqual({
    source: "/reset-password",
    headers: expect.arrayContaining([{ key: "Referrer-Policy", value: "no-referrer" }]),
  });
});
