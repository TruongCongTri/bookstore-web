import type { ApiProblem } from "./contracts";

/** An error answer from this site's own API routes (RFC 9457 problem details). */
export function problem(status: number, title: string, detail?: string, code?: string): Response {
  const body: ApiProblem = { type: "about:blank", title, status, ...(detail ? { detail } : {}), ...(code ? { code } : {}) };
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/problem+json", "Cache-Control": "no-store" },
  });
}
