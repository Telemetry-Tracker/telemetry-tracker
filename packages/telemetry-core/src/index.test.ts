import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  buildIngestHeaders,
  init,
  ingestError,
  shutdown,
  trackEvent,
  trackError,
  getConfigOrNull,
  getSessionId,
} from "./index.js";

describe("buildIngestHeaders", () => {
  it("includes Authorization when apiKey is set", () => {
    const h = buildIngestHeaders({ apiKey: "tt_live_abc_def" });
    expect(h.Authorization).toBe("Bearer tt_live_abc_def");
    expect(h["Content-Type"]).toBe("application/json");
  });

  it("omits Authorization when apiKey is missing", () => {
    const h = buildIngestHeaders({});
    expect(h.Authorization).toBeUndefined();
  });
});

describe("ingest fetch", () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => "" });

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, text: async () => "" });
    init({
      ingestUrl: "http://localhost:3001",
      app: "test-app",
      apiKey: "tt_live_pub_secret",
      batchInterval: 0,
      environment: "test",
    });
  });

  afterEach(() => {
    shutdown();
    vi.unstubAllGlobals();
  });

  it("sends Authorization on trackEvent when batching disabled", async () => {
    trackEvent("test_event");
    await new Promise((r) => setTimeout(r, 10));
    expect(fetchMock).toHaveBeenCalled();
    const [, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(opts.headers).toMatchObject({
      Authorization: "Bearer tt_live_pub_secret",
    });
    expect(getConfigOrNull()?.apiKey).toBe("tt_live_pub_secret");
  });

  it("shutdown clears config and stops further ingest", () => {
    expect(getSessionId()).toBeTruthy();
    shutdown();
    expect(getConfigOrNull()).toBeNull();
    expect(getSessionId()).toBeNull();
    fetchMock.mockClear();
    trackEvent("after_shutdown");
    trackError(new Error("after_shutdown"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ingestError returns a Promise that settles after POST /ingest/error (core 1.5)", async () => {
    const pending = ingestError(new Error("fatal"), { source: "uncaughtException" });
    expect(pending).toBeInstanceOf(Promise);
    await pending;
    const errorCall = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("/ingest/error")
    );
    expect(errorCall).toBeTruthy();
    const [, opts] = errorCall as [string, RequestInit];
    expect(JSON.parse(String(opts.body))).toMatchObject({
      message: "fatal",
      context: { source: "uncaughtException" },
    });
  });

  it.each([
    [null, "null"],
    [undefined, "undefined"],
    ["str", "str"],
    [9, "9"],
    [{ x: 1 }, '{"x":1}'],
  ])("ingestError normalizes %j", async (value, message) => {
    await ingestError(value, { source: "uncaughtException" });
    const errorCall = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("/ingest/error")
    );
    expect(errorCall).toBeTruthy();
    const body = JSON.parse(String((errorCall![1] as RequestInit).body));
    expect(body.message).toBe(message);
  });

  it("awaits an in-flight trackError send on a second ingestError (trackError; throw)", async () => {
    fetchMock.mockClear();
    let release!: () => void;
    fetchMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, text: async () => "" });
        })
    );
    const err = new Error("shared");
    trackError(err, { source: "manual" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const second = ingestError(err, { source: "uncaughtException" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    let secondDone = false;
    void second.then(() => {
      secondDone = true;
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(secondDone).toBe(false);
    release();
    await second;
    expect(secondDone).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["frozen", (e: Error) => Object.freeze(e)],
    ["sealed", (e: Error) => Object.seal(e)],
    ["non-extensible", (e: Error) => Object.preventExtensions(e)],
  ] as const)("ingestError reports %s Error objects without mutating them", async (_label, lock) => {
    fetchMock.mockClear();
    const err = lock(new Error("locked"));
    await expect(ingestError(err, { source: "uncaughtException" })).resolves.toBeUndefined();
    const errorCall = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("/ingest/error")
    );
    expect(errorCall).toBeTruthy();
    expect(JSON.parse(String((errorCall![1] as RequestInit).body)).message).toBe("locked");
    // Second call is deduped without a new fetch.
    await ingestError(err, { source: "uncaughtException" });
    const errorCalls = fetchMock.mock.calls.filter((c) =>
      String(c[0]).includes("/ingest/error")
    );
    expect(errorCalls).toHaveLength(1);
  });

  it("awaits in-flight trackError for a frozen Error (trackError; throw)", async () => {
    fetchMock.mockClear();
    let release!: () => void;
    fetchMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, text: async () => "" });
        })
    );
    const err = Object.freeze(new Error("frozen-shared"));
    trackError(err, { source: "manual" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const second = ingestError(err, { source: "uncaughtException" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release();
    await second;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("flush() (#843)", () => {
  it("sends queued events and resolves after the batch request settles", async () => {
    const core = await import("./index.js");
    let release!: () => void;
    const fetchMock = vi.fn(
      () => new Promise<Response>((r) => { release = () => r(new Response("{}", { status: 200 })); })
    );
    vi.stubGlobal("fetch", fetchMock);
    core.init({ app: "t", ingestUrl: "http://x", apiKey: "k", environment: "test", batchInterval: 60000 });
    core.trackEvent("job_done");
    expect(core.pendingEventCount()).toBe(1);
    let done = false;
    const p = core.flush().then(() => { done = true; });
    await new Promise((r) => setTimeout(r, 5));
    expect(core.pendingEventCount()).toBe(0);
    expect(done).toBe(false);
    const batchCalls = fetchMock.mock.calls.filter((c) => String(c[0]).endsWith("/ingest/batch"));
    expect(batchCalls).toHaveLength(1);
    release();
    await p;
    expect(done).toBe(true);
    core.shutdown();
    vi.unstubAllGlobals();
  });

  it("bounds batches and direct sends under a prolonged transport stall", async () => {
    vi.useFakeTimers();
    const core = await import("./index.js");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.fn((_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new Error("timeout")), { once: true });
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      core.init({ app: "stall", ingestUrl: "http://local", apiKey: "k", batchSize: 1 });
      for (let i = 0; i < 10_000; i++) {
        core.trackEvent("stalled");
        core.trackError(new Error("stalled"));
      }
      expect(fetchMock.mock.calls.filter(([url]) => url.endsWith("/ingest/batch"))).toHaveLength(4);
      expect(fetchMock.mock.calls.filter(([url]) => url.endsWith("/ingest/error")).length).toBeLessThanOrEqual(16);
      expect(core.pendingEventCount()).toBe(32);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("dropping new telemetry"));
      const flushed = core.flush();
      expect(core.flush()).toBe(flushed);
      await vi.advanceTimersByTimeAsync(150_000);
      await flushed;
      expect(core.pendingEventCount()).toBe(0);
    } finally {
      core.shutdown();
      warn.mockRestore();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("bounds ordinary batch sends and drains queued batches under the original configuration", async () => {
    const core = await import("./index.js");
    const releases: (() => void)[] = [];
    const received: { url: string; key: string; events: { name: string; app: string }[] }[] = [];
    vi.stubGlobal("fetch", (url: string, options: RequestInit) => {
      if (!url.endsWith("/ingest/batch")) return Promise.resolve(new Response(null, { status: 204 }));
      received.push({
        url,
        key: new Headers(options.headers).get("Authorization") ?? "",
        events: JSON.parse(String(options.body)).events,
      });
      return new Promise<Response>((resolve) => releases.push(() => resolve(new Response(null, { status: 204 }))));
    });
    try {
      core.init({ app: "first", ingestUrl: "http://first", apiKey: "a", batchSize: 1 });
      for (let i = 0; i < 7; i++) core.trackEvent(`event-${i}`);
      expect(received).toHaveLength(4);
      expect(core.pendingEventCount()).toBe(3);

      core.init({ app: "second", ingestUrl: "http://second", apiKey: "b", batchSize: 1 });
      core.trackEvent("second-event");
      let done = false;
      const flushed = core.flush().then(() => { done = true; });
      expect(done).toBe(false);
      core.shutdown();

      while (releases.length) {
        expect(releases.length).toBeLessThanOrEqual(4);
        for (const release of releases.splice(0)) release();
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      await flushed;
      expect(core.pendingEventCount()).toBe(0);
      expect(received.slice(0, 7)).toEqual(Array.from({ length: 7 }, (_, i) => ({
        url: "http://first/ingest/batch",
        key: "Bearer a",
        events: [expect.objectContaining({ name: `event-${i}`, app: "first" })],
      })));
      expect(received[7]).toEqual({
        url: "http://second/ingest/batch",
        key: "Bearer b",
        events: [expect.objectContaining({ name: "second-event", app: "second" })],
      });
    } finally {
      core.shutdown();
      vi.unstubAllGlobals();
    }
  });

  it("reports transport failures, releases the slot and does not retry batches", async () => {
    const core = await import("./index.js");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let batches = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      if (!url.endsWith("/ingest/batch")) return new Response(null, { status: 204 });
      batches++;
      if (batches === 1) throw new Error("transport unavailable");
      return new Response(null, { status: batches === 2 ? 503 : 204 });
    });
    try {
      core.init({ app: "test", ingestUrl: "http://local", apiKey: "test", batchSize: 1 });
      for (let i = 0; i < 5; i++) core.trackEvent("event");
      await core.flush();
      expect(batches).toBe(5);
      expect(warn).toHaveBeenCalledWith("[telemetry] batch send error:", expect.any(Error));
      expect(warn).toHaveBeenCalledWith("[telemetry] batch ingest failed:", 503);
    } finally {
      core.shutdown();
      warn.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("deduplicates an Error within a config and can report it after a tenant switch", async () => {
    const core = await import("./index.js");
    const fetchMock = vi.fn(async (_url: string) => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const error = new Error("synthetic report");
      core.init({ app: "first", ingestUrl: "http://first", apiKey: "a" });
      await Promise.all([core.ingestError(error), core.ingestError(error)]);
      core.init({ app: "second", ingestUrl: "http://second", apiKey: "b" });
      await core.ingestError(error);
      expect(fetchMock.mock.calls.map(([url]) => url).filter((url) => String(url).endsWith("/ingest/error")))
        .toEqual(["http://first/ingest/error", "http://second/ingest/error"]);
    } finally {
      core.shutdown();
      vi.unstubAllGlobals();
    }
  });

});
