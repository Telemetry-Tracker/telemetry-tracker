import { describe, expect, it } from "vitest";
import { createWorkerReadiness, listenWorkerHealth } from "./webhook-worker-health.js";

describe("webhook worker readiness", () => {
  it("fails closed before any completed iteration, after staleness and during drain", () => {
    let now = 0;
    const r = createWorkerReadiness(60_000, () => now);
    expect(r.ready()).toBe(false);
    r.completed();
    expect(r.ready()).toBe(true);
    now = 60_001;
    expect(r.ready()).toBe(false);
    r.completed();
    expect(r.ready()).toBe(true);
    r.drain();
    r.completed();
    expect(r.ready()).toBe(false);
  });

  it("tracks an executing iteration with a bounded stale limit and fails immediately on error", () => {
    let now = 0;
    const r = createWorkerReadiness(60_000, () => now);
    r.started();
    expect(r.ready()).toBe(false);
    r.completed();
    now = 59_000;
    r.started();
    now = 100_000;
    expect(r.ready()).toBe(true);
    now = 119_001;
    expect(r.ready()).toBe(false);
    r.failure();
    r.started();
    expect(r.ready()).toBe(false);
    r.completed();
    expect(r.ready()).toBe(true);
    r.failure();
    expect(r.ready()).toBe(false);
  });

  it("serves only minimal health status and never returns healthy before completion", async () => {
    const r = createWorkerReadiness(60_000);
    const server = await listenWorkerHealth(r, 0, "127.0.0.1");
    try {
      const addr = server.address();
      if (!addr || typeof addr === "string") throw new Error("No fixture health port");
      const u = "http://127.0.0.1:" + addr.port;
      expect((await fetch(u + "/health")).status).toBe(503);
      r.completed();
      const response = await fetch(u + "/health");
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true });
      expect((await fetch(u + "/other")).status).toBe(404);
      expect((await fetch(u + "/health", { method: "POST" })).status).toBe(404);
      r.drain();
      expect((await fetch(u + "/health")).status).toBe(503);
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
