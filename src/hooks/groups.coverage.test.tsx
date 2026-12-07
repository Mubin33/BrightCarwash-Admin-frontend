// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  push: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
  apiFetch: vi.fn(),
  updateStage: vi.fn(),
  disconnect: vi.fn(),
  axiosGet: vi.fn(),
  token: "tok" as string | null,
  groupsQuery: { data: undefined as any, refetch: vi.fn(), isLoading: false },
  groupsArgs: vi.fn(),
  leadsQuery: { data: undefined as any, refetch: vi.fn() },
  getStages: vi.fn(),
  groupsData: {} as any,
  groupActions: {} as any,
  groupActionsArgs: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push }) }));
vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("@/lib/api-fetch", () => ({ apiFetch: (...a: unknown[]) => h.apiFetch(...a) }));
vi.mock("@/lib/auth-client", () => ({ getAccessToken: () => h.token }));
vi.mock("@/lib/axios-instance", () => ({ default: { get: (...a: unknown[]) => h.axiosGet(...a) } }));
vi.mock("@/services/stage.service", () => ({ getStages: () => h.getStages() }));
vi.mock("@/services/leads.api", () => ({
  useUpdateLeadStageMutation: () => [h.updateStage],
  useDisconnectLeadsFromGroupMutation: () => [h.disconnect],
  useGetLeadGroupsQuery: (args: unknown) => {
    h.groupsArgs(args);
    return h.groupsQuery;
  },
  useGetLeadsQuery: () => h.leadsQuery,
}));
vi.mock("@/hooks/useGroupsData", () => ({ useGroupsData: () => h.groupsData }));
vi.mock("@/hooks/useGroupActions", () => ({
  useGroupActions: (args: unknown) => {
    h.groupActionsArgs(args);
    return h.groupActions;
  },
}));

import { useGroupsContent } from "./useGroupsContent";

// useGroupActions / useGroupsData are mocked for useGroupsContent only. Vitest mocks by resolved file,
// so a relative import would get the mock too; load the real implementations with importActual.
const { useGroupActions: realUseGroupActions } =
  await vi.importActual<typeof import("./useGroupActions")>("./useGroupActions");
const { useGroupsData: realUseGroupsData } =
  await vi.importActual<typeof import("./useGroupsData")>("./useGroupsData");
const unwrapOk = () => ({ unwrap: () => Promise.resolve({}) });
const unwrapFail = () => ({ unwrap: () => Promise.reject(new Error("x")) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.token = "tok";
  h.groupsQuery = { data: undefined, refetch: vi.fn(), isLoading: false };
  h.leadsQuery = { data: undefined, refetch: vi.fn() };
  h.getStages.mockResolvedValue([{ id: "s1", name: "New Lead", color: "#000", icon: null }]);
});
afterEach(() => vi.restoreAllMocks());

describe("useGroupActions", () => {
  function setup(over: Record<string, unknown> = {}) {
    const args = {
      refetch: vi.fn().mockResolvedValue(undefined),
      refetchLeads: vi.fn().mockResolvedValue(undefined),
      fetchGroupLeads: vi.fn().mockResolvedValue(undefined),
      updateLeadStageOptimistic: vi.fn(),
      removeLeadOptimistic: vi.fn(),
      addLeadToGroupOptimistic: vi.fn(),
      ...over,
    };
    return { args, ...renderHook(() => realUseGroupActions(args as any)) };
  }

  it("exposes the router and aliases handleRemoveLeadFromGroup to handleDeleteLead", () => {
    const { result } = setup();
    result.current.router.push("/x");
    expect(h.push).toHaveBeenCalledWith("/x");
    expect(result.current.handleRemoveLeadFromGroup).toBe(result.current.handleDeleteLead);
  });

  it("changes a stage optimistically, saves, toasts and refetches leads", async () => {
    h.updateStage.mockReturnValue(unwrapOk());
    const { result, args } = setup();
    await act(async () => {
      await result.current.handleStageChange("L1", "Contracted");
    });
    expect(args.updateLeadStageOptimistic).toHaveBeenCalledWith("L1", "Contracted");
    expect(h.updateStage).toHaveBeenCalledWith({ id: "L1", stageName: "Contracted" });
    expect(h.toast.success).toHaveBeenCalledWith("Stage updated");
    expect(args.refetchLeads).toHaveBeenCalledTimes(1);
  });

  it("reports a failed stage change and still refetches to undo the optimistic change", async () => {
    h.updateStage.mockReturnValue(unwrapFail());
    const { result, args } = setup();
    await act(async () => {
      await result.current.handleStageChange("L1", "Lost");
    });
    expect(h.toast.error).toHaveBeenCalledWith("Failed to update stage");
    expect(args.refetchLeads).toHaveBeenCalledTimes(1);
  });

  it("removes a lead from a group by ids, with a named toast", async () => {
    h.disconnect.mockReturnValue(unwrapOk());
    const { result, args } = setup();
    await act(async () => {
      await result.current.handleDeleteLead("G1", "L1", "Bob");
    });
    expect(args.removeLeadOptimistic).toHaveBeenCalledWith("G1", "L1");
    expect(h.disconnect).toHaveBeenCalledWith({ groupId: "G1", leadIds: ["L1"] });
    expect(h.toast.success).toHaveBeenCalledWith("Bob removed from group");
    expect(args.refetch).toHaveBeenCalled();
    expect(args.fetchGroupLeads).toHaveBeenCalledWith("G1", true);
  });

  it("uses a generic toast when no lead name is known", async () => {
    h.disconnect.mockReturnValue(unwrapOk());
    const { result } = setup({ removeLeadOptimistic: undefined });
    await act(async () => {
      await result.current.handleDeleteLead("G1", "L1");
    });
    expect(h.toast.success).toHaveBeenCalledWith("Lead removed from group");
  });

  it("accepts a lead object as the first argument", async () => {
    h.disconnect.mockReturnValue(unwrapOk());
    const { result } = setup();
    await act(async () => {
      await result.current.handleDeleteLead({ id: "L9", name: "Obj" } as any);
    });
    // no group id can be derived from a lead object: nothing is sent
    expect(h.disconnect).not.toHaveBeenCalled();
  });

  it("ignores calls missing a group or lead id", async () => {
    const { result, args } = setup();
    await act(async () => {
      await result.current.handleDeleteLead("", "L1");
      await result.current.handleDeleteLead("G1");
    });
    expect(h.disconnect).not.toHaveBeenCalled();
    expect(args.removeLeadOptimistic).not.toHaveBeenCalled();
  });

  it("reports a failed disconnect and refreshes the group's leads", async () => {
    h.disconnect.mockReturnValue(unwrapFail());
    const { result, args } = setup();
    await act(async () => {
      await result.current.handleDeleteLead("G1", "L1");
    });
    expect(h.toast.error).toHaveBeenCalledWith("Failed to remove lead from group");
    expect(args.fetchGroupLeads).toHaveBeenCalledWith("G1", true);
    expect(args.refetch).not.toHaveBeenCalled();
  });

  it("deletes a group via DELETE and refetches", async () => {
    h.apiFetch.mockResolvedValue({ ok: true });
    const { result, args } = setup();
    await act(async () => {
      await result.current.handleDeleteGroup("G1");
    });
    expect(h.apiFetch).toHaveBeenCalledWith("/admin/lead-groups/G1", { method: "DELETE" });
    expect(h.toast.success).toHaveBeenCalledWith("Group deleted");
    expect(args.refetch).toHaveBeenCalled();
  });

  it("reports a failed group delete (HTTP error or exception) without refetching", async () => {
    const { result, args } = setup();
    h.apiFetch.mockResolvedValue({ ok: false });
    await act(async () => {
      await result.current.handleDeleteGroup("G1");
    });
    h.apiFetch.mockRejectedValue(new Error("net"));
    await act(async () => {
      await result.current.handleDeleteGroup("G1");
    });
    expect(h.toast.error).toHaveBeenCalledTimes(2);
    expect(h.toast.error).toHaveBeenCalledWith("Failed to delete group");
    expect(args.refetch).not.toHaveBeenCalled();
  });

  it("connects a lead to a group and refreshes everything", async () => {
    h.apiFetch.mockResolvedValue({ ok: true });
    const { result, args } = setup();
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.handleAddLeadToGroup("G1", "L1", { id: "L1" } as any);
    });
    expect(ok).toBe(true);
    const [url, init] = h.apiFetch.mock.calls[0];
    expect(url).toBe("/admin/lead-groups/connect-leads");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ groupId: "G1", leadIds: ["L1"] });
    expect(h.toast.success).toHaveBeenCalledWith("Lead added to group");
    expect(args.fetchGroupLeads).toHaveBeenCalledWith("G1", true);
    expect(args.refetch).toHaveBeenCalled();
    expect(args.refetchLeads).toHaveBeenCalled();
  });

  it("returns false and reports an error when connecting fails", async () => {
    h.apiFetch.mockResolvedValue({ ok: false });
    const { result, args } = setup();
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.handleAddLeadToGroup("G1", "L1");
    });
    expect(ok).toBe(false);
    expect(h.toast.error).toHaveBeenCalledWith("Failed to add lead to group");
    expect(args.fetchGroupLeads).toHaveBeenCalledWith("G1", true);
    expect(args.refetch).not.toHaveBeenCalled();
  });
});

describe("useGroupsData", () => {
  const apiLead = {
    id: "L1",
    name: "Bob",
    email: "bob@example.com",
    phone: "555",
    service: "Wash",
    vehicle: "Car",
    source: "Web",
    priority: "HIGH",
    deposit_status: "PAID",
    stage_id: "S1",
    stage: { name: "Post Lead", icon: "ic" },
    assigned_to_id: "U1",
    notes: ["n"],
    created_at: "2026-06-14T10:00:00Z",
  };
  const meta = { totalItems: 1, itemCount: 1, itemsPerPage: 10, totalPages: 1, currentPage: 1, hasNextPage: false, hasPreviousPage: false };

  it("builds groups from the API response plus optimistic groups, with lead ids and counts", () => {
    h.groupsQuery = {
      data: { groups: [{ id: "G1", name: "A", _count: { leads: 3 } }, { id: "G2", name: "B" }], meta: { totalItems: 7, totalPages: 2 } },
      refetch: vi.fn(),
      isLoading: true,
    };
    const { result } = renderHook(() => realUseGroupsData());
    expect(h.groupsArgs).toHaveBeenCalledWith({ page: 1, limit: 5, search: undefined });
    expect(result.current.groups).toEqual([
      { id: "G1", name: "A", leadIds: [], _count: { leads: 3 } },
      { id: "G2", name: "B", leadIds: [], _count: { leads: 0 } },
    ]);
    expect(result.current.totalItems).toBe(7);
    expect(result.current.totalPages).toBe(2);
    expect(result.current.currentLimit).toBe(2);
    expect(result.current.isPageLoading).toBe(true);
    expect(result.current.isLoading).toBe(true);

    act(() => result.current.addGroupOptimistic({ id: "tmp", name: "T" } as any));
    expect(result.current.groups.map((g) => g.id)).toEqual(["G1", "G2", "tmp"]);
    act(() => result.current.removeOptimisticGroup("tmp"));
    expect(result.current.groups.map((g) => g.id)).toEqual(["G1", "G2"]);
  });

  it("defaults totals when there is no data and passes search and page to the query", () => {
    const { result } = renderHook(() => realUseGroupsData());
    expect(result.current.groups).toEqual([]);
    expect(result.current.totalItems).toBe(0);
    expect(result.current.totalPages).toBe(1);
    act(() => {
      result.current.setSearchQuery("vip");
      result.current.setCurrentPage(2);
    });
    expect(h.groupsArgs).toHaveBeenLastCalledWith({ page: 2, limit: 5, search: "vip" });
    expect(result.current.refetch).toBe(h.groupsQuery.refetch);
  });

  it("fetches a group's leads, maps API fields and stores pagination", async () => {
    h.axiosGet.mockResolvedValue({ data: { data: { leads: [apiLead], meta } } });
    h.groupsQuery = { data: { groups: [{ id: "G/1", name: "A" }] }, refetch: vi.fn(), isLoading: false };
    const { result } = renderHook(() => realUseGroupsData());
    let out: any[] = [];
    await act(async () => {
      out = (await result.current.fetchGroupLeads("G/1")) as any[];
    });
    expect(h.axiosGet).toHaveBeenCalledWith("/admin/lead-groups/G%2F1/leads", { params: { page: 1, limit: 10 } });
    expect(out[0]).toEqual({
      id: "L1",
      name: "Bob",
      email: "bob@example.com",
      phone: "555",
      avatar: "/images/avatar-placeholder.png",
      service: "Wash",
      vehicle: "Car",
      source: "Web",
      priority: "HIGH",
      deposit: 0,
      depositStatus: "PAID",
      stage: "post_lead",
      stageId: "S1",
      stageIcon: "ic",
      assignedToId: "U1",
      notes: ["n"],
      date: "2026-06-14",
    });
    expect(result.current.leads).toHaveLength(1);
    expect(result.current.groupLeads).toBe(result.current.leads);
    expect(result.current.groupLeadPagination["G/1"]).toEqual(meta);
    expect(result.current.groups[0].leadIds).toEqual(["L1"]);
  });

  it("applies safe defaults for a sparse API lead", async () => {
    h.axiosGet.mockResolvedValue({ data: { data: { leads: [{ id: "L2" }] } } });
    const { result } = renderHook(() => realUseGroupsData());
    await act(async () => {
      await result.current.fetchGroupLeads("G1");
    });
    expect(result.current.leads[0]).toMatchObject({
      id: "L2",
      name: "",
      email: "",
      phone: "",
      priority: "MEDIUM",
      depositStatus: "NONE",
      stage: "new",
      stageId: "",
      stageIcon: null,
      assignedToId: null,
      notes: [],
      date: "",
    });
    expect(result.current.groupLeadPagination).toEqual({});
  });

  it("tolerates a missing leads payload", async () => {
    h.axiosGet.mockResolvedValue({ data: {} });
    const { result } = renderHook(() => realUseGroupsData());
    let out: unknown;
    await act(async () => {
      out = await result.current.fetchGroupLeads("G1");
    });
    expect(out).toEqual([]);
  });

  it("asks the user to log in and fetches nothing without an access token", async () => {
    h.token = null;
    const { result } = renderHook(() => realUseGroupsData());
    let out: unknown;
    await act(async () => {
      out = await result.current.fetchGroupLeads("G1");
    });
    expect(out).toEqual([]);
    expect(h.toast.error).toHaveBeenCalledWith("Please login");
    expect(h.axiosGet).not.toHaveBeenCalled();
  });

  it("returns [] and logs on a request error", async () => {
    h.axiosGet.mockRejectedValue(new Error("500"));
    const { result } = renderHook(() => realUseGroupsData());
    let out: unknown;
    await act(async () => {
      out = await result.current.fetchGroupLeads("G1");
    });
    expect(out).toEqual([]);
    expect(console.error).toHaveBeenCalled();
  });

  it("serves a cached page without refetching, unless forced or the page/limit differs", async () => {
    h.axiosGet.mockResolvedValue({ data: { data: { leads: [apiLead], meta: { ...meta, currentPage: 1, itemsPerPage: 10 } } } });
    const { result } = renderHook(() => realUseGroupsData());
    await act(async () => {
      await result.current.fetchGroupLeads("G1");
    });
    await waitFor(() => expect(result.current.groupLeadPagination.G1).toBeDefined());
    expect(h.axiosGet).toHaveBeenCalledTimes(1);
    let cached: any[] = [];
    await act(async () => {
      cached = (await result.current.fetchGroupLeads("G1", 1, 10)) as any[];
    });
    expect(cached).toHaveLength(1);
    expect(h.axiosGet).toHaveBeenCalledTimes(1);
    await act(async () => {
      await result.current.fetchGroupLeads("G1", true);
    });
    expect(h.axiosGet).toHaveBeenCalledTimes(2);
    await act(async () => {
      await result.current.fetchGroupLeads("G1", 2, 10);
    });
    expect(h.axiosGet).toHaveBeenLastCalledWith("/admin/lead-groups/G1/leads", { params: { page: 2, limit: 10 } });
    await act(async () => {
      await result.current.fetchGroupLeads("G1", 1, 10, true);
    });
    expect(h.axiosGet).toHaveBeenCalledTimes(4);
  });

  it("does not start a second concurrent fetch for the same group unless forced", async () => {
    let resolve!: (v: unknown) => void;
    h.axiosGet.mockImplementation(() => new Promise((r) => (resolve = r)));
    const { result } = renderHook(() => realUseGroupsData());
    let first!: Promise<unknown>;
    act(() => {
      first = result.current.fetchGroupLeads("G1") as Promise<unknown>;
    });
    await waitFor(() => expect(h.axiosGet).toHaveBeenCalledTimes(1));
    let second: unknown;
    await act(async () => {
      second = await result.current.fetchGroupLeads("G1");
    });
    expect(second).toEqual([]);
    expect(h.axiosGet).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve({ data: { data: { leads: [apiLead] } } });
      await first;
    });
    expect(result.current.leads).toHaveLength(1);
  });

  describe("optimistic updates", () => {
    async function loaded() {
      h.axiosGet.mockImplementation((url: string) =>
        Promise.resolve({
          data: {
            data: {
              leads: url.includes("G1") ? [apiLead, { ...apiLead, id: "L2" }] : [{ ...apiLead }],
            },
          },
        }),
      );
      const hook = renderHook(() => realUseGroupsData());
      await act(async () => {
        await hook.result.current.fetchGroupLeads("G1");
        await hook.result.current.fetchGroupLeads("G2");
      });
      return hook;
    }

    it("adds a lead to a group once, ignoring duplicates", async () => {
      const { result } = await loaded();
      act(() => result.current.addLeadToGroupOptimistic("G1", { id: "L3" } as any));
      act(() => result.current.addLeadToGroupOptimistic("G1", { id: "L3" } as any));
      act(() => result.current.addLeadToGroupOptimistic("G9", { id: "L4" } as any));
      expect(result.current.leads.map((l) => l.id).sort()).toEqual(["L1", "L2", "L3", "L4"]);
    });

    it("updates a lead's stage in every group that holds it", async () => {
      const { result } = await loaded();
      act(() => result.current.updateLeadStageOptimistic("L1", "lost"));
      expect(result.current.leads.find((l) => l.id === "L1")?.stage).toBe("lost");
      expect(result.current.leads.find((l) => l.id === "L2")?.stage).toBe("post_lead");
    });

    it("removes a lead from one group only, or from every group when only a lead id is given", async () => {
      h.groupsQuery = {
        data: { groups: [{ id: "G1", name: "A" }, { id: "G2", name: "B" }] },
        refetch: vi.fn(),
        isLoading: false,
      };
      const { result } = await loaded();
      const idsOf = (groupId: string) => result.current.groups.find((g) => g.id === groupId)?.leadIds;
      expect(idsOf("G1")).toEqual(["L1", "L2"]);
      expect(idsOf("G2")).toEqual(["L1"]);

      // One group: L1 leaves G1 but stays in G2, and the group itself is kept.
      act(() => result.current.removeLeadOptimistic("G1", "L1"));
      expect(idsOf("G1")).toEqual(["L2"]);
      expect(idsOf("G2")).toEqual(["L1"]);

      // Lead id only: L1 leaves every group.
      act(() => result.current.removeLeadOptimistic("L1"));
      expect(idsOf("G1")).toEqual(["L2"]);
      expect(idsOf("G2")).toEqual([]);

      // A group that was never loaded changes nothing.
      act(() => result.current.removeLeadOptimistic("NOGROUP", "L2"));
      expect(idsOf("G1")).toEqual(["L2"]);
      expect(result.current.leads.map((l) => l.id)).toEqual(["L2"]);
    });
  });
});

describe("useGroupsContent", () => {
  const fetchGroupLeads = vi.fn();
  const addGroupOptimistic = vi.fn();
  const handleAddLeadToGroup = vi.fn();

  beforeEach(() => {
    h.groupsData = {
      groups: [{ id: "G1", name: "A", leadIds: [] }],
      leads: [{ id: "L1" }],
      isPageLoading: false,
      isLoading: false,
      refetch: vi.fn().mockResolvedValue(undefined),
      fetchGroupLeads,
      addGroupOptimistic,
      addLeadToGroupOptimistic: vi.fn(),
      updateLeadStageOptimistic: vi.fn(),
      removeLeadOptimistic: vi.fn(),
    };
    h.groupActions = {
      handleStageChange: vi.fn(),
      handleDeleteLead: vi.fn(),
      handleDeleteGroup: vi.fn(),
      handleAddLeadToGroup,
    };
    h.leadsQuery = { data: { data: [{ id: "L1", name: "Bob" }] }, refetch: vi.fn().mockResolvedValue(undefined) };
  });

  it("loads stages, preloads the first group's leads, and refetches while the create modal is closed", async () => {
    const { result } = renderHook(() => useGroupsContent());
    await waitFor(() => expect(result.current.stages).toHaveLength(1));
    expect(result.current.stages[0]).toMatchObject({ label: "New Lead", stageId: "s1" });
    expect(fetchGroupLeads).toHaveBeenCalledWith("G1");
    expect(h.groupsData.refetch).toHaveBeenCalled();
    expect(h.leadsQuery.refetch).toHaveBeenCalled();
    expect(result.current.allLeads).toEqual([{ id: "L1", name: "Bob" }]);
    expect(result.current.groupLeads).toBe(h.groupsData.leads);
    expect(h.groupActionsArgs).toHaveBeenCalledWith(
      expect.objectContaining({ refetch: h.groupsData.refetch, fetchGroupLeads }),
    );
  });

  // Multi-word stage names are normalised to snake_case ("New Lead" -> "new_lead") and then mapped,
  // so the "New Lead" stage gets the canonical value "new".
  it('maps the "New Lead" stage to the value "new"', async () => {
    const { result } = renderHook(() => useGroupsContent());
    await waitFor(() => expect(result.current.stages).toHaveLength(1));
    expect(result.current.stages[0].value).toBe("new");
  });

  it("does not preload while loading or when there are no groups, and tolerates no leads data", () => {
    h.groupsData.isLoading = true;
    h.leadsQuery = { data: undefined, refetch: vi.fn() };
    const a = renderHook(() => useGroupsContent());
    expect(fetchGroupLeads).not.toHaveBeenCalled();
    expect(a.result.current.allLeads).toEqual([]);
    h.groupsData.isLoading = false;
    h.groupsData.groups = [];
    renderHook(() => useGroupsContent());
    expect(fetchGroupLeads).not.toHaveBeenCalled();
  });

  it("does not refetch while the create-group modal is open", async () => {
    const { result } = renderHook(() => useGroupsContent());
    await waitFor(() => expect(result.current.stages).toHaveLength(1));
    h.groupsData.refetch.mockClear();
    act(() => result.current.setCreateGroupModalOpen(true));
    expect(h.groupsData.refetch).not.toHaveBeenCalled();
    act(() => result.current.setCreateGroupModalOpen(false));
    expect(h.groupsData.refetch).toHaveBeenCalledTimes(1);
  });

  it("adds a lead to the target group and closes the modal on success", async () => {
    handleAddLeadToGroup.mockResolvedValue(true);
    const { result } = renderHook(() => useGroupsContent());
    act(() => {
      result.current.setTargetGroupId("G1");
      result.current.setLeadModalOpen(true);
    });
    await act(async () => {
      await result.current.handleLeadAdded("L1");
    });
    expect(handleAddLeadToGroup).toHaveBeenCalledWith("G1", "L1", { id: "L1", name: "Bob" });
    expect(result.current.targetGroupId).toBeNull();
    expect(result.current.leadModalOpen).toBe(false);
  });

  it("keeps the modal open when adding fails, and does nothing without a target group", async () => {
    handleAddLeadToGroup.mockResolvedValue(false);
    const { result } = renderHook(() => useGroupsContent());
    await act(async () => {
      await result.current.handleLeadAdded("L1");
    });
    expect(handleAddLeadToGroup).not.toHaveBeenCalled();
    act(() => {
      result.current.setTargetGroupId("G1");
      result.current.setLeadModalOpen(true);
    });
    await act(async () => {
      await result.current.handleLeadAdded("unknown-lead");
    });
    expect(handleAddLeadToGroup).toHaveBeenCalledWith("G1", "unknown-lead", undefined);
    expect(result.current.targetGroupId).toBe("G1");
    expect(result.current.leadModalOpen).toBe(true);
  });

  it("adds a created group optimistically, closes the modal, toasts and resyncs", async () => {
    const { result } = renderHook(() => useGroupsContent());
    act(() => result.current.setCreateGroupModalOpen(true));
    await act(async () => {
      await result.current.handleGroupCreated({ id: "G9", name: "New", description: "d", brevoListId: 7 });
    });
    expect(addGroupOptimistic).toHaveBeenCalledWith(
      expect.objectContaining({ id: "G9", name: "New", description: "d", brevoListId: 7, _count: { leads: 0 } }),
    );
    expect(result.current.createGroupModalOpen).toBe(false);
    expect(h.toast.success).toHaveBeenCalledWith('Group "New" created');
  });

  it("uses a temporary id and empty defaults, and logs a resync failure", async () => {
    h.groupsData.refetch = vi.fn().mockRejectedValue(new Error("sync"));
    const { result } = renderHook(() => useGroupsContent());
    await act(async () => {
      await result.current.handleGroupCreated({ name: "Temp" });
    });
    const group = addGroupOptimistic.mock.calls[0][0];
    expect(group.id).toMatch(/^temp_\d+$/);
    expect(group).toMatchObject({ description: "", brevoListId: null });
    expect(console.error).toHaveBeenCalledWith("Error syncing groups:", expect.any(Error));
  });
});
