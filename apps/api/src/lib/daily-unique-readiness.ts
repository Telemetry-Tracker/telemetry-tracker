import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { shiftUtcDays, utcDay, utcDayString } from "./web-analytics-config.js";
import { serverRequestDigestMatches } from "./server-request-counts.js";

export const DAILY_UNIQUE_READINESS_TTL_MS = 5 * 60_000;
const projectIdInput = z.string().regex(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
const profileId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
const buildSha = z.string().regex(/^[a-f0-9]{40}$/);
const fields = { profileId, buildSha };
export const dailyUniqueReadinessInput = z.object(fields).strict();
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(raw => {
  const day = new Date(raw + "T00:00:00Z");
  return Number.isFinite(day.getTime()) && utcDayString(day) === raw;
});
const activationInput = z.object({ projectId: projectIdInput, ...fields, firstEligibleDay: isoDay }).strict();
export type DailyUniqueReadinessInput = z.infer<typeof dailyUniqueReadinessInput>;
export type DailyUniqueActivation = z.infer<typeof activationInput>;
export type DailyUniqueReadiness = "unapproved" | "pending" | "ready";

export function reviewedDailyUniqueProfile(
  projectId: string, raw = process.env.TT_DAILY_UNIQUE_VISITORS_ACTIVATION,
): DailyUniqueActivation | null {
  if (!raw || raw.length > 1_024) return null;
  try {
    const parsed = activationInput.safeParse(JSON.parse(raw));
    return parsed.success && parsed.data.projectId === projectId ? parsed.data : null;
  } catch {
    return null;
  }
}

export function sameReviewedProfile(expected: DailyUniqueReadinessInput, received: DailyUniqueReadinessInput) {
  return expected.profileId === received.profileId && expected.buildSha === received.buildSha;
}

// Bind a readiness result to the already-existing stored digest without copying
// it into the readiness table or logging either value. Rotation invalidates old signals.
export const dailyUniqueKeyBinding = (digest: string) =>
  createHash("sha256").update("tt-daily-unique-ready-v1:" + digest).digest("hex");

export type DailyUniqueReadinessRow = {
  profile_id: string; build_sha: string; first_eligible_day: Date; key_binding: string; observed_at: Date;
};

function matchesArmedProfile(profile: DailyUniqueActivation, row: DailyUniqueReadinessRow) {
  return sameReviewedProfile(profile, { profileId: row.profile_id, buildSha: row.build_sha }) &&
    profile.firstEligibleDay === utcDayString(row.first_eligible_day);
}

export function canArmDailyUniqueActivation(profile: DailyUniqueActivation, prior: DailyUniqueReadinessRow | undefined, now: Date) {
  // A new profile/date may only be armed before the first full UTC day begins;
  // subsequent live heartbeats refresh that same already-armed metadata.
  return (prior !== undefined && matchesArmedProfile(profile, prior)) ||
    profile.firstEligibleDay >= utcDayString(shiftUtcDays(utcDay(now), 1));
}

export function dailyUniqueReadinessStatus(
  profile: DailyUniqueActivation | null, digest: string | null, row: DailyUniqueReadinessRow | undefined, now: Date,
): DailyUniqueReadiness {
  if (!profile) return "unapproved";
  if (!row || !digest || !matchesArmedProfile(profile, row) ||
    !serverRequestDigestMatches(dailyUniqueKeyBinding(digest), row.key_binding)) return "pending";
  const age = now.getTime() - row.observed_at.getTime();
  return age >= 0 && age < DAILY_UNIQUE_READINESS_TTL_MS ? "ready" : "pending";
}

export async function lockedDailyUniqueSource(tx: Prisma.TransactionClient, projectId: string) {
  const [source] = await tx.$queryRaw<{ token_digest: string | null }[]>`
    SELECT s.token_digest FROM "ServerRequestSettings" s
    JOIN "Project" p ON p.id = s.project_id
    JOIN "Organization" o ON o.id = p.organization_id
    WHERE s.project_id = ${projectId} AND s.enabled AND p.deleted_at IS NULL AND o.deleted_at IS NULL
    FOR SHARE OF s, p, o
  `;
  return source?.token_digest ?? null;
}

export async function lockedDailyUniqueReadiness(
  tx: Prisma.TransactionClient, projectId: string, profile: DailyUniqueActivation | null, digest: string | null,
) {
  if (!profile || !digest) return dailyUniqueReadinessStatus(profile, digest, undefined, new Date());
  const [row] = await tx.$queryRaw<DailyUniqueReadinessRow[]>`
    SELECT profile_id, build_sha, first_eligible_day, key_binding, observed_at FROM "DailyUniqueVisitorReadiness"
    WHERE project_id = ${projectId} FOR SHARE
  `;
  return dailyUniqueReadinessStatus(profile, digest, row, new Date());
}
