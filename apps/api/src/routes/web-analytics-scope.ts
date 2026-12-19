import type { FastifyInstance } from "fastify";
import { canManageMembers } from "../lib/org-permissions.js";
import {
  analyticsMappingInput, readAnalyticsMappings, readAnalyticsScopeOptions, saveAnalyticsMappings,
} from "../lib/analytics-source-scope.js";
import { requireProjectAccess } from "./web-analytics.js";

const PATH = "/v1/projects/:projectId/web-analytics";

export async function webAnalyticsScopeRoutes(app: FastifyInstance) {
  app.get<{ Params: { projectId: string } }>(`${PATH}/scope-options`, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    return reply.send(await readAnalyticsScopeOptions(access.projectId));
  });
  app.get<{ Params: { projectId: string } }>(`${PATH}/scope-settings`, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    if (!canManageMembers(access.role)) return reply.code(403).send({ error: "Only an organization owner can manage mappings" });
    return reply.send(await readAnalyticsMappings(access.projectId));
  });
  app.put<{ Params: { projectId: string } }>(`${PATH}/scope-settings`, { bodyLimit: 64 * 1024 }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const access = await requireProjectAccess(request, reply);
    if (!access) return;
    if (!canManageMembers(access.role)) return reply.code(403).send({ error: "Only an organization owner can manage mappings" });
    const parsed = analyticsMappingInput.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid Web Analytics source mappings" });
    if (!await saveAnalyticsMappings(access.projectId, parsed.data)) {
      return reply.code(400).send({ error: "Map only an origin or route already configured for this project" });
    }
    return reply.send(await readAnalyticsMappings(access.projectId));
  });
}
