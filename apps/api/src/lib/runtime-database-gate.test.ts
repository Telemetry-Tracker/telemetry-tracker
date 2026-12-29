import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { describe, it, expect, vi } from "vitest";
import { assertRuntimeDatabaseReady } from "./runtime-database-gate.js";

const safeRole = {
  superuser: false, create_role: false, create_db: false, bypass_rls: false,
  replication: false, schema_create: false, db_create: false, db_temp: false,
  owns_objects: false, privileged_membership: false,
};

const migration = "20260101000000_fixture";
const sql = "SELECT 1;\n";
const applied = {
  migration_name: migration,
  checksum: createHash("sha256").update(sql).digest("hex"),
  finished_at: new Date("2026-01-01T00:00:00Z"),
  rolled_back_at: null,
};

async function fixture(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "migration-gate-"));
  try {
    await mkdir(join(dir, migration));
    await writeFile(join(dir, migration, "migration.sql"), sql);
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function database(roles: unknown[], rows: unknown[]) {
  const query = vi.fn().mockResolvedValueOnce(roles).mockResolvedValueOnce(rows);
  return { db: { $queryRaw: query } as Pick<PrismaClient, "$queryRaw">, query };
}

describe("external migration startup", () => {
  it("verifies the finished migration checksum without executing DDL", async () => {
    await fixture(async dir => {
      const { db, query } = database([safeRole], [applied]);
      await expect(assertRuntimeDatabaseReady(db, dir)).resolves.toBeUndefined();
      expect(query).toHaveBeenCalledTimes(2);
    });
  });
  it.each(Object.keys(safeRole))("rejects elevated role property %s before reading migration ledger", async key => {
    const { db, query } = database([{ ...safeRole, [key]: true }], [applied]);
    await expect(assertRuntimeDatabaseReady(db)).rejects.toThrow("Restricted runtime role verification failed");
    expect(query).toHaveBeenCalledTimes(1);
  });
  it.each([
    { rows: [] },
    { rows: [{ ...applied, checksum: "incorrect" }] },
    { rows: [{ ...applied, finished_at: null }] },
    { rows: [{ ...applied, rolled_back_at: new Date() }] },
    { rows: [applied, applied] },
    { rows: [applied, { ...applied, migration_name: "pending", finished_at: null }] },
  ])("rejects a missing, mismatched, duplicate or incomplete migration ledger", async ({ rows }) => {
    await fixture(async dir => {
      const { db } = database([safeRole], rows);
      await expect(assertRuntimeDatabaseReady(db, dir)).rejects.toThrow(/migration/i);
    });
  });
});

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("external migration startup (PostgreSQL)", () => {
  it("accepts a restricted role and rejects the elevated fixture role", async () => {
    // Refuse to alter role/ACL even transactionally outside a dedicated local test DB.
    const url = new URL(process.env.DATABASE_URL ?? "");
    if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
        !["/ci", "/external_migration_fixture"].includes(url.pathname)) {
      throw new Error("External migration integration fixture requires a local test database");
    }
    const db = new PrismaClient();
    const rollback = new Error("rollback fixture");
    // Unique identifier from a fixed safe alphabet; no user input or external account.
    const role = "migration_gate_fixture_" + randomBytes(8).toString("hex");
    try {
      await expect(assertRuntimeDatabaseReady(db)).rejects.toThrow("Restricted runtime role verification failed");
      await expect(db.$transaction(async tx => {
        await tx.$executeRawUnsafe(`CREATE ROLE "${role}" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT`);
        const [current] = await tx.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
        const identifier = '"' + current!.name.replaceAll('"', '""') + '"';
        await tx.$executeRawUnsafe(`REVOKE TEMP ON DATABASE ${identifier} FROM PUBLIC`);
        await tx.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${role}"`);
        await tx.$executeRawUnsafe(`GRANT SELECT ON public._prisma_migrations TO "${role}"`);
        await tx.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`);
        await expect(assertRuntimeDatabaseReady(tx)).resolves.toBeUndefined();
        throw rollback; // No fixture roles, ACL changes or data persist.
      })).rejects.toBe(rollback);
    } finally {
      await db.$disconnect();
    }
  });
});
