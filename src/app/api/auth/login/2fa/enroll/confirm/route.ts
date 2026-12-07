import type { NextRequest } from "next/server";
import { proxySignIn } from "@/lib/bff/auth-bff";

/**
 * BFF for POST /auth/login/2fa/enroll/confirm. Success sets the HttpOnly session cookies and
 * passes the one-time recovery codes through.
 */
export async function POST(request: NextRequest) {
  return proxySignIn(request, "/auth/login/2fa/enroll/confirm");
}
