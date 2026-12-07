// @vitest-environment jsdom
import React from "react";
import { describe, it, test, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";

const h = vi.hoisted(() => {
  const unwrapOf = (fn: (...a: any[]) => any) =>
    vi.fn((...a: any[]) => ({ unwrap: () => Promise.resolve().then(() => fn(...a)) }));
  return {
    push: vi.fn(),
    confirm: vi.fn(),
    toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
    unwrapOf,
    deleteCampaign: vi.fn(),
    launchCampaign: vi.fn(),
    statusAction: vi.fn(),
    deleteTemplate: vi.fn(),
    archiveTemplate: vi.fn(),
    exportLeads: vi.fn(),
    assignLead: vi.fn(),
    deleteLog: vi.fn(),
    logsQuery: { data: undefined as any, isLoading: false, isFetching: false },
    logsArgs: vi.fn(),
    params: new URLSearchParams(),
    activity: { data: undefined as any, isLoading: false, error: undefined as any, refetch: vi.fn() },
    activityArgs: vi.fn(),
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push }),
  useSearchParams: () => h.params,
  usePathname: () => "/marketing/email-list",
}));
vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("@/components/ui/ConfirmProvider", () => ({ useConfirm: () => h.confirm }));
vi.mock("@/services/campaign.api", () => ({
  useDeleteCampaignMutation: () => [h.deleteCampaign],
  useLaunchCampaignMutation: () => [h.launchCampaign],
  useCampaignStatusActionMutation: () => [h.statusAction],
}));
vi.mock("@/services/template.api", () => ({
  useDeleteTemplateMutation: () => [h.deleteTemplate],
  useArchiveTemplateMutation: () => [h.archiveTemplate],
}));
vi.mock("@/services/leads.api", () => ({
  useExportLeadsMutation: () => [h.exportLeads],
}));
vi.mock("@/services/lead-detail.service", () => ({
  assignLeadToMember: (...a: unknown[]) => h.assignLead(...a),
}));
vi.mock("@/services/email-list.api", () => ({
  useGetEmailLogsQuery: (args: unknown) => {
    h.logsArgs(args);
    return h.logsQuery;
  },
  useDeleteEmailLogMutation: () => [h.deleteLog, { isLoading: false }],
}));
vi.mock("@/services/activity-log.api", () => ({
  useGetActivityLogsQuery: (args: unknown) => {
    h.activityArgs(args);
    return h.activity;
  },
}));

import { useCampaignActions } from "./useCampaignActions";
import { useTemplateActions } from "./useTemplateActions";
import { useLeadsExport } from "./useLeadsExport";
import { useLeadAssignment } from "./useLeadAssignment";
import { useEmailList } from "./useEmailList";
import { useCampaignCreation } from "./useCampaignCreation";
import { useHeroBackgroundImage } from "./useHeroBackgroundImage";
import { useActivityLog } from "./useActivityLog";
import campaignCreation from "@/store/slices/campaignCreationSlice";

const ok = (v: unknown = {}) => h.unwrapOf(() => v);
const fail = (e: unknown) =>
  vi.fn(() => ({ unwrap: () => Promise.reject(e) }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("confirm", vi.fn(() => true));
  h.confirm.mockReset().mockResolvedValue(true);
  h.params = new URLSearchParams();
  h.logsQuery = { data: undefined, isLoading: false, isFetching: false };
  h.activity = { data: undefined, isLoading: false, error: undefined, refetch: vi.fn() };
});

const campaign = { id: "c1", name: "Spring" } as any;

describe("useCampaignActions", () => {
  it("navigates to the edit page", () => {
    const { result } = renderHook(() => useCampaignActions());
    result.current.handleEdit(campaign);
    expect(h.push).toHaveBeenCalledWith("/campaigns/edit/c1");
  });

  it("deletes after confirmation, toasts and leaves deletingId cleared", async () => {
    h.deleteCampaign.mockImplementation(ok());
    const { result } = renderHook(() => useCampaignActions());
    await act(async () => {
      await result.current.handleDelete(campaign);
    });
    expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: "Delete campaign" }));
    expect(global.confirm).not.toHaveBeenCalled();
    expect(h.deleteCampaign).toHaveBeenCalledWith("c1");
    expect(h.toast.success).toHaveBeenCalledWith("Campaign deleted successfully");
    expect(result.current.deletingId).toBeNull();
  });

  it("does nothing when the user cancels the confirmation", async () => {
    h.confirm.mockResolvedValue(false);
    const { result } = renderHook(() => useCampaignActions());
    await act(async () => {
      await result.current.handleDelete(campaign);
      await result.current.handleLaunch(campaign);
      await result.current.handleStatusAction(campaign, "SUSPEND");
    });
    expect(h.deleteCampaign).not.toHaveBeenCalled();
    expect(h.launchCampaign).not.toHaveBeenCalled();
    expect(h.statusAction).not.toHaveBeenCalled();
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("reports a failed delete and clears deletingId", async () => {
    h.deleteCampaign.mockImplementation(fail(new Error("boom")));
    const { result } = renderHook(() => useCampaignActions());
    await act(async () => {
      await result.current.handleDelete(campaign);
    });
    expect(h.toast.error).toHaveBeenCalledWith("Failed to delete campaign");
    expect(h.toast.success).not.toHaveBeenCalled();
    expect(result.current.deletingId).toBeNull();
  });

  it("launches and reports success, the server message, or the default on failure", async () => {
    h.launchCampaign.mockImplementation(ok());
    const { result } = renderHook(() => useCampaignActions());
    await act(async () => {
      await result.current.handleLaunch(campaign);
    });
    expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: "Launch campaign" }));
    expect(h.launchCampaign).toHaveBeenCalledWith("c1");
    expect(h.toast.success).toHaveBeenCalledWith("Campaign launched successfully");

    h.launchCampaign.mockImplementation(fail({ data: "No recipients" }));
    await act(async () => {
      await result.current.handleLaunch(campaign);
    });
    expect(h.toast.error).toHaveBeenLastCalledWith("No recipients");

    h.launchCampaign.mockImplementation(fail({}));
    await act(async () => {
      await result.current.handleLaunch(campaign);
    });
    expect(h.toast.error).toHaveBeenLastCalledWith("Failed to launch campaign");
  });

  it("suspends and restarts with matching labels and error messages", async () => {
    h.statusAction.mockImplementation(ok());
    const { result } = renderHook(() => useCampaignActions());
    await act(async () => {
      await result.current.handleStatusAction(campaign, "SUSPEND");
    });
    expect(h.statusAction).toHaveBeenLastCalledWith({ id: "c1", action: "SUSPEND" });
    expect(h.confirm).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Suspend campaign" }));
    expect(h.toast.success).toHaveBeenLastCalledWith("Campaign suspended successfully");

    // Since #123 a restart carries the new date and is reported as "rescheduled".
    await act(async () => {
      await result.current.handleStatusAction(campaign, "RESTART", "2026-12-01T10:00:00.000Z");
    });
    expect(h.statusAction).toHaveBeenLastCalledWith({ id: "c1", action: "RESTART", newScheduledAt: "2026-12-01T10:00:00.000Z" });
    expect(h.toast.success).toHaveBeenLastCalledWith("Campaign rescheduled successfully");

    h.statusAction.mockImplementation(fail({ data: "Not allowed" }));
    await act(async () => {
      await result.current.handleStatusAction(campaign, "SUSPEND");
    });
    expect(h.toast.error).toHaveBeenLastCalledWith("Not allowed");
    h.statusAction.mockImplementation(fail({}));
    await act(async () => {
      await result.current.handleStatusAction(campaign, "RESTART");
    });
    expect(h.toast.error).toHaveBeenLastCalledWith("Failed to restart campaign");
  });
});

describe("useTemplateActions", () => {
  const tpl = { id: "t1", name: "Welcome", isArchived: false } as any;

  it("edits and duplicates via the router", () => {
    const { result } = renderHook(() => useTemplateActions());
    result.current.handleEdit(tpl);
    expect(h.push).toHaveBeenLastCalledWith("/templates/edit/t1");
    result.current.handleDuplicate(tpl);
    expect(h.push).toHaveBeenLastCalledWith("/templates/create?duplicate=t1");
  });

  it("deletes after confirmation, and handles cancel and failure", async () => {
    h.deleteTemplate.mockImplementation(ok());
    const { result } = renderHook(() => useTemplateActions());
    await act(async () => {
      await result.current.handleDelete(tpl);
    });
    expect(h.deleteTemplate).toHaveBeenCalledWith("t1");
    expect(h.toast.success).toHaveBeenCalledWith('"Welcome" deleted');
    expect(result.current.deletingId).toBeNull();

    h.deleteTemplate.mockImplementation(fail(new Error("x")));
    await act(async () => {
      await result.current.handleDelete(tpl);
    });
    expect(h.toast.error).toHaveBeenCalledWith("Failed to delete template");
    expect(result.current.deletingId).toBeNull();

    vi.stubGlobal("confirm", vi.fn(() => false));
    h.deleteTemplate.mockClear();
    await act(async () => {
      await result.current.handleDelete(tpl);
    });
    expect(h.deleteTemplate).not.toHaveBeenCalled();
  });

  it("archives or unarchives according to the current state", async () => {
    h.archiveTemplate.mockImplementation(ok());
    const { result } = renderHook(() => useTemplateActions());
    await act(async () => {
      await result.current.handleArchive(tpl);
    });
    expect(global.confirm).toHaveBeenLastCalledWith('archive "Welcome"?');
    expect(h.toast.success).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.handleArchive({ ...tpl, isArchived: true });
    });
    expect(global.confirm).toHaveBeenLastCalledWith('unarchive "Welcome"?');
    expect(h.toast.success).toHaveBeenCalledTimes(2);
    expect(result.current.archivingId).toBeNull();
  });

  // The success toast reads "archived" / "unarchived"
  test("uses correct English in the archive success toast", async () => {
    h.archiveTemplate.mockImplementation(ok());
    const { result } = renderHook(() => useTemplateActions());
    await act(async () => {
      await result.current.handleArchive(tpl);
    });
    expect(h.toast.success).toHaveBeenLastCalledWith('"Welcome" archived');
    await act(async () => {
      await result.current.handleArchive({ ...tpl, isArchived: true });
    });
    expect(h.toast.success).toHaveBeenLastCalledWith('"Welcome" unarchived');
  });

  it("reports archive failures using the server message or a default", async () => {
    const { result } = renderHook(() => useTemplateActions());
    h.archiveTemplate.mockImplementation(fail({ data: "In use" }));
    await act(async () => {
      await result.current.handleArchive(tpl);
    });
    expect(h.toast.error).toHaveBeenLastCalledWith("In use");
    h.archiveTemplate.mockImplementation(fail({}));
    await act(async () => {
      await result.current.handleArchive(tpl);
    });
    expect(h.toast.error).toHaveBeenLastCalledWith("Failed to archive template");
    expect(result.current.archivingId).toBeNull();

    vi.stubGlobal("confirm", vi.fn(() => false));
    h.archiveTemplate.mockClear();
    await act(async () => {
      await result.current.handleArchive(tpl);
    });
    expect(h.archiveTemplate).not.toHaveBeenCalled();
  });
});

describe("useLeadsExport", () => {
  const filters = { search: "bob", source: "Website" };

  it("exports all leads as Excel when nothing is selected", async () => {
    h.exportLeads.mockImplementation(ok({ success: true }));
    const { result } = renderHook(() => useLeadsExport([], new Set(), filters));
    await act(async () => {
      await result.current.exportExcel();
    });
    expect(h.exportLeads).toHaveBeenCalledWith({ format: "xlsx", leadIds: undefined, search: "bob", source: "Website" });
    expect(h.toast.success).toHaveBeenCalledWith("Exported all leads as Excel");
  });

  it("exports only the selected leads as CSV", async () => {
    h.exportLeads.mockImplementation(ok({ success: true }));
    const { result } = renderHook(() => useLeadsExport([], new Set(["a", "b"]), filters));
    await act(async () => {
      await result.current.exportCSV();
    });
    expect(h.exportLeads).toHaveBeenCalledWith({ format: "csv", leadIds: ["a", "b"], search: "bob", source: "Website" });
    expect(h.toast.success).toHaveBeenCalledWith("Exported 2 leads as CSV");
  });

  it("does not announce success when the server says it did not succeed", async () => {
    h.exportLeads.mockImplementation(ok({ success: false }));
    const { result } = renderHook(() => useLeadsExport([], new Set(["a"]), filters));
    await act(async () => {
      await result.current.exportExcel();
      await result.current.exportCSV();
    });
    expect(h.toast.success).not.toHaveBeenCalled();
    expect(h.toast.error).not.toHaveBeenCalled();
  });

  it("surfaces the server error or a default for each format", async () => {
    const { result } = renderHook(() => useLeadsExport([], new Set(), filters));
    h.exportLeads.mockImplementation(fail({ data: "Forbidden" }));
    await act(async () => {
      await result.current.exportExcel();
      await result.current.exportCSV();
    });
    expect(h.toast.error).toHaveBeenNthCalledWith(1, "Forbidden");
    expect(h.toast.error).toHaveBeenNthCalledWith(2, "Forbidden");
    h.exportLeads.mockImplementation(fail({}));
    await act(async () => {
      await result.current.exportExcel();
      await result.current.exportCSV();
    });
    expect(h.toast.error).toHaveBeenNthCalledWith(3, "Failed to export as Excel");
    expect(h.toast.error).toHaveBeenNthCalledWith(4, "Failed to export as CSV");
  });
});

describe("useLeadAssignment", () => {
  it("assigns a member, toasts and refreshes", async () => {
    h.assignLead.mockResolvedValue(undefined);
    const refresh = vi.fn();
    const { result } = renderHook(() => useLeadAssignment("L1", null, refresh));
    await act(async () => {
      await result.current.handleAssign("M1");
    });
    expect(h.assignLead).toHaveBeenCalledWith("L1", "M1");
    expect(h.toast.success).toHaveBeenCalledWith("Member assigned successfully");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("unassigns with null and uses the matching message", async () => {
    h.assignLead.mockResolvedValue(undefined);
    const refresh = vi.fn();
    const { result } = renderHook(() => useLeadAssignment("L1", null, refresh));
    await act(async () => {
      await result.current.handleAssign(null);
    });
    expect(h.assignLead).toHaveBeenCalledWith("L1", null);
    expect(h.toast.success).toHaveBeenCalledWith("Member unassigned successfully");
  });

  it("toasts and rethrows on failure without refreshing", async () => {
    const err = new Error("Not allowed");
    h.assignLead.mockRejectedValue(err);
    const refresh = vi.fn();
    const { result } = renderHook(() => useLeadAssignment("L1", null, refresh));
    await expect(result.current.handleAssign("M1")).rejects.toBe(err);
    expect(h.toast.error).toHaveBeenCalledWith("Not allowed");
    expect(refresh).not.toHaveBeenCalled();

    h.assignLead.mockRejectedValue(new Error(""));
    await expect(result.current.handleAssign("M1")).rejects.toThrow();
    expect(h.toast.error).toHaveBeenLastCalledWith("Failed to assign member");
  });
});

describe("useEmailList", () => {
  it("queries page 1 with no search by default and exposes empty meta", () => {
    const { result } = renderHook(() => useEmailList());
    expect(h.logsArgs).toHaveBeenCalledWith({ page: 1, limit: 10, search: undefined });
    expect(result.current.logs).toEqual([]);
    expect(result.current.meta).toEqual({ totalItems: 0, itemCount: 0, itemsPerPage: 10, totalPages: 1, currentPage: 1 });
    expect(result.current.page).toBe(1);
    expect(result.current.search).toBe("");
  });

  it("reads page/search from the URL and returns server data", () => {
    h.params = new URLSearchParams("page=3&search=bob");
    h.logsQuery = {
      data: { data: { data: [{ id: "l1" }], meta: { totalItems: 21, itemCount: 1, itemsPerPage: 10, totalPages: 3, currentPage: 3 } } },
      isLoading: true,
      isFetching: true,
    };
    const { result } = renderHook(() => useEmailList());
    expect(h.logsArgs).toHaveBeenCalledWith({ page: 3, limit: 10, search: "bob" });
    expect(result.current.logs).toEqual([{ id: "l1" }]);
    expect(result.current.meta.totalItems).toBe(21);
    expect(result.current.isLoading).toBe(true);
    expect(result.current.isFetching).toBe(true);
  });

  it("falls back to page 1 for a non-numeric page", () => {
    h.params = new URLSearchParams("page=abc");
    const { result } = renderHook(() => useEmailList());
    expect(result.current.page).toBe(1);
  });

  it("setSearch resets the page; setPage keeps the search; empty search clears the param", () => {
    h.params = new URLSearchParams("page=3&search=bob");
    const { result } = renderHook(() => useEmailList());
    result.current.setSearch("alice");
    expect(h.push).toHaveBeenLastCalledWith("/marketing/email-list?search=alice");
    result.current.setSearch("");
    expect(h.push).toHaveBeenLastCalledWith("/marketing/email-list?");
    result.current.setPage(4);
    expect(h.push).toHaveBeenLastCalledWith("/marketing/email-list?page=4&search=bob");
  });

  it("deletes a log and reports success or failure", async () => {
    h.deleteLog.mockImplementation(ok());
    const { result } = renderHook(() => useEmailList());
    await act(async () => {
      await result.current.handleDelete({ id: "l1" });
    });
    expect(h.deleteLog).toHaveBeenCalledWith("l1");
    expect(h.toast.success).toHaveBeenCalledWith("Email log deleted");
    h.deleteLog.mockImplementation(fail(new Error("x")));
    await act(async () => {
      await result.current.handleDelete({ id: "l2" });
    });
    expect(h.toast.error).toHaveBeenCalledWith("Failed to delete email log");
  });
});

describe("useCampaignCreation", () => {
  function setup() {
    const store = configureStore({ reducer: { campaignCreation } });
    const wrapper = ({ children }: { children: React.ReactNode }) => <Provider store={store}>{children}</Provider>;
    return { store, ...renderHook(() => useCampaignCreation(), { wrapper }) };
  }

  it("exposes the slice state and dispatches every action into the store", () => {
    const { result, store } = setup();
    expect(result.current.campaignName).toBe("");
    act(() => {
      result.current.setCampaignName("Spring");
      result.current.setTags(["a"]);
      result.current.addTag("b");
      result.current.addTag("b");
      result.current.removeTag("a");
      result.current.setTagInput("typed");
      result.current.setSelectedTemplateName("Tpl");
      result.current.setTemplateId("t1");
      result.current.setSelectedGroup("g1", "VIPs");
      result.current.setSubject("Hi", "Prev");
    });
    const s = store.getState().campaignCreation;
    expect(s).toMatchObject({
      campaignName: "Spring",
      tags: ["b"],
      tagInput: "typed",
      selectedTemplateName: "Tpl",
      templateId: "t1",
      selectedGroupId: "g1",
      selectedGroupName: "VIPs",
      subject: "Hi",
      previewText: "Prev",
    });
    expect(result.current.campaignName).toBe("Spring");
    expect(s.filled).toEqual({ recipients: true, subject: true, design: true });

    act(() => result.current.setDesignFilled(false));
    expect(store.getState().campaignCreation.designFilled).toBe(false);
  });

  it("restoreDraft merges a draft and reset clears everything", () => {
    const { result, store } = setup();
    act(() => result.current.restoreDraft({ campaignName: "Draft", isEdit: true }));
    expect(store.getState().campaignCreation).toMatchObject({ campaignName: "Draft", isEdit: false });
    act(() => result.current.reset());
    expect(store.getState().campaignCreation.campaignName).toBe("");
  });
});

describe("useHeroBackgroundImage", () => {
  it("starts with the given url and updates it manually", () => {
    const { result } = renderHook(() => useHeroBackgroundImage("/a.png", vi.fn(), vi.fn()));
    expect(result.current.imageUrl).toBe("/a.png");
    act(() => result.current.setImageUrl("/b.png"));
    expect(result.current.imageUrl).toBe("/b.png");
  });

  it("uploads, stores the returned url and saves it", async () => {
    const upload = vi.fn().mockResolvedValue("/uploaded.png");
    const save = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useHeroBackgroundImage(undefined, upload, save));
    expect(result.current.imageUrl).toBeUndefined();
    const file = new File(["x"], "x.png");
    let out: string | undefined;
    await act(async () => {
      out = await result.current.handleImageUpload(file);
    });
    expect(upload).toHaveBeenCalledWith(file);
    expect(save).toHaveBeenCalledWith({ backgroundImageUrl: "/uploaded.png" });
    expect(out).toBe("/uploaded.png");
    expect(result.current.imageUrl).toBe("/uploaded.png");
  });

  it("does not save when the upload fails", async () => {
    const upload = vi.fn().mockRejectedValue(new Error("fail"));
    const save = vi.fn();
    const { result } = renderHook(() => useHeroBackgroundImage("/a.png", upload, save));
    await act(async () => {
      await expect(result.current.handleImageUpload(new File(["x"], "x.png"))).rejects.toThrow("fail");
    });
    expect(save).not.toHaveBeenCalled();
    expect(result.current.imageUrl).toBe("/a.png");
  });
});

describe("useActivityLog", () => {
  it("queries page 1/limit 10 with no filters and handles an empty response", () => {
    const { result } = renderHook(() => useActivityLog());
    expect(h.activityArgs).toHaveBeenCalledWith({
      page: 1,
      limit: 10,
      search: undefined,
      action: undefined,
      timeRange: undefined,
    });
    expect(result.current.logs).toEqual([]);
    expect(result.current.totalCount).toBe(0);
    expect(result.current.totalPages).toBe(0);
    expect(result.current.hasNext).toBe(false);
    expect(result.current.hasPrevious).toBe(false);
    expect(result.current.currentPage).toBe(1);
  });

  it("honours custom initial page and limit and derives paging from meta", () => {
    h.activity = {
      data: { data: [{ id: "1" }], meta: { total_count: 25, total_pages: 3, has_next: true, has_previous: true } },
      isLoading: false,
      error: undefined,
      refetch: vi.fn(),
    };
    const { result } = renderHook(() => useActivityLog(2, 5));
    expect(h.activityArgs).toHaveBeenCalledWith(expect.objectContaining({ page: 2, limit: 5 }));
    expect(result.current).toMatchObject({ totalCount: 25, totalPages: 3, hasNext: true, hasPrevious: true });
    expect(result.current.logs).toEqual([{ id: "1" }]);
  });

  it("derives paging flags itself when the server omits them", () => {
    h.activity = { data: { data: [{ id: "1" }], meta: { total_count: 3 } }, isLoading: false, error: undefined, refetch: vi.fn() };
    const { result } = renderHook(() => useActivityLog(1, 10));
    expect(result.current.totalPages).toBe(1);
    expect(result.current.hasNext).toBe(false);
    expect(result.current.hasPrevious).toBe(false);
    act(() => result.current.setPage(2));
    expect(result.current.currentPage).toBe(2);
    expect(result.current.hasPrevious).toBe(true);
    act(() => result.current.setLimit(50));
    expect(h.activityArgs).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 50 }));
  });

  it("debounces search by 350ms, trims it, passes active filters and resets to page 1", () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useActivityLog(3, 10));
      expect(result.current.currentPage).toBe(3);
      act(() => result.current.filters.setSearch("  bob  "));
      act(() => {
        vi.advanceTimersByTime(349);
      });
      expect(h.activityArgs).not.toHaveBeenCalledWith(expect.objectContaining({ search: "bob" }));
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(h.activityArgs).toHaveBeenLastCalledWith(expect.objectContaining({ search: "bob", page: 1 }));
      expect(result.current.currentPage).toBe(1);

      act(() => result.current.setPage(4));
      act(() => result.current.filters.setAction("delete"));
      act(() => result.current.filters.setTimeRange("Today"));
      expect(result.current.currentPage).toBe(1);
      expect(h.activityArgs).toHaveBeenLastCalledWith(
        expect.objectContaining({ action: "delete", timeRange: "Today", page: 1 }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("treats a whitespace-only search as no search and passes loading/error/refetch through", () => {
    const err = { status: 500 };
    h.activity = { data: undefined, isLoading: true, error: err, refetch: vi.fn() };
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useActivityLog());
      act(() => result.current.filters.setSearch("   "));
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(h.activityArgs).toHaveBeenLastCalledWith(expect.objectContaining({ search: undefined }));
      expect(result.current.isLoading).toBe(true);
      expect(result.current.error).toBe(err);
      expect(result.current.refetch).toBe(h.activity.refetch);
    } finally {
      vi.useRealTimers();
    }
  });
});
