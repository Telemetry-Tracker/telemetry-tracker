export const BESEDOLOV_MIGRATION_BACKOFFICE = "https://admin.besedolov.site/player-migration";

const reasonLabels = {
  timeout: "nova stran prenosa v 15 minutah ni potrdila",
  session_expired: "prijava je potekla",
  transfer_expired: "enkratni prenos je potekel",
  target_account_present: "na novi domeni je že drug profil ali napredek",
  source_storage_unavailable: "lokalni podatki na stari domeni niso dosegljivi",
  local_write_failed: "napredka na novi domeni ni bilo mogoče shraniti",
  destination_busy: "na novi domeni je že potekal drug prenos",
  unavailable: "prenos trenutno ni bil na voljo",
  unknown: "vzrok ni znan",
} as const;

const failureEvents = new Set([
  "besedolov_migration_failures",
  "besedolov_migration_session_failures",
  "besedolov_migration_error_spike",
]);

const object = (value: unknown) =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
const count = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000
    ? value : null;

type Trigger = { app: string; name: string; environment: string | null; platform?: string | null; properties?: unknown };

/** A single server-only project opts in. Receipt format alone is not authentication. */
export function besedolovMigrationAlert(
  projectId: string,
  trigger: Trigger,
  notificationKey?: string,
): { body: string; href: string } | undefined {
  const configured = process.env.BESEDOLOV_MIGRATION_ALERT_PROJECT_ID?.trim();
  if (!configured || projectId !== configured || trigger.app !== "Besedolov"
    || trigger.environment !== "production" || trigger.platform !== "server"
    || !/^[a-f0-9]{64}$/.test(notificationKey ?? "")) return;
  const properties = object(trigger.properties);
  if (properties.schema_version !== 1) return;

  let body: string;
  if (failureEvents.has(trigger.name)) {
    const failures = count(properties.failures);
    const total = count(properties.settled_attempts);
    const window = count(properties.window_minutes);
    if (failures === null || total === null || failures < 1 || failures > total || window !== 15) return;
    const reasons = object(properties.reasons);
    const list = Object.entries(reasonLabels).flatMap(([key, label]) => {
      const n = count(reasons[key]);
      return n !== null && n > 0 && n <= failures ? [`${n} × ${label}`] : [];
    });
    body = `Neuspešni prenosi: ${failures} od ${total} v zadnjih 15 min.`
      + (list.length ? `\nRazlog: ${list.join("; ")}.` : "");
  } else if (trigger.name === "besedolov_migration_domain_unavailable" || trigger.name === "besedolov_migration_redirect_loop") {
    const routes: unknown[] = Array.isArray(properties.routes) ? properties.routes : [];
    const paths = ["/", "/prenos-seje"].filter(path => routes.includes(path));
    body = trigger.name === "besedolov_migration_redirect_loop"
      ? "Na app.besedolov.site je zaznana preusmeritvena zanka."
      : "Preverjana stran na app.besedolov.site ni dosegljiva.";
    if (paths.length) body += `\nPoti: ${paths.join(", ")}`;
  } else if (trigger.name === "besedolov_migration_activity_drop") {
    const players = count(properties.playing_players);
    const median = count(properties.seven_day_median);
    if (players === null || median === null) return;
    body = `Včeraj je igralo ${players} spletnih igralcev. Mediana prejšnjih 7 dni: ${median}.`;
  } else return;
  return { body, href: BESEDOLOV_MIGRATION_BACKOFFICE };
}
