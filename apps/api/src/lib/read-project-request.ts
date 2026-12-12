import type { FastifyReply, FastifyRequest } from "fastify";
import { prisma } from "./db.js";
import { getSessionUser, type SessionUser } from "./auth-session.js";
import { headerFirst, readOrganizationIdHeader } from "./http-headers.js";
import { readProjectIdFromEnv } from "./project-scope.js";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Legacy unauthenticated reads: allowed in non-production or when explicitly enabled. */
export function allowUnauthenticatedReads(): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  return process.env.TELEMETRY_ALLOW_UNAUTHENTICATED_READS === "true";
}

type ProjectScope = {
  id: string;
  orgArchived: boolean;
  isMember: boolean;
};

type ResolvedProject = {
  id: string;
  scope: ProjectScope | null;
};

async function loadProjectScope(projectId: string, userId?: string): Promise<ProjectScope | null> {
  const [scope] = await prisma.$queryRaw<ProjectScope[]>`
    SELECT p.id, o.deleted_at IS NOT NULL AS "orgArchived",
      EXISTS (
        SELECT 1 FROM "OrganizationMembership" m
        WHERE m.organization_id = p.organization_id AND m.user_id = ${userId ?? null}
      ) AS "isMember"
    FROM "Project" p
    JOIN "Organization" o ON o.id = p.organization_id
    WHERE p.id = ${projectId} AND p.deleted_at IS NULL
  `;
  return scope ?? null;
}

/** Org-scoped dashboard calls may omit `X-Project-Id`; do not fall back to env default then. */
export function isOrgScopedWithoutProjectHeader(request: FastifyRequest): boolean {
  const headerOrg = readOrganizationIdHeader(request);
  const raw = headerFirst(request, "x-project-id");
  const hasValidProjectHeader = Boolean(raw && UUID_RE.test(raw));
  return Boolean(headerOrg) && !hasValidProjectHeader;
}

/**
 * Resolve the project id from `X-Project-Id` or the env fallback.
 * When the header is missing, invalid, or points at a deleted project, falls back to
 * `TELEMETRY_PROJECT_ID` / the seeded default project unless the request is org-scoped
 * without a project header (billing/settings with only `X-Organization-Id`).
 */
async function resolveRequestedProject(
  request: FastifyRequest,
  userId?: string
): Promise<ResolvedProject> {
  const fallbackId = readProjectIdFromEnv();
  const raw = headerFirst(request, "x-project-id");

  if (raw && UUID_RE.test(raw)) {
    const scope = await loadProjectScope(raw, userId);
    if (scope) {
      return { id: scope.id, scope };
    }
  }

  if (isOrgScopedWithoutProjectHeader(request)) {
    return { id: "", scope: null };
  }

  const fallbackScope = await loadProjectScope(fallbackId, userId);
  return {
    id: fallbackScope?.id ?? fallbackId,
    scope: fallbackScope,
  };
}

async function authorizeSessionProjectRead(
  resolved: ResolvedProject,
  reply: FastifyReply
): Promise<string | null> {
  if (!resolved.scope) {
    await reply.status(404).send({ error: "Project not found" });
    return null;
  }
  if (resolved.scope.orgArchived) {
    await reply.status(403).send({ error: "Organization has been archived" });
    return null;
  }
  if (!resolved.scope.isMember) {
    await reply.status(403).send({ error: "Not a member of this project" });
    return null;
  }
  return resolved.scope.id;
}

/**
 * Dashboard sends `X-Project-Id` to scope reads. Validates UUID and that the project exists
 * and is not soft-deleted, and that its organization is not archived. If a session is present,
 * the user must be a member of the project’s organization (including when the env fallback
 * project is used). Without a session, legacy behavior (dev only): any existing project id
 * (or env fallback).
 * In production, unauthenticated reads return 401 unless `TELEMETRY_ALLOW_UNAUTHENTICATED_READS=true`.
 * Returns `null` after sending 403/401 when access is denied.
 */
export async function resolveReadProjectId(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<string | null> {
  const session = await getSessionUser(request);
  if (!session && !allowUnauthenticatedReads()) {
    await reply.status(401).send({ error: "Unauthorized" });
    return null;
  }

  const resolved = await resolveRequestedProject(request, session?.userId);

  if (session) {
    return authorizeSessionProjectRead(resolved, reply);
  }

  if (resolved.scope?.orgArchived) {
    await reply.status(403).send({ error: "Organization has been archived" });
    return null;
  }
  if (resolved.scope) {
    return resolved.scope.id;
  }
  return resolved.id;
}

/**
 * Same as {@link resolveReadProjectId} for an authenticated caller, but uses a pre-loaded
 * {@link SessionUser} so handlers can require the session once and avoid a second session lookup.
 */
export async function resolveReadProjectIdWithSession(
  request: FastifyRequest,
  reply: FastifyReply,
  session: SessionUser
): Promise<string | null> {
  const resolved = await resolveRequestedProject(request, session.userId);
  return authorizeSessionProjectRead(resolved, reply);
}

/**
 * Like {@link resolveReadProjectId} but never sends a reply. When a session exists and the user is
 * not a member of the project’s organization, or the organization is archived, returns `null`
 * instead of 403 (for aggregating session context with org-scoped permissions).
 */
export async function tryResolveReadProjectId(
  request: FastifyRequest
): Promise<string | null> {
  const session = await getSessionUser(request);
  if (!session && !allowUnauthenticatedReads()) {
    return null;
  }

  const resolved = await resolveRequestedProject(request, session?.userId);

  if (session) {
    if (!resolved.scope || resolved.scope.orgArchived) {
      return null;
    }
    if (!resolved.scope.isMember) {
      return null;
    }
    return resolved.scope.id;
  }

  if (resolved.scope?.orgArchived) {
    return null;
  }
  if (resolved.scope) {
    return resolved.scope.id;
  }
  return resolved.id;
}
