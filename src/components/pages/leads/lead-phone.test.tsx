// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({
  createLead: vi.fn(),
  connectLeads: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("@/hooks/useLeadsData", () => ({ useLeadsData: () => ({ refreshStages: vi.fn() }) }));
vi.mock("@/services/stage.service", () => ({ getStages: vi.fn().mockResolvedValue([]) }));
vi.mock("@/components/pages/leads/CreateStageModal", () => ({ CreateStageModal: () => null }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/services/leads.api", () => ({
  useCreateLeadMutation: () => [h.createLead, { isLoading: false }],
  useGetLeadsQuery: () => ({ data: { data: [] } }),
  useLazyGetLeadsQuery: () => [() => ({ unwrap: () => Promise.resolve({ data: [] }) })],
  useConnectLeadsToGroupMutation: () => [h.connectLeads],
  useGetNonGroupLeadsQuery: () => ({ data: { data: [] }, isLoading: false }),
}));

import { AddLeadModal } from "./kanban/AddLeadModal";
import { AddGroupMemberModal } from "./groups/AddGroupMemberModal";

const stages = [{ value: "new", label: "New", color: "#0098E8", stageId: "stage-new" }];

beforeEach(() => {
  vi.clearAllMocks();
  h.createLead.mockReturnValue({ unwrap: () => Promise.resolve({ id: "lead-1" }) });
  h.connectLeads.mockReturnValue({ unwrap: () => Promise.resolve({}) });
});
afterEach(cleanup);

function type(input: Element, value: string) {
  fireEvent.change(input, { target: { value } });
}

function fillCommon(phone: string) {
  const form = document.querySelector("form")!;
  const inputs = Array.from(form.querySelectorAll("input"));
  const byType = (t: string) => inputs.filter((i) => i.type === t);
  const [name, service, vehicle, source] = byType("text");
  type(name, "Jane Doe");
  type(service, "Full Detail");
  type(vehicle, "Tesla Model 3");
  type(source, "Website");
  type(byType("email")[0], "jane@example.com");
  type(byType("tel")[0], phone);
  return form;
}

async function submitAddLead(phone: string) {
  render(<AddLeadModal isOpen onClose={vi.fn()} stages={stages} setStages={vi.fn()} />);
  const form = fillCommon(phone);
  await act(async () => {
    fireEvent.submit(form);
  });
}

async function submitGroupMember(phone: string) {
  render(<AddGroupMemberModal isOpen onClose={vi.fn()} groupId="group-1" stages={stages} />);
  fireEvent.click(screen.getByText("Create New Lead"));
  const form = fillCommon(phone);
  await act(async () => {
    fireEvent.submit(form);
  });
}

const forms = [
  ["Add Lead", submitAddLead],
  ["Add Group Member", submitGroupMember],
] as const;

describe.each(forms)("A-25: %s form phone numbers", (_name, submit) => {
  it("sends a local US number with +1, not +880", async () => {
    await submit("3125550100");
    expect(h.createLead).toHaveBeenCalledTimes(1);
    expect(h.createLead.mock.calls[0][0].phone).toBe("+13125550100");
  });

  it("drops the punctuation of a formatted US number", async () => {
    await submit(" (312) 555-0100 ");
    expect(h.createLead.mock.calls[0][0].phone).toBe("+13125550100");
  });

  it("keeps an explicitly entered international number with its own country code", async () => {
    await submit("+44 20 7946 0958");
    expect(h.createLead.mock.calls[0][0].phone).toBe("+442079460958");
  });

  it.each(["12345", "+0 123 456 789", "+1 312 555 010", "312-555-01OO"])(
    "rejects %j with a warning and sends nothing",
    async (phone) => {
      await submit(phone);
      expect(h.createLead).not.toHaveBeenCalled();
      expect(h.toast.warning).toHaveBeenCalledWith(expect.stringContaining("valid phone number"));
    },
  );

  it("shows a US placeholder, not a Bangladesh number", async () => {
    await submit("3125550100");
    const placeholder = document.querySelector("input[type=tel]")!.getAttribute("placeholder");
    expect(placeholder).toBe("(312) 555-0100");
  });
});
