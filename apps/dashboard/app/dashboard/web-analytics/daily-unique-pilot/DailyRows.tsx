"use client";

import { useId, useState } from "react";
import { Button } from "@/app/components/ui/shadcn/button";
import { uniqueStatusText, type DailyUniqueDay } from "./model";

const PAGE_SIZE = 7;

export function DailyRows({ days }: { days: DailyUniqueDay[] }) {
  const id = useId();
  const [page, setPage] = useState(0);
  const last = Math.max(0, Math.ceil(days.length / PAGE_SIZE) - 1);
  const current = Math.min(page, last);
  const start = current * PAGE_SIZE;
  const end = Math.min(days.length, start + PAGE_SIZE);
  const ordered = [...days].sort((a, b) => b.day.localeCompare(a.day));

  return <div className="space-y-2">
    <div className="rounded-lg border border-border">
      <table className="w-full table-fixed text-left text-xs" aria-label="Daily unique visitor estimates" id={id}>
        <thead className="bg-background text-muted-foreground"><tr><th scope="col" className="w-1/2 px-3 py-2">Date (UTC)</th><th scope="col" className="px-3 py-2">Estimate / status</th></tr></thead>
        <tbody className="divide-y divide-border">{ordered.slice(start, end).map((day) => <tr key={day.day}>
          <th scope="row" className="px-3 py-2 font-normal tabular-nums"><time dateTime={day.day}>{day.day}</time></th>
          <td className="px-3 py-2">{day.estimate === null
            ? day.status === "available" ? "Unavailable" : uniqueStatusText[day.status]
            : <span className="font-medium tabular-nums">{day.estimate.toLocaleString("en-US")}</span>}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {last > 0 && <div className="flex flex-wrap items-center justify-between gap-2">
      <span role="status" className="text-xs text-muted-foreground">{start + 1}–{end} of {days.length} days</span>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" aria-controls={id} disabled={current === 0} onClick={() => setPage(current - 1)}>Newer days</Button>
        <Button type="button" variant="outline" size="sm" aria-controls={id} disabled={current === last} onClick={() => setPage(current + 1)}>Older days</Button>
      </div>
    </div>}
  </div>;
}
