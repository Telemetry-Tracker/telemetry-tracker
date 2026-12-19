import { expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { WEB_ANALYTICS_COLLECT_PATH } from "./lib/web-analytics-config.js";

it("does not log collector query/body, referrer, cookie or client IP even with IP diagnostics enabled", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("IP_DIAGNOSTIC_LOG", "true");
  vi.stubEnv("SENTRY_DSN", "");
  const lines: string[] = [];
  const write = vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
    lines.push(String(chunk));
    return true;
  });
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    app = await createApp();
    const headers = { origin: "https://privacy-svc.example.test", "x-forwarded-for": "203.0.113.99", referer: "https://secret-referer.example.test", "content-type": "application/json" };
    const query = await app.inject({ method: "POST", url: `${WEB_ANALYTICS_COLLECT_PATH}?token=private-query-marker`, headers, payload: { raw: "private-payload-marker" }, remoteAddress: "192.0.2.111" });
    expect(query.statusCode).toBe(400);
    const jsonError = await app.inject({ method: "POST", url: WEB_ANALYTICS_COLLECT_PATH, headers, payload: '{"private-json-marker":' });
    expect(jsonError.statusCode).toBe(400);
    const cookie = await app.inject({ method: "POST", url: WEB_ANALYTICS_COLLECT_PATH, headers: { ...headers, cookie: "foreign=private-cookie-marker" }, payload: {} });
    expect(cookie.statusCode).toBe(400);
    const nonCollector = await app.inject({ method: "GET", url: "https://api.example.test/health", headers: { "x-forwarded-for": "198.51.100.99" } });
    expect(nonCollector.statusCode).toBe(200);
    // Unsupported methods go through the public Fastify fallback rather than the POST handler.
    const wrongMethod = await app.inject({ method: "GET", url: `${WEB_ANALYTICS_COLLECT_PATH}?token=private-wrong-method-marker`, headers });
    expect([404, 405]).toContain(wrongMethod.statusCode);
  } finally {
    await app?.close();
    write.mockRestore();
    vi.unstubAllEnvs();
  }
  const joined = lines.join("\n");
  expect(joined).toContain("Client IP diagnostic");
  for (const hidden of ["private-query-marker", "private-payload-marker", "private-json-marker", "private-cookie-marker", "private-wrong-method-marker", "secret-referer", "privacy-svc.example.test", "192.0.2.111", "203.0.113.99"]) {
    expect(joined, `${hidden} must not be logged`).not.toContain(hidden);
  }
});
