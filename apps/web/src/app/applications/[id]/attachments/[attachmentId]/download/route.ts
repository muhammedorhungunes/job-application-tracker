import { ApiError } from "@/lib/api-client";
import { serverApiFetchBinary } from "@/lib/session";

/**
 * Streams an attachment from the API to the browser. Proxied for the same
 * reason as the .ics downloads (auth cookies live on the web origin; see
 * lib/calendar-download.ts). The API's headers are passed on as they are:
 * they always force a download and forbid MIME sniffing.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; attachmentId: string }> },
): Promise<Response> {
  const { id, attachmentId } = await params;
  const path = `/applications/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}/download`;
  try {
    const res = await serverApiFetchBinary(path);
    const headers = new Headers({ "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" });
    for (const name of ["Content-Type", "Content-Disposition", "Content-Length"]) {
      const value = res.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(res.body, { headers });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return new Response("Not found", { status: 404 });
    throw error;
  }
}
