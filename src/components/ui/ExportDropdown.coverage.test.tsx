// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const perm = vi.hoisted(() => ({ usePermission: vi.fn(() => true) }));
vi.mock("@/hooks/usePermission", () => perm);
vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import { ExportDropdown } from "./ExportDropdown";

afterEach(() => {
  cleanup();
  perm.usePermission.mockReset();
  perm.usePermission.mockReturnValue(true);
});

describe("ExportDropdown", () => {
  it("opens the menu from the default trigger and runs an option", () => {
    const csv = vi.fn();
    const pdf = vi.fn();
    render(<ExportDropdown options={[{ label: "CSV", onClick: csv }, { label: "PDF", onClick: pdf }]} className="x" />);
    expect(screen.queryByText("CSV")).toBeNull();
    fireEvent.click(screen.getByText("Export"));
    expect(screen.getByText("CSV")).toBeTruthy();
    expect(screen.getByText("PDF").className).toContain("border-t");
    fireEvent.click(screen.getByText("PDF"));
    expect(pdf).toHaveBeenCalledTimes(1);
    expect(csv).not.toHaveBeenCalled();
    expect(screen.queryByText("PDF")).toBeNull();
  });

  it("toggles closed when the trigger is clicked again", () => {
    render(<ExportDropdown options={[{ label: "CSV", onClick: vi.fn() }]} />);
    fireEvent.click(screen.getByText("Export"));
    expect(screen.getByText("CSV")).toBeTruthy();
    fireEvent.click(screen.getByText("Export"));
    expect(screen.queryByText("CSV")).toBeNull();
  });

  it("supports a custom trigger", () => {
    render(<ExportDropdown options={[{ label: "XLS", onClick: vi.fn() }]} trigger={<span>Custom</span>} />);
    expect(screen.queryByText("Export")).toBeNull();
    fireEvent.click(screen.getByText("Custom"));
    expect(screen.getByText("XLS")).toBeTruthy();
  });

  it("closes on an outside mousedown but not inside", () => {
    render(
      <div>
        <ExportDropdown options={[{ label: "CSV", onClick: vi.fn() }]} />
        <p>outside</p>
      </div>,
    );
    fireEvent.click(screen.getByText("Export"));
    fireEvent.mouseDown(screen.getByText("CSV"));
    expect(screen.getByText("CSV")).toBeTruthy();
    fireEvent.mouseDown(screen.getByText("outside"));
    expect(screen.queryByText("CSV")).toBeNull();
  });

  it("renders nothing when the required permission is denied", () => {
    perm.usePermission.mockReturnValue(false);
    const { container } = render(<ExportDropdown permission="lead:export" options={[{ label: "CSV", onClick: vi.fn() }]} />);
    expect(container.innerHTML).toBe("");
    expect(perm.usePermission).toHaveBeenCalledWith("lead:export");
  });

  it("renders when the required permission is granted", () => {
    perm.usePermission.mockReturnValue(true);
    render(<ExportDropdown permission="lead:export" options={[{ label: "CSV", onClick: vi.fn() }]} />);
    expect(screen.getByText("Export")).toBeTruthy();
  });
});
