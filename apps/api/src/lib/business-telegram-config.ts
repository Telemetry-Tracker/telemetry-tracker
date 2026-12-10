import { z } from "zod";

const kinds = [
  "extension_installed", "registration", "checkout_started", "payment_succeeded",
  "subscription_started", "subscription_canceled", "first_successful_use",
  "app_connected", "smart_rescue_first_use",
] as const;
export type Kind = typeof kinds[number];
export const products = new Map(Object.entries({
  handoff: "AI Chat Handoff", handoff_folders: "Handoff Folders", "handoff-folders": "Handoff Folders", serieskeeper: "SeriesKeeper",
  smart_rescue_credits: "Smart Rescue", webhook_inbox: "Webhook Inbox & Replay",
  "webhook-inbox": "Webhook Inbox & Replay", "webhook-inbox-replay": "Webhook Inbox & Replay",
  "owner-packets": "Owner Packets", "owner-packets-jobber": "Owner Packets for Jobber",
  "school-po-desk": "School PO Desk", "acuity-package-balances": "Acuity Package Balances",
  "square-session-bank": "Square Session Bank", "collective-profit-check": "Collective Profit Check",
}));
export const native = "Telemetry Tracker";
export const appNames = [native, "Tacko", "PDF Splitter", ...new Set(products.values())];
const Settings = z.object({
  projectId: z.string().uuid(),
  webhookId: z.string().uuid(),
  tackoKeyId: z.string().uuid().optional(),
  tackoApp: z.string().min(1).max(100).default("Tacko"),
  events: z.array(z.object({ app: z.string().refine((value) => appNames.includes(value)), kinds: z.array(z.enum(kinds)).max(kinds.length) })).max(40),
  digest: z.boolean().default(false),
  internalDomains: z.array(z.string().regex(/^[a-z0-9.-]+$/i)).max(50).default([]),
  internalEmails: z.array(z.string().email()).max(50).default([]),
}).strict();

export type Settings = z.infer<typeof Settings>;
let latest: string | undefined;
let cached: Settings | null = null;
export function businessSettings(env = process.env): Settings | null {
  const raw = env.BUSINESS_TELEGRAM;
  if (latest === raw) return cached;
  latest = raw;
  try {
    const result = Settings.safeParse(JSON.parse(raw ?? "null"));
    cached = result.success ? result.data : null;
  } catch { cached = null; }
  return cached;
}
