"use client";

import { lazy } from "react";
import type { EventsAnalyticsData } from "@/app/components/dashboard/EventsAnalyticsPanels";
import { DeferredAnalyticsSlot } from "@/app/components/dashboard/DeferredAnalyticsSlot";

const EventsAnalyticsPanels = lazy(() =>
  import("@/app/components/dashboard/EventsAnalyticsPanels").then((module) => ({
    default: module.EventsAnalyticsPanels,
  }))
);

export function DeferredEventsAnalytics({ queryString }: { queryString: string }) {
  return (
    <DeferredAnalyticsSlot<EventsAnalyticsData>
      apiPath="/api/events/analytics"
      queryString={queryString}
      Panel={EventsAnalyticsPanels}
    />
  );
}
