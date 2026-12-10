import { PrismaClient } from "@prisma/client";
import { z } from "zod";

const n = z.number().int().nonnegative().safe();
const unjica = z.object({ signups: n, active: n, editions: n }).strict();
const besedolov = z.object({ players: n, words: n, registrations: n }).strict();
const sources = [
  { label: "Unjica", variable: "BUSINESS_UNJICA_READ_URL",
    describe: (row: z.infer<typeof unjica>) => `${row.signups} novih prijav na novice · ${row.active} aktivnih naročnikov · ${row.editions} odposlanih izdaj` },
  { label: "Besedolov", variable: "BUSINESS_BESEDOLOV_READ_URL",
    describe: (row: z.infer<typeof besedolov>) => `${row.players} aktivnih igralcev · ${row.words} najdenih besed · ${row.registrations} novih računov brez gostov (trenutni posnetek današnje plošče; računi do 21.00)` },
] as const;

async function querySource(url: string, day: string) {
  const dsn = new URL(url);
  if (!["postgresql:", "postgres:"].includes(dsn.protocol)) throw new Error("Invalid source connection");
  if (dsn.searchParams.get("sslmode") !== "require") throw new Error("External digest sources require TLS");
  dsn.searchParams.set("sslaccept", "strict");

  dsn.searchParams.set("connect_timeout", "3");
  dsn.searchParams.set("pool_timeout", "4");
  dsn.searchParams.set("connection_limit", "1");
  const source = new PrismaClient({ datasourceUrl: dsn.toString() });
  try {
    return await source.$transaction(async tx => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      await tx.$executeRaw`SET LOCAL statement_timeout = '3500ms'`;
      const rows = await tx.$queryRaw<{ metrics: unknown }[]>`SELECT business_digest.metrics(${day}::date) AS metrics`;
      return rows[0]?.metrics;
    }, { timeout: 5000, maxWait: 4000 });
  } finally { await source.$disconnect(); }
}

export function formatProductRollup(product: "Unjica" | "Besedolov", value: unknown): string {
  if (product === "Unjica") {
    const row = unjica.safeParse(value);
    return row.success ? `Unjica: ${sources[0].describe(row.data)}.` : "Unjica: ni preverjenih podatkov.";
  }
  const row = besedolov.safeParse(value);
  return row.success ? `Besedolov: ${sources[1].describe(row.data)}.` : "Besedolov: ni preverjenih podatkov.";
}

export async function collectProductRollups(day: string, env = process.env) {
  return Promise.all(sources.map(async ({ label, variable }) => {
    const url = env[variable];
    if (!url) return formatProductRollup(label, null);
    try { return formatProductRollup(label, await querySource(url, day)); }
    catch {
      // Do not log DSNs, query responses, or errors that can contain credentials.
      console.warn(`Business digest: ${label} aggregate unavailable`);
      return formatProductRollup(label, null);
    }
  }));
}
