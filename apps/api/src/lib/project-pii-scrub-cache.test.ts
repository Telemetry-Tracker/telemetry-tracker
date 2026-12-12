import Fastify from "fastify";
import { describe, expect, it, vi, afterEach } from "vitest";
import {
  clearProjectPiiScrubSettingsCache,
  loadProjectPiiDenyKeys,
  projectPiiScrubCacheHas,
} from "./project-pii-scrub-cache.js";
import type { PrismaClient } from "@prisma/client";

describe("loadProjectPiiDenyKeys", () => {
  afterEach(() => {
    clearProjectPiiScrubSettingsCache();
    vi.restoreAllMocks();
  });

  it("caches deny keys per projectId and does not leak across projects", async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce({ pii_scrub_settings: { denyKeys: ["a"] } })
      .mockResolvedValueOnce({ pii_scrub_settings: { denyKeys: ["b"] } });
    const prisma = { project: { findFirst } } as unknown as PrismaClient;

    expect(await loadProjectPiiDenyKeys(prisma, "proj-a", 1_000)).toEqual(["a"]);
    expect(await loadProjectPiiDenyKeys(prisma, "proj-b", 1_000)).toEqual(["b"]);
    expect(await loadProjectPiiDenyKeys(prisma, "proj-a", 1_500)).toEqual(["a"]);
    expect(findFirst).toHaveBeenCalledTimes(2);
    expect(projectPiiScrubCacheHas("proj-a")).toBe(true);
    expect(projectPiiScrubCacheHas("proj-b")).toBe(true);
  });

  it("coalesces cold lookups by project without sharing results across projects", async () => {
    const findFirst = vi.fn(async ({ where }) => ({ pii_scrub_settings: { denyKeys: [where.id] } }));
    const prisma = { project: { findFirst } } as unknown as PrismaClient;
    const requests = Array.from({ length: 64 }, (_, i) =>
      loadProjectPiiDenyKeys(prisma, i % 2 ? "project-b" : "project-a", 1_000)
    );
    expect(await Promise.all(requests)).toEqual(
      Array.from({ length: 64 }, (_, i) => [i % 2 ? "project-b" : "project-a"])
    );
    expect(findFirst).toHaveBeenCalledTimes(2);
  });

  it("does not restore stale PII settings when invalidation races a pending read", async () => {
    type Row = { pii_scrub_settings: { denyKeys: string[] } };
    let finishOldRead!: (row: Row) => void;
    const findFirst = vi.fn()
      .mockImplementationOnce(() => new Promise<Row>((resolve) => { finishOldRead = resolve; }))
      .mockResolvedValueOnce({ pii_scrub_settings: { denyKeys: ["new-key"] } });
    const prisma = { project: { findFirst } } as unknown as PrismaClient;
    const old = loadProjectPiiDenyKeys(prisma, "project", 1_000);
    await Promise.resolve();
    clearProjectPiiScrubSettingsCache("project");
    const fresh = loadProjectPiiDenyKeys(prisma, "project", 1_001);
    finishOldRead({ pii_scrub_settings: { denyKeys: ["old-key"] } });
    expect(await Promise.all([old, fresh])).toEqual([["new-key"], ["new-key"]]);
    expect(findFirst).toHaveBeenCalledTimes(2);
  });

  it("releases expired entries even when the expired project never returns", async () => {
    const findFirst = vi.fn().mockResolvedValue({ pii_scrub_settings: { denyKeys: ["private"] } });
    const prisma = { project: { findFirst } } as unknown as PrismaClient;
    await loadProjectPiiDenyKeys(prisma, "retired", 1_000);
    await loadProjectPiiDenyKeys(prisma, "active", 60_999);

    await loadProjectPiiDenyKeys(prisma, "unrelated", 61_000);
    expect(projectPiiScrubCacheHas("retired")).toBe(false);
    expect(await loadProjectPiiDenyKeys(prisma, "active", 61_001)).toEqual(["private"]);
    expect(findFirst).toHaveBeenCalledTimes(3);
  });

  it("invalidates a single project on clear", async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValue({ pii_scrub_settings: { denyKeys: ["x"] } });
    const prisma = { project: { findFirst } } as unknown as PrismaClient;
    await loadProjectPiiDenyKeys(prisma, "proj-1", 1_000);
    clearProjectPiiScrubSettingsCache("proj-1");
    expect(projectPiiScrubCacheHas("proj-1")).toBe(false);
    await loadProjectPiiDenyKeys(prisma, "proj-1", 1_100);
    expect(findFirst).toHaveBeenCalledTimes(2);
  });

  it("rejects expired policy during a failed refresh without sharing it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const findFirst = vi.fn()
      .mockResolvedValueOnce({ pii_scrub_settings: { denyKeys: ["private"] } })
      .mockRejectedValue(new Error("db down"));
    const prisma = { project: { findFirst } } as unknown as PrismaClient;

    await expect(loadProjectPiiDenyKeys(prisma, "project", 1_000)).resolves.toEqual(["private"]);
    await expect(loadProjectPiiDenyKeys(prisma, "project", 61_000)).rejects.toMatchObject({ statusCode: 503 });
    expect(projectPiiScrubCacheHas("project")).toBe(false);
    await expect(loadProjectPiiDenyKeys(prisma, "other", 61_001)).rejects.toMatchObject({ statusCode: 503 });
    expect(findFirst).toHaveBeenCalledTimes(3);
  });

  it("rejects ingest when no policy has been loaded", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const prisma = {
      project: {
        findFirst: vi.fn().mockRejectedValue(new Error("db down")),
      },
    } as unknown as PrismaClient;

    await expect(loadProjectPiiDenyKeys(prisma, "proj-x")).rejects.toMatchObject({ statusCode: 503 });
    expect(warn).toHaveBeenCalled();
    expect(projectPiiScrubCacheHas("proj-x")).toBe(false);
  });

  it("reports a retryable failure to concurrent callers and can recover", async () => {
    const findFirst = vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ pii_scrub_settings: null });
    const prisma = { project: { findFirst } } as unknown as PrismaClient;
    const api = Fastify();
    const write = vi.fn();
    api.post("/", async (_request, reply) => {
      await loadProjectPiiDenyKeys(prisma, "project");
      write();
      return reply.code(204).send();
    });
    try {
      await api.ready();
      const responses = await Promise.all([api.inject({ method: "POST", url: "/" }),
        api.inject({ method: "POST", url: "/" })]);
      for (const response of responses) {
        expect(response.statusCode).toBe(503);
        expect(response.headers["retry-after"]).toBe("5");
      }
      expect(write).not.toHaveBeenCalled();
      expect(findFirst).toHaveBeenCalledTimes(1);
      expect((await api.inject({ method: "POST", url: "/" })).statusCode).toBe(204);
      expect(write).toHaveBeenCalledOnce();
    } finally {
      await api.close();
    }
  });

  it("rejects malformed stored JSON", async () => {
    const prisma = {
      project: {
        findFirst: vi.fn().mockResolvedValue({
          pii_scrub_settings: { denyKeys: "not-an-array" },
        }),
      },
    } as unknown as PrismaClient;
    await expect(loadProjectPiiDenyKeys(prisma, "proj-bad")).rejects.toMatchObject({ statusCode: 503 });
  });

  it("returns scrubSessionUserEmail from cached settings", async () => {
    const { loadProjectPiiScrubSettings } = await import(
      "./project-pii-scrub-cache.js"
    );
    const findFirst = vi.fn().mockResolvedValue({
      pii_scrub_settings: { denyKeys: [], scrubSessionUserEmail: true },
    });
    const prisma = { project: { findFirst } } as unknown as PrismaClient;
    const settings = await loadProjectPiiScrubSettings(prisma, "proj-email", 1_000);
    expect(settings.scrubSessionUserEmail).toBe(true);
  });
});
