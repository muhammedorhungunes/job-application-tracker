import { serverApiFetchText } from "@/lib/session";

/**
 * Proxies GET /account/export. The browser can't call the API directly: the
 * auth cookies live on the web origin (see lib/auth-cookies.ts). Being under
 * /settings, the middleware refreshes an expired session first.
 */
export async function GET(): Promise<Response> {
  const json = await serverApiFetchText("/account/export");
  const day = new Date().toISOString().slice(0, 10);
  return new Response(json, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="job-tracker-export-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
