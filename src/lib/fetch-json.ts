export type FetchJsonResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status?: number };

const DEFAULT_TIMEOUT_MS = 20_000;

function errorMessage(payload: unknown, status: number): string {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    const candidate = record.error ?? record.message;
    if (typeof candidate === "string" && candidate.trim().length > 0 && candidate.length <= 300) {
      return candidate;
    }
  }
  if (status === 429) return "Too many requests. Wait a moment and try again.";
  if (status >= 500) return "The server had a problem. Nothing was changed; please try again.";
  return "The request failed. Please try again.";
}

/**
 * Fetch JSON with a timeout, a safe parse, and a user-facing error instead of
 * leaving a form stuck in its pending state. Callers still own their pending
 * UI state and must reset it in a finally block.
 */
export async function fetchJson<T>(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<FetchJsonResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    const text = await response.text();
    let payload: unknown = null;
    if (text.trim().length > 0) {
      try {
        payload = JSON.parse(text);
      } catch {
        return {
          ok: false,
          status: response.status,
          error: response.ok
            ? "The server returned an unexpected response. Please retry."
            : "The server returned an error page. Nothing was changed; please retry.",
        };
      }
    }

    if (!response.ok) {
      return { ok: false, status: response.status, error: errorMessage(payload, response.status) };
    }
    return { ok: true, data: payload as T };
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === "AbortError";
    return {
      ok: false,
      error: aborted
        ? "The request took too long. Check your connection and try again."
        : "Could not reach the server. Check your connection and try again.",
    };
  } finally {
    clearTimeout(timer);
  }
}