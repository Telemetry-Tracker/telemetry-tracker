import { expect, it } from "vitest";
import nextConfig from "./next.config";

it("keeps the password-reset query credential out of referrers", async () => {
  const policies = await nextConfig.headers?.();
  expect(policies).toContainEqual({
    source: "/reset-password",
    headers: expect.arrayContaining([{ key: "Referrer-Policy", value: "no-referrer" }]),
  });
});

it("restricts dashboard frames, base URLs and plugin content", async () => {
  const policies = await nextConfig.headers?.();
  expect(policies).toContainEqual({
    source: "/dashboard/:path*",
    headers: [{
      key: "Content-Security-Policy",
      value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
    }],
  });
});
