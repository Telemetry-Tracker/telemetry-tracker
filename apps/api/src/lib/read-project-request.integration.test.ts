import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { prisma } from "./db.js";

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("project read scope", () => {
  it("preserves membership, archived projects, organization-only scope and fallback", async () => {
    const suffix = randomUUID();
    const [own, foreign] = await Promise.all(["own", "foreign"].map((name) =>
      prisma.organization.create({ data: {
        name: `Synthetic scope ${name}`,
        projects: { create: { name, slug: `scope-${name}` } },
      }, include: { projects: true } })
    ));
    const user = await prisma.user.create({ data: { email: `${suffix}@example.invalid`, password_hash: "synthetic" } });
    const app = await createApp();
    try {
      await prisma.organizationMembership.create({
        data: { organization_id: own.id, user_id: user.id, role: "OWNER" },
      });
      const session = await prisma.userSession.create({
        data: { user_id: user.id, expires_at: new Date(Date.now() + 60_000) },
      });
      const ownProject = own.projects[0]!;
      const foreignProject = foreign.projects[0]!;
      vi.stubEnv("TELEMETRY_PROJECT_ID", ownProject.id);
      await prisma.event.create({
        data: { project_id: ownProject.id, name: "scope-sentinel", app: "fixture" },
      });
      const read = (scope: Record<string, string>) => app.inject({
        method: "GET",
        url: "/api/events?range=7d&view=grouped",
        headers: { authorization: `Bearer ${session.id}`, ...scope },
      });

      const allowed = await read({ "x-project-id": ownProject.id });
      expect(allowed.statusCode).toBe(200);
      expect(allowed.payload).toContain("scope-sentinel");
      const denied = await read({ "x-project-id": foreignProject.id });
      expect(denied.statusCode).toBe(403);
      expect(denied.json()).toEqual({ error: "Not a member of this project" });
      expect((await read({ "x-project-id": foreignProject.id, "x-organization-id": own.id })).statusCode).toBe(403);
      expect((await read({ "x-organization-id": own.id })).statusCode).toBe(404);

      const foreignEvent = await prisma.event.create({
        data: { project_id: foreignProject.id, name: "foreign-sentinel", app: "fixture" },
      });
      const headers = { authorization: `Bearer ${session.id}`, "x-project-id": ownProject.id };
      expect((await app.inject({ url: `/api/events/${foreignEvent.id}`, headers })).statusCode).toBe(404);
      for (const url of [
        `/api/meta/projects/${foreignProject.id}/archive`,
        `/api/meta/organizations/${foreign.id}/archive`,
      ]) {
        expect((await app.inject({ method: "POST", url, headers })).statusCode).toBe(403);
      }
      expect(await prisma.project.findUnique({ where: { id: foreignProject.id }, select: { deleted_at: true } }))
        .toEqual({ deleted_at: null });
      expect(await prisma.event.count({ where: { id: foreignEvent.id } })).toBe(1);

      await prisma.organization.update({ where: { id: foreign.id }, data: { deleted_at: new Date() } });
      const archived = await read({ "x-project-id": foreignProject.id });
      expect(archived.statusCode).toBe(403);
      expect(archived.json()).toEqual({ error: "Organization has been archived" });

      await prisma.project.update({ where: { id: foreignProject.id }, data: { deleted_at: new Date() } });
      const fallback = await read({ "x-project-id": foreignProject.id });
      expect(fallback.statusCode).toBe(200);
      expect(fallback.json()).toEqual(allowed.json());
    } finally {
      vi.unstubAllEnvs();
      await app.close();
      await prisma.user.delete({ where: { id: user.id } });
      await prisma.organization.deleteMany({ where: { id: { in: [own.id, foreign.id] } } });
    }
  });
});
