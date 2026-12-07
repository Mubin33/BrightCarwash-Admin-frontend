// @vitest-environment jsdom
// UAT 6 Nov, bug 10: creating one lead group must show one toast, not two.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

const h = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  modalProps: { current: null as null | { onGroupCreated: (g: unknown) => void } },
  addGroupOptimistic: vi.fn(),
  refetch: vi.fn(),
  onGroupModalClose: vi.fn(),
}));

vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/excel-export", () => ({ exportToExcel: vi.fn() }));
vi.mock("@/services/stage.service", () => ({ getStages: () => Promise.resolve([]) }));
vi.mock("@/services/leads.api", () => ({
  useGetLeadsQuery: () => ({ refetch: h.refetch }),
  useExportGroupLeadsMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@/hooks/useExportExcel", () => ({ useExportExcel: () => ({ handleExport: vi.fn() }) }));
vi.mock("@/hooks/useGroupActions", () => ({
  useGroupActions: () => ({
    handleStageChange: vi.fn(),
    handleDeleteLead: vi.fn(),
    handleDeleteGroup: vi.fn(),
  }),
}));
vi.mock("@/hooks/useGroupsData", () => ({
  useGroupsData: () => ({
    searchQuery: "",
    setSearchQuery: vi.fn(),
    currentPage: 1,
    setCurrentPage: vi.fn(),
    totalItems: 0,
    totalPages: 1,
    currentLimit: 10,
    groups: [],
    leads: [],
    isPageLoading: false,
    refetch: h.refetch,
    fetchGroupLeads: vi.fn(),
    groupLeadPagination: {},
    addGroupOptimistic: h.addGroupOptimistic,
    removeOptimisticGroup: vi.fn(),
    addLeadToGroupOptimistic: vi.fn(),
    updateLeadStageOptimistic: vi.fn(),
    removeLeadOptimistic: vi.fn(),
  }),
}));
vi.mock("./GroupsHeader", () => ({ GroupsHeader: () => null }));
vi.mock("./GroupsList", () => ({ GroupsList: () => null }));
vi.mock("./AddGroupMemberModal", () => ({ AddGroupMemberModal: () => null }));
vi.mock("./DeleteGroupModal", () => ({ DeleteGroupModal: () => null }));
vi.mock("./CreateGroupModal", () => ({
  CreateGroupModal: (props: { onGroupCreated: (g: unknown) => void }) => {
    h.modalProps.current = props;
    return null;
  },
}));

import { GroupsContent } from "./GroupsContent";

beforeEach(() => {
  vi.clearAllMocks();
  h.refetch.mockResolvedValue({});
  h.modalProps.current = null;
});
afterEach(cleanup);

describe("GroupsContent after a group is created", () => {
  it("adds the group and closes the modal without a second toast", async () => {
    render(<GroupsContent groupModalOpen={false} onGroupModalClose={h.onGroupModalClose} />);
    await act(async () => {
      h.modalProps.current!.onGroupCreated({ id: "g1", name: "VIP Lead" });
    });
    expect(h.addGroupOptimistic).toHaveBeenCalledWith(expect.objectContaining({ id: "g1", name: "VIP Lead" }));
    expect(h.onGroupModalClose).toHaveBeenCalled();
    // CreateGroupModal owns the one success toast ("Group ... created with N leads").
    expect(h.toast.success).not.toHaveBeenCalled();
  });
});
