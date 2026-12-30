"use client";

import { useCallback, useMemo } from "react";
import { SessionsListToolbar } from "@/app/components/dashboard/SessionsListToolbar";
import {
  SessionsTable,
  type SessionsTableRow,
} from "@/app/components/dashboard/SessionsTable";
import { AnalyticsListTableFrame } from "@/app/components/dashboard/AnalyticsListTableFrame";
import { ListResultCount } from "@/app/components/dashboard/ListResultCount";
import { Users } from "lucide-react";
import { EmptyState, EMPTY_STATE_SETUP_ACTIONS } from "@/app/components/EmptyState";
import { ErrorState } from "@/app/components/ErrorState";
import { Pagination } from "@/app/components/ui/Pagination";
import { DeferredSessionsAnalytics } from "@/app/components/dashboard/DeferredSessionsAnalytics";
import {
  buildClearFiltersHref,
  hasActiveDateRangeFilter,
  mergeListQuery,
} from "@/lib/list-filters-url";
import type { ParsedTimeRange } from "@/lib/time-range";
import { resolveApiListTotal } from "@/lib/pagination";
import { useAnalyticsList } from "@/lib/use-analytics-list";

type SessionsListResponse = {
  items: SessionsTableRow[];
  total: number;
  page: number;
  pageSize: number;
  max_duration_sec?: number;
};

type Props = {
  path: string;
  urlParams: Record<string, string>;
  initialListParams: Record<string, string>;
  initialData: SessionsListResponse;
  analyticsQueryString: string;
  timeRange: ParsedTimeRange;
  fromParam: string;
  toParam: string;
  appFilter: string;
  pageSize: string;
  defaultPageSize: number;
  q: string;
  environment: string;
  release: string;
  country: string;
  platform: string;
  sort: string;
  order: string;
  environments: string[];
  releases: string[];
  countries: string[];
  platforms: string[];
  rangeLabel: string;
};

export function SessionsClientListSection({
  path,
  urlParams,
  initialListParams,
  initialData,
  analyticsQueryString,
  timeRange,
  fromParam,
  toParam,
  appFilter,
  pageSize,
  defaultPageSize,
  q,
  environment,
  release,
  country,
  platform,
  sort,
  order,
  environments,
  releases,
  countries,
  platforms,
  rangeLabel,
}: Props) {
  const { data, error, isValidating, listParams, liveUrlParams, patchListQuery } =
    useAnalyticsList<SessionsListResponse>({
      cacheKey: "sessions-list",
      apiPath: "/api/sessions",
      path,
      initialData,
      initialListParams,
      urlParams,
    });

  const items = data.items ?? [];
  const total = resolveApiListTotal(data.total, items.length);
  const maxDurationSec = data.max_duration_sec ?? 0;
  const page = Number(listParams.page ?? "1");
  const pageSizeNum = Number(listParams.pageSize ?? pageSize);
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

  const listSubtitle = useMemo(() => {
    if (page === 1 && effectiveSort === "duration" && effectiveOrder === "desc") {
      return "Showing top sessions by duration";
    }
    return undefined;
  }, [page, effectiveSort, effectiveOrder]);

  const sessionHref = (row: SessionsTableRow) =>
    appFilter
      ? `/dashboard/sessions/${row.id}?app=${encodeURIComponent(appFilter)}`
      : `/dashboard/sessions/${row.id}`;

  const hasOtherFilters = Boolean(
    appFilter || q || environment || release || country || platform
  );
  const hasDateRangeFilter = hasActiveDateRangeFilter(liveUrlParams);
  const hasActiveFilters = hasOtherFilters || hasDateRangeFilter;
  const clearFiltersHref = buildClearFiltersHref(path, liveUrlParams, {
    resetDateRange: !hasOtherFilters && hasDateRangeFilter,
  });

  return (
    <>
      <SessionsListToolbar
        path={path}
        currentParams={liveUrlParams}
        timeRange={timeRange}
        fromParam={fromParam}
        toParam={toParam}
        appFilter={appFilter}
        pageSize={String(pageSizeNum)}
        defaultPageSize={defaultPageSize}
        q={q}
        environment={environment}
        release={release}
        country={country}
        platform={platform}
        sort={effectiveSort}
        order={effectiveOrder}
        environments={environments}
        releases={releases}
        countries={countries}
        platforms={platforms}
        onSortApply={onSortApply}
        sortLoading={isValidating}
      />

      <ListResultCount
        total={total}
        noun={total === 1 ? "session" : "sessions"}
        subtitle={listSubtitle}
      />

      <AnalyticsListTableFrame
        isLoading={isValidating}
        refreshError={error && items.length ? error : undefined}
      >
        {items.length ? (
          <SessionsTable
            rows={items}
            hrefForSession={sessionHref}
            hrefForView={sessionHref}
            maxDurationSec={maxDurationSec}
          />
        ) : error ? (
          <ErrorState message={error instanceof Error ? error.message : String(error)} />
        ) : (
          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            headingAs="h2"
            title={hasActiveFilters ? "No matching sessions" : "No sessions recorded yet"}
            message={
              hasActiveFilters
                ? appFilter
                  ? `No sessions for "${appFilter}" match ${rangeLabel}. Try another date range or clear filters.`
                  : `No sessions match ${rangeLabel} with the current filters. Try another range or clear filters.`
                : "Connect an app with an SDK to track user sessions here. Works with both self-hosted and hosted cloud setups."
            }
            actions={
              hasActiveFilters
                ? [{ label: "Clear filters", href: clearFiltersHref, variant: "secondary" }]
                : EMPTY_STATE_SETUP_ACTIONS
            }
          />
        )}
      </AnalyticsListTableFrame>

      <Pagination
        total={total}
        page={page}
        pageSize={pageSizeNum}
        hrefForPage={hrefForPage}
        onPageChange={onPageChange}
      />

      <DeferredSessionsAnalytics
        queryString={analyticsQueryString}
        path={path}
        currentParams={liveUrlParams}
      />
    </>
  );
}
