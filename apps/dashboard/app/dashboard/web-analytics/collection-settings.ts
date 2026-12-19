import type { AllowedRoute } from "./route-import";

export const WEB_ANALYTICS_SETTINGS_PATH = "/dashboard/settings/web-analytics";

export function collectionSettingsHref(projectId: string, source: "browser" | "server") {
  return `${WEB_ANALYTICS_SETTINGS_PATH}?project=${encodeURIComponent(projectId)}#${source}-collection`;
}

type Snapshot = { enabled: boolean; routes: AllowedRoute[]; allowedOrigins?: string[] };
export function settingsMatch(a: Snapshot, b: Snapshot) {
  function normalized(settings: Snapshot) {
    return JSON.stringify([
      settings.enabled,
      [...(settings.allowedOrigins ?? [])].sort(),
      settings.routes.map(({ id, label, category }) => [id, label, category]).sort(([x], [y]) => x.localeCompare(y)),
    ]);
  }
  return normalized(a) === normalized(b);
}
