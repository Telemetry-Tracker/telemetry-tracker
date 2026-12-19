import { PageTitle } from "@/app/components/PageTitle";

export default function LoadingWebAnalytics() {
  return (
    <div aria-busy="true">
      <PageTitle title="Web Analytics" />
      <p className="sr-only" role="status">Loading Web Analytics</p>
      <div aria-hidden className="grid gap-4 motion-safe:animate-pulse xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="h-72 rounded-xl border border-border bg-card" />
        <div className="h-72 rounded-xl border border-border bg-card" />
      </div>
    </div>
  );
}
