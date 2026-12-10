/** Read-only founder access to historical affiliate applications. */
import type { PrismaClient } from "@prisma/client";

export const AFFILIATE_APPLICATION_STATUSES = ["pending", "approved", "rejected"] as const;
export type AffiliateApplicationStatus = (typeof AFFILIATE_APPLICATION_STATUSES)[number];

export function parseApplicationStatusFilter(raw: unknown): AffiliateApplicationStatus | "all" | null {
  if (raw === undefined || raw === null || raw === "") return "pending";
  if (raw === "all") return "all";
  if (typeof raw === "string" && (AFFILIATE_APPLICATION_STATUSES as readonly string[]).includes(raw)) {
    return raw as AffiliateApplicationStatus;
  }
  return null;
}

export const APPLICATION_LIST_LIMIT = 200;

export async function listAffiliateApplicationsForAdmin(
  prisma: PrismaClient,
  status: AffiliateApplicationStatus | "all"
) {
  const rows = await prisma.affiliateApplication.findMany({
    where: status === "all" ? {} : { status },
    orderBy: { created_at: "desc" },
    take: APPLICATION_LIST_LIMIT,
    include: { affiliate: { select: { id: true, code: true, state: true } } },
  });

  const reviewerIds = [...new Set(rows.map((r) => r.reviewed_by).filter((id): id is string => !!id))];
  const reviewers = reviewerIds.length
    ? await prisma.user.findMany({ where: { id: { in: reviewerIds } }, select: { id: true, email: true } })
    : [];
  const reviewerEmail = new Map(reviewers.map((u) => [u.id, u.email]));

  const normalizedEmails = [...new Set(rows.map((r) => r.email_normalized))];
  const existingAffiliates = normalizedEmails.length
    ? await prisma.affiliate.findMany({
        where: { email_normalized: { in: normalizedEmails } },
        select: { id: true, code: true, email_normalized: true },
      })
    : [];
  const affiliateByEmail = new Map(existingAffiliates.map((a) => [a.email_normalized, a]));

  const out = [];
  for (const row of rows) {
    const existing = affiliateByEmail.get(row.email_normalized);
    out.push({
      id: row.id,
      name: row.name,
      email: row.email,
      websiteUrl: row.website_url,
      promotionPlan: row.promotion_plan,
      termsVersion: row.terms_version,
      termsAcceptedAt: row.terms_accepted_at.toISOString(),
      status: row.status,
      reviewNote: row.review_note,
      reviewedBy: row.reviewed_by,
      reviewedByEmail: row.reviewed_by ? reviewerEmail.get(row.reviewed_by) ?? null : null,
      reviewedAt: row.reviewed_at?.toISOString() ?? null,
      affiliateId: row.affiliate_id,
      affiliateCode: row.affiliate?.code ?? null,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      existingAffiliate:
        existing && existing.id !== row.affiliate_id ? { id: existing.id, code: existing.code } : null,
    });
  }
  return out;
}
