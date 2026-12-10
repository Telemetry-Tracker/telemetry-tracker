import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "./lib/db.js";

const migration = readFileSync(
  join(
    dirname(fileURLToPath(import.meta.url)),
    "../prisma/migrations/20261214100000_analytics_tacko_event_views/migration.sql",
  ),
  "utf8",
);
const PROJECT_ID = "a0000000-0000-4000-8000-000000000002";

describe("analytics_tacko_event_* migration", () => {
  it("creates owner-rights barrier views for the Tacko project and app only", () => {
    for (const view of ["analytics_tacko_event_daily", "analytics_tacko_event_15min"]) {
      expect(migration).toContain(`CREATE VIEW public.${view}`);
      expect(migration).toContain(`REVOKE ALL ON TABLE public.${view} FROM PUBLIC`);
      expect(migration).toContain(`GRANT SELECT ON TABLE public.${view} TO analytics_ro`);
    }
    expect(migration.match(/security_barrier = true/g)).toHaveLength(2);
    expect(migration.match(/security_invoker = false/g)).toHaveLength(2);
    expect(migration.match(new RegExp(`e\\.project_id = '${PROJECT_ID}'`, "g"))).toHaveLength(2);
    expect(migration.match(/e\.app = 'Tacko'/g)).toHaveLength(2);
    expect(migration).toContain("pg_roles WHERE rolname = 'analytics_ro'");
    expect(migration).not.toContain("security_invoker = true");
    expect(migration).not.toContain("CREATE ROLE");
    expect(migration).not.toContain("ALTER ROLE");
    expect(migration).not.toContain('GRANT SELECT ON "Event"');
    expect(migration).not.toContain("GRANT SELECT (properties");
  });

  it("never selects raw identifiers or the properties blob", () => {
    const selects = migration
      .split("FROM public.\"Event\" e")
      .slice(0, 2)
      .map((part) => part.slice(part.lastIndexOf("SELECT")));
    for (const select of selects) {
      expect(select).not.toMatch(/\bAS properties\b/);
      expect(select).not.toMatch(/\bAS anonymous_id\b/);
      expect(select).not.toMatch(/\buser_id\b/);
      expect(select).not.toMatch(/\bsession_id\b/);
      expect(select).toContain("count(DISTINCT e.anonymous_id)::bigint AS unique_anon_ids");
      for (const column of ["reason", "source_slug", "path", "version", "from_version", "direction", "plan", "is_internal"]) {
        expect(select).toContain(`AS ${column}`);
      }
    }
  });
});

const runDbIntegration = process.env.RUN_DB_INTEGRATION_TESTS === "true";

// PROJECT_ID is the shared default (legacy) project that other tests use: never delete it, only create it when missing.
describe.skipIf(!runDbIntegration)("analytics_tacko_event_* views (integration)", () => {
  const orgId = "a0000000-0000-4000-8000-0000000000f1";
  const id = (n: number) => "f".repeat(24) + n.toString(16).padStart(8, "0");
  const eventIds: string[] = [];
  let createdProject = false;
  let createdOrg = false;

  type Row = Record<string, string | number | bigint | boolean | null>;
  const num = (value: unknown) => Number(value);
  const today = "(now() AT TIME ZONE 'Europe/Ljubljana')::date";
  const daily = () => prisma.$queryRawUnsafe<Row[]>(`SELECT * FROM public.analytics_tacko_event_daily WHERE day_lj = ${today}`);
  const key = (r: Row) => [r.name, r.reason, r.plan, r.path, r.source_slug, r.from_version, r.is_internal].join("|");
  const events = (rows: Row[]) => new Map(rows.map((r) => [key(r), num(r.events)]));
  let before: Map<string, number>;

  beforeAll(async () => {
    before = events(await daily());
    if (!(await prisma.project.findUnique({ where: { id: PROJECT_ID } }))) {
      if (!(await prisma.organization.findUnique({ where: { id: orgId } }))) {
        await prisma.organization.create({ data: { id: orgId, name: "views-test" } });
        createdOrg = true;
      }
      await prisma.project.create({
        data: { id: PROJECT_ID, organization_id: orgId, name: "Tacko views test", slug: "tacko-views-test" },
      });
      createdProject = true;
    }
    const now = new Date();
    const base = { project_id: PROJECT_ID, app: "Tacko", created_at: now };
    const rows = [
      { ...base, platform: "chrome-extension", name: "extension_installed", anonymous_id: id(1), properties: { reason: "install", version: "0.1.17", browser: "chrome" } },
      { ...base, platform: "chrome-extension", name: "extension_updated", anonymous_id: id(2), properties: { version: "0.1.17", from_version: "0.1.16" } },
      { ...base, platform: "chrome-extension", name: "extension_transfer_succeeded", anonymous_id: id(1), properties: { plan: "free", direction: "chatgpt->claude", version: "0.1.17" } },
      { ...base, platform: "chrome-extension", name: "extension_transfer_succeeded", anonymous_id: id(1), properties: { plan: "free", direction: "chatgpt->claude", version: "0.1.17" } },
      { ...base, platform: "chrome-extension", name: "extension_transfer_succeeded", anonymous_id: id(3), properties: { plan: "TACKO1.secret.key", direction: "chatgpt->claude", version: "0.1.17" } },
      { ...base, platform: "web", name: "install_click", properties: { source: "guide_x_top", internal: "true" } },
      { ...base, platform: "web", name: "seo_page_view", properties: { path: "/handoff/chatgpt-x" } },
      { ...base, platform: "web", name: "seo_page_view", properties: { path: "https://evil.example/c/1?q=secret" } },
      // Other apps never appear.
      { ...base, app: "besedna-igra", platform: "web", name: "install_click", properties: { source: "other-app" } },
    ];
    for (const data of rows) eventIds.push((await prisma.event.create({ data })).id);
  });

  afterAll(async () => {
    await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
    if (createdProject) await prisma.project.deleteMany({ where: { id: PROJECT_ID } });
    if (createdOrg) await prisma.organization.deleteMany({ where: { id: orgId } });
  });

  it("daily view splits install from update, counts uses by plan, and returns counts only", async () => {
    const rows = await daily();
    const after = events(rows);
    const added = (r: Partial<Record<string, string | boolean | null>>) => {
      const k = [r.name, r.reason ?? null, r.plan ?? null, r.path ?? null, r.source_slug ?? null, r.from_version ?? null, r.is_internal ?? false].join("|");
      return (after.get(k) ?? 0) - (before.get(k) ?? 0);
    };
    expect(added({ name: "extension_installed", reason: "install" })).toBe(1);
    expect(added({ name: "extension_updated", from_version: "0.1.16" })).toBe(1);
    expect(added({ name: "extension_transfer_succeeded", plan: "free" })).toBe(2);
    // A value that is not free|pro is blanked, never exposed.
    expect(added({ name: "extension_transfer_succeeded", plan: null })).toBe(1);
    expect(JSON.stringify(rows, (_k, v) => (typeof v === "bigint" ? v.toString() : v))).not.toMatch(/TACKO1|secret|evil\.example|other-app/);
    // Unique IDs are counted, never returned.
    const free = rows.find((r) => r.name === "extension_transfer_succeeded" && r.plan === "free")!;
    expect(num(free.unique_anon_ids)).toBeGreaterThanOrEqual(1);
    expect(num(free.unique_anon_ids)).toBeLessThanOrEqual(num(free.events));
    // Web events carry no anonymous_id; internal traffic is flagged; an invalid path is blanked, a valid one is kept.
    expect(added({ name: "install_click", source_slug: "guide_x_top", is_internal: true })).toBe(1);
    expect(num(rows.find((r) => r.name === "install_click" && r.source_slug === "guide_x_top")!.unique_anon_ids)).toBe(0);
    expect(added({ name: "seo_page_view", path: "/handoff/chatgpt-x" })).toBe(1);
    expect(added({ name: "seo_page_view", path: null })).toBe(1);
    const columns = Object.keys(rows[0]);
    expect(columns).not.toContain("anonymous_id");
    expect(columns).not.toContain("properties");
  });

  it("never exposes another project's events, even with app = 'Tacko'", async () => {
    const otherOrg = "a0000000-0000-4000-8000-0000000000f3";
    const otherProject = "a0000000-0000-4000-8000-0000000000f4";
    await prisma.organization.create({ data: { id: otherOrg, name: "other-tenant" } });
    await prisma.project.create({ data: { id: otherProject, organization_id: otherOrg, name: "other", slug: "other-tenant-project" } });
    try {
      await prisma.event.create({ data: { project_id: otherProject, app: "Tacko", platform: "web", name: "install_click", properties: { source: "other-tenant-secret" } } });
      for (const view of ["analytics_tacko_event_daily", "analytics_tacko_event_15min"]) {
        const rows = await prisma.$queryRawUnsafe<Row[]>(`SELECT * FROM public.${view}`);
        expect(JSON.stringify(rows, (_k, v) => (typeof v === "bigint" ? v.toString() : v))).not.toContain("other-tenant-secret");
      }
    } finally {
      await prisma.project.deleteMany({ where: { id: otherProject } });
      await prisma.organization.deleteMany({ where: { id: otherOrg } });
    }
  });

  it("a role with SELECT on the two views only can read the views and nothing else", async () => {
    const role = "analytics_view_test_ro";
    let created = false;
    try {
      await prisma.$executeRawUnsafe(`DROP ROLE IF EXISTS ${role}`);
      await prisma.$executeRawUnsafe(`CREATE ROLE ${role} NOLOGIN`);
      created = true;
    } catch {
      return; // the CI/dev user cannot create roles; the static test and the local-Postgres run cover this
    }
    try {
      await prisma.$executeRawUnsafe(`GRANT SELECT ON public.analytics_tacko_event_daily, public.analytics_tacko_event_15min TO ${role}`);
      const as = async (query: string) =>
        prisma.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL ROLE ${role}`);
          return tx.$queryRawUnsafe(query);
        });
      expect(await as("SELECT * FROM public.analytics_tacko_event_daily LIMIT 1")).toBeDefined();
      expect(await as("SELECT * FROM public.analytics_tacko_event_15min LIMIT 1")).toBeDefined();
      for (const query of [
        'SELECT anonymous_id FROM "Event" LIMIT 1',
        'SELECT properties FROM "Event" LIMIT 1',
        'SELECT count(*) FROM "Event"',
        'SELECT * FROM "Project" LIMIT 1',
        'SELECT * FROM "User" LIMIT 1',
      ]) {
        await expect(as(query), query).rejects.toThrow(/permission denied/i);
      }
    } finally {
      if (created) {
        await prisma.$executeRawUnsafe(`DROP OWNED BY ${role}`);
        await prisma.$executeRawUnsafe(`DROP ROLE ${role}`);
      }
    }
  });

  it("15-minute view returns counts for today and no raw columns", async () => {
    const rows = await prisma.$queryRawUnsafe<Row[]>("SELECT * FROM public.analytics_tacko_event_15min");
    expect(rows.filter((r) => r.name === "extension_transfer_succeeded").reduce((sum, r) => sum + num(r.events), 0)).toBeGreaterThanOrEqual(3);
    expect(String(rows[0].bucket_lj)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:(00|15|30|45)$/);
    expect(Object.keys(rows[0])).not.toContain("anonymous_id");
    expect(Object.keys(rows[0])).not.toContain("properties");
  });
});
