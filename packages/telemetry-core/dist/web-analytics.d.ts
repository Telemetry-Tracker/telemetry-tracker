export interface WebAnalyticsOptions<RouteId extends string = string> {
    /** TT API origin, e.g. https://api.example.com (no path or credentials). */
    apiOrigin: string;
    /** Public TT project UUID, never an ingest secret or key. */
    projectId: string;
    /** Identical to the site's route IDs configured in TT. */
    routeIds: readonly RouteId[];
    /** Site-owned policy, evaluated before every request. Only literal true permits tracking. */
    enabled: () => boolean;
}
export type WebAnalyticsResult = "accepted" | "skipped" | "failed";
export interface WebAnalytics<RouteId extends string = string> {
    /** Explicitly report one coarse route ID; never supply a URL or pathname. */
    recordPageView(routeId: RouteId): Promise<WebAnalyticsResult>;
}
export declare function createWebAnalytics<RouteId extends string>(options: WebAnalyticsOptions<RouteId>): WebAnalytics<RouteId>;
//# sourceMappingURL=web-analytics.d.ts.map