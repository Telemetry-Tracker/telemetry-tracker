"use client";

import { useId } from "react";
import { sparklinePaths } from "@/lib/sparkline-paths";

export type SparklinePoint = {
  t: string;
  count: number | null;
};

type Props = {
  data: SparklinePoint[];
  color?: string;
  className?: string;
  ariaLabel?: string;
};

export function MiniSparkline({ data, color, className = "h-8 w-24", ariaLabel }: Props) {
  const gradientId = `sparkline-fill-${useId().replace(/:/g, "")}`;
  const stroke = color ?? "var(--chart-error)";
  const { line, area } = sparklinePaths(data.map(({ count }) => count));

  return (
    <div className={className} role="img" aria-label={ariaLabel ?? (line ? "Trend sparkline" : "No trend data")}>
      {line ? (
        <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="block h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity={0.35} />
              <stop offset="100%" stopColor={stroke} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${gradientId})`} />
          <path d={line} fill="none" stroke={stroke} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        </svg>
      ) : (
        <div className="flex h-full items-center justify-center text-[10px] text-muted-foreground">—</div>
      )}
    </div>
  );
}
