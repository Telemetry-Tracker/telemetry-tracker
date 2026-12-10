import { PrismaClient } from "@prisma/client";
import { z } from "zod";

const n = z.number().int().nonnegative().safe();
const unjica = z.object({ signups: n, active: n, editions: n }).strict();
const besedolov = z.object({ players: n, words: n, registrations: n }).strict();
const BESEDOLOV_DIGEST_URL = "https://besedolov-api.tacko.io/api/game/business-digest";

export async function readBesedolovRollup(token: string, day: string, fetchImpl: typeof fetch = fetch) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const response = await fetchImpl(BESEDOLOV_DIGEST_URL, {
    headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) return null;
  const body = await response.text();
  if (body.length > 1024) return null;
  const row = besedolov.extend({ day: z.literal(day) }).strict().safeParse(JSON.parse(body));
  if (!row.success) return null;
  const { players, words, registrations } = row.data;
  return { players, words, registrations };
}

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
    return row.success ? `Unjica: ${row.data.signups} novih prijav na novice · ${row.data.active} aktivnih naročnikov · ${row.data.editions} odposlanih izdaj.` : "Unjica: ni preverjenih podatkov.";
  }
  const row = besedolov.safeParse(value);
  return row.success ? `Besedolov: ${row.data.players} aktivnih igralcev · ${row.data.words} najdenih besed · ${row.data.registrations} novih računov brez gostov (trenutni posnetek današnje plošče; računi do 21.00).` : "Besedolov: ni preverjenih podatkov.";
}

export async function collectProductRollups(day: string, env = process.env) {
  const sources = [
    { label: "Unjica" as const, read: () => env.BUSINESS_UNJICA_READ_URL && querySource(env.BUSINESS_UNJICA_READ_URL, day) },
    { label: "Besedolov" as const, read: () => env.BUSINESS_BESEDOLOV_READ_TOKEN && readBesedolovRollup(env.BUSINESS_BESEDOLOV_READ_TOKEN, day) },
  ];
  return Promise.all(sources.map(async ({ label, read }) => {
    try { return formatProductRollup(label, await read()); }
    catch {
      // Do not log DSNs, query responses, or errors that can contain credentials.
      console.warn(`Business digest: ${label} aggregate unavailable`);
      return formatProductRollup(label, null);
    }
  }));
}
