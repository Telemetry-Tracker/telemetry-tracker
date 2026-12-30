import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, ResolvedBadge } from "@/app/components/Badge";
import { TimeAgo } from "@/app/components/TimeAgo";
import {
  AnalyticsPanel,
  AnalyticsPanelList,
  IssueStatusBadge,
} from "@/app/components/dashboard/analytics-ui";
import { ERROR_TYPE_CHART_COLORS } from "@/app/components/dashboard/ErrorsStackedChart";
import { MiniSparkline, type SparklinePoint } from "@/app/components/dashboard/MiniSparkline";
import {
  Table,
  Th,
  TableListLink,
  TableViewLink,
  TableWrap,
  tableDateColumnClass,
} from "@/app/components/ui/Table";

export function IssueList({ children }: { children: ReactNode }) {
  return (
    <AnalyticsPanel>
      <AnalyticsPanelList>{children}</AnalyticsPanelList>
    </AnalyticsPanel>
  );
}

export function IssueListItem({
  href,
  message,
  app,
  environment,
  resolved,
  topStack,
  meta,
}: {
  href: string;
  message: string;
  app: string;
  environment?: string | null;
  resolved?: boolean;
  topStack?: string;
  meta: ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        className="block px-4 py-2.5 transition-colors hover:bg-surface/60"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{app}</Badge>
          {environment ? <Badge>{environment}</Badge> : null}
          {resolved ? <ResolvedBadge /> : null}
        </div>
        <p
          className="mt-1 line-clamp-1 break-all text-[14px] font-medium text-destructive"
          title={message}
        >
          {message}
        </p>
        {topStack ? (
          <pre className="mt-1 max-h-10 overflow-hidden break-all font-mono text-[11px] leading-relaxed text-muted-foreground">
            {topStack}
          </pre>
        ) : null}
        <p className="mt-1 break-words font-mono text-[11px] text-muted-foreground">{meta}</p>
      </Link>
    </li>
  );
}

export function OverviewListItem({
  href,
  title,
  badges,
  meta,
  titleClassName = "font-medium text-foreground",
}: {
  href: string;
  title: string;
  badges?: ReactNode;
  meta: ReactNode;
  titleClassName?: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="block px-4 py-2.5 transition-colors hover:bg-surface/60"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            {badges ? <div className="flex flex-wrap items-center gap-2">{badges}</div> : null}
            <p
              className={`mt-0.5 line-clamp-1 break-all text-[13px] ${titleClassName}`}
              title={title}
            >
              {title}
            </p>
            <div className="mt-0.5 break-words text-[12px] text-muted-foreground">{meta}</div>
          </div>
        </div>
      </Link>
    </li>
  );
}

type IssuesTableRow = {
  id: string;
  message: string;
  app: string;
  environment?: string | null;
  release?: string | null;
  occurrences: number;
  occurrences_in_range?: number;
  first_seen: string;
  last_seen: string;
  resolved_at?: string | null;
  users_affected?: number;
  sessions_affected?: number;
  error_type?: string;
  sparkline?: SparklinePoint[];
};

function ErrorTypeBadge({ type }: { type: string }) {
  const color = ERROR_TYPE_CHART_COLORS[type] ?? "#94a3b8";
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface/60 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground"
      title={type}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      {type}
    </span>
  );
}

export function IssuesTable({
  rows,
  hrefForRow,
}: {
  rows: IssuesTableRow[];
  hrefForRow: (row: IssuesTableRow) => string;
}) {
  return (
    <TableWrap>
      <Table>
        <thead>
          <tr>
            <Th>Error</Th>
            <Th className="hidden md:table-cell">Type</Th>
            <Th className="hidden md:table-cell">App</Th>
            <Th className="hidden lg:table-cell">Environment</Th>
            <Th className="hidden lg:table-cell">Release</Th>
            <Th className="hidden sm:table-cell">Status</Th>
            <Th className="hidden lg:table-cell text-right">Trend</Th>
            <Th className="text-right">Count</Th>
            <Th className="hidden md:table-cell text-right">Users</Th>
            <Th className="hidden md:table-cell text-right">Sessions</Th>
            <Th className={tableDateColumnClass}>Last seen</Th>
            <Th className="hidden sm:table-cell" aria-hidden>
              View
            </Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="max-w-xs sm:max-w-md">
                <TableListLink
                  href={hrefForRow(row)}
                  className="line-clamp-2 text-destructive"
                  title={row.message}
                >
                  {row.message}
                </TableListLink>
              </td>
              <td className="hidden md:table-cell">
                {row.error_type ? <ErrorTypeBadge type={row.error_type} /> : "—"}
              </td>
              <td className="hidden md:table-cell">
                <Badge>{row.app}</Badge>
              </td>
              <td className="hidden lg:table-cell">
                {row.environment ? <Badge>{row.environment}</Badge> : "—"}
              </td>
              <td className="hidden lg:table-cell">
                {row.release ? <Badge>{row.release}</Badge> : "—"}
              </td>
              <td className="hidden sm:table-cell">
                <IssueStatusBadge resolved={Boolean(row.resolved_at)} />
              </td>
              <td className="hidden lg:table-cell text-right">
                <div className="flex justify-end">
                  <MiniSparkline
                    data={row.sparkline ?? []}
                    className="h-8 w-24"
                    ariaLabel={`Trend for ${row.message}`}
                  />
                </div>
              </td>
              <td className="text-right tabular-nums">
                {(row.occurrences_in_range ?? 0).toLocaleString()}
              </td>
              <td className="hidden md:table-cell text-right tabular-nums">
                {(row.users_affected ?? 0).toLocaleString()}
              </td>
              <td className="hidden md:table-cell text-right tabular-nums">
                {(row.sessions_affected ?? 0).toLocaleString()}
              </td>
              <td className={tableDateColumnClass}>
                <TimeAgo iso={row.last_seen} />
              </td>
              <td className="hidden sm:table-cell">
                <TableViewLink href={hrefForRow(row)} />
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </TableWrap>
  );
}

export function formatIssueMeta(parts: (string | ReactNode)[]) {
  return parts.filter(Boolean).join(" · ");
}

export { TimeAgo };
