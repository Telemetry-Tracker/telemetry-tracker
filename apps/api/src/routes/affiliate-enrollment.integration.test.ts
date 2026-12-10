import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { createApp } from "../app.js";
import { prisma } from "../lib/db.js";
import { applyAffiliateTestEnv, restoreEnv, snapshotEnv } from "./affiliate-test-helpers.js";
import { CURRENT_AFFILIATE_TERMS_VERSION } from "./affiliate-enrollment.js";

const enabled = process.env.RUN_DB_INTEGRATION_TESTS === "true";
const previousVersion = "2026-10-06";

describe.skipIf(!enabled)("affiliate self-service enrollment", () => {
  const env = snapshotEnv([
    "AFFILIATES_ENABLED", "AFFILIATE_APPLICATIONS_ENABLED", "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_PRO", "STRIPE_PRICE_BUSINESS",
    "TELEMETRY_DASHBOARD_ORIGIN", "TELEMETRY_ALLOW_REGISTRATION", "AFFILIATE_ADMIN_EMAILS",
  ]);
  let app: FastifyInstance;
  const userIds: string[] = [];
  const legacyIds: string[] = [];

  beforeAll(async () => {
    applyAffiliateTestEnv({ AFFILIATE_APPLICATIONS_ENABLED: "true" });
    app = await createApp();
    await app.ready();
  });

  afterAll(async () => {
    const where = { OR: [{ user_id: { in: userIds } }, { id: { in: legacyIds } }] };
    await prisma.affiliateTermsAcceptance.deleteMany({ where: { affiliate: where } });
    await prisma.affiliateApplication.deleteMany({ where: { affiliate_id: { in: legacyIds } } });
    await prisma.affiliate.deleteMany({ where });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
    restoreEnv(env);
  });

  async function account(email = `${randomUUID()}@affiliate.example`) {
    const user = await prisma.user.create({ data: { email, password_hash: "test", display_name: "Affiliate Test" } });
    userIds.push(user.id);
    const session = await prisma.userSession.create({
      data: { user_id: user.id, expires_at: new Date(Date.now() + 60_000) },
    });
    return { user, headers: { authorization: `Bearer ${session.id}` } };
  }

  it("rejects unauthenticated, unchecked and stale requests without creating a record", async () => {
    const { user, headers } = await account();
    const url = "/api/affiliate-enrollment";
    const current = { accepted: true, termsVersion: CURRENT_AFFILIATE_TERMS_VERSION };
    expect((await app.inject({ method: "POST", url, payload: current })).statusCode).toBe(401);
    expect((await app.inject({
      method: "POST", url, headers, payload: { ...current, accepted: false },
    })).statusCode).toBe(400);
    expect((await app.inject({
      method: "POST", url, headers, payload: { ...current, termsVersion: previousVersion },
    })).statusCode).toBe(409);
    expect(await prisma.affiliate.findUnique({ where: { user_id: user.id } })).toBeNull();
    expect((await app.inject({
      method: "POST", url: "/api/affiliate-applications", payload: current,
    })).statusCode).toBe(404);
  });

  it("records the revised version exactly once and returns the same link on concurrent retries", async () => {
    const { user, headers } = await account();
    const request = {
      method: "POST",
      url: "/api/affiliate-enrollment",
      headers,
      payload: { accepted: true, termsVersion: CURRENT_AFFILIATE_TERMS_VERSION },
    } as const;
    const responses = await Promise.all([app.inject(request), app.inject(request)]);
    expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 201]);
    const [first, second] = responses.map((response) => response.json());
    expect(first.code).toBe(second.code);
    const affiliate = await prisma.affiliate.findUniqueOrThrow({
      where: { user_id: user.id },
      include: { terms_acceptances: true },
    });
    expect(affiliate.commission_rate_bps).toBe(3000);
    expect(affiliate.terms_acceptances).toMatchObject([
      { terms_version: CURRENT_AFFILIATE_TERMS_VERSION, accepted_at: expect.any(Date) },
    ]);
    const result = await app.inject({ method: "GET", url: request.url, headers });
    expect(result.json()).toEqual({ affiliate: { code: first.code, state: "active" } });
    const other = await account();
    expect((await app.inject({ method: "GET", url: request.url, headers: other.headers })).json())
      .toEqual({ affiliate: null });
    await prisma.affiliate.update({ where: { id: affiliate.id }, data: { state: "disabled" } });
    expect((await app.inject(request)).statusCode).toBe(403);
  });

  it("preserves previous acceptances and does not let a matching account claim a legacy affiliate", async () => {
    const { user, headers } = await account();
    const legacy = await prisma.affiliate.create({
      data: { code: `old-${randomUUID()}`, name: "Legacy affiliate", email: user.email,
        email_normalized: user.email, state: "active" },
    });
    legacyIds.push(legacy.id);
    const prior = await prisma.affiliateApplication.create({
      data: { affiliate_id: legacy.id, name: legacy.name, email: user.email, email_normalized: user.email,
        website_url: "https://example.com", promotion_plan: "Editorial reviews",
        status: "approved", terms_version: previousVersion, terms_accepted_at: new Date("2026-10-06T10:00:00Z") },
    });
    const result = await app.inject({
      method: "POST",
      url: "/api/affiliate-enrollment",
      headers,
      payload: { accepted: true, termsVersion: CURRENT_AFFILIATE_TERMS_VERSION },
    });
    expect(result.statusCode).toBe(409);
    expect(result.body).not.toContain(legacy.code);
    expect(await prisma.affiliateApplication.findUnique({ where: { id: prior.id } })).toEqual(prior);
    expect(await prisma.affiliate.findUnique({ where: { id: legacy.id } })).toEqual(legacy);
    expect(await prisma.affiliateTermsAcceptance.count({ where: { affiliate_id: legacy.id } })).toBe(0);
  });
});
