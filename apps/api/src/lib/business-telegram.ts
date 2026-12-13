import { createHash, randomUUID, scrypt } from "node:crypto";
import { promisify } from "node:util";
import type { Prisma, PrismaClient } from "@prisma/client";
import { appNames, businessSettings, native, products, type Kind, type Settings } from "./business-telegram-config.js";
export { businessSettings } from "./business-telegram-config.js";
import { collectProductRollups } from "./business-product-rollups.js";
import { enqueueAlertWebhookDeliveries } from "./alert-webhook-dispatch.js";
import { deliverInstantEmails, enqueueInstantEventAlerts, instantTriggerKey, listInstantEventBindings } from "./event-alerts.js";

const scryptAsync = promisify(scrypt);

const titles: Record<Kind, string> = {
  extension_installed: "Nova namestitev razširitve", registration: "Nova registracija",
  checkout_started: "Ustvarjen checkout", payment_succeeded: "Potrjeno plačilo",
  subscription_started: "Nova naročnina", subscription_canceled: "Naročnina zaključena",
  first_successful_use: "Prva uspešna uporaba razširitve",
  app_connected: "Aplikacija je poslala prvi dogodek",
  smart_rescue_first_use: "Prva uspešna uporaba Smart Rescue",
};
export function internalBusinessEmail(settings: Settings, email: string): boolean {
  const lower = email.trim().toLowerCase();
  return settings.internalEmails.some(e => e.toLowerCase() === lower) ||
    settings.internalDomains.some(d => lower.split("@").at(-1) === d.toLowerCase());
}

type Money = { minor: number; currency: "EUR" | "USD" };
export function businessMoney(minor: unknown, currency: unknown): Money | undefined {
  if (typeof minor !== "number" || !Number.isSafeInteger(minor) || minor <= 0 || minor > 100_000_000) return;
  if (typeof currency !== "string") return;
  const code = currency.toUpperCase();
  if (code === "EUR" || code === "USD") return { minor, currency: code };
}
type Signal = { app: string; kind: Kind; key: string; money?: Money };
export function eventBusinessSignal(settings: Settings, projectId: string, keyId: string | undefined, event: {
  app: string; name: string; environment?: string | null; platform?: string | null;
  anonymous_id?: string | null; properties?: unknown; notification_key?: string;
  notification_amount_minor?: number; notification_currency?: string;
}): Signal | null {
  const props = (event.properties ?? {}) as Record<string, unknown>;
  if (event.environment !== "production" || [true, "true", 1, "1"].includes(props.internal as string)) return null;
  if (event.name === "app_connected" && keyId && projectId !== settings.projectId)
    return { app: native, kind: "app_connected", key: JSON.stringify([projectId, event.app]) };
  if (projectId !== settings.projectId || !keyId || keyId !== settings.tackoKeyId || event.app !== settings.tackoApp) return null;
  if (event.platform === "chrome-extension" && (event.name === "extension_installed" || event.name === "first_successful_use")) {
    if (event.name === "extension_installed" && props.reason !== "install") return null;
    if (!event.anonymous_id || !/^[0-9a-f]{32}$/i.test(event.anonymous_id)) return null;
    return { app: "AI Chat Handoff", kind: event.name, key: event.anonymous_id.toLowerCase() };
  }
  if (event.platform !== "web" || !event.notification_key || !/^[a-f0-9]{64}$/.test(event.notification_key)) return null;
  if (event.name === "smart_rescue_first_use") return { app: "Smart Rescue", kind: event.name, key: event.notification_key };
  const legacy: Record<string, [string, Kind]> = {
    owner_packets_checkout_started: ["owner-packets", "checkout_started"],
    owner_packets_jobber_checkout_started: ["owner-packets-jobber", "checkout_started"],
    owner_packets_payment_paid: ["owner-packets", "payment_succeeded"],
    owner_packets_jobber_payment_paid: ["owner-packets-jobber", "payment_succeeded"],
    school_po_desk_beta_checkout_start: ["school-po-desk", "checkout_started"],
    school_po_desk_payment: ["school-po-desk", "payment_succeeded"],
    acuity_balances_beta_checkout_start: ["acuity-package-balances", "checkout_started"],
    acuity_balances_payment: ["acuity-package-balances", "payment_succeeded"],
    square_session_bank_beta_checkout_start: ["square-session-bank", "checkout_started"],
    square_session_bank_payment: ["square-session-bank", "payment_succeeded"],
    collective_profit_check_beta_checkout_start: ["collective-profit-check", "checkout_started"],
    collective_profit_check_payment: ["collective-profit-check", "payment_succeeded"],
    serieskeeper_preorder_paid: ["serieskeeper", "payment_succeeded"],
  };
  if (Object.hasOwn(legacy, event.name)) {
    const [slug, kind] = legacy[event.name]!;
    return { app: products.get(slug)!, kind, key: event.notification_key, ...(kind === "payment_succeeded" ? { money: businessMoney(event.notification_amount_minor, event.notification_currency) } : {}) };
  }
  const kind = ({
    checkout_started: "checkout_started", purchase_confirmed: "payment_succeeded",
    subscription_started: "subscription_started", subscription_canceled: "subscription_canceled",
  } as Record<string, Kind | undefined>)[event.name];
  const app = typeof props.product === "string" ? products.get(props.product) : undefined;
  return kind && Object.hasOwn(titles, kind) && app ? { app, kind, key: event.notification_key,
    ...(kind === "payment_succeeded" ? { money: businessMoney(event.notification_amount_minor, event.notification_currency) } : {}) } : null;
}

async function enqueue(tx: Prisma.TransactionClient, settings: Settings, key: string, title: string, body: string, send = true, money?: Money) {
  const dest = !send ? null : await tx.projectWebhook.findFirst({
    where: { id: settings.webhookId, project_id: settings.projectId, provider: "TELEGRAM", enabled: true, deleted_at: null,
      project: { deleted_at: null, organization: { deleted_at: null } } },
    select: { id: true },
  });
  if (send && !dest && (!settings.digest || key.startsWith("business:digest:"))) return false;
  const id = randomUUID();
  const inserted = await tx.alertEvent.createMany({
    data: [{ id, project_id: settings.projectId, rule: "ALERT_RULE", title, body, dedupe_key: key,
      ...(money ? { business_amount_minor: money.minor, business_currency: money.currency } : {}) }],
    skipDuplicates: true,
  });
  if (!inserted.count) return false;
  if (!dest) return true;
  const count = await enqueueAlertWebhookDeliveries(tx, {
    projectId: settings.projectId, alertEventId: id, webhookIds: [dest.id], dedupeKey: key, businessOnly: true,
  });
  if (!count) throw new Error("Business Telegram destination changed during enqueue");
  return true;
}

export function businessSignalReceipt(signal: Signal): string {
  return JSON.stringify([signal.app, signal.kind, signal.key]);
}

export async function enqueueBusinessSignal(tx: Prisma.TransactionClient, settings: Settings, s: Signal) {
  if (!settings.digest) return false;
  const secret = process.env.BUSINESS_TELEGRAM_DEDUPE_SECRET;
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) return false;
  const receipt = businessSignalReceipt(s);
  const hash = (await scryptAsync(receipt, Buffer.from(secret, "hex"), 32) as Buffer).toString("hex");
  return enqueue(tx, settings, `business:signal:${hash}`, titles[s.kind], s.app, false, s.kind === "payment_succeeded" ? s.money : undefined);
}

export async function isExternalBusinessProject(prisma: Prisma.TransactionClient, settings: Settings, projectId: string) {
  const org = await prisma.project.findFirst({ where: { id: projectId, deleted_at: null },
    select: { organization_id: true } });
  return org ? isExternalBusinessOrg(prisma, settings, org.organization_id) : false;
}

async function isExternalBusinessOrg(prisma: Prisma.TransactionClient, settings: Settings, orgId: string) {
  const owners = await prisma.organizationMembership.findMany({
    where: { organization_id: orgId, role: "OWNER", organization: { deleted_at: null } },
    select: { user: { select: { email: true } } },
  });
  return owners.length > 0 && !owners.some(owner => internalBusinessEmail(settings, owner.user.email));
}

export async function notifyNativeBusiness(prisma: PrismaClient, kind: Kind, key: string, options: { email?: string; enabled?: boolean; orgId?: string; money?: Money } = {}) {
  const settings = businessSettings();
  if (options.enabled === false || (settings && options.email && internalBusinessEmail(settings, options.email))) return;
  const signal = { app: native, kind, key, money: options.money };
  if (settings?.digest) await prisma.$transaction(async tx => {
    if (options.orgId && !await isExternalBusinessOrg(tx, settings, options.orgId)) return;
    await enqueueBusinessSignal(tx, settings, signal);
  });

  // Route the hosted product's trusted Stripe signals into the same opt-in custom
  // rule path as tracked applications, without an ingest credential or digest.
  const projectId = process.env.NATIVE_BILLING_ALERT_PROJECT_ID?.trim();
  if (process.env.NODE_ENV !== "production" || options.enabled !== true || !options.orgId ||
    !projectId || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(projectId) ||
    (kind !== "checkout_started" && kind !== "payment_succeeded")) return;
  const project = await prisma.project.findFirst({
    where: { id: projectId, deleted_at: null, organization: { deleted_at: null } }, select: { id: true },
  });
  if (!project || (settings && !await isExternalBusinessOrg(prisma, settings, options.orgId))) return;
  const trigger = { app: native, name: kind, environment: "production" };
  const bindings = (await listInstantEventBindings(prisma, project.id, [trigger])).get(instantTriggerKey(trigger));
  if (!bindings?.length) return;
  // Stable across Stripe replays; never persist or mention Stripe/customer IDs.
  const receipt = createHash("sha256").update(JSON.stringify([native, kind, key])).digest("hex");
  const emails = await prisma.$transaction(tx => enqueueInstantEventAlerts(tx, project.id, randomUUID(), trigger, receipt, bindings));
  if (emails.length) await deliverInstantEmails(prisma, project.id, emails);
}

const lj = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Ljubljana", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
export function businessDigestSlot(now: Date) {
  const part = Object.fromEntries(lj.formatToParts(now).map(p => [p.type, p.value]));
  return +part.hour >= 21 ? `${part.year}-${part.month}-${part.day}` : null;
}

type DigestSignalRow = {
  title: string | null;
  body: string;
  total: bigint;
  currency: string | null;
  minor: bigint | null;
};
export async function enqueueBusinessDigest(prisma: PrismaClient, now = new Date()) {
  const settings = businessSettings();
  const day = settings?.digest && businessDigestSlot(now);
  if (!settings || !day) return false;
  const key = `business:digest:${day}`;
  if (await prisma.alertEvent.findUnique({ where: { project_id_dedupe_key: { project_id: settings.projectId, dedupe_key: key } }, select: { id: true } })) return false;

  // Date windows are defined in Ljubljana local time before conversion to DB UTC.
  // Read only aggregates; omit product/app labels other than the fixed allowlist.
  const [signals, web, nativeCounts] = await prisma.$transaction([
    prisma.$queryRaw<DigestSignalRow[]>`
      WITH by_title_currency AS (
        SELECT title, body, business_currency, count(*)::bigint AS total,
               sum(business_amount_minor) FILTER (
                 WHERE business_currency IN ('EUR','USD') AND business_amount_minor > 0
               )::bigint AS minor
        FROM "AlertEvent"
        WHERE project_id = ${settings.projectId} AND dedupe_key LIKE 'business:signal:%'
          AND fired_at >= ((${day}::date - 1 + time '21:00') AT TIME ZONE 'Europe/Ljubljana') AT TIME ZONE 'UTC'
          AND fired_at <  ((${day}::date + time '21:00') AT TIME ZONE 'Europe/Ljubljana') AT TIME ZONE 'UTC'
        GROUP BY title, body, business_currency
      )
      SELECT title, body, sum(total)::bigint AS total, business_currency AS currency,
             sum(minor)::bigint AS minor
      FROM by_title_currency
      GROUP BY GROUPING SETS ((title, body), (body, business_currency))
      ORDER BY body, title, business_currency
    `,
    prisma.$queryRaw<{ total: bigint }[]>`
      SELECT count(*)::bigint AS total FROM "Event"
      WHERE project_id = ${settings.projectId} AND app = ${settings.tackoApp} AND environment = 'production'
        AND platform = 'web' AND name = 'page_view'
        AND COALESCE(properties->>'internal','') NOT IN ('true','1')
        AND created_at >= ((${day}::date - 1 + time '21:00') AT TIME ZONE 'Europe/Ljubljana') AT TIME ZONE 'UTC'
        AND created_at <  ((${day}::date + time '21:00') AT TIME ZONE 'Europe/Ljubljana') AT TIME ZONE 'UTC'
    `,
    prisma.$queryRaw<{ registrations: bigint; projects: bigint; apps: bigint }[]>`
      WITH bounds AS (
        SELECT ((${day}::date - 1 + time '21:00') AT TIME ZONE 'Europe/Ljubljana') AT TIME ZONE 'UTC' AS lo,
               ((${day}::date + time '21:00') AT TIME ZONE 'Europe/Ljubljana') AT TIME ZONE 'UTC' AS hi
      ), internal_users AS (
        SELECT id FROM "User"
        WHERE lower(email) = ANY(${settings.internalEmails.map(x => x.toLowerCase())}::text[])
           OR lower(split_part(email,'@',2)) = ANY(${settings.internalDomains.map(x => x.toLowerCase())}::text[])
      ), external_projects AS (
        SELECT p.id, p.first_event_at FROM "Project" p JOIN "Organization" o ON o.id = p.organization_id
        WHERE p.deleted_at IS NULL AND o.deleted_at IS NULL AND p.id <> ${settings.projectId}
          AND NOT EXISTS (
            SELECT 1 FROM "OrganizationMembership" m JOIN internal_users u ON u.id = m.user_id
            WHERE m.organization_id = o.id AND m.role = 'OWNER'
          )
      )
      SELECT
        (SELECT count(*) FROM "User" u, bounds WHERE u.created_at >= lo AND u.created_at < hi
          AND NOT EXISTS (SELECT 1 FROM internal_users i WHERE i.id = u.id)) AS registrations,
        (SELECT count(*) FROM external_projects p, bounds WHERE p.first_event_at >= lo AND p.first_event_at < hi) AS projects,
        (SELECT count(*) FROM "ProjectApp" a JOIN external_projects p ON p.id = a.project_id CROSS JOIN bounds
           WHERE a.deleted_at IS NULL AND a.first_event_at >= lo AND a.first_event_at < hi) AS apps
    `,
  ]);
  const nativeSummary = nativeCounts[0];
  const details = appNames.flatMap(app => {
    const rows = signals.flatMap(({ body, title, total }) =>
      body === app && title != null && Object.values(titles).includes(title) &&
        !(app === native && title === titles.registration)
        ? [`${title.toLowerCase()} ${total}`]
        : []
    );
    return rows.length ? [`${app}: ${rows.join(" · ")}`] : [];
  });
  const gross = appNames.flatMap(app => {
    const rows = signals.flatMap(row =>
      row.body === app && row.title === null && row.currency != null && row.minor != null
        ? [new Intl.NumberFormat("sl-SI", { style: "currency", currency: row.currency }).format(Number(row.minor) / 100)]
        : []
    );
    return rows.length ? [`${app}: ${rows.join(" + ")}`] : [];
  });
  const extraProducts = await collectProductRollups(day);
  const lines = [
    "Od včeraj ob 21.00 do danes ob 21.00 po slovenskem času.",
    ...(nativeSummary ? [`Telemetry Tracker: ${nativeSummary.registrations} registracij · ${nativeSummary.projects} prvih integracij projektov · ${nativeSummary.apps} aplikacij s prvo telemetrijo.`] : []),
    ...(web[0]?.total ? [`Tacko: ${web[0].total} zabeleženih ogledov strani (ne unikatni obiskovalci).`] : []),
    ...details,
    ...extraProducts,
    ...(gross.length ? ["Zabeležena bruto plačila (delni zajem, pred vračili in provizijami):", ...gross] : []),
    "Prikazani so le zabeleženi, potrjeni signali. Označeni interni/testni promet je izločen; neoznačenega ni mogoče vedno ločiti.",
    "Unikatni obiskovalci, neto prihodki in metrike brez potrjenega vira: ni podatka.",
  ];
  return prisma.$transaction(tx => enqueue(tx, settings, key, `Poslovni povzetek · ${day}`, lines.join("\n")));
}
