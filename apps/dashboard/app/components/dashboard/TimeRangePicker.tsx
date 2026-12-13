"use client";

import { useCallback, useId, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Loader2, Search } from "lucide-react";
import { DashboardPopover } from "@/app/components/dashboard/shell/DashboardPopover";
import { NavPickerTrigger } from "@/app/components/dashboard/shell/shell-primitives";
import { mergeListQuery } from "@/lib/list-filters-url";
import { inputFieldClassName, searchInputClassName } from "@/lib/input-classes";
import { useDashboardNavigation } from "@/lib/use-dashboard-navigation";
import { cn } from "@/lib/utils";
import {
  TIME_RANGE_PRESETS,
  isUnselectedTimeRange,
  parseTimeRangeQuery,
  tryParseCustomRelativeInput,
  type ParsedTimeRange,
  type TimeRangeQueryKeys,
  DEFAULT_TIME_RANGE_QUERY_KEYS,
} from "@/lib/time-range";

type Props = {
  path: string;
  currentParams: Record<string, string>;
  range: Pick<ParsedTimeRange, "key" | "label" | "shortLabel"> & {
    gte: string;
    lte: string;
  };
  /** Show "No date filter" — events, issues, sessions lists. */
  includeAll?: boolean;
  queryKeys?: TimeRangeQueryKeys;
  compact?: boolean;
  /** Popover alignment — use "right" when the trigger sits on the page edge. */
  align?: "left" | "right";
};

function isoToDateInput(iso: string): string {
  if (!iso || iso.startsWith("1970")) {
    return new Date().toISOString().slice(0, 10);
  }
  return iso.slice(0, 10);
}

function optionClass(selected: boolean): string {
  return selected
    ? "bg-muted text-foreground"
    : "text-foreground hover:bg-surface/80";
}

export function TimeRangePicker({
  path,
  currentParams,
  range,
  includeAll = false,
  queryKeys = DEFAULT_TIME_RANGE_QUERY_KEYS,
  compact = false,
  align = "left",
}: Props) {
  const { push, isPending } = useDashboardNavigation();
  const fieldId = useId();
  const fromRef = useRef<HTMLInputElement>(null);
  const toRef = useRef<HTMLInputElement>(null);
  const [customError, setCustomError] = useState(false);
  const [dateError, setDateError] = useState<{ field: "from" | "to"; message: string }>();
  const inputRef = useRef<HTMLInputElement>(null);
  const [customInput, setCustomInput] = useState("");
  const [showAbsolute, setShowAbsolute] = useState(false);
  const [fromDate, setFromDate] = useState(isoToDateInput(range.gte));
  const [toDate, setToDate] = useState(isoToDateInput(range.lte));

  const { range: rangeKey, from: fromKey, to: toKey } = queryKeys;

  const navigate = useCallback(
    (updates: Record<string, string | null>) => {
      push(
        mergeListQuery(path, currentParams, {
          ...updates,
          page: null,
          errorsPage: null,
          eventsPage: null,
          routesPage: null,
          pagesPage: null,
        })
      );
    },
    [currentParams, path, push]
  );

  const applyPreset = useCallback(
    (key: string) => {
      navigate({
        [rangeKey]: key,
        [fromKey]: null,
        [toKey]: null,
        metricsUntil: null,
      });
    },
    [fromKey, navigate, rangeKey, toKey]
  );

  const clearDateFilter = useCallback(() => {
    // Keep metricsUntil — still an open-ended window.
    navigate({ [rangeKey]: "none", [fromKey]: null, [toKey]: null });
  }, [fromKey, navigate, rangeKey, toKey]);

  const applyCustom = useCallback(
    (raw: string) => {
      const token = tryParseCustomRelativeInput(raw);
      if (!token) return false;
      navigate({
        [rangeKey]: token,
        [fromKey]: null,
        [toKey]: null,
        metricsUntil: null,
      });
      return true;
    },
    [fromKey, navigate, rangeKey, toKey]
  );

  const applyAbsolute = useCallback(() => {
    const parsed = parseTimeRangeQuery({ from: fromDate, to: toDate });
    if (!fromDate || !toDate || !parsed.ok) {
      const field = !fromDate ? "from" : "to";
      setDateError({
        field,
        message: !fromDate ? "Enter the start date." : !toDate ? "Enter the end date." :
          fromDate > toDate ? "The end date must be on or after the start date." : "Choose a range of up to 365 days.",
      });
      (field === "from" ? fromRef : toRef).current?.focus();
      return false;
    }
    setDateError(undefined);
    navigate({
      [rangeKey]: null,
      [fromKey]: fromDate,
      [toKey]: toDate,
      metricsUntil: null,
    });
    return true;
  }, [fromDate, fromKey, navigate, rangeKey, toDate, toKey]);

  const onCustomKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (applyCustom(customInput)) {
      setCustomInput("");
      setCustomError(false);
    } else {
      setCustomError(true);
      inputRef.current?.focus();
    }
  };

  const isAbsolute = range.key === "absolute";
  const isUnselected = isUnselectedTimeRange(range.key);
  const customActive =
    !isAbsolute &&
    !isUnselected &&
    !TIME_RANGE_PRESETS.some((p) => p.key === range.key);

  const triggerLabel = isUnselected ? "Recent · 30d charts" : range.shortLabel;

  return (
    <DashboardPopover
      width="w-72 max-w-[calc(100vw-2rem)]"
      align={align}
      onOpenChange={(open) => {
        if (!open) setShowAbsolute(false);
      }}
      trigger={(toggle, isOpen) => (
        <NavPickerTrigger
          type="button"
          onClick={toggle}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          aria-label="Filter time range"
          aria-busy={isPending ? "true" : undefined}
          disabled={isPending}
          className={cn(
            compact
              ? "max-w-none font-mono text-[11px] uppercase tracking-wide"
              : "max-w-none font-mono text-xs uppercase tracking-wide",
            isOpen && "border-border-strong bg-surface",
            isPending && "opacity-80"
          )}
        >
          <span className={isUnselected ? "text-muted-foreground" : undefined}>
            {triggerLabel}
          </span>
          {isPending ? (
            <Loader2 className="ml-1 h-3 w-3 shrink-0 animate-spin text-muted-foreground" aria-hidden />
          ) : (
            <ChevronDown
              className={`ml-1 h-3 w-3 shrink-0 text-muted-foreground transition-transform ${
                isOpen ? "rotate-180" : ""
              }`}
            />
          )}
        </NavPickerTrigger>
      )}
    >
      {(close) => (
        <div className="py-1" role="dialog" aria-label="Filter by date">
          <p className="px-3 pb-2 pt-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Filter by date
          </p>
          <p className="px-3 pb-2 text-[11px] leading-relaxed text-muted-foreground">
            {includeAll
              ? "No date filter shows the latest table rows at any age. Summary charts still use the last 30 days."
              : "Choose a preset or custom range. Charts and KPIs use the selected window."}
          </p>

          <div className="mx-2 mb-2 flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 focus-within:border-border-strong">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              value={customInput}
              onChange={(e) => { setCustomInput(e.target.value); setCustomError(false); }}
              aria-label="Custom relative range"
              aria-invalid={customError}
              aria-describedby={`${fieldId}-custom-help`}
              onKeyDown={onCustomKeyDown}
              placeholder="Custom: 2h, 4d, 8w…"
              className={cn(searchInputClassName, "w-full py-0.5 text-sm")}
            />
          </div>

          <p id={`${fieldId}-custom-help`} className={cn("px-3 pb-2 text-xs", customError ? "text-destructive" : "text-muted-foreground")}>
            {customError ? "Enter a range such as 2h, 4d, or 8w, up to 365 days." : "Enter a range such as 2h, 4d, or 8w and press Enter."}
          </p>

          <ul className="px-1">
            {includeAll ? (
              <li>
                <button
                  type="button"
                  className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors ${optionClass(isUnselected)}`}
                  onClick={() => {
                    clearDateFilter();
                    close();
                  }}
                >
                  <Check
                    className={`h-3.5 w-3.5 shrink-0 ${isUnselected ? "opacity-100" : "opacity-0"}`}
                    aria-hidden
                  />
                  No date filter (all rows)
                </button>
              </li>
            ) : null}

            {TIME_RANGE_PRESETS.map((preset) => {
              const selected = !isAbsolute && !isUnselected && range.key === preset.key;
              return (
                <li key={preset.key}>
                  <button
                    type="button"
                    className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors ${optionClass(selected)}`}
                    onClick={() => {
                      applyPreset(preset.key);
                      close();
                    }}
                  >
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 ${
                        selected ? "opacity-100" : "opacity-0"
                      }`}
                      aria-hidden
                    />
                    {preset.label}
                  </button>
                </li>
              );
            })}

            {customActive ? (
              <li>
                <div className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm ${optionClass(true)}`}>
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  {range.label}
                </div>
              </li>
            ) : null}
          </ul>

          <div className="mt-1 border-t border-border px-1 pt-1">
            {!showAbsolute ? (
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm text-foreground hover:bg-surface/80"
                onClick={() => {
                  setFromDate(isoToDateInput(range.gte));
                  setToDate(isoToDateInput(range.lte));
                  setDateError(undefined);
                  setShowAbsolute(true);
                }}
              >
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className={isAbsolute ? "font-medium text-foreground" : undefined}>
                  Absolute date
                </span>
                {isAbsolute ? (
                  <Check className="ml-auto h-3.5 w-3.5 shrink-0" aria-hidden />
                ) : null}
              </button>
            ) : (
              <div className="space-y-2 px-2 py-1.5">
                <p className="text-xs font-medium text-muted-foreground">Absolute date range</p>
                <label className="block text-xs text-muted-foreground">
                  From (required)
                  <input
                    ref={fromRef}
                    type="date"
                    required
                    value={fromDate}
                    aria-invalid={dateError?.field === "from"}
                    aria-describedby={dateError?.field === "from" ? `${fieldId}-date-error` : undefined}
                    onChange={(e) => { setFromDate(e.target.value); setDateError(undefined); }}
                    className={cn(inputFieldClassName, "date-input mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground focus:border-border-strong")}
                  />
                </label>
                <label className="block text-xs text-muted-foreground">
                  To (required)
                  <input
                    ref={toRef}
                    type="date"
                    required
                    value={toDate}
                    aria-invalid={dateError?.field === "to"}
                    aria-describedby={dateError?.field === "to" ? `${fieldId}-date-error` : undefined}
                    onChange={(e) => { setToDate(e.target.value); setDateError(undefined); }}
                    className={cn(inputFieldClassName, "date-input mt-0.5 w-full rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground focus:border-border-strong")}
                  />
                </label>
                {dateError && <p id={`${fieldId}-date-error`} className="text-xs text-destructive" role="alert">{dateError.message}</p>}
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    className="flex-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-surface/80"
                    onClick={() => setShowAbsolute(false)}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className="flex-1 rounded-md border border-border bg-muted px-2 py-1 text-xs font-medium text-foreground hover:bg-surface/80"
                    onClick={() => {
                      if (applyAbsolute()) close();
                    }}
                  >
                    Apply
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </DashboardPopover>
  );
}
