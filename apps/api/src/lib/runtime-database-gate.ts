import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PrismaClient } from "@prisma/client";

type RoleState = { superuser: boolean; create_role: boolean; create_db: boolean; bypass_rls: boolean; replication: boolean; schema_create: boolean; db_create: boolean; db_temp: boolean; owns_objects: boolean; privileged_membership: boolean };
type MigrationRow = { migration_name: string; checksum: string; finished_at: Date | null; rolled_back_at: Date | null };

/** No DDL, no migration credential. An external migration runner must complete migrations before startup. */
export async function assertRuntimeDatabaseReady(db: Pick<PrismaClient, "$queryRaw">, migrationDir = fileURLToPath(new URL("../../prisma/migrations/", import.meta.url))): Promise<void> {
  const role = await db.$queryRaw<RoleState[]>`
    SELECT r.rolsuper AS superuser, r.rolcreaterole AS create_role, r.rolcreatedb AS create_db,
      r.rolbypassrls AS bypass_rls, r.rolreplication AS replication,
      has_schema_privilege(current_user,'public','CREATE') AS schema_create,
      has_database_privilege(current_user,current_database(),'CREATE') AS db_create,
      has_database_privilege(current_user,current_database(),'TEMP') AS db_temp,
      EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND pg_has_role(r.oid,c.relowner,'MEMBER')) AS owns_objects,
      EXISTS (SELECT 1 FROM pg_roles x WHERE x.oid<>r.oid AND pg_has_role(r.oid,x.oid,'MEMBER')
        ) AS privileged_membership
    FROM pg_roles r WHERE r.rolname=current_user`;
  if (role.length !== 1 || Object.values(role[0]!).some(Boolean))
    throw new Error("Restricted runtime role verification failed");
  const rows = await db.$queryRaw<MigrationRow[]>`SELECT migration_name, checksum, finished_at, rolled_back_at FROM public._prisma_migrations`;
  const dirs = (await readdir(migrationDir,{withFileTypes:true})).filter(d=>d.isDirectory());
  for (const dir of dirs) {
    const sql = await readFile(join(migrationDir, dir.name, "migration.sql"));
    const checksum=createHash("sha256").update(sql).digest("hex");
    const active=rows.filter(r=>r.migration_name===dir.name&&!r.rolled_back_at);
    if(active.length!==1||!active[0]!.finished_at||active[0]!.checksum!==checksum)
      throw new Error("Required database migrations are not verified");
  }
  if(rows.some(r=>!r.rolled_back_at&&!r.finished_at)) throw new Error("Unfinished database migration");
}
