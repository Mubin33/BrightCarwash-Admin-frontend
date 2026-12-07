// @vitest-environment jsdom
import React from "react";
import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { usePermission } from "./usePermission";

type U = { permissions?: string[]; role?: string } | null;

function wrap(user: U) {
  const store = configureStore({
    reducer: { auth: (s: { user: U } = { user }) => s },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  return Wrapper;
}

describe("usePermission", () => {
  it("denies everything when there is no signed-in user", () => {
    const { result } = renderHook(() => usePermission("lead:read"), { wrapper: wrap(null) });
    expect(result.current).toBe(false);
  });

  it("allows a permission the user holds", () => {
    const { result } = renderHook(() => usePermission("lead:read"), {
      wrapper: wrap({ permissions: ["lead:read"], role: "Staff" }),
    });
    expect(result.current).toBe(true);
  });

  it("denies a permission the user does not hold", () => {
    const { result } = renderHook(() => usePermission("lead:delete"), {
      wrapper: wrap({ permissions: ["lead:read"], role: "Staff" }),
    });
    expect(result.current).toBe(false);
  });

  it("denies when the user has no permission list and is not a superadmin", () => {
    const { result } = renderHook(() => usePermission("lead:read"), {
      wrapper: wrap({ role: "Staff" }),
    });
    expect(result.current).toBe(false);
  });

  it("accepts an array and passes when any entry matches", () => {
    const ok = renderHook(() => usePermission(["lead:delete", "lead:read"]), {
      wrapper: wrap({ permissions: ["lead:read"], role: "Staff" }),
    });
    const no = renderHook(() => usePermission(["lead:delete", "role:read"]), {
      wrapper: wrap({ permissions: ["lead:read"], role: "Staff" }),
    });
    expect(ok.result.current).toBe(true);
    expect(no.result.current).toBe(false);
  });

  it("honours wildcard permissions and the superadmin role", () => {
    const wild = renderHook(() => usePermission("lead:update"), {
      wrapper: wrap({ permissions: ["lead:*"], role: "Staff" }),
    });
    const sup = renderHook(() => usePermission("anything:at_all"), {
      wrapper: wrap({ permissions: [], role: "Super Admin" }),
    });
    const other = renderHook(() => usePermission("role:update"), {
      wrapper: wrap({ permissions: ["lead:*"], role: "Staff" }),
    });
    expect(wild.result.current).toBe(true);
    expect(sup.result.current).toBe(true);
    expect(other.result.current).toBe(false);
  });
});
