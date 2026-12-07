// @vitest-environment jsdom
// Regression tests for the UAT list of 6 November 2026 (admin issues 2, 4, 5, 8 and 9).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({
  confirm: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  deleteTemplate: vi.fn(),
  deleteLead: vi.fn(),
  refetch: vi.fn(),
  columns: { current: null as null | { onDelete: (t: unknown) => unknown } },
  leadsPage: {
    data: [{ id: "l1", name: "Ada Lovelace", source: "Website" }],
    total: 1,
    totalPages: 1,
  },
}));

vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("@/components/ui/ConfirmProvider", () => ({ useConfirm: () => h.confirm }));
vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

// Templates list
vi.mock("@/services/template.api", () => ({
  useGetTemplatesQuery: () => ({
    data: { templates: [{ id: "t1", name: "Mail", editorType: "HTML" }], total: 1, totalPages: 1 },
    isLoading: false,
    error: undefined,
  }),
  useDeleteTemplateMutation: () => [h.deleteTemplate],
}));
vi.mock("@/components/pages/campaigns/create/templates/TemplatesColumns", () => ({
  createTemplatesColumns: (params: { onDelete: (t: unknown) => unknown }) => {
    h.columns.current = params;
    return [];
  },
}));
vi.mock("@/components/pages/campaigns/create/templates/TemplatesFilters", () => ({ TemplatesFilters: () => null }));
vi.mock("@/components/pages/campaigns/create/templates/TemplatePreviewModal", () => ({ TemplatePreviewModal: () => null }));
vi.mock("@/components/ui/DataTable", () => ({ DataTable: () => null }));

// Leads data
vi.mock("@/services/leads.api", () => ({
  useGetLeadsQuery: () => ({
    data: h.leadsPage,
    isLoading: false,
    isFetching: false,
    error: undefined,
    refetch: h.refetch,
  }),
  useGetLeadFilterOptionsQuery: () => ({ data: undefined }),
  useDeleteLeadMutation: () => [h.deleteLead],
  useUpdateLeadPriorityMutation: () => [vi.fn()],
  useUpdateLeadStageMutation: () => [vi.fn()],
  useReorderLeadMutation: () => [vi.fn()],
}));
vi.mock("@/services/stage.service", () => ({ getStages: () => Promise.resolve([]) }));

// Create Campaign cards
vi.mock("@/hooks/useStepTwoModals", () => ({
  useStepTwoModals: () => ({
    subjectModalOpen: false,
    recipientsModalOpen: false,
    openModal: vi.fn(),
    closeModal: vi.fn(),
  }),
}));
vi.mock("@/components/pages/campaigns/create/modals/SubjectModal", () => ({ SubjectModal: () => null }));
vi.mock("@/components/pages/campaigns/create/modals/RecipientsModal", () => ({ RecipientsModal: () => null }));
vi.mock("@/components/ui/Icon", () => ({ Icon: () => null }));

import { Pagination } from "@/components/ui/Pagination";
import { TemplatesList } from "@/components/pages/campaigns/create/templates/TemplatesList";
import { StepTwoCards } from "@/components/pages/campaigns/create/steps_cards/StepTwoCards";
import { useLeadsData } from "@/hooks/useLeadsData";

beforeEach(() => {
  vi.clearAllMocks();
  h.confirm.mockReset().mockResolvedValue(true);
  h.deleteTemplate.mockReturnValue({ unwrap: () => Promise.resolve({}) });
  h.deleteLead.mockReturnValue({ unwrap: () => Promise.resolve({}) });
  h.refetch.mockResolvedValue({});
  h.columns.current = null;
});
afterEach(cleanup);

describe("bugs 2 and 8: no pagination bar without records", () => {
  it("renders nothing when there are zero records", () => {
    const { container } = render(<Pagination currentPage={1} totalPages={1} totalItems={0} onPageChange={vi.fn()} />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByText("Page 1 of 1")).toBeNull();
  });

  it("still renders when there are records, or when the total is not supplied", () => {
    render(<Pagination currentPage={1} totalPages={3} totalItems={25} onPageChange={vi.fn()} />);
    expect(screen.getByText("Page 1 of 3")).toBeTruthy();
    cleanup();
    render(<Pagination currentPage={2} totalPages={4} onPageChange={vi.fn()} />);
    expect(screen.getByText("Page 2 of 4")).toBeTruthy();
  });
});

describe("bug 4: Create Campaign cards keep their buttons on one line", () => {
  it("anchors every card button to the bottom of an equal-height card", () => {
    render(
      <StepTwoCards
        filled={{ recipients: true, subject: true, design: true }}
        onToggle={vi.fn()}
        campaignName="Autumn promo"
        subject="A fairly long subject line that wraps onto a second line in the preview"
      />,
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(3);
    for (const button of buttons) {
      expect(button.className).toContain("mt-auto");
      expect(button.parentElement?.className).toContain("flex-col");
    }
    expect(buttons[0].parentElement?.parentElement?.className).toContain("self-stretch");
  });
});

describe("bug 5: deleting a template uses the in-app dialog", () => {
  const template = { id: "t1", name: "Mail" };

  it("confirms in the app, deletes, and shows the success toast", async () => {
    const native = vi.spyOn(window, "confirm");
    render(<TemplatesList />);
    await act(async () => {
      await h.columns.current!.onDelete(template);
    });
    expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: "Delete template", confirmLabel: "Delete" }));
    expect(native).not.toHaveBeenCalled();
    expect(h.deleteTemplate).toHaveBeenCalledWith("t1");
    expect(h.toast.success).toHaveBeenCalledWith("Template deleted successfully");
    native.mockRestore();
  });

  it("deletes nothing when the dialog is cancelled", async () => {
    h.confirm.mockResolvedValue(false);
    render(<TemplatesList />);
    await act(async () => {
      await h.columns.current!.onDelete(template);
    });
    expect(h.deleteTemplate).not.toHaveBeenCalled();
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("reports a failed delete", async () => {
    h.deleteTemplate.mockReturnValue({ unwrap: () => Promise.reject(new Error("boom")) });
    render(<TemplatesList />);
    await act(async () => {
      await h.columns.current!.onDelete(template);
    });
    expect(h.toast.error).toHaveBeenCalledWith("Failed to delete template");
  });
});

describe("bug 9: deleting a lead uses the in-app dialog", () => {
  const lead = { id: "l1", name: "Ada Lovelace" } as never;

  async function setup() {
    const hook = renderHook(() => useLeadsData());
    await act(async () => {});
    return hook;
  }

  it("confirms in the app, deletes, and shows the success toast", async () => {
    const native = vi.spyOn(window, "confirm");
    const { result } = await setup();
    await act(async () => {
      await result.current.handleDelete(lead);
    });
    expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: "Delete lead", confirmLabel: "Delete" }));
    expect(native).not.toHaveBeenCalled();
    expect(h.deleteLead).toHaveBeenCalledWith("l1");
    expect(h.toast.success).toHaveBeenCalledWith("Lead deleted successfully");
    native.mockRestore();
  });

  it("keeps the lead when the dialog is cancelled", async () => {
    h.confirm.mockResolvedValue(false);
    const { result } = await setup();
    await act(async () => {
      await result.current.handleDelete(lead);
    });
    expect(h.deleteLead).not.toHaveBeenCalled();
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("puts the lead back and reports an error when the delete fails", async () => {
    h.deleteLead.mockReturnValue({ unwrap: () => Promise.reject(new Error("boom")) });
    const { result } = await setup();
    await act(async () => {
      await result.current.handleDelete(lead);
    });
    expect(h.toast.error).toHaveBeenCalledWith("Failed to delete lead");
    expect(result.current.leads.map((l: { id: string }) => l.id)).toContain("l1");
  });
});
