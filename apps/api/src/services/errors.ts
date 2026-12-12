import type { PrismaClient } from "@prisma/client";

export function computeFingerprint(message: string, stack?: string): string {
  const firstLine = stack?.split("\n")[0]?.trim() ?? "";
  return `${message}\n${firstLine}`;
}

type ErrorGroupRow = {
  id: string;
  message: string;
  app: string;
  environment: string | null;
};

async function touchExistingErrorGroup(
  prisma: Pick<PrismaClient, "errorGroup">,
  existing: ErrorGroupRow,
  data: {
    environment?: string | null;
    release?: string | null;
    platform?: string | null;
  }
): Promise<{ group: ErrorGroupRow; isNew: false }> {
  await prisma.errorGroup.update({
    where: { id: existing.id },
    data: {
      occurrences: { increment: 1 },
      last_seen: new Date(),
      // TT-014 (#713): a new occurrence of a resolved group reopens it (back in Unresolved + notifications).
      resolved_at: null,
      ...(data.environment != null && data.environment !== ""
        ? { environment: data.environment }
        : {}),
      ...(data.release != null && data.release !== "" ? { release: data.release } : {}),
      ...(data.platform != null && data.platform !== "" ? { platform: data.platform } : {}),
    },
  });
  return {
    group: {
      id: existing.id,
      message: existing.message,
      app: existing.app,
      environment: existing.environment,
    },
    isNew: false,
  };
}

export async function findOrCreateErrorGroup(
  prisma: Pick<PrismaClient, "errorGroup">,
  data: {
    projectId: string;
    fingerprint: string;
    message: string;
    top_stack: string | null;
    app: string;
    environment?: string | null;
    release?: string | null;
    platform?: string | null;
  }
): Promise<{ group: ErrorGroupRow; isNew: boolean }> {
  const existing = await prisma.errorGroup.findUnique({
    where: {
      project_id_fingerprint: {
        project_id: data.projectId,
        fingerprint: data.fingerprint,
      },
    },
  });
  if (existing) {
    return touchExistingErrorGroup(prisma, existing, data);
  }
  // A losing insert must leave the transaction usable for the existing group update.
  const [created] = await prisma.errorGroup.createManyAndReturn({
    data: [{
      project_id: data.projectId,
      fingerprint: data.fingerprint,
      message: data.message,
      top_stack: data.top_stack,
      app: data.app,
      environment: data.environment ?? null,
      release: data.release ?? null,
      platform: data.platform ?? null,
      occurrences: 1,
    }],
    skipDuplicates: true,
    select: { id: true, message: true, app: true, environment: true },
  });
  if (created) return { group: created, isNew: true };

  const winner = await prisma.errorGroup.findUniqueOrThrow({
    where: {
      project_id_fingerprint: { project_id: data.projectId, fingerprint: data.fingerprint },
    },
  });
  return touchExistingErrorGroup(prisma, winner, data);
}
