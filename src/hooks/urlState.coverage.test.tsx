// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const nav = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  params: new URLSearchParams(),
  pathname: "/page",
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  useSearchParams: () => nav.params,
  usePathname: () => nav.pathname,
}));

import { useParams } from "./useParams";
import { useQueryParams } from "./useQueryParams";
import { useReportState } from "./useReportState";
import { usePaymentPageState } from "./usePaymentPageState";

beforeEach(() => {
  vi.clearAllMocks();
  nav.params = new URLSearchParams();
  nav.pathname = "/page";
});

describe("useQueryParams", () => {
  it("reads single and all params", () => {
    nav.params = new URLSearchParams("a=1&b=2");
    const { result } = renderHook(() => useQueryParams());
    expect(result.current.getParam("a")).toBe("1");
    expect(result.current.getParam("missing")).toBeNull();
    expect(result.current.getAllParams()).toEqual({ a: "1", b: "2" });
    expect(result.current.searchParams).toBe(nav.params);
  });

  it("setParam sets a value or removes the key when empty, via replace", () => {
    nav.params = new URLSearchParams("a=1&b=2");
    const { result } = renderHook(() => useQueryParams());
    result.current.setParam("c", "3");
    expect(nav.replace).toHaveBeenLastCalledWith("/page?a=1&b=2&c=3");
    result.current.setParam("a", "");
    expect(nav.replace).toHaveBeenLastCalledWith("/page?b=2");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("setParams applies several updates and drops empty values", () => {
    nav.params = new URLSearchParams("a=1&b=2");
    const { result } = renderHook(() => useQueryParams());
    result.current.setParams({ a: "", b: "9", c: "new" });
    expect(nav.replace).toHaveBeenCalledWith("/page?b=9&c=new");
  });

  it("removeParam deletes only the named key", () => {
    nav.params = new URLSearchParams("a=1&b=2");
    const { result } = renderHook(() => useQueryParams());
    result.current.removeParam("a");
    expect(nav.replace).toHaveBeenCalledWith("/page?b=2");
  });
});

describe("useReportState", () => {
  it("defaults to the lead-conversion tab and last30days period", () => {
    const { result } = renderHook(() => useReportState());
    expect(result.current.tab).toBe("lead-conversion");
    expect(result.current.period).toBe("last30days");
  });

  it("reads tab and period from the URL", () => {
    nav.params = new URLSearchParams("tab=member-activity&period=last7days");
    const { result } = renderHook(() => useReportState());
    expect(result.current.tab).toBe("member-activity");
    expect(result.current.period).toBe("last7days");
  });

  it("setTab pushes by default and replaces on request, keeping other params and not scrolling", () => {
    nav.params = new URLSearchParams("period=last7days");
    const { result } = renderHook(() => useReportState());
    result.current.setTab("deposit-revenue");
    expect(nav.push).toHaveBeenCalledWith("/page?period=last7days&tab=deposit-revenue", { scroll: false });
    result.current.setTab("campaign-performance", true);
    expect(nav.replace).toHaveBeenCalledWith("/page?period=last7days&tab=campaign-performance", { scroll: false });
  });

  it("setPeriod pushes the new period", () => {
    nav.params = new URLSearchParams("tab=deposit-revenue");
    const { result } = renderHook(() => useReportState());
    result.current.setPeriod("last90days");
    expect(nav.push).toHaveBeenCalledWith("/page?tab=deposit-revenue&period=last90days", { scroll: false });
  });
});

describe("usePaymentPageState", () => {
  it("defaults to page 1 with no search or status", () => {
    const { result } = renderHook(() => usePaymentPageState());
    expect(result.current).toMatchObject({ page: 1, search: "", status: "" });
  });

  it("parses page, search and status from the URL", () => {
    nav.params = new URLSearchParams("page=4&search=bob&status=PAID");
    const { result } = renderHook(() => usePaymentPageState());
    expect(result.current).toMatchObject({ page: 4, search: "bob", status: "PAID" });
  });

  it("setPage only changes the page and keeps filters", () => {
    nav.params = new URLSearchParams("page=1&search=bob&status=PAID");
    const { result } = renderHook(() => usePaymentPageState());
    result.current.setPage(3);
    expect(nav.push).toHaveBeenCalledWith("/page?page=3&search=bob&status=PAID", { scroll: false });
  });

  it("changing search resets to page 1 and clears an empty search", () => {
    nav.params = new URLSearchParams("page=5&search=bob&status=PAID");
    const { result } = renderHook(() => usePaymentPageState());
    result.current.setSearch("alice");
    expect(nav.push).toHaveBeenLastCalledWith("/page?search=alice&status=PAID&page=1", { scroll: false });
    result.current.setSearch("");
    expect(nav.push).toHaveBeenLastCalledWith("/page?status=PAID&page=1", { scroll: false });
  });

  it("changing status resets to page 1 and clears an empty status", () => {
    nav.params = new URLSearchParams("page=5&search=bob&status=PAID");
    const { result } = renderHook(() => usePaymentPageState());
    result.current.setStatus("FAILED");
    expect(nav.push).toHaveBeenLastCalledWith("/page?search=bob&status=FAILED&page=1", { scroll: false });
    result.current.setStatus("");
    expect(nav.push).toHaveBeenLastCalledWith("/page?search=bob&page=1", { scroll: false });
  });
});

describe("useParams", () => {
  const defaults = { q: "", page: "1", sort: "name" };

  it("uses defaults and overrides them from the URL", () => {
    const a = renderHook(() => useParams(defaults));
    expect(a.result.current[0]).toEqual(defaults);
    nav.params = new URLSearchParams("q=bob&page=2");
    const b = renderHook(() => useParams(defaults));
    expect(b.result.current[0]).toEqual({ q: "bob", page: "2", sort: "name" });
  });

  it("writes only non-default values to the URL and drops defaults/empties", () => {
    nav.params = new URLSearchParams("page=2");
    const { result } = renderHook(() => useParams(defaults));
    act(() => result.current[1]({ q: "bob" }));
    expect(nav.push).toHaveBeenCalledWith("?page=2&q=bob", { scroll: false });
    act(() => result.current[1]({ page: "1", q: "" }));
    expect(nav.push).toHaveBeenLastCalledWith("?", { scroll: false });
  });

  it("syncs state when the URL changes and keeps the same object when nothing changed", () => {
    const { result, rerender } = renderHook(() => useParams(defaults));
    const first = result.current[0];
    nav.params = new URLSearchParams();
    rerender();
    expect(result.current[0]).toBe(first);
    nav.params = new URLSearchParams("sort=date");
    rerender();
    expect(result.current[0]).toEqual({ q: "", page: "1", sort: "date" });
    expect(result.current[0]).not.toBe(first);
  });
});
