// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const perm = vi.hoisted(() => ({ usePermission: vi.fn() }));
vi.mock("@/hooks/usePermission", () => perm);

import { Button } from "./Button";

afterEach(() => {
  cleanup();
  perm.usePermission.mockReset();
});

describe("Button", () => {
  it("renders a default primary button with type=button and fires onClick", () => {
    perm.usePermission.mockReturnValue(true);
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    const btn = screen.getByRole("button", { name: "Save" });
    expect(btn.getAttribute("type")).toBe("button");
    expect(btn.className).toContain("bg-blue-600");
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("applies variant classes and a custom className", () => {
    perm.usePermission.mockReturnValue(true);
    render(<Button variant="danger" className="extra" type="submit">Del</Button>);
    const btn = screen.getByRole("button", { name: "Del" });
    expect(btn.className).toContain("bg-red-600");
    expect(btn.className).toContain("extra");
    expect(btn.getAttribute("type")).toBe("submit");
  });

  it("shows loading text and disables while loading", () => {
    perm.usePermission.mockReturnValue(true);
    const onClick = vi.fn();
    render(<Button isLoading loadingText="Saving..." onClick={onClick}>Save</Button>);
    const btn = screen.getByRole("button", { name: "Saving..." }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("falls back to the default loading text", () => {
    perm.usePermission.mockReturnValue(true);
    render(<Button isLoading>Save</Button>);
    expect(screen.getByRole("button", { name: "Loading..." })).toBeTruthy();
  });

  it("respects the disabled prop", () => {
    perm.usePermission.mockReturnValue(true);
    render(<Button disabled>Nope</Button>);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it.each(["icon", "sidebar", "link"] as const)("renders the unstyled %s variant with only the supplied class", (variant) => {
    perm.usePermission.mockReturnValue(true);
    render(<Button variant={variant} isLoading className="mine">child</Button>);
    const btn = screen.getByRole("button") as HTMLButtonElement;
    expect(btn.className).toBe("mine");
    expect(btn.textContent).toBe("child");
    expect(btn.disabled).toBe(true);
  });

  it("renders nothing when the required permission is denied", () => {
    perm.usePermission.mockReturnValue(false);
    const { container } = render(<Button permission="lead:delete">Delete</Button>);
    expect(container.innerHTML).toBe("");
    expect(perm.usePermission).toHaveBeenCalledWith("lead:delete");
  });

  it("renders when the required permission is granted (array form)", () => {
    perm.usePermission.mockReturnValue(true);
    render(<Button permission={["lead:read", "lead:update"]}>Edit</Button>);
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    expect(perm.usePermission).toHaveBeenCalledWith(["lead:read", "lead:update"]);
  });

  it("does not gate on permission when no permission prop is given", () => {
    perm.usePermission.mockReturnValue(false);
    render(<Button>Always</Button>);
    expect(screen.getByRole("button", { name: "Always" })).toBeTruthy();
    expect(perm.usePermission).toHaveBeenCalledWith("");
  });
});
