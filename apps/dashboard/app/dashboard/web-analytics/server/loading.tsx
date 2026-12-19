import { PageTitle } from "@/app/components/PageTitle";
import { WebAnalyticsSourceNav } from "../SourceNav";

export default function LoadingServerCounts() {
  return <div aria-busy="true" className="space-y-4"><PageTitle title="Server document requests" /><WebAnalyticsSourceNav source="server" /><p role="status" className="text-sm text-muted-foreground">Loading server document requests…</p></div>;
}
