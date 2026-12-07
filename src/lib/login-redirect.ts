/**
 * The `?redirect=` value the route guard puts on the sign-in URL: always a same-origin relative
 * path. A protocol-relative ("//host") or absolute value falls back to the dashboard.
 */
export function loginRedirectPath(pathname: string): string {
  return pathname.startsWith("/") && !pathname.startsWith("//") ? pathname : "/dashboard";
}
