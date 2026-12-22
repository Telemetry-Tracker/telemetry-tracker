import { Button } from "@/app/components/ui/shadcn/button";
import { collectionSettingsHref } from "./collection-settings";
import type { Measurement } from "./measurement";

type Status = { enabled: boolean; canManageSettings: boolean };
export function CollectionStatus({ projectId, source, browser, server }: { projectId: string; source: Measurement; browser?: Status; server?: Status & { available: boolean } }) {
  if (!browser && !server) return null;
  const collectionSource = (source === "browser" ? browser : server)?.canManageSettings
    ? source : browser?.canManageSettings ? "browser" : server?.canManageSettings ? "server" : undefined;
  return <section aria-label="Collection status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3.5 sm:px-5">
    <div>
      <h2 className="text-sm font-semibold">Collection status</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Browser collection: {browser ? browser.enabled ? "on" : "off" : "unavailable"}
        <span aria-hidden> · </span>
        Server collection: {server?.available ? server.enabled ? "on" : "off" : "unavailable"}
      </p>
      {collectionSource && <p className="mt-1 text-xs text-muted-foreground">Map App and Env in collection settings to filter newly tagged counts.</p>}
    </div>
    {collectionSource && <Button asChild size="sm" variant="outline"><a href={collectionSettingsHref(projectId, collectionSource)}>Collection settings</a></Button>}
  </section>;
}
