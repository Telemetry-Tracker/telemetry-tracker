import type { FastifyRequest } from "fastify";
import type { PrismaClient } from "@prisma/client";
import type { SessionUser } from "./auth-session.js";
import { tryResolveReadProjectId } from "./read-project-request.js";
import { loadNavScopeForProject, loadWorkspaceMetaForUser } from "./workspace-meta.js";
import { avatarUrlFromUser } from "./user-avatar.js";

const bootstrapDebug =
  process.env.DASHBOARD_DEBUG === "1" ||
  (process.env.NODE_ENV !== "production" && process.env.DASHBOARD_DEBUG !== "0");

function logBootstrap(message: string, detail?: Record<string, unknown>): void {
  if (!bootstrapDebug) return;
  const suffix = detail ? ` ${JSON.stringify(detail)}` : "";
  console.log(`[api:dashboard-bootstrap] ${message}${suffix}`);
}

export type DashboardBootstrapUser = {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
};

export type DashboardBootstrapPayload = {
  organizations: { id: string; name: string }[];
  projects: {
    id: string;
    name: string;
    slug: string;
    organizationId: string;
  }[];
  navScope: { apps: string[]; environments: string[] };
  onboardingProjectId?: string;
  user: DashboardBootstrapUser;
};

export async function buildDashboardBootstrap(
  prisma: PrismaClient,
  session: SessionUser,
  request: FastifyRequest,
  headerOrg?: string | null
): Promise<
  | { ok: true; payload: DashboardBootstrapPayload }
  | { ok: false; reason: "no_user" }
> {
  const started = Date.now();
  logBootstrap("start", {
    userId: session.userId,
    headerOrg: headerOrg ?? null,
  });

  const [workspace, userRow] = await Promise.all([
    loadWorkspaceMetaForUser(prisma, session.userId, headerOrg),
    prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        email: true,
        display_name: true,
        avatar_key: true,
        avatar_updated_at: true,
      },
    }),
  ]);

  if (!userRow) {
    logBootstrap("no_user", { ms: Date.now() - started });
    return { ok: false, reason: "no_user" };
  }

  const user: DashboardBootstrapUser = {
    id: userRow.id,
    email: userRow.email,
    displayName: userRow.display_name,
    avatarUrl: avatarUrlFromUser(userRow),
  };

  if (workspace.forbiddenOrg) {
    logBootstrap("forbidden_org — returning org list only", {
      ms: Date.now() - started,
      orgCount: workspace.organizations.length,
    });
    return {
      ok: true,
      payload: {
        organizations: workspace.organizations,
        projects: [],
        navScope: { apps: [], environments: [] },
        user,
      },
    };
  }

  const projectId = await tryResolveReadProjectId(request);
  const navScope =
    projectId !== null
      ? await loadNavScopeForProject(prisma, projectId)
      : { apps: [] as string[], environments: [] as string[] };

  logBootstrap("ok", {
    ms: Date.now() - started,
    projectId,
    orgCount: workspace.organizations.length,
    projectCount: workspace.projects.length,
    appCount: navScope.apps.length,
    envCount: navScope.environments.length,
  });

  return {
    ok: true,
    payload: {
      organizations: workspace.organizations,
      projects: workspace.projects,
      ...(workspace.onboardingProjectId ? { onboardingProjectId: workspace.onboardingProjectId } : {}),
      navScope,
      user,
    },
  };
}
