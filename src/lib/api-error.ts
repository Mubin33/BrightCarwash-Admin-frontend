/** Prefer the server's own message (Django returns { message } or DRF field errors) over axios' generic text. */
export function apiErrorText(error: unknown, fallback: string): string {
  const data = (error as { response?: { data?: unknown } })?.response?.data as
    | Record<string, unknown>
    | undefined;
  const pick = (v: unknown): string | undefined =>
    typeof v === "string" ? v : Array.isArray(v) && typeof v[0] === "string" ? v[0] : undefined;
  const fieldErrors = data?.errors && typeof data.errors === "object" ? data.errors : data;
  const firstField = fieldErrors
    ? Object.values(fieldErrors as Record<string, unknown>).map(pick).find(Boolean)
    : undefined;
  return (
    pick(data?.message) ||
    pick(data?.detail) ||
    firstField ||
    (error instanceof Error ? error.message : fallback)
  );
}
