import type { ApiProblem } from "./contracts";

/**
 * A failed API call: the backend's problem document (RFC 9457), or what went
 * wrong on the way (`status` 0: no answer — offline, timed out, refused).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly requestId: string | undefined;
  /** The method and path that failed (no query string, which may carry personal data). */
  readonly endpoint: string;

  constructor(endpoint: string, problem: Partial<ApiProblem> & { status: number }, options?: { cause?: unknown }) {
    super(
      `${problem.title ?? "API request failed"} (${problem.status || "no response"}) — ${endpoint}${problem.detail ? `: ${problem.detail}` : ""}`,
      options,
    );
    this.name = "ApiError";
    this.status = problem.status;
    this.code = problem.code;
    this.requestId = problem.requestId;
    this.endpoint = endpoint;
  }

  get notFound() {
    return this.status === 404;
  }

  /** Worth trying again: no answer, a timeout, rate limiting or a server error (not a bad request). */
  get retryable() {
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500;
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;

/** Reads an error response's problem document (or makes one from its status line). */
export async function problemOf(res: Response): Promise<Partial<ApiProblem> & { status: number }> {
  const fallback = { status: res.status, title: res.statusText || "Error", requestId: res.headers.get("x-request-id") ?? undefined };
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("json")) return fallback;
  try {
    const body = (await res.json()) as Partial<ApiProblem>;
    return { ...fallback, ...body, status: res.status };
  } catch {
    return fallback;
  }
}

/** How long to wait before try `attempt` (1, 2, …): exponential, with full jitter, capped; a `Retry-After` wins. */
export function backoff(attempt: number, retryAfter?: string | null, base = 300, cap = 4000): number {
  const after = retryAfter ? Number(retryAfter) * 1000 || Date.parse(retryAfter) - Date.now() : NaN;
  if (after > 0) return Math.min(after, cap * 2);
  return Math.round(Math.random() * Math.min(cap, base * 2 ** (attempt - 1)));
}
