import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { authorizeWorkspaceBrief } from "./brief-authz.js";
import { buildOrganizationBriefSnapshot } from "./brief-org-snapshot.js";
import { buildWorkspaceBriefFallback } from "./brief-fallback.js";
import { floorToCompletedMinute } from "./brief-request-until.js";
import { resolveRequestUntilBucketMs } from "./brief-runtime-config.js";

export type BriefBuildMeta = {
  truncated: boolean;
  truncationSteps: string[];
  droppedProjectIds: string[];
  byteLength: number;
};

export type WorkspaceBriefServiceResult =
  | {
      status: "ok";
      httpStatus: 200;
      requestId: string;
      snapshotHash: string;
      contentHash: string;
      brief: ReturnType<typeof buildWorkspaceBriefFallback>;
      meta: BriefBuildMeta & { source: "local" };
    }
  | { status: "empty"; httpStatus: 200; reason: "no_projects" }
  | { status: "forbidden"; httpStatus: 403 }
  | {
      status: "error";
      httpStatus: 422 | 500;
      code: "snapshot_too_large" | "invalid_snapshot";
      message: string;
      meta?: Partial<BriefBuildMeta>;
    };

export type WorkspaceBriefServiceDeps = {
  prisma: PrismaClient;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
};

export async function getWorkspaceBrief(
  deps: WorkspaceBriefServiceDeps,
  input: { userId: string; organizationId: string; timezone?: string | null }
): Promise<WorkspaceBriefServiceResult> {
  const nowFn = deps.now ?? (() => new Date());
  const now = nowFn();
  const env = deps.env ?? process.env;

  const authz = await authorizeWorkspaceBrief(deps.prisma, input.userId, input.organizationId);
  if (!authz.ok) {
    if (authz.code === "no_projects") {
      return { status: "empty", httpStatus: 200, reason: "no_projects" };
    }
    return { status: "forbidden", httpStatus: 403 };
  }

  const requestUntil = floorToCompletedMinute(now, resolveRequestUntilBucketMs(env));
  const correlationRequestId = randomUUID();

  const built = await buildOrganizationBriefSnapshot(deps.prisma, {
    organizationId: authz.organizationId,
    requestId: correlationRequestId,
    requestUntil,
    viewerTimezone: input.timezone,
  });

  if (!built.ok) {
    if (built.code === "no_projects") {
      return { status: "empty", httpStatus: 200, reason: "no_projects" };
    }
    if (built.code === "snapshot_too_large") {
      return {
        status: "error",
        httpStatus: 422,
        code: "snapshot_too_large",
        message: "Snapshot exceeds maximum size",
        meta: {
          truncated: (built.truncationSteps?.length ?? 0) > 0,
          truncationSteps: built.truncationSteps ?? [],
          droppedProjectIds: built.droppedProjectIds ?? [],
          byteLength: built.byteLength ?? 0,
        },
      };
    }
    return {
      status: "error",
      httpStatus: 500,
      code: "invalid_snapshot",
      message: built.error ?? "Invalid snapshot",
    };
  }

  return {
    status: "ok",
    httpStatus: 200,
    requestId: correlationRequestId,
    snapshotHash: built.snapshotHash,
    contentHash: built.contentHash,
    brief: buildWorkspaceBriefFallback(built.snapshot, correlationRequestId, now),
    meta: { ...built.meta, source: "local" },
  };
}
