import type { NextRequest } from "next/server";
import { proxySignIn } from "@/lib/bff/auth-bff";

/** BFF for POST /auth/login. A token response sets the HttpOnly session cookies. */
export async function POST(request: NextRequest) {
  return proxySignIn(request, "/auth/login");
}
