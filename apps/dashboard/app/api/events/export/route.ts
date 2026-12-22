import { dashboardApiFetch } from "@/lib/dashboard-api";

export async function GET(request: Request): Promise<Response> {
  const upstream = await dashboardApiFetch(
    "/api/events/export" + new URL(request.url).search
  );
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  for (const name of ["Content-Type", "Content-Disposition"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
