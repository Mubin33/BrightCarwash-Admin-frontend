// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useActivityLogFilters, ACTION_OPTIONS, TIME_OPTIONS } from "./useActivityLogFilters";
import { useTemplateFilters } from "./useTemplateFilters";
import { useTeamFilters } from "./useTeamFilters";
import { useLeadFilters } from "./useLeadFilters";
import { useLeadSelection } from "./useLeadSelection";
import { useStepTwoModals } from "./useStepTwoModals";
import { useStepTwoState } from "./useStepTwoState";

describe("useActivityLogFilters", () => {
  it("starts unfiltered, updates each field and resets all of them", () => {
    const { result } = renderHook(() => useActivityLogFilters());
    expect(result.current.search).toBe("");
    expect(result.current.action).toBe("All types");
    expect(result.current.timeRange).toBe("All Time");
    expect(result.current.ACTION_OPTIONS).toBe(ACTION_OPTIONS);
    expect(result.current.TIME_OPTIONS).toBe(TIME_OPTIONS);
    expect(ACTION_OPTIONS[0]).toBe("All types");
    expect(TIME_OPTIONS[0]).toBe("All Time");

    act(() => {
      result.current.setSearch("bob");
      result.current.setAction("delete");
      result.current.setTimeRange("Today");
    });
    expect(result.current).toMatchObject({ search: "bob", action: "delete", timeRange: "Today" });

    act(() => result.current.resetFilters());
    expect(result.current).toMatchObject({ search: "", action: "All types", timeRange: "All Time" });
  });

  it("keeps a stable resetFilters reference", () => {
    const { result, rerender } = renderHook(() => useActivityLogFilters());
    const first = result.current.resetFilters;
    rerender();
    expect(result.current.resetFilters).toBe(first);
  });
});

// useCampaignFilters no longer filters in the browser: since #124 it builds a server query, and main
// covers it in src/hooks/useCampaignFilters.test.tsx. The client-side filtering tests were removed here.

const tpl = (over: Record<string, unknown>) =>
  ({
    id: "t",
    name: "Welcome",
    description: "Greets new leads",
    type: "EMAIL",
    editorType: "RAW_HTML",
    isArchived: false,
    ...over,
  }) as any;

describe("useTemplateFilters", () => {
  const list = [
    tpl({ id: "1", name: "Welcome", description: "Greets" }),
    tpl({ id: "2", name: "Promo", description: undefined, type: "SMS", editorType: "PLAIN_TEXT" }),
    tpl({ id: "3", name: "Old", isArchived: true, type: "PUSH" }),
  ];

  it("hides archived templates by default and shows them on request", () => {
    const { result } = renderHook(() => useTemplateFilters(list));
    expect(result.current.filtered.map((t) => t.id)).toEqual(["1", "2"]);
    act(() => result.current.setShowArchived(true));
    expect(result.current.showArchived).toBe(true);
    expect(result.current.filtered.map((t) => t.id)).toEqual(["1", "2", "3"]);
  });

  it("searches name and description, tolerating a missing description", () => {
    const { result } = renderHook(() => useTemplateFilters(list));
    act(() => result.current.setSearchQuery("greet"));
    expect(result.current.filtered.map((t) => t.id)).toEqual(["1"]);
    act(() => result.current.setSearchQuery("promo"));
    expect(result.current.filtered.map((t) => t.id)).toEqual(["2"]);
    act(() => result.current.setSearchQuery("nothing"));
    expect(result.current.filtered).toEqual([]);
  });

  it("filters by type and editor type", () => {
    const { result } = renderHook(() => useTemplateFilters(list));
    act(() => result.current.setTypeFilter("SMS"));
    expect(result.current.typeFilter).toBe("SMS");
    expect(result.current.filtered.map((t) => t.id)).toEqual(["2"]);
    act(() => result.current.setTypeFilter("All"));
    act(() => result.current.setEditorFilter("RAW_HTML"));
    expect(result.current.editorFilter).toBe("RAW_HTML");
    expect(result.current.filtered.map((t) => t.id)).toEqual(["1"]);
  });
});

describe("useTeamFilters", () => {
  const members = [
    { id: "1", name: "Alice Smith", email: "alice@example.com", username: "asmith", role: "Admin" },
    { id: "2", name: "Bob", email: "bob@example.com", username: "bobby", role: "Staff" },
    { id: "3", name: null, email: null, username: null, role: null },
  ] as any[];

  it("returns all members when the query is empty", () => {
    const { result } = renderHook(() => useTeamFilters(members));
    expect(result.current.filteredMembers).toHaveLength(3);
  });

  it.each([
    ["alice", ["1"]],
    ["BOB@EXAMPLE", ["2"]],
    ["bobby", ["2"]],
    ["staff", ["2"]],
    ["nobody", []],
  ])("matches %s across name/email/username/role", (q, ids) => {
    const { result } = renderHook(() => useTeamFilters(members));
    act(() => result.current.setSearchQuery(q));
    expect(result.current.searchQuery).toBe(q);
    expect(result.current.filteredMembers.map((m) => m.id)).toEqual(ids);
  });
});

describe("useLeadFilters", () => {
  it("sets and resets search, source and deposit filters", () => {
    const { result } = renderHook(() => useLeadFilters());
    expect(result.current).toMatchObject({ searchQuery: "", sourceFilter: "", depositFilter: "" });
    act(() => {
      result.current.setSearchQuery("x");
      result.current.setSourceFilter("Website");
      result.current.setDepositFilter("PAID");
    });
    expect(result.current).toMatchObject({ searchQuery: "x", sourceFilter: "Website", depositFilter: "PAID" });
    act(() => result.current.resetFilters());
    expect(result.current).toMatchObject({ searchQuery: "", sourceFilter: "", depositFilter: "" });
  });
});

describe("useLeadSelection", () => {
  it("toggles single rows on and off without mutating the previous set", () => {
    const { result } = renderHook(() => useLeadSelection());
    const before = result.current.selectedIds;
    act(() => result.current.handleSelectRow("a"));
    expect([...result.current.selectedIds]).toEqual(["a"]);
    expect(result.current.selectedIds).not.toBe(before);
    expect(before.size).toBe(0);
    act(() => result.current.handleSelectRow("b"));
    act(() => result.current.handleSelectRow("a"));
    expect([...result.current.selectedIds]).toEqual(["b"]);
  });

  it("select-all selects everything, and clears when everything is already selected", () => {
    const { result } = renderHook(() => useLeadSelection());
    act(() => result.current.handleSelectAll(["a", "b", "c"]));
    expect(result.current.selectedIds.size).toBe(3);
    act(() => result.current.handleSelectAll(["a", "b", "c"]));
    expect(result.current.selectedIds.size).toBe(0);
    act(() => result.current.handleSelectRow("a"));
    act(() => result.current.handleSelectAll(["a", "b", "c"]));
    expect([...result.current.selectedIds].sort()).toEqual(["a", "b", "c"]);
  });

  it("exposes setSelectedIds", () => {
    const { result } = renderHook(() => useLeadSelection());
    act(() => result.current.setSelectedIds(new Set(["z"])));
    expect([...result.current.selectedIds]).toEqual(["z"]);
  });
});

describe("useStepTwoModals", () => {
  it("opens one modal at a time and closes it", () => {
    const { result } = renderHook(() => useStepTwoModals());
    expect(result.current.subjectModalOpen).toBe(false);
    expect(result.current.recipientsModalOpen).toBe(false);
    act(() => result.current.openModal("subject"));
    expect(result.current.subjectModalOpen).toBe(true);
    expect(result.current.recipientsModalOpen).toBe(false);
    act(() => result.current.openModal("recipients"));
    expect(result.current.subjectModalOpen).toBe(false);
    expect(result.current.recipientsModalOpen).toBe(true);
    act(() => result.current.closeModal());
    expect(result.current.recipientsModalOpen).toBe(false);
  });
});

describe("useStepTwoState", () => {
  it("starts empty, toggles cards and reports allFilled", () => {
    const { result } = renderHook(() => useStepTwoState({}));
    expect(result.current.filled).toEqual({ recipients: false, subject: false, design: false });
    expect(result.current.allFilled).toBe(false);
    act(() => result.current.toggleFilled("recipients"));
    act(() => result.current.toggleFilled("subject"));
    act(() => result.current.toggleFilled("design"));
    expect(result.current.allFilled).toBe(true);
    act(() => result.current.toggleFilled("design"));
    expect(result.current.filled.design).toBe(false);
    expect(result.current.allFilled).toBe(false);
  });

  it("seeds design from designFilled and flips it on when the prop turns true later", () => {
    const { result, rerender } = renderHook(({ d }) => useStepTwoState({ designFilled: d }), {
      initialProps: { d: false },
    });
    expect(result.current.filled.design).toBe(false);
    rerender({ d: true });
    expect(result.current.filled.design).toBe(true);
    const seeded = renderHook(() => useStepTwoState({ designFilled: true }));
    expect(seeded.result.current.filled.design).toBe(true);
  });

  it("uses initialFilled and merges later changes to it", () => {
    const first = { recipients: true, subject: false, design: false };
    const { result, rerender } = renderHook(({ f }) => useStepTwoState({ initialFilled: f }), {
      initialProps: { f: first },
    });
    expect(result.current.filled).toEqual(first);
    rerender({ f: { recipients: true, subject: true, design: true } });
    expect(result.current.filled).toEqual({ recipients: true, subject: true, design: true });
    expect(result.current.allFilled).toBe(true);
  });
});
