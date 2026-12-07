// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("@/components/ui/StageIcon", () => ({ StageIcon: () => <span /> }));
vi.mock("@/components/pages/leads/CreateStageModal", () => ({ CreateStageModal: () => null }));

import { StageDropdown, type StageOption } from "./StageDropdown";

const stages: StageOption[] = Array.from({ length: 8 }, (_, i) => ({
  value: `s${i}`,
  label: `Stage ${i}`,
  color: "#0098E8",
  stageId: `id${i}`,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const open = (current: string, onSelect = vi.fn()) => {
  const { container } = render(<StageDropdown currentStage={current} stages={stages} onSelect={onSelect} />);
  fireEvent.click(container.querySelector("div.cursor-pointer") as HTMLElement);
  return { onSelect, menu: document.body.querySelector("div.shadow-lg") as HTMLElement };
};

describe("StageDropdown UAT regressions", () => {
  it("does not report a selection when the current stage is picked again", () => {
    const { onSelect, menu } = open("Stage 1");
    const items = Array.from(menu.querySelectorAll("button"));
    fireEvent.click(items[1]);
    expect(onSelect).not.toHaveBeenCalled();
    expect(document.body.querySelector("div.shadow-lg")).toBeNull();
  });

  it("still reports a different stage", () => {
    const { onSelect, menu } = open("Stage 1");
    fireEvent.click(menu.querySelectorAll("button")[2]);
    expect(onSelect).toHaveBeenCalledWith("Stage 2");
  });

  it("is tall enough to show several full rows, not a two-row sliver", () => {
    Object.defineProperty(window, "innerHeight", { value: 900, configurable: true, writable: true });
    const { menu } = open("Stage 1");
    expect(parseInt(menu.style.maxHeight, 10)).toBeGreaterThanOrEqual(240);
  });
});
