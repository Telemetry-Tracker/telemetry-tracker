import { dashboardEventAnalysisFetch } from "@/lib/dashboard-api";

export async function GET(request: Request): Promise<Response> {
  const upstream = await dashboardEventAnalysisFetch(
    "export", new URL(request.url).searchParams
  );
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  for (const name of ["Content-Type", "Content-Disposition"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
