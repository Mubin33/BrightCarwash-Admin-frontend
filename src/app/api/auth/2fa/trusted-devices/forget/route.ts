import type { NextRequest } from "next/server";
import { proxyTrustedDeviceReset } from "@/lib/bff/auth-bff";

/** BFF for POST /auth/2fa/trusted-devices/forget. Success also clears the remembered-device cookie. */
export async function POST(request: NextRequest) {
  return proxyTrustedDeviceReset(request, "/auth/2fa/trusted-devices/forget", { withBody: false });
}
