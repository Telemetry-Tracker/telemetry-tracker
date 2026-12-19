import type { Metadata } from "next";
import WebAnalyticsDashboard from "../WebAnalyticsDashboard";
import type { AnalyticsQuery } from "../model";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Server document requests" };

export default async function Page({ searchParams }: { searchParams: Promise<AnalyticsQuery> }) {
  return WebAnalyticsDashboard({ query: await searchParams, initialSource: "server" });
}
