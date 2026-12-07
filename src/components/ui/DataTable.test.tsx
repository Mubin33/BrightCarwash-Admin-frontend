// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DataTable } from "./DataTable";

describe("DataTable accessibility", () => {
  afterEach(cleanup);

  it("makes the horizontally scrollable wrapper a named, keyboard focusable region", () => {
    render(
      <DataTable
        columns={[{ key: "name", header: "Name", render: (row: { id: string; name: string }) => row.name }]}
        data={[{ id: "1", name: "Ada" }]}
        rowKey={(row) => row.id}
      />,
    );
    const region = screen.getByRole("region", { name: "Data table" });
    expect(region.getAttribute("tabindex")).toBe("0");
    expect(region.className).toContain("overflow-x-auto");
    expect(region.contains(screen.getByText("Ada"))).toBe(true);
  });
});
