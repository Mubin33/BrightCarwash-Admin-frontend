// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("@/components/ui/StageIcon", () => ({
  StageIcon: (p: { stageName: string; color: string; icon: string | null }) => (
    <span data-testid="stage-icon" data-name={p.stageName} data-color={p.color} data-icon={p.icon ?? ""} />
  ),
}));
vi.mock("@/components/pages/leads/CreateStageModal", () => ({
  CreateStageModal: (p: { isOpen: boolean; onClose: () => void; onCreated: () => void }) =>
    p.isOpen ? (
      <div data-testid="create-modal">
        <button onClick={p.onClose}>close-modal</button>
        <button onClick={p.onCreated}>created</button>
      </div>
    ) : null,
}));

import { StageDropdown, type StageOption } from "./StageDropdown";

const stages: StageOption[] = [
  { value: "new", label: "New Lead", color: "#FF0000", stageId: "s1", icon: "https://example.com/i.png" },
  { value: "post_lead", label: "Post Lead", color: "0000FF", stageId: "s2" },
  { value: "weird", label: "Weird", color: "#", stageId: "s3" },
  { value: "plain", label: "Plain", color: "", stageId: "" },
];

function mockRect(r: Partial<DOMRect>) {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}), ...r,
  } as DOMRect);
}
const portal = () => document.body.querySelector("div.shadow-lg") as HTMLElement | null;
const trigger = (c: HTMLElement) => c.querySelector("div.cursor-pointer") as HTMLElement;

beforeEach(() => {
  Object.defineProperty(window, "innerHeight", { value: 768, configurable: true, writable: true });
  Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true, writable: true });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const shown = (current: string, list: StageOption[] = stages) => {
  const { container } = render(<StageDropdown currentStage={current} stages={list} onSelect={vi.fn()} />);
  const el = trigger(container);
  const text = el.textContent;
  cleanup();
  return text;
};

describe("StageDropdown stage matching", () => {
  it.each([
    ["new", "New Lead"],
    ["NEW LEAD", "New Lead"],
    ["s2", "Post Lead"],
    ["post-lead", "Post Lead"],
    ["postlead", "Post Lead"],
    ["  Weird ", "Weird"],
  ])("matches %s to %s", (current, label) => {
    expect(shown(current)).toBe(label);
  });

  it("matches the 'new' alias against a label/value containing new", () => {
    expect(shown("new", [{ value: "brand_new", label: "Brand New", color: "#111111", stageId: "x1" }])).toBe("Brand New");
  });

  it("matches a 'new …' target against a stage whose value is exactly new", () => {
    expect(shown("new customers", [{ value: "new", label: "Fresh", color: "#111111", stageId: "x1" }])).toBe("Fresh");
  });

  it("falls back to the raw current stage when nothing matches", () => {
    expect(shown("archived")).toBe("archived");
  });

  it("does not match when the current stage is empty", () => {
    expect(shown("")).toBe("");
  });

  it("tolerates stages with missing value, label and id", () => {
    const broken = [{ color: "#111111" } as unknown as StageOption];
    expect(shown("anything", broken)).toBe("anything");
  });
});

describe("StageDropdown", () => {
  it("tints the trigger from the stage colour (hash, no hash, bare hash, empty)", () => {
    const bg = (current: string) => {
      const { container } = render(<StageDropdown currentStage={current} stages={stages} onSelect={vi.fn()} />);
      const v = trigger(container).style.backgroundColor;
      cleanup();
      return v;
    };
    expect(bg("s1")).toBe("rgba(255, 0, 0, 0.12)");
    expect(bg("s2")).toBe("rgba(0, 0, 255, 0.12)");
    expect(bg("s3")).toBe("rgba(0, 152, 232, 0.12)");
    expect(bg("plain")).toBe("rgba(0, 152, 232, 0.12)");
    expect(bg("unknown")).toBe("rgba(0, 152, 232, 0.12)");
  });

  it("passes the stage icon through to the trigger icon", () => {
    const { container } = render(<StageDropdown currentStage="new" stages={stages} onSelect={vi.fn()} />);
    expect(trigger(container).querySelector("[data-testid=stage-icon]")!.getAttribute("data-icon")).toBe("https://example.com/i.png");
  });

  it("selecting a stage reports its label and closes", () => {
    const onSelect = vi.fn();
    const { container } = render(<StageDropdown currentStage="new" stages={stages} onSelect={onSelect} />);
    fireEvent.click(trigger(container));
    const items = Array.from(portal()!.querySelectorAll("button"));
    expect(items.length).toBe(stages.length + 1);
    expect(items[0].className).toContain("bg-[#0098E8]");
    expect(items[1].className).not.toContain("bg-[#0098E8]");
    const icons = portal()!.querySelectorAll("[data-testid=stage-icon]");
    expect(icons[0].getAttribute("data-color")).toBe("#FFFFFF");
    expect(icons[1].getAttribute("data-color")).toBe("0000FF");
    expect(icons[3].getAttribute("data-color")).toBe("#0098E8"); // empty colour -> default
    fireEvent.click(items[1]);
    expect(onSelect).toHaveBeenCalledWith("Post Lead");
    expect(portal()).toBeNull();
  });

  it("'Create new Stage' opens the modal; closing and creation close it again", () => {
    const onStageCreated = vi.fn();
    const { container } = render(<StageDropdown currentStage="new" stages={stages} onSelect={vi.fn()} onStageCreated={onStageCreated} />);
    fireEvent.click(trigger(container));
    fireEvent.click(screen.getByText("Create new Stage"));
    expect(portal()).toBeNull();
    expect(screen.getByTestId("create-modal")).toBeTruthy();
    fireEvent.click(screen.getByText("close-modal"));
    expect(screen.queryByTestId("create-modal")).toBeNull();
    expect(onStageCreated).not.toHaveBeenCalled();

    fireEvent.click(trigger(container));
    fireEvent.click(screen.getByText("Create new Stage"));
    fireEvent.click(screen.getByText("created"));
    expect(screen.queryByTestId("create-modal")).toBeNull();
    expect(onStageCreated).toHaveBeenCalledTimes(1);
  });

  it("creation without an onStageCreated handler still closes the modal", () => {
    const { container } = render(<StageDropdown currentStage="new" stages={stages} onSelect={vi.fn()} />);
    fireEvent.click(trigger(container));
    fireEvent.click(screen.getByText("Create new Stage"));
    fireEvent.click(screen.getByText("created"));
    expect(screen.queryByTestId("create-modal")).toBeNull();
  });

  it("toggles and closes on outside click only", () => {
    const { container } = render(<StageDropdown currentStage="new" stages={stages} onSelect={vi.fn()} />);
    fireEvent.click(document.body);
    fireEvent.click(trigger(container));
    fireEvent.click(portal()!);
    expect(portal()).not.toBeNull();
    fireEvent.click(document.body);
    expect(portal()).toBeNull();
    fireEvent.click(trigger(container));
    fireEvent.click(trigger(container));
    expect(portal()).toBeNull();
  });

  describe("positioning", () => {
    const open = (rect: Partial<DOMRect>) => {
      mockRect(rect);
      const { container } = render(<StageDropdown currentStage="new" stages={stages} onSelect={vi.fn()} />);
      fireEvent.click(trigger(container));
      return portal()!.style;
    };
    // (4 stages + 1) * 20 + 8 = 108
    it("opens below", () => {
      const s = open({ top: 100, bottom: 120, left: 50 });
      expect(s.top).toBe("122px");
      expect(s.maxHeight).toBe("208px");
      expect(s.width).toBe("176px");
    });
    it("flips above when cramped", () => {
      expect(open({ top: 700, bottom: 720, left: 50 }).top).toBe("490px");
    });
    it("clamps a flipped menu to the top padding", () => {
      expect(open({ top: 10, bottom: 760, left: 50 }).top).toBe("4px");
    });
    it("clamps a non-flipped menu into the viewport", () => {
      expect(open({ top: 0, bottom: 750, left: 50 }).top).toBe("556px");
    });
    it("clamps horizontally on both edges", () => {
      expect(open({ top: 100, bottom: 120, left: -30 }).left).toBe("4px");
      cleanup();
      expect(open({ top: 100, bottom: 120, left: 2000 }).left).toBe("844px");
    });
  });
});
