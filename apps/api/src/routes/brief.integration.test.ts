import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { OrgRole } from "@prisma/client";
import { createApp } from "../app.js";
import { hashPassword } from "../lib/password.js";
import { prisma } from "../lib/db.js";
import { floorToCompletedMinute } from "../lib/brief-request-until.js";

const runDbIntegration = process.env.RUN_DB_INTEGRATION_TESTS === "true";

describe.skipIf(!runDbIntegration)(
  "workspace brief routes (integration)",
  { hookTimeout: 120_000, timeout: 120_000 },
  () => {
    let app: FastifyInstance | undefined;
    let organizationId: string;
    let email: string;
    const password = "testpass12";
    const suffix = randomBytes(6).toString("hex");
    let sessionId = "";

    beforeAll(async () => {
      email = `brief-${suffix}@test.local`;
      const org = await prisma.organization.create({
        data: {
          name: `Brief integration org ${suffix}`,
          projects: {
            create: {
              name: "Brief project",
              slug: `brief-${suffix}`,
            },
          },
        },
        include: { projects: true },
      });
      organizationId = org.id;

      await prisma.user.create({
        data: {
          email,
          password_hash: hashPassword(password),
          memberships: {
            create: {
              organization_id: organizationId,
              role: OrgRole.VIEWER,
            },
          },
        },
      });

      app = await createApp();

      const login = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        headers: { "content-type": "application/json" },
        payload: { email, password },
      });
      expect(login.statusCode).toBe(200);
      sessionId = (JSON.parse(login.body) as { sessionId: string }).sessionId;
    });

    afterAll(async () => {
      if (app) await app.close();
      if (organizationId) {
        await prisma.organization.delete({ where: { id: organizationId } }).catch(() => {});
      }
      if (email) {
        await prisma.user.deleteMany({ where: { email } }).catch(() => {});
      }
    });

    it("serves a factual brief and acknowledges its project without creating jobs", async () => {
      const headers = {
        authorization: `Bearer ${sessionId}`,
        "x-organization-id": organizationId,
      };
      const brief = await app!.inject({
        method: "POST", url: "/api/meta/brief/workspace", headers, payload: {},
      });
      expect(brief.statusCode).toBe(200);
      const body = brief.json();
      expect(body).toMatchObject({
        status: "ok",
        meta: { source: "local" },
        brief: { projects: [{ facts: expect.arrayContaining([
          { kind: "event_count", current: 0, previous: 0 },
        ]) }] },
      });
      expect(await prisma.briefGenerationJob.count({ where: { organization_id: organizationId } })).toBe(0);
      const ack = await app!.inject({
        method: "POST", url: "/api/meta/brief/ack", headers,
        payload: {
          requestId: body.requestId,
          snapshotHash: body.snapshotHash,
          projects: body.brief.projects.map((project: { projectId: string; generatedThrough: string }) => ({
            projectId: project.projectId,
            acknowledgedThrough: project.generatedThrough,
          })),
        },
      });
      expect(ack.statusCode).toBe(200);
      expect(ack.json()).toMatchObject({ ok: true, updated: [{ projectId: body.brief.projects[0].projectId }] });
    });

    it("uses the same contentHash within a completed-minute bucket", async () => {
      const bucketUntil = floorToCompletedMinute(new Date());
      const first = await app!.inject({
        method: "POST",
        url: "/api/meta/brief/workspace",
        headers: {
          authorization: `Bearer ${sessionId}`,
          "x-organization-id": organizationId,
          "content-type": "application/json",
        },
        payload: {},
      });
      const second = await app!.inject({
        method: "POST",
        url: "/api/meta/brief/workspace",
        headers: {
          authorization: `Bearer ${sessionId}`,
          "x-organization-id": organizationId,
          "content-type": "application/json",
        },
        payload: {},
      });

      const firstBody = JSON.parse(first.body) as { contentHash?: string };
      const secondBody = JSON.parse(second.body) as { contentHash?: string };
      expect(firstBody.contentHash).toBe(secondBody.contentHash);
      expect(bucketUntil.toISOString()).toMatch(/:00\.000Z$/);
    });

    it("returns 403 when the user is no longer an organization member", async () => {
      const brief = await app!.inject({
        method: "POST",
        url: "/api/meta/brief/workspace",
        headers: {
          authorization: `Bearer ${sessionId}`,
          "x-organization-id": organizationId,
          "content-type": "application/json",
        },
        payload: {},
      });
      const briefBody = JSON.parse(brief.body) as {
        status: string;
        requestId: string;
        snapshotHash: string;
        brief: { projects: Array<{ projectId: string; generatedThrough: string }> };
      };
      expect(briefBody.status).toBe("ok");

      const user = await prisma.user.findFirstOrThrow({ where: { email } });
      await prisma.organizationMembership.deleteMany({
        where: {
          user_id: user.id,
          organization_id: organizationId,
        },
      });

      const ack = await app!.inject({
        method: "POST",
        url: "/api/meta/brief/ack",
        headers: {
          authorization: `Bearer ${sessionId}`,
          "x-organization-id": organizationId,
          "content-type": "application/json",
        },
        payload: {
          requestId: briefBody.requestId,
          snapshotHash: briefBody.snapshotHash,
          projects: briefBody.brief.projects.map((p) => ({
            projectId: p.projectId,
            acknowledgedThrough: p.generatedThrough,
          })),
        },
      });

      expect(ack.statusCode).toBe(403);
      const ackBody = JSON.parse(ack.body) as { ok: boolean; error?: string };
      expect(ackBody.ok).toBe(false);
      expect(ackBody.error).toBe("forbidden");

      await prisma.organizationMembership.create({
        data: {
          user_id: user.id,
          organization_id: organizationId,
          role: OrgRole.VIEWER,
        },
      });
    });

    it("returns 403 when the organization is soft-deleted", async () => {
      const brief = await app!.inject({
        method: "POST",
        url: "/api/meta/brief/workspace",
        headers: {
          authorization: `Bearer ${sessionId}`,
          "x-organization-id": organizationId,
          "content-type": "application/json",
        },
        payload: {},
      });
      const briefBody = JSON.parse(brief.body) as {
        status: string;
        requestId: string;
        snapshotHash: string;
        brief: { projects: Array<{ projectId: string; generatedThrough: string }> };
      };
      expect(briefBody.status).toBe("ok");

      await prisma.organization.update({
        where: { id: organizationId },
        data: { deleted_at: new Date() },
      });

      const ack = await app!.inject({
        method: "POST",
        url: "/api/meta/brief/ack",
        headers: {
          authorization: `Bearer ${sessionId}`,
          "x-organization-id": organizationId,
          "content-type": "application/json",
        },
        payload: {
          requestId: briefBody.requestId,
          snapshotHash: briefBody.snapshotHash,
          projects: briefBody.brief.projects.map((p) => ({
            projectId: p.projectId,
            acknowledgedThrough: p.generatedThrough,
          })),
        },
      });

      expect(ack.statusCode).toBe(403);

      await prisma.organization.update({
        where: { id: organizationId },
        data: { deleted_at: null },
      });
    });
  }
);
