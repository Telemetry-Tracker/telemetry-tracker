import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { requireSessionUser } from "../lib/auth-session.js";
import { normalizeEmailForSelfReferralCheck } from "../lib/affiliate-email-normalize.js";
import { createAffiliate } from "../lib/affiliate-management.js";
import { isAffiliateFeatureEnabled } from "../lib/affiliates-feature-flag.js";
import { prisma } from "../lib/db.js";

// Kept in sync with the published dashboard edition by affiliate-program.test.ts.
export const CURRENT_AFFILIATE_TERMS_VERSION = "2026-12-14";

const affiliateSelect = { code: true, state: true } as const;

export async function affiliateEnrollmentRoutes(app: FastifyInstance): Promise<void> {
  app.get("/affiliate-enrollment", async (request, reply) => {
    if (!isAffiliateFeatureEnabled() || process.env.AFFILIATE_APPLICATIONS_ENABLED !== "true") return reply.code(404).send({ error: "Not found" });
    const session = await requireSessionUser(request, reply);
    if (!session) return;
    const affiliate = await prisma.affiliate.findUnique({
      where: { user_id: session.userId },
      select: affiliateSelect,
    });
    return reply.header("Cache-Control", "no-store").send({ affiliate });
  });

  app.post<{ Body: { accepted?: unknown; termsVersion?: unknown } }>(
    "/affiliate-enrollment",
    async (request, reply) => {
      if (!isAffiliateFeatureEnabled() || process.env.AFFILIATE_APPLICATIONS_ENABLED !== "true") return reply.code(404).send({ error: "Not found" });
      const session = await requireSessionUser(request, reply);
      if (!session) return;
      if (request.body?.accepted !== true) {
        return reply.code(400).send({ error: "Accept the affiliate terms to join." });
      }
      const version = request.body.termsVersion;
      if (version !== CURRENT_AFFILIATE_TERMS_VERSION) {
        return reply.code(409).send({ error: "The affiliate terms have changed. Reload the page and review the current terms." });
      }

      const result = await prisma.$transaction(async (tx) => {
        // Serialize repeat requests and read fresh account details before creating the link.
        await tx.$executeRaw`SELECT 1 FROM "User" WHERE id = ${session.userId} FOR UPDATE`;
        const user = await tx.user.findUniqueOrThrow({
          where: { id: session.userId },
          select: { email: true, display_name: true, affiliate: { select: affiliateSelect } },
        });
        if (user.affiliate) return { kind: "existing", affiliate: user.affiliate } as const;

        const email = normalizeEmailForSelfReferralCheck(user.email);
        // Serialize new enrollments across accounts that share a normalized email.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('affiliate-enrollment'), hashtext(${email}))`;
        const existing = await tx.affiliate.findFirst({
          where: { email_normalized: email },
          select: { id: true },
        });
        if (existing) return { kind: "duplicate" } as const;

        const created = await createAffiliate(tx, {
          userId: session.userId,
          name: user.display_name?.trim() || user.email,
          email: user.email,
          code: `ref-${randomBytes(12).toString("hex")}`,
        });
        if (created.kind !== "created") throw new Error(created.message);

        await tx.affiliateTermsAcceptance.create({
          data: { affiliate_id: created.id, terms_version: version },
        });
        return { kind: "created", affiliate: { code: created.code, state: "active" } } as const;
      });
      if (result.kind === "duplicate") {
        return reply.code(409).send({ error: "We couldn't create another link for this account. If you already have an affiliate link, you can keep using it. Contact support if you need help finding it." });
      }
      if (result.affiliate.state !== "active") {
        return reply.code(403).send({ error: "Your affiliate link is disabled. Contact support for help." });
      }
      return reply.code(result.kind === "created" ? 201 : 200).send({ code: result.affiliate.code });
    }
  );
}
