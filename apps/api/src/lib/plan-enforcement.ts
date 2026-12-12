import { Prisma, type PlanTier, type PrismaClient } from "@prisma/client";
import { limitsForPlan, type PlanLimits } from "../config/plans.js";
import { effectivePlanTierForLimits } from "./effective-plan-tier.js";
import { consumeIngestRps, consumeSharedIngestRps } from "./ingest-project-rps.js";
import {
  countDistinctAppsInProject,
  findAppsAlreadyRegisteredInProject,
  lockProjectAppAdmission,
} from "./project-apps.js";
import { normalizeMapAppLabel } from "./source-map-artifact.js";
import { currentYearMonth } from "./usage-meter.js";

export type PlanContext = {
  organizationId: string;
  /** Stored tier from DB (Stripe checkout / metadata). */
  storedPlanTier: PlanTier;
  /** Tier used for limits (may be FREE when Stripe subscription is canceled/unpaid/etc.). */
  planTier: PlanTier;
  stripeCustomerId: string | null;
  stripeSubscriptionStatus: string | null;
  stripeCurrentPeriodEnd: Date | null;
  limits: PlanLimits;
};

const QUOTA_EXCEEDED = "Monthly ingest quota exceeded for this project.";
const APP_LIMIT = "Distinct app label limit reached for this project (plan limit).";
const PROJECT_LIMIT = "Project limit reached for this organization (plan limit).";
const KEY_LIMIT = "API key limit reached for this project (plan limit).";

export async function loadPlanContextForProject(
  prisma: Pick<PrismaClient, "project" | "organization">,
  projectId: string
): Promise<PlanContext | null> {
  // Do not select the required `organization` relation. Concurrent hard-deletes
  // (cascade / integration teardown) can make Prisma throw
  // "Field organization is required to return data, got `null` instead".
  const row = await prisma.project.findFirst({
    where: {
      id: projectId,
      deleted_at: null,
      organization: { deleted_at: null },
    },
    select: { organization_id: true },
  });
  if (!row) return null;
  return loadPlanContextForOrganization(prisma, row.organization_id);
}

export async function loadPlanContextForOrganization(
  prisma: Pick<PrismaClient, "organization">,
  organizationId: string
): Promise<PlanContext | null> {
  const row = await prisma.organization.findFirst({
    where: { id: organizationId, deleted_at: null },
    select: {
      plan_tier: true,
      stripe_customer_id: true,
      stripe_subscription_status: true,
      stripe_current_period_end: true,
    },
  });
  if (!row) return null;
  const stored = row.plan_tier;
  const status = row.stripe_subscription_status;
  const tier = effectivePlanTierForLimits(stored, status);
  return {
    organizationId,
    storedPlanTier: stored,
    planTier: tier,
    stripeCustomerId: row.stripe_customer_id,
    stripeSubscriptionStatus: status,
    stripeCurrentPeriodEnd: row.stripe_current_period_end,
    limits: limitsForPlan(tier),
  };
}

export async function getMonthlyIngestUsed(
  prisma: Pick<PrismaClient, "usageMonthly">,
  projectId: string,
  yearMonth = currentYearMonth(),
): Promise<number> {
  const row = await prisma.usageMonthly.findUnique({
    where: {
      project_id_year_month: { project_id: projectId, year_month: yearMonth },
    },
    select: { ingest_units: true },
  });
  return row?.ingest_units ?? 0;
}

type AppAdmission = { labels: string[]; limit: number };
export type IngestPlanRejection = { ok: false; status: number; body: Record<string, unknown> };

const appLimitRejection = (limit: number): IngestPlanRejection => ({
  ok: false,
  status: 403,
  body: { error: APP_LIMIT, code: "max_apps_per_project", limit },
});

export async function assertIngestPlanOrReply(
  prisma: Prisma.TransactionClient,
  projectId: string,
  additionalUnits: number,
  appLabels: string[]
): Promise<{ ok: true; yearMonth: string; monthlyIngestLimit: number; appAdmission: AppAdmission | null } | IngestPlanRejection> {
  const ctx = await loadPlanContextForProject(prisma, projectId);
  if (!ctx) {
    return {
      ok: false,
      status: 403,
      body: { error: "Project not found or organization inactive." },
    };
  }
  const yearMonth = currentYearMonth();
  const used = await getMonthlyIngestUsed(prisma, projectId, yearMonth);
  if (used + additionalUnits > ctx.limits.monthlyIngestUnits) {
    return {
      ok: false,
      ...monthlyIngestQuotaResponse(ctx.limits.monthlyIngestUnits, used),
    };
  }
  const allowedByRate = process.env.INGEST_RATE_LIMIT_STORE === "postgres"
    ? await consumeSharedIngestRps(prisma, projectId, ctx.limits.maxIngestRps)
    : consumeIngestRps(projectId, ctx.limits.maxIngestRps);
  if (!allowedByRate) {
    return {
      ok: false,
      status: 429,
      body: {
        error: "Ingest rate limit exceeded for this project (plan max RPS).",
        code: "ingest_rps",
        limit: ctx.limits.maxIngestRps,
      },
    };
  }
  const uniqueLabels = [...new Set(appLabels.map(normalizeMapAppLabel))];
  const already = await findAppsAlreadyRegisteredInProject(
    prisma,
    projectId,
    uniqueLabels
  );
  const newLabels = uniqueLabels.filter((a) => !already.has(a));
  if (newLabels.length > 0) {
    const totalDistinct = await countDistinctAppsInProject(prisma, projectId);
    if (totalDistinct + newLabels.length > ctx.limits.maxAppsPerProject) {
      return appLimitRejection(ctx.limits.maxAppsPerProject);
    }
  }
  return {
    ok: true,
    yearMonth,
    monthlyIngestLimit: ctx.limits.monthlyIngestUnits,
    appAdmission: newLabels.length ? { labels: newLabels, limit: ctx.limits.maxAppsPerProject } : null,
  };
}

export async function admitIngestApps(
  tx: Prisma.TransactionClient,
  projectId: string,
  admission: AppAdmission | null,
): Promise<IngestPlanRejection | undefined> {
  if (!admission) return;
  await lockProjectAppAdmission(tx, projectId);
  const existing = await findAppsAlreadyRegisteredInProject(tx, projectId, admission.labels);
  const missing = admission.labels.filter((label) => !existing.has(label));
  if (missing.length === 0) return;
  const count = await countDistinctAppsInProject(tx, projectId);
  if (count + missing.length > admission.limit) return appLimitRejection(admission.limit);
  for (const name of missing) {
    await tx.projectApp.upsert({
      where: { project_id_name: { project_id: projectId, name } },
      create: { project_id: projectId, name },
      update: { deleted_at: null },
    });
  }
}

export function monthlyIngestQuotaResponse(limit: number, used: number) {
  return { status: 429, body: { error: QUOTA_EXCEEDED, code: "monthly_ingest_quota", limit, used } };
}

const SERIALIZABLE_TX = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  maxWait: 5000,
  timeout: 15000,
} as const;

const SERIALIZABLE_RETRY_ATTEMPTS = 5;

function isPrismaTransactionConflict(e: unknown): boolean {
  return (
    typeof e === "object" &&
    e !== null &&
    "code" in e &&
    (e as { code: unknown }).code === "P2034"
  );
}

async function runSerializableTransaction<T>(
  prisma: PrismaClient,
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  for (let attempt = 0; attempt < SERIALIZABLE_RETRY_ATTEMPTS; attempt++) {
    try {
      return await prisma.$transaction(fn, SERIALIZABLE_TX);
    } catch (e) {
      const retry =
        isPrismaTransactionConflict(e) && attempt < SERIALIZABLE_RETRY_ATTEMPTS - 1;
      if (!retry) throw e;
    }
  }
  throw new Error("runSerializableTransaction: exhausted retries");
}

export type CreateProjectPlanResult =
  | {
      ok: true;
      project: {
        id: string;
        name: string;
        slug: string;
        organization_id: string;
      };
    }
  | { ok: false; error: string; code: "org_not_found" | "max_projects_per_org" };

/**
 * Count + insert under serializable isolation so concurrent creates cannot exceed the plan cap.
 */
export async function createProjectWithPlanLimitCheck(
  prisma: PrismaClient,
  organizationId: string,
  data: { name: string; slug: string }
): Promise<CreateProjectPlanResult> {
  return runSerializableTransaction(prisma, async (tx) => {
    const org = await tx.organization.findFirst({
      where: { id: organizationId, deleted_at: null },
      select: { plan_tier: true, stripe_subscription_status: true },
    });
    if (!org) {
      return { ok: false, error: "Organization not found.", code: "org_not_found" };
    }
    const limits = limitsForPlan(
      effectivePlanTierForLimits(org.plan_tier, org.stripe_subscription_status)
    );
    const n = await tx.project.count({
      where: { organization_id: organizationId, deleted_at: null },
    });
    if (n >= limits.maxProjectsPerOrg) {
      return { ok: false, error: PROJECT_LIMIT, code: "max_projects_per_org" };
    }
    const project = await tx.project.create({
      data: {
        organization_id: organizationId,
        name: data.name,
        slug: data.slug,
      },
      select: { id: true, name: true, slug: true, organization_id: true },
    });
    return { ok: true, project };
  });
}

export type CreateApiKeyPlanResult =
  | { ok: true }
  | { ok: false; error: string; code: "project_not_found" | "max_api_keys_per_project" };

/**
 * Count + insert under serializable isolation so concurrent creates cannot exceed the plan cap.
 */
export async function createApiKeyWithPlanLimitCheck(
  prisma: PrismaClient,
  projectId: string,
  data: {
    public_id: string;
    secret_hash: string;
    name: string | null;
    allowed_app: string | null;
    source_map_upload?: boolean;
  }
): Promise<CreateApiKeyPlanResult> {
  return runSerializableTransaction(prisma, async (tx) => {
    const proj = await tx.project.findFirst({
      where: { id: projectId, deleted_at: null },
      select: {
        organization: {
          select: {
            plan_tier: true,
            stripe_subscription_status: true,
            deleted_at: true,
          },
        },
      },
    });
    if (!proj || proj.organization.deleted_at) {
      return { ok: false, error: "Project not found.", code: "project_not_found" };
    }
    const limits = limitsForPlan(
      effectivePlanTierForLimits(
        proj.organization.plan_tier,
        proj.organization.stripe_subscription_status
      )
    );
    const n = await tx.apiKey.count({
      where: {
        project_id: projectId,
        deleted_at: null,
        revoked_at: null,
      },
    });
    if (n >= limits.maxApiKeysPerProject) {
      return { ok: false, error: KEY_LIMIT, code: "max_api_keys_per_project" };
    }
    await tx.apiKey.create({
      data: {
        project_id: projectId,
        public_id: data.public_id,
        secret_hash: data.secret_hash,
        name: data.name,
        allowed_app: data.allowed_app,
        source_map_upload: data.source_map_upload ?? false,
      },
    });
    return { ok: true };
  });
}
