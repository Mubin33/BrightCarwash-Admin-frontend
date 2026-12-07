// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, waitFor, cleanup } from "@testing-library/react";

type Attachment = { id: string; url: string; fileName: string; fileSize: number; mimeType: string };

const h = vi.hoisted(() => ({
  lead: null as unknown,
  initialLoading: false,
  notesProps: null as null | { onDownloadAttachment: (id: string) => Promise<void> },
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  download: vi.fn(),
}));

vi.mock("react-toastify", () => ({ toast: { error: h.toastError, success: h.toastSuccess } }));
vi.mock("@/lib/api-fetch", () => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/lead-attachment-download", () => ({ downloadLeadAttachment: h.download }));
vi.mock("@/hooks/useLeadDetail", () => ({
  useLeadDetail: () => ({
    lead: h.lead,
    activities: [],
    initialLoading: h.initialLoading,
    triggerRefresh: vi.fn(),
    deleteNote: vi.fn(),
  }),
}));
vi.mock("@/hooks/useLeadAssignment", () => ({ useLeadAssignment: () => ({ handleAssign: vi.fn() }) }));
vi.mock("@/services/lead-detail.service", () => ({ updateLeadDetails: vi.fn() }));
vi.mock("@/services/stage.service", () => ({ getStages: vi.fn().mockResolvedValue([]) }));
vi.mock("@/components/pages/lead-detail/LeadInfoCard", () => ({ LeadInfoCard: () => <div /> }));
vi.mock("@/components/pages/lead-detail/ActivityTimeline", () => ({ ActivityTimeline: () => <div /> }));
vi.mock("@/components/pages/lead-detail/AssignmentHistory", () => ({ AssignmentHistory: () => <div /> }));
vi.mock("@/components/pages/lead-detail/AssignMemberModal", () => ({ AssignMemberModal: () => <div /> }));
vi.mock("@/components/pages/lead-detail/LeadDetailHeader", () => ({ LeadDetailHeader: () => <div /> }));
vi.mock("@/components/pages/lead-detail/EditLeadModal", () => ({ EditLeadModal: () => <div /> }));
vi.mock("@/components/pages/lead-detail/NotesSection", () => ({
  NotesSection: (props: { onDownloadAttachment: (id: string) => Promise<void> }) => {
    h.notesProps = props;
    return <div data-testid="notes" />;
  },
}));

import { LeadDetailContent } from "./LeadDetailContent";

const attachment: Attachment = {
  id: "att-1",
  url: "https://api.example.test/files/att-1",
  fileName: "quote.pdf",
  fileSize: 10,
  mimeType: "application/pdf",
};

function renderLead(attachments: Attachment[] = [attachment]) {
  h.lead = { id: "lead-1", email: "customer@example.com", notes: [], attachments, assignedToId: null, assignedToName: null };
  render(<LeadDetailContent leadId="lead-1" />);
  return screen.getByTestId("notes");
}

describe("LeadDetailContent attachment download (N-65, backend #137)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.initialLoading = false;
    h.notesProps = null;
    h.download.mockResolvedValue(undefined);
  });
  afterEach(cleanup);

  it("downloads the attachment through the authenticated helper", async () => {
    renderLead();
    await h.notesProps!.onDownloadAttachment("att-1");

    expect(h.download).toHaveBeenCalledTimes(1);
    expect(h.download).toHaveBeenCalledWith(attachment);
    expect(h.toastError).not.toHaveBeenCalled();
  });

  it("does not open the storage URL directly when the download fails", async () => {
    h.download.mockRejectedValue(new Error("network down"));
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const appended = vi.spyOn(document.body, "appendChild");
    renderLead();

    await h.notesProps!.onDownloadAttachment("att-1");

    expect(h.toastError).toHaveBeenCalledWith("Failed to download file");
    expect(open).not.toHaveBeenCalled();
    expect(appended.mock.calls.some(([node]) => (node as HTMLElement).tagName === "A")).toBe(false);
    open.mockRestore();
    appended.mockRestore();
  });

  it("reports a file that is not on the lead without downloading anything", async () => {
    renderLead();
    await h.notesProps!.onDownloadAttachment("missing");

    expect(h.toastError).toHaveBeenCalledWith("File not found");
    expect(h.download).not.toHaveBeenCalled();
  });

  it("shows a placeholder while loading and a message when the lead is missing", async () => {
    h.initialLoading = true;
    h.lead = null;
    const { container } = render(<LeadDetailContent leadId="lead-1" />);
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
    cleanup();

    h.initialLoading = false;
    render(<LeadDetailContent leadId="lead-1" />);
    await waitFor(() => expect(screen.getByText("Lead not found")).toBeTruthy());
  });
});
