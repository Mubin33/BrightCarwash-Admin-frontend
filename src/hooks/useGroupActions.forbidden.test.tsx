// @vitest-environment jsdom
// N-64 (backend #136): connect answers 403 when any lead is outside the caller's scope.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const h = vi.hoisted(() => ({ apiFetch: vi.fn(), disconnect: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/api-fetch", () => ({ apiFetch: h.apiFetch }));
vi.mock("@/services/leads.api", () => ({
  useUpdateLeadStageMutation: () => [vi.fn()],
  useDisconnectLeadsFromGroupMutation: () => [h.disconnect],
}));

import { useGroupActions } from "./useGroupActions";

function setup() {
  const args = {
    refetch: vi.fn(),
    refetchLeads: vi.fn(),
    fetchGroupLeads: vi.fn(),
    updateLeadStageOptimistic: vi.fn(),
    removeLeadOptimistic: vi.fn(),
  };
  return { args, ...renderHook(() => useGroupActions(args)) };
}
const json = (status: number, body: unknown) => ({ ok: false, status, json: async () => body });

beforeEach(() => vi.clearAllMocks());

describe("N-64: lead-group errors show the server message", () => {
  it("shows the 403 message on connect, returns false and refreshes once without looping", async () => {
    h.apiFetch.mockResolvedValue(json(403, { message: "You do not have access to one or more of the selected leads." }));
    const { result, args } = setup();
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.handleAddLeadToGroup("G1", "L1");
    });
    expect(ok).toBe(false);
    expect(h.toast.error).toHaveBeenCalledTimes(1);
    expect(h.toast.error).toHaveBeenCalledWith("You do not have access to one or more of the selected leads.");
    expect(args.fetchGroupLeads).toHaveBeenCalledTimes(1);
    expect(h.apiFetch).toHaveBeenCalledTimes(1);
  });

  it("falls back to the generic text when the body has no message", async () => {
    h.apiFetch.mockResolvedValue(json(403, {}));
    const { result } = setup();
    await act(async () => {
      await result.current.handleAddLeadToGroup("G1", "L1");
    });
    expect(h.toast.error).toHaveBeenCalledWith("Failed to add lead to group");
  });

  it("shows the server message when disconnect is refused", async () => {
    h.disconnect.mockReturnValue({ unwrap: () => Promise.reject({ status: 403, data: "You do not have access to one or more of the selected leads." }) });
    const { result } = setup();
    await act(async () => {
      await result.current.handleDeleteLead("G1", "L1");
    });
    expect(h.toast.error).toHaveBeenCalledWith("You do not have access to one or more of the selected leads.");
  });
});
