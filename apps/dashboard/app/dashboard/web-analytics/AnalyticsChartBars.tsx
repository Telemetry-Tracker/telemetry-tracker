"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";

type Bar = {
  key: string;
  label: string;
  value: string;
  status?: string;
  variant?: string;
  kind?: "day" | "hour";
  className: string;
  style: CSSProperties;
};

export function AnalyticsChartBars({ points, tall = false }: { points: Bar[]; tall?: boolean }) {
  const panelId = useId();
  const region = useRef<HTMLDivElement>(null);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const [hovered, setHovered] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [focused, setFocused] = useState(0);
  const active = points.find((point) => point.key === (hovered ?? picked));
  const tabIndex = Math.min(focused, points.length - 1);

  useEffect(() => {
    if (!picked) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !region.current?.contains(event.target)) setPicked(null);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [picked]);

  function handleKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === "ArrowRight" ? Math.min(index + 1, points.length - 1)
      : event.key === "ArrowLeft" ? Math.max(index - 1, 0)
      : event.key === "Home" ? 0
      : event.key === "End" ? points.length - 1
      : null;
    if (next === null) return;
    event.preventDefault();
    setHovered(null);
    buttons.current[next]?.focus();
    setPicked(points[next]!.key);
  }

  return (
    <div ref={region} role="group" aria-label="Chart values. Use left and right arrows to move between bars."
      className={`relative flex min-w-0 items-end ${tall ? "h-52" : "h-44"}`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && active) {
          event.stopPropagation();
          setHovered(null);
          setPicked(null);
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPicked(null);
      }}>
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => <div key={i} className="border-t border-border" />)}
      </div>
      {points.map((point, index) => (
        <button key={point.key} ref={(node) => { buttons.current[index] = node; }} type="button"
          className="relative z-10 flex h-full min-w-0 flex-1 touch-manipulation cursor-pointer items-end px-px focus-visible:z-20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
          aria-label={`${point.label} · ${point.value}${point.status ? ` · ${point.status}` : ""}`}
          aria-pressed={active?.key === point.key} aria-describedby={active?.key === point.key ? panelId : undefined}
          tabIndex={index === tabIndex ? 0 : -1}
          onKeyDown={(event) => handleKey(event, index)}
          onFocus={(event) => {
            setFocused(index);
            if (event.currentTarget.matches(":focus-visible")) setPicked(point.key);
          }}
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") setHovered(point.key);
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") setHovered((value) => value === point.key ? null : value);
          }}
          onClick={(event) => {
            if (event.detail === 0 || hovered === null) setPicked(active?.key === point.key ? null : point.key);
          }}>
          <span aria-hidden="true" data-hour-state={point.kind === "hour" ? point.variant : undefined} data-day-state={point.kind === "day" ? point.variant : undefined}
            data-chart-selection={active ? active.key === point.key ? "selected" : "dimmed" : undefined}
            className={`pointer-events-none block w-full motion-safe:transition-opacity ${active && active.key !== point.key ? "opacity-55" : ""} ${point.className}`}
            style={point.style} />
        </button>
      ))}
      {active && <div id={panelId} role="status" className="pointer-events-none absolute inset-x-0 top-1 z-30 mx-auto w-fit max-w-full rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
        <p className="font-medium">{active.label}</p>
        <p className="tabular-nums">{active.value}</p>
        {active.status && <p className="text-muted-foreground">{active.status}</p>}
      </div>}
    </div>
  );
}
