// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/services/auth.service", () => ({}));
vi.mock("@/lib/store", () => ({
  useAppDispatch: vi.fn(),
  useAppSelector: vi.fn(),
  resetAllApiCaches: vi.fn(),
}));

import { isSafeInternalRedirect } from "./useAuth";

afterEach(() => vi.unstubAllGlobals());

describe("isSafeInternalRedirect", () => {
  it.each(["/dashboard", "/leads?page=2&sort=name", "/marketing/campaigns#top", "/a%2Db"])(
    "accepts the internal path %s",
    (p) => {
      expect(isSafeInternalRedirect(p)).toBe(true);
    },
  );

  it.each([null, undefined, "", "dashboard", "evil.example/x"])(
    "rejects missing or relative-without-slash input %s",
    (p) => {
      expect(isSafeInternalRedirect(p as string | null | undefined)).toBe(false);
    },
  );

  it("rejects non-string input", () => {
    expect(isSafeInternalRedirect(42 as unknown as string)).toBe(false);
  });

  it("rejects raw whitespace/control characters and colons", () => {
    expect(isSafeInternalRedirect("/a b")).toBe(false);
    expect(isSafeInternalRedirect("/a\tb")).toBe(false);
    expect(isSafeInternalRedirect("/a:b")).toBe(false);
    // Whitespace is also refused after decoding (useAuth.ts checks the decoded URL too).
    expect(isSafeInternalRedirect("/a%20b")).toBe(false);
  });

  it("rejects encoded bypasses that decode to a scheme-relative or backslash URL", () => {
    expect(isSafeInternalRedirect("/%2F%2Fevil.example")).toBe(false);
    expect(isSafeInternalRedirect("/x%5Cevil")).toBe(false);
    expect(isSafeInternalRedirect("/x%3Ahttp")).toBe(false);
    expect(isSafeInternalRedirect("/x%0Aevil")).toBe(false);
  });

  it("fails closed on malformed percent-encoding", () => {
    expect(isSafeInternalRedirect("/%E0%A4%A")).toBe(false);
  });

  it("fails closed if URL parsing throws", () => {
    vi.stubGlobal(
      "URL",
      class {
        constructor() {
          throw new TypeError("Invalid URL");
        }
      },
    );
    expect(isSafeInternalRedirect("/dashboard")).toBe(false);
  });
});
