/**
 * Workspace brief contracts (public ↔ private boundary).
 *
 * Schema versions: see brief-constants.ts. No user identity in BriefSnapshotRequest.
 */

import { z } from "zod";
import {
  BRIEF_MAX_CANDIDATES_PER_LIST,
  BRIEF_SCHEMA_VERSION,
} from "./brief-constants.js";

// Continue accepting minute-precision UTC timestamps from existing clients.
const isoDateTimeSchema = z.iso.datetime().or(z.iso.datetime({ precision: -1 }));

const uuidSchema = z.guid();

const snapshotHashSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/i, "snapshotHash must be a 64-character hex SHA-256 digest");

const countPairSchema = z
  .object({
    count: z.number().int().nonnegative(),
    previous: z.number().int().nonnegative(),
  })
  .strict();

const metricPairSchema = z
  .object({
    value: z.number().nonnegative(),
    previous: z.number().nonnegative(),
  })
  .strict();

const deviceBrowserSliceSchema = z
  .object({
    browser: z.string().max(64),
    count: z.number().int().nonnegative(),
  })
  .strict();

const deviceOsSliceSchema = z
  .object({
    os: z.string().max(64),
    count: z.number().int().nonnegative(),
  })
  .strict();

const errorGroupCandidateSchema = z
  .object({
    id: uuidSchema,
    message: z.string().max(2000),
    app: z.string().max(64),
    environment: z.string().max(64).nullable().optional(),
    release: z.string().max(128).nullable().optional(),
    firstSeen: isoDateTimeSchema,
    lastSeen: isoDateTimeSchema,
    occurrences: countPairSchema,
    affectedUsers: countPairSchema,
    affectedUsersPct: metricPairSchema.optional(),
    topBrowsers: z.array(deviceBrowserSliceSchema).max(5).optional(),
    topOs: z.array(deviceOsSliceSchema).max(5).optional(),
  })
  .strict();

const projectWindowSchema = z
  .object({
    since: isoDateTimeSchema,
    until: isoDateTimeSchema,
    previousSince: isoDateTimeSchema,
    previousUntil: isoDateTimeSchema,
    durationMs: z.number().int().positive(),
  })
  .strict();

const factualErrorGroupsSchema = z
  .object({
    firstSeenInWindow: z.array(errorGroupCandidateSchema).max(BRIEF_MAX_CANDIDATES_PER_LIST),
    byOccurrenceCount: z.array(errorGroupCandidateSchema).max(BRIEF_MAX_CANDIDATES_PER_LIST),
    byAbsoluteDelta: z.array(errorGroupCandidateSchema).max(BRIEF_MAX_CANDIDATES_PER_LIST),
  })
  .strict();

const releaseRowSchema = z
  .object({
    release: z.string().max(128),
    errorOccurrences: z.number().int().nonnegative(),
    eventRows: z.number().int().nonnegative(),
  })
  .strict();

const environmentRowSchema = z
  .object({
    environment: z.string().max(64),
    count: z.number().int().nonnegative(),
  })
  .strict();

const environmentDistributionSchema = z
  .object({
    byEventRows: z.array(environmentRowSchema).max(5),
  })
  .strict();

const projectKpisSchema = z
  .object({
    errors: countPairSchema,
    events: countPairSchema,
    sessions: countPairSchema,
    activeUsers: countPairSchema,
    errorRatePct: metricPairSchema,
  })
  .strict();

const sessionsSummarySchema = z
  .object({
    avgDurationSec: metricPairSchema.optional(),
    crashFreeRatePct: metricPairSchema.optional(),
    bounceRatePct: metricPairSchema.optional(),
    activeUsers: metricPairSchema.optional(),
  })
  .strict();

export const projectSnapshotSchema = z
  .object({
    projectId: uuidSchema,
    projectName: z.string().max(120),
    projectSlug: z.string().max(64),
    window: projectWindowSchema,
    kpis: projectKpisSchema,
    releases: z
      .object({
        byErrorOccurrences: z.array(releaseRowSchema).max(BRIEF_MAX_CANDIDATES_PER_LIST),
      })
      .strict()
      .optional(),
    errorGroups: factualErrorGroupsSchema,
    sessionsSummary: sessionsSummarySchema.optional(),
    environments: environmentDistributionSchema.optional(),
  })
  .strict();

export const briefSnapshotRequestSchema = z
  .object({
    schemaVersion: z.literal(BRIEF_SCHEMA_VERSION),
    requestId: uuidSchema,
    generatedAt: isoDateTimeSchema,
    organizationId: uuidSchema,
    viewer: z
      .object({
        timezone: z.string().max(64).nullable().optional(),
      })
      .strict(),
    projects: z.array(projectSnapshotSchema).min(1).max(50),
  })
  .strict();

export type BriefSnapshotRequest = z.infer<typeof briefSnapshotRequestSchema>;
export type ProjectSnapshot = z.infer<typeof projectSnapshotSchema>;

export const acknowledgeBriefRequestSchema = z
  .object({
    requestId: uuidSchema,
    snapshotHash: snapshotHashSchema,
    projects: z
      .array(
        z
          .object({
            projectId: uuidSchema,
            acknowledgedThrough: isoDateTimeSchema,
          })
          .strict()
      )
      .min(1)
      .max(50),
  })
  .strict();

export type AcknowledgeBriefRequest = z.infer<typeof acknowledgeBriefRequestSchema>;

export const acknowledgeBriefResponseSchema = z.object({
  ok: z.literal(true),
  updated: z.array(
    z.object({
      projectId: uuidSchema,
      acknowledgedThrough: isoDateTimeSchema,
    })
  ),
});

export type AcknowledgeBriefResponse = z.infer<typeof acknowledgeBriefResponseSchema>;

export function parseBriefSnapshotRequest(
  raw: unknown
): { ok: true; data: BriefSnapshotRequest } | { ok: false; error: string } {
  const parsed = briefSnapshotRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Invalid brief snapshot request" };
  }
  return { ok: true, data: parsed.data };
}

export function parseAcknowledgeBriefRequest(
  raw: unknown
): { ok: true; data: AcknowledgeBriefRequest } | { ok: false; error: string } {
  const parsed = acknowledgeBriefRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Invalid acknowledge brief request" };
  }
  return { ok: true, data: parsed.data };
}

export const workspaceBriefRequestBodySchema = z
  .object({
    timezone: z.string().max(64).nullable().optional(),
  })
  .strict();
