import Fastify from "fastify";
import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { prisma } from "./lib/db.js";
import { issueServerRequestCredential, serverRequestInstallBatchLimit } from "./lib/server-request-counts.js";
import { SERVER_REQUEST_COUNTS_BATCH_PATH, utcDayString } from "./lib/web-analytics-config.js";
import { serverRequestIntakeRoutes } from "./routes/server-request-counts.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it("accepts only canonical install caps from 1 to 120, defaults to 12 when missing", () => {
  vi.stubEnv("TT_SERVER_REQUEST_COUNTS_MAX_BATCHES_PER_MINUTE", undefined);
  expect(serverRequestInstallBatchLimit()).toBe(12);
  for (const n of [1, 2, 12, 120]) expect(serverRequestInstallBatchLimit(String(n))).toBe(n);
  for (const invalid of ["", " 2", "2 ", "0", "02", "-1", "+2", "2.0", "1e2", "121", "99999", "Infinity"]) {
    expect(serverRequestInstallBatchLimit(invalid)).toBeNull();
  }
});

it("rejects all intake when explicitly misconfigured, before touching the database", async () => {
  vi.stubEnv("TT_SERVER_REQUEST_COUNTS_ENABLED", "true");
  vi.stubEnv("TT_SERVER_REQUEST_COUNTS_MAX_BATCHES_PER_MINUTE", "0");
  const db = vi.spyOn(prisma, "$transaction");
  const app = Fastify({ logger: false });
  await app.register(serverRequestIntakeRoutes);
  try {
    expect((await app.inject({ method:"POST", url:SERVER_REQUEST_COUNTS_BATCH_PATH })).statusCode).toBe(404);
    vi.stubEnv("TT_SERVER_REQUEST_COUNTS_MAX_BATCHES_PER_MINUTE", "2");
    expect((await app.inject({ method:"POST", url:SERVER_REQUEST_COUNTS_BATCH_PATH })).statusCode).toBe(404);
    expect(db).not.toHaveBeenCalled();
  } finally { await app.close(); }
});

it("caps every attempt in the pre-body, pre-DB hook at two per fixed minute and resists runtime cap changes", async () => {
  vi.stubEnv("TT_SERVER_REQUEST_COUNTS_ENABLED", "true");
  vi.stubEnv("TT_SERVER_REQUEST_COUNTS_MAX_BATCHES_PER_MINUTE", "2");
  const db = vi.spyOn(prisma, "$transaction");
  const app = Fastify({ logger: false });
  await app.register(serverRequestIntakeRoutes);
  let millis = Date.parse("2026-12-19T12:00:00Z");
  vi.spyOn(Date, "now").mockImplementation(() => millis);
  const post = (url = SERVER_REQUEST_COUNTS_BATCH_PATH) => app.inject({ method:"POST", url });
  try {
    expect((await post()).statusCode).toBe(401);
    expect((await post(`${SERVER_REQUEST_COUNTS_BATCH_PATH}?unaccepted=fixture`)).statusCode).toBe(400);
    vi.stubEnv("TT_SERVER_REQUEST_COUNTS_MAX_BATCHES_PER_MINUTE", "120");
    const { token } = issueServerRequestCredential(randomUUID());
    const blocked = await app.inject({
      method:"POST", url:SERVER_REQUEST_COUNTS_BATCH_PATH,
      headers: {authorization:`Bearer ${token}`},
      payload: { day:utcDayString(new Date()), batchId:randomUUID(), counts:[{routeId:"home",count:1}] },
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers["retry-after"]).toBe("60");
    const tooBig = await app.inject({
      method:"POST", url:SERVER_REQUEST_COUNTS_BATCH_PATH,
      headers: {authorization:`Bearer ${token}`,"content-type":"application/json"},
      payload: " ".repeat(8193),
    });
    expect(tooBig.statusCode).toBe(429);
    expect(db).not.toHaveBeenCalled();
    millis += 60_000;
    expect((await post()).statusCode).toBe(401);
  } finally { await app.close(); }
});
