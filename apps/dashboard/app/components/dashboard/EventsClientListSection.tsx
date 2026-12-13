"use client";

import Link from "next/link";
import { useCallback } from "react";
import { EventsListToolbar } from "@/app/components/dashboard/EventsListToolbar";
import { EventsTable, type EventsTableRow } from "@/app/components/dashboard/EventsTable";
import { AnalyticsListTableFrame } from "@/app/components/dashboard/AnalyticsListTableFrame";
import { ListResultCount } from "@/app/components/dashboard/ListResultCount";
import { EmptyState } from "@/app/components/EmptyState";
import { ErrorState } from "@/app/components/ErrorState";
import { Pagination } from "@/app/components/ui/Pagination";
import { mergeListQuery } from "@/lib/list-filters-url";
import type { ParsedTimeRange } from "@/lib/time-range";
import { resolveApiListTotal } from "@/lib/pagination";
import { useAnalyticsList } from "@/lib/use-analytics-list";

type EventsListResponse = {
  items: EventsTableRow[];
  total: number;
  page: number;
  pageSize: number;
};

type Props = {
  path: string;
  urlParams: Record<string, string>;
  initialListParams: Record<string, string>;
  initialData: EventsListResponse;
  timeRange: ParsedTimeRange;
  fromParam: string;
  toParam: string;
  appFilter: string;
  pageSize: string;
  defaultPageSize: number;
  name: string;
  environment: string;
  platform: string;
  release: string;
  propertiesContains: string;
  q: string;
  sort: string;
  order: string;
  environments: string[];
  platforms: string[];
  releases: string[];
};

export function EventsClientListSection({
  path,
  urlParams,
  initialListParams,
  initialData,
  timeRange,
  fromParam,
  toParam,
  appFilter,
  pageSize,
  defaultPageSize,
  name,
  environment,
  platform,
  release,
  propertiesContains,
  q,
  sort,
  order,
  environments,
  platforms,
  releases,
}: Props) {
  const { data, error, isValidating, listParams, liveUrlParams, patchListQuery } =
    useAnalyticsList<EventsListResponse>({
      cacheKey: "events-list",
      apiPath: "/api/events",
      path,
      initialData,
      initialListParams,
      urlParams,
    });

  const items = data.items ?? [];
  const total = resolveApiListTotal(data.total, items.length);
  const page = Number(listParams.page ?? "1");
  const pageSizeNum = Number(listParams.pageSize ?? pageSize);
  const filtersActive = ["app", "name", "q", "environment", "platform", "release", "propertiesContains", "from", "to"]
    .some((key) => Boolean(liveUrlParams[key])) || Boolean(liveUrlParams.range && liveUrlParams.range !== "all");
  const effectiveSort = listParams.sort ?? sort;
  const effectiveOrder = listParams.order ?? order;

  const onSortApply = useCallback(
    (nextSort: string, nextOrder: string) => {
      patchListQuery({ sort: nextSort, order: nextOrder, page: "1" });
    },
    [patchListQuery]
  );

  const hrefForPage = useCallback(
    (p: number) => mergeListQuery(path, liveUrlParams, { page: String(p) }),
    [path, liveUrlParams]
  );

  const onPageChange = useCallback(
    (p: number) => {
      patchListQuery({ page: String(p) });
    },
    [patchListQuery]
  );

  return (
    <>
      <EventsListToolbar
        path={path}
        currentParams={liveUrlParams}
        timeRange={timeRange}
        fromParam={fromParam}
        toParam={toParam}
        appFilter={appFilter}
        pageSize={String(pageSizeNum)}
        defaultPageSize={defaultPageSize}
        name={name}
        environment={environment}
        platform={platform}
        release={release}
        propertiesContains={propertiesContains}
        q={q}
        sort={effectiveSort}
        order={effectiveOrder}
        environments={environments}
        platforms={platforms}
        releases={releases}
        onSortApply={onSortApply}
        sortLoading={isValidating}
      />

      <p className="text-sm text-muted-foreground">
        Search matches event name or properties JSON (all terms). Properties (contains) is a
        single substring on raw JSON only.
      </p>

      <ListResultCount
        total={total}
        noun={total === 1 ? "event name" : "event names"}
      />

      <AnalyticsListTableFrame
        isLoading={isValidating}
        refreshError={error && items.length ? error : undefined}
      >
        {items.length ? (
          <EventsTable
            rows={items}
            hrefForName={(row) =>
              mergeListQuery(path, liveUrlParams, { occurrences: row.name, page: "1" })
            }
            hrefForView={(row) => {
              if (!row.latest_event_id) return null;
              return appFilter
                ? `/dashboard/events/${row.latest_event_id}?app=${encodeURIComponent(appFilter)}`
                : `/dashboard/events/${row.latest_event_id}`;
            }}
          />
        ) : error ? (
          <ErrorState message={error instanceof Error ? error.message : String(error)} />
        ) : (
          <div className="space-y-2">
            <EmptyState
              title={filtersActive ? "No events match these filters" : "No events recorded"}
              message={filtersActive ? "Clear the filters or choose a wider time range." : "Send your first SDK event to see it here."}
            />
            <Link href={filtersActive ? path : "/dashboard/apps/connect"} className="inline-block text-sm underline">
              {filtersActive ? "Clear filters" : "Connect an application"}
            </Link>
          </div>
        )}
      </AnalyticsListTableFrame>

      <Pagination
        total={total}
        page={page}
        pageSize={pageSizeNum}
        hrefForPage={hrefForPage}
        onPageChange={onPageChange}
      />
    </>
  );
}
