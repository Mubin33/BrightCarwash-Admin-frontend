import type { NextRequest } from "next/server";
import {
  callBackend,
  clearSessionCookies,
  isSameOrigin,
  json,
  readJsonBody,
} from "@/lib/bff/auth-bff";

/**
 * BFF for POST /auth/logout. Revokes the session on the backend with the caller's access token
 * (Authorization header) and always clears the session cookies, even when the backend call fails.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return json({ message: "Forbidden" }, 403);

  const authorization = request.headers.get("authorization");
  if (authorization && /^Bearer\s+\S+$/i.test(authorization)) {
    const body = await readJsonBody(request);
    const sessionId = typeof body?.sessionId === "string" ? body.sessionId : undefined;
    await callBackend(request, "/auth/logout", {
      body: sessionId ? { sessionId } : {},
      headers: { Authorization: authorization },
    });
  }

  const res = json({ success: true, message: "Logged out successfully" });
  clearSessionCookies(res);
  return res;
}
