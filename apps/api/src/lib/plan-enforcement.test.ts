import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const consumeIngestRps = vi.fn(() => true);

vi.mock("./ingest-project-rps.js", () => ({
  consumeIngestRps: (...args: unknown[]) => consumeIngestRps(...args),
}));

vi.mock("./db.js", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(async () => ({
        organization_id: "org-1",
      })),
    },
    organization: {
      findFirst: vi.fn(async () => ({
        plan_tier: "FREE",
        stripe_customer_id: null,
        stripe_subscription_status: null,
        stripe_current_period_end: null,
      })),
    },
    usageMonthly: {
      findUnique: vi.fn(async () => ({ ingest_units: 250_000 })),
    },
    $queryRaw: vi.fn(async () => []),
  },
}));

import { assertIngestPlanOrReply } from "./plan-enforcement.js";
import { prisma } from "./db.js";

describe("assertIngestPlanOrReply", () => {
  beforeEach(() => {
    consumeIngestRps.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns monthly_ingest_quota before consuming RPS when quota is exceeded", async () => {
    const result = await assertIngestPlanOrReply(prisma, "project-1", 1, ["app-a"]);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.body.code).toBe("monthly_ingest_quota");
    expect(consumeIngestRps).not.toHaveBeenCalled();
  });

  it("returns the current usage when a batch would exceed the cap", async () => {
    vi.mocked(prisma.usageMonthly.findUnique).mockResolvedValueOnce({
      ingest_units: 240_000,
    } as Awaited<ReturnType<typeof prisma.usageMonthly.findUnique>>);

    const result = await assertIngestPlanOrReply(prisma, "project-1", 20_000, ["app-a"]);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.body).toMatchObject({ code: "monthly_ingest_quota", used: 240_000, limit: 250_000 });
  });

  it("matches legacy padded app labels when checking registered ingest apps", async () => {
    vi.mocked(prisma.usageMonthly.findUnique).mockResolvedValueOnce({
      ingest_units: 0,
    } as Awaited<ReturnType<typeof prisma.usageMonthly.findUnique>>);
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ app: "web" }]);

    const result = await assertIngestPlanOrReply(prisma, "project-1", 1, ["web"]);

    expect(result.ok).toBe(true);
    const sqlArg = vi.mocked(prisma.$queryRaw).mock.calls[0]?.[0] as {
      strings?: string[];
    };
    expect(sqlArg.strings?.join("") ?? "").toContain("TRIM(app)");
  });
});
