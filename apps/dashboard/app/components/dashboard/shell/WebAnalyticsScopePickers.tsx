"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { analyticsScopeQuery, scopeOptionsSchema, type ScopeOptions, type ScopePair } from "@/app/dashboard/web-analytics/scope-model";
import { isWebAnalyticsScopePath, hasAllProjectsQuery } from "@/lib/dashboard-project-scope";

const resultSchema = scopeOptionsSchema.extend({ projectId: z.string().uuid() });
export function useWebAnalyticsScopeOptions(path: string, search: { toString(): string }, projectId: string, header: boolean) {
  const eligible = header && !!projectId && isWebAnalyticsScopePath(path) && !hasAllProjectsQuery(path, search);
  const [loaded, setLoaded] = useState<{ projectId: string; options: ScopeOptions }>();
  useEffect(() => {
    if (!eligible) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ project: projectId });
    void fetch(`/api/web-analytics/scope-options?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async res => res.ok ? resultSchema.parse(await res.json()) : null)
      .then(data => {
        if (!controller.signal.aborted) setLoaded(data?.projectId === projectId ? { projectId, options: data } : undefined);
      }).catch(() => { if (!controller.signal.aborted) setLoaded(undefined); });
    return () => controller.abort();
  }, [eligible, projectId]);
  return eligible && loaded?.projectId === projectId ? loaded.options : undefined;
}

const selectClass = "min-w-0 max-w-[5rem] truncate bg-transparent text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring min-[375px]:max-w-[7rem] sm:max-w-36";
export function WebAnalyticsScopePickers({ path, search, options }: {
  path: string; search: { toString(): string }; options: ScopeOptions;
}) {
  const params = new URLSearchParams(search.toString());
  const source = path.endsWith("/server") ? "server" : params.get("source") === "browser" ? "browser" : null;
  const rows = source ? options[source] : [...options.browser, ...options.server];
  const last = analyticsScopeQuery({
    app: params.has("app") ? params.getAll("app").length === 1 ? params.get("app") : params.getAll("app") : undefined,
    environment: params.has("environment") ? params.getAll("environment").length === 1 ? params.get("environment") : params.getAll("environment") : undefined,
  });
  const app = last.state === "scoped" ? last.selectors.app ?? "" : "";
  const env = last.state === "scoped" ? last.selectors.environment ?? "" : "";
  const unmapped = rows.length === 0;
  const distinct = (list: string[]) => [...new Set(list.filter(Boolean))].sort((a,b) => a.localeCompare(b));
  const apps = distinct([app, ...rows.map(row => row.app)]);
  const envs = distinct([env, ...rows.filter(row => !app || row.app === app).map(row => row.environment)]);
  function select(key: "app" | "environment", value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key,value); else next.delete(key);
    const matching = (candidate: ScopePair) => (!next.has("app") || next.get("app") === candidate.app) &&
      (!next.has("environment") || next.get("environment") === candidate.environment);
    if (key === "app" && next.has("environment") && !rows.some(matching)) next.delete("environment");
    let targetPath = path;
    // With no explicit series, select a series that supports the new filter; explicit choices stay explicit.
    if (!source && (next.has("app") || next.has("environment"))) {
      if (!options.browser.some(matching) && options.server.some(matching)) targetPath = "/dashboard/web-analytics/server";
      else next.set("source", "browser");
    }
    const query = next.toString();
    window.location.assign(query ? `${targetPath}?${query}` : targetPath);
  }
  return <div className="flex items-center gap-1.5" title="App and Env filter tagged Web Analytics only.">
    <label className="flex min-w-0 items-center gap-1 rounded-md border border-border bg-surface px-2 py-1.5">
      <span className="text-[10px] uppercase text-muted-foreground" aria-hidden="true">App</span>
      <select aria-label="App" disabled={unmapped && !app} value={app} onChange={event => select("app", event.target.value)} className={selectClass}>
        <option value="">All</option>{apps.map(value => <option value={value} key={value}>{value}</option>)}
      </select>
    </label>
    <label className="flex min-w-0 items-center gap-1 rounded-md border border-border bg-surface px-2 py-1.5">
      <span className="text-[10px] uppercase text-muted-foreground" aria-hidden="true">Env</span>
      <select aria-label="Environment" disabled={unmapped && !env} value={env} onChange={event => select("environment", event.target.value)} className={selectClass}>
        <option value="">All</option>{envs.map(value => <option value={value} key={value}>{value}</option>)}
      </select>
    </label>
    {unmapped && <span className="whitespace-nowrap text-[10px] text-muted-foreground">No mappings</span>}
  </div>;
}
