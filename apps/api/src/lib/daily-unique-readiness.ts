import { createHash, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { shiftUtcDays, utcDay, utcDayString } from "./web-analytics-config.js";

export const DAILY_UNIQUE_READINESS_TTL_MS = 5 * 60_000;
const projectIdInput = z.string().regex(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
const profileId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
const buildSha = z.string().regex(/^[a-f0-9]{40}$/);
const credentialPattern = /^TTDUP1\.([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.[A-Za-z0-9_-]{43}$/;
const hexDigest = /^[a-f0-9]{64}$/;
const collectionMode = z.enum(["synthetic-only", "owner-consented-pilot"]);
const fields = { profileId, buildSha, collectionMode };
export const dailyUniqueReadinessInput = z.object(fields).strict();
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(raw => {
  const day = new Date(raw + "T00:00:00Z");
  return Number.isFinite(day.getTime()) && utcDayString(day) === raw;
});
const activationInput = z.object({
  projectId: projectIdInput, ...fields, firstEligibleDay: isoDay,
  credentialDigest: z.string().regex(hexDigest),
}).strict().refine(({ profileId, collectionMode }) =>
  collectionMode === "owner-consented-pilot" ? profileId.startsWith("consented-") : profileId.startsWith("synthetic-")
);
export const DAILY_UNIQUE_ACTIVATION_ENV = "TT_DAILY_UNIQUE_VISITORS_ACTIVATION";
export const DAILY_UNIQUE_PROFILE_ENV = "TT_DAILY_UNIQUE_VISITORS_PROFILE";
export type DailyUniqueReadinessInput = z.infer<typeof dailyUniqueReadinessInput>;
export type DailyUniqueActivation = z.infer<typeof activationInput>;
export type DailyUniqueReadiness = "unapproved" | "pending" | "ready";

export function configuredDailyUniquePilot(
  projectId: string, raw = process.env[DAILY_UNIQUE_PROFILE_ENV], nodeEnv = process.env.NODE_ENV,
): DailyUniqueActivation | null {
  if (!raw || raw.length > 1_024) return null;
  try {
    const parsed = activationInput.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.projectId !== projectId) return null;
    // The test transport can never collect in a production or development runtime.
    if (parsed.data.collectionMode === "synthetic-only" && nodeEnv !== "test") return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export function reviewedDailyUniqueProfile(
  projectId: string, enabled = process.env[DAILY_UNIQUE_ACTIVATION_ENV],
  raw = process.env[DAILY_UNIQUE_PROFILE_ENV], nodeEnv = process.env.NODE_ENV,
): DailyUniqueActivation | null {
  // Static profile configuration is never itself an activation decision.
  return enabled === "true" ? configuredDailyUniquePilot(projectId, raw, nodeEnv) : null;
}

export function sameReviewedProfile(expected: DailyUniqueReadinessInput, received: DailyUniqueReadinessInput) {
  return expected.profileId === received.profileId && expected.buildSha === received.buildSha &&
    expected.collectionMode === received.collectionMode;
}

export function readDailyUniquePilotCredential(header: string | undefined) {
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
  const match = credentialPattern.exec(token);
  return match && token.length === 87 ? {
    projectId: match[1], digest: createHash("sha256").update(token).digest("hex"),
  } : null;
}

export function dailyUniquePilotDigestMatches(provided: string, stored: string) {
  return hexDigest.test(provided) && hexDigest.test(stored) &&
    timingSafeEqual(Buffer.from(provided, "hex"), Buffer.from(stored, "hex"));
}

// Persist only a distinct readiness binding, not the credential or its intake digest.
export const dailyUniqueKeyBinding = (digest: string) =>
  createHash("sha256").update("tt-daily-unique-pilot-ready-v1:" + digest).digest("hex");

export type DailyUniqueReadinessRow = {
  profile_id: string; build_sha: string; first_eligible_day: Date; key_binding: string; observed_at: Date;
};

function matchesArmedProfile(profile: DailyUniqueActivation, row: DailyUniqueReadinessRow) {
  // Mode is bound by the profile ID namespace; a row has no independent mode.
  return profile.profileId === row.profile_id && profile.buildSha === row.build_sha &&
    profile.firstEligibleDay === utcDayString(row.first_eligible_day);
}

export function canArmDailyUniqueActivation(profile: DailyUniqueActivation, prior: DailyUniqueReadinessRow | undefined, now: Date) {
  // A new profile/date may only be armed before the first full UTC day begins;
  // subsequent live heartbeats refresh that same already-armed metadata.
  return (prior !== undefined && matchesArmedProfile(profile, prior)) ||
    profile.firstEligibleDay >= utcDayString(shiftUtcDays(utcDay(now), 1));
}

export function dailyUniqueReadinessStatus(
  profile: DailyUniqueActivation | null, row: DailyUniqueReadinessRow | undefined, now: Date,
): DailyUniqueReadiness {
  if (!profile) return "unapproved";
  if (!row || !matchesArmedProfile(profile, row) ||
    !dailyUniquePilotDigestMatches(dailyUniqueKeyBinding(profile.credentialDigest), row.key_binding)) return "pending";
  const age = now.getTime() - row.observed_at.getTime();
  return age >= 0 && age < DAILY_UNIQUE_READINESS_TTL_MS ? "ready" : "pending";
}

export async function lockDailyUniquePilotProject(tx: Prisma.TransactionClient, projectId: string) {
  const [project] = await tx.$queryRaw<{ id: string }[]>`
    SELECT p.id FROM "Project" p
    JOIN "Organization" o ON o.id = p.organization_id
    WHERE p.id = ${projectId} AND p.deleted_at IS NULL AND o.deleted_at IS NULL
    FOR SHARE OF p, o
  `;
  return !!project;
}

export async function lockedDailyUniqueReadiness(
  tx: Prisma.TransactionClient, projectId: string, profile: DailyUniqueActivation | null,
) {
  if (!profile) return dailyUniqueReadinessStatus(profile, undefined, new Date());
  const [row] = await tx.$queryRaw<DailyUniqueReadinessRow[]>`
    SELECT profile_id, build_sha, first_eligible_day, key_binding, observed_at FROM "DailyUniquePilotReadiness"
    WHERE project_id = ${projectId} FOR SHARE
  `;
  return dailyUniqueReadinessStatus(profile, row, new Date());
}
