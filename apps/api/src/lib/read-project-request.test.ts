import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyRequest } from "fastify";
import { DEFAULT_LEGACY_PROJECT_ID } from "./project-scope.js";

const mockProjectFindFirst = vi.fn();
const mockMembershipFindFirst = vi.fn();
const mockGetSessionUser = vi.fn();

vi.mock("./db.js", () => ({
  prisma: {
    project: {
      findFirst: (...args: unknown[]) => mockProjectFindFirst(...args),
    },
    organizationMembership: {
      findFirst: (...args: unknown[]) => mockMembershipFindFirst(...args),
    },
  },
}));

vi.mock("./auth-session.js", () => ({
  getSessionUser: (...args: unknown[]) => mockGetSessionUser(...args),
}));

import {
  allowUnauthenticatedReads,
  isOrgScopedWithoutProjectHeader,
  resolveReadProjectId,
  resolveReadProjectIdWithSession,
  tryResolveReadProjectId,
} from "./read-project-request.js";

function req(headers: Record<string, string | string[]>): FastifyRequest {
  return { headers } as FastifyRequest;
}

function mockReply() {
  const reply = {
    statusCode: 200,
    payload: undefined as unknown,
    status: vi.fn(function (this: typeof reply, code: number) {
      reply.statusCode = code;
      return this;
    }),
    send: vi.fn(function (this: typeof reply, body: unknown) {
      reply.payload = body;
      return this;
    }),
  };
  return reply;
}

describe("isOrgScopedWithoutProjectHeader", () => {
  const orgId = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

  it("is true when org header is set and project header is omitted", () => {
    expect(
      isOrgScopedWithoutProjectHeader(
        req({ "x-organization-id": orgId })
      )
    ).toBe(true);
  });

  it("is false when a valid project header is present", () => {
    expect(
      isOrgScopedWithoutProjectHeader(
        req({
          "x-organization-id": orgId,
          "x-project-id": "11111111-2222-3333-4444-555555555555",
        })
      )
    ).toBe(false);
  });

  it("is false when only env fallback would apply (no org header)", () => {
    expect(isOrgScopedWithoutProjectHeader(req({}))).toBe(false);
  });
});

const PROJECT_A = "11111111-1111-4111-8111-111111111111";
const ORG_A = "22222222-2222-4222-8222-222222222222";
const ORG_FALLBACK = "33333333-3333-4333-8333-333333333333";
const ENV_FALLBACK_PROJECT = "44444444-4444-4444-8444-444444444444";

describe("resolveRequestedProject and fallback auth", () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origAllowUnauth = process.env.TELEMETRY_ALLOW_UNAUTHENTICATED_READS;
  const origProjectId = process.env.TELEMETRY_PROJECT_ID;

  beforeEach(() => {
    vi.resetAllMocks();
    process.env.NODE_ENV = "test";
    delete process.env.TELEMETRY_ALLOW_UNAUTHENTICATED_READS;
    delete process.env.TELEMETRY_PROJECT_ID;
  });

  afterEach(() => {
    process.env.NODE_ENV = origNodeEnv;
    if (origAllowUnauth === undefined) {
      delete process.env.TELEMETRY_ALLOW_UNAUTHENTICATED_READS;
    } else {
      process.env.TELEMETRY_ALLOW_UNAUTHENTICATED_READS = origAllowUnauth;
    }
    if (origProjectId === undefined) {
      delete process.env.TELEMETRY_PROJECT_ID;
    } else {
      process.env.TELEMETRY_PROJECT_ID = origProjectId;
    }
  });

  it("checks membership on env fallback when authenticated user omits X-Project-Id", async () => {
    process.env.TELEMETRY_PROJECT_ID = ENV_FALLBACK_PROJECT;
    mockGetSessionUser.mockResolvedValue({ userId: "user-1" });
    mockProjectFindFirst.mockResolvedValue({
      id: ENV_FALLBACK_PROJECT,
      organization_id: ORG_FALLBACK,
      organization: { deleted_at: null },
    });
    mockMembershipFindFirst.mockResolvedValue({ id: "mem-1" });

    const reply = mockReply();
    const resolved = await resolveReadProjectId(req({}), reply as never);

    expect(resolved).toBe(ENV_FALLBACK_PROJECT);
    expect(mockProjectFindFirst).toHaveBeenCalledWith({
      where: { id: ENV_FALLBACK_PROJECT, deleted_at: null },
      select: {
        id: true,
        organization_id: true,
        organization: { select: { deleted_at: true } },
      },
    });
    expect(mockMembershipFindFirst).toHaveBeenCalledWith({
      where: { user_id: "user-1", organization_id: ORG_FALLBACK },
      select: { id: true },
    });
    expect(reply.status).not.toHaveBeenCalled();
  });

  it("falls back and returns 403 when X-Project-Id is invalid and user is not a member", async () => {
    mockGetSessionUser.mockResolvedValue({ userId: "user-1" });
    mockProjectFindFirst.mockResolvedValue({
      id: DEFAULT_LEGACY_PROJECT_ID,
      organization_id: ORG_FALLBACK,
      organization: { deleted_at: null },
    });
    mockMembershipFindFirst.mockResolvedValue(null);

    const reply = mockReply();
    const resolved = await resolveReadProjectId(
      req({ "x-project-id": "invalid-project-id" }),
      reply as never
    );

    expect(resolved).toBeNull();
    expect(mockProjectFindFirst).toHaveBeenCalledTimes(1);
    expect(mockProjectFindFirst).toHaveBeenCalledWith({
      where: { id: DEFAULT_LEGACY_PROJECT_ID, deleted_at: null },
      select: {
        id: true,
        organization_id: true,
        organization: { select: { deleted_at: true } },
      },
    });
    expect(mockMembershipFindFirst).toHaveBeenCalledWith({
      where: { user_id: "user-1", organization_id: ORG_FALLBACK },
      select: { id: true },
    });
    expect(reply.statusCode).toBe(403);
    expect(reply.payload).toEqual({ error: "Not a member of this project" });
  });

  it("falls back to env project when X-Project-Id points to a deleted or missing project", async () => {
    process.env.TELEMETRY_PROJECT_ID = ENV_FALLBACK_PROJECT;
    mockGetSessionUser.mockResolvedValue({ userId: "user-1" });
    mockProjectFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: ENV_FALLBACK_PROJECT,
        organization_id: ORG_FALLBACK,
        organization: { deleted_at: null },
      });
    mockMembershipFindFirst.mockResolvedValue(null);

    const reply = mockReply();
    const resolved = await resolveReadProjectId(
      req({ "x-project-id": PROJECT_A }),
      reply as never
    );

    expect(resolved).toBeNull();
    expect(mockProjectFindFirst).toHaveBeenNthCalledWith(1, {
      where: { id: PROJECT_A, deleted_at: null },
      select: {
        id: true,
        organization_id: true,
        organization: { select: { deleted_at: true } },
      },
    });
    expect(mockProjectFindFirst).toHaveBeenNthCalledWith(2, {
      where: { id: ENV_FALLBACK_PROJECT, deleted_at: null },
      select: {
        id: true,
        organization_id: true,
        organization: { select: { deleted_at: true } },
      },
    });
    expect(reply.statusCode).toBe(403);
  });

  it("skips env fallback and returns 404 when X-Organization-Id is sent without a valid X-Project-Id", async () => {
    mockGetSessionUser.mockResolvedValue({ userId: "user-1" });

    const reply = mockReply();
    const resolved = await resolveReadProjectId(
      req({ "x-organization-id": ORG_A }),
      reply as never
    );

    expect(resolved).toBeNull();
    expect(mockProjectFindFirst).not.toHaveBeenCalled();
    expect(reply.statusCode).toBe(404);
    expect(reply.payload).toEqual({ error: "Project not found" });
  });

  it("returns 403 when the resolved project's organization is archived", async () => {
    mockGetSessionUser.mockResolvedValue({ userId: "user-1" });
    mockProjectFindFirst.mockResolvedValue({
      id: PROJECT_A,
      organization_id: ORG_A,
      organization: { deleted_at: new Date("2026-05-01T00:00:00.000Z") },
    });

    const reply = mockReply();
    const resolved = await resolveReadProjectId(
      req({ "x-project-id": PROJECT_A }),
      reply as never
    );

    expect(resolved).toBeNull();
    expect(mockMembershipFindFirst).not.toHaveBeenCalled();
    expect(reply.statusCode).toBe(403);
    expect(reply.payload).toEqual({ error: "Organization has been archived" });
  });

  it("authorizes via pre-loaded session in resolveReadProjectIdWithSession", async () => {
    mockProjectFindFirst.mockResolvedValue({
      id: PROJECT_A,
      organization_id: ORG_A,
      organization: { deleted_at: null },
    });
    mockMembershipFindFirst.mockResolvedValue({ id: "mem-1" });

    const reply = mockReply();
    const resolved = await resolveReadProjectIdWithSession(
      req({ "x-project-id": PROJECT_A }),
      reply as never,
      { userId: "user-1" }
    );

    expect(resolved).toBe(PROJECT_A);
    expect(mockGetSessionUser).not.toHaveBeenCalled();
  });

  it("preserves legacy unauthenticated fallback when allowUnauthenticatedReads() is true", async () => {
    process.env.NODE_ENV = "test";
    process.env.TELEMETRY_PROJECT_ID = ENV_FALLBACK_PROJECT;
    mockGetSessionUser.mockResolvedValue(null);
    mockProjectFindFirst.mockResolvedValue(null);

    expect(allowUnauthenticatedReads()).toBe(true);
    const reply = mockReply();
    const resolved = await resolveReadProjectId(req({}), reply as never);

    expect(resolved).toBe(ENV_FALLBACK_PROJECT);
    expect(mockMembershipFindFirst).not.toHaveBeenCalled();
    expect(reply.status).not.toHaveBeenCalled();
  });

  it("returns 401 when unauthenticated in production without explicit opt-in", async () => {
    process.env.NODE_ENV = "production";
    mockGetSessionUser.mockResolvedValue(null);

    expect(allowUnauthenticatedReads()).toBe(false);
    const reply = mockReply();
    const resolved = await resolveReadProjectId(req({}), reply as never);

    expect(resolved).toBeNull();
    expect(mockProjectFindFirst).not.toHaveBeenCalled();
    expect(reply.statusCode).toBe(401);
    expect(reply.payload).toEqual({ error: "Unauthorized" });
  });

  it("returns null without replying in tryResolveReadProjectId when unauthorized or non-member", async () => {
    process.env.NODE_ENV = "production";
    mockGetSessionUser.mockResolvedValueOnce(null);
    expect(await tryResolveReadProjectId(req({}))).toBeNull();

    mockGetSessionUser.mockResolvedValueOnce({ userId: "user-1" });
    mockProjectFindFirst.mockResolvedValueOnce({
      id: DEFAULT_LEGACY_PROJECT_ID,
      organization_id: ORG_FALLBACK,
      organization: { deleted_at: null },
    });
    mockMembershipFindFirst.mockResolvedValueOnce(null);
    expect(await tryResolveReadProjectId(req({}))).toBeNull();

    mockGetSessionUser.mockResolvedValueOnce({ userId: "user-1" });
    mockProjectFindFirst.mockResolvedValueOnce({
      id: PROJECT_A,
      organization_id: ORG_A,
      organization: { deleted_at: null },
    });
    mockMembershipFindFirst.mockResolvedValueOnce({ id: "mem-1" });
    expect(await tryResolveReadProjectId(req({ "x-project-id": PROJECT_A }))).toBe(PROJECT_A);
  });
});
