import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageTitle } from "@/app/components/PageTitle";
import { Button } from "@/app/components/ui/shadcn/button";
import { activeAnalyticsProject } from "../server";
import { WEB_ANALYTICS_PATH } from "../model";
import { DailyUniqueReportCard } from "./Report";
import { loadDailyUniqueSettings } from "./load";
import { finalizedUniqueWindow, DAILY_UNIQUE_TITLE } from "./model";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: DAILY_UNIQUE_TITLE, robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ project?: string | string[] }> }) {
  const { project: expected } = await searchParams;
  const project = await activeAnalyticsProject().catch(() => null);
  if (!project || expected !== project.id) notFound();
  const context = await loadDailyUniqueSettings(project);
  if (context.state !== "ready") notFound();
  return <div className="space-y-4 pb-8">
    <PageTitle title={DAILY_UNIQUE_TITLE} context={project.name} actions={
      <Button asChild size="sm" variant="outline"><a href={WEB_ANALYTICS_PATH}>Back to Web Analytics</a></Button>
    } />
    <DailyUniqueReportCard project={project} window={finalizedUniqueWindow(7)} settings={context.settings} />
  </div>;
}
