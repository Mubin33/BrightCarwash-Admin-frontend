// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ConfirmProvider } from "@/components/ui/ConfirmProvider";
import { AttachmentsSection } from "./AttachmentsSection";

// The dialog's Button reads the permission store; its buttons carry no permission.
vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));

afterEach(cleanup);

const attachment = {
  id: "att-1",
  url: "https://files.example.com/quote.pdf",
  fileName: "quote.pdf",
  fileSize: 1024,
  mimeType: "application/pdf",
  uploadedAt: "2026-11-01T15:00:00.000Z",
};

function setup() {
  const onDelete = vi.fn();
  render(
    <ConfirmProvider>
      <AttachmentsSection attachments={[attachment]} onDelete={onDelete} />
    </ConfirmProvider>,
  );
  return { onDelete };
}

async function clickBin() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Delete file" }));
  });
}

describe("A-35: deleting a lead attachment asks first", () => {
  it("opens an in-app confirmation that names the file, without deleting yet", async () => {
    const native = vi.spyOn(window, "confirm");
    const { onDelete } = setup();
    await clickBin();

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Delete attachment")).toBeTruthy();
    expect(screen.getByText(/"quote\.pdf"/)).toBeTruthy();
    expect(onDelete).not.toHaveBeenCalled();
    expect(native).not.toHaveBeenCalled();
    native.mockRestore();
  });

  it("sends no delete when the confirmation is canceled", async () => {
    const { onDelete } = setup();
    await clickBin();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("deletes the file once the user confirms", async () => {
    const { onDelete } = setup();
    await clickBin();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    });

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledWith("att-1");
  });

  it("asks nothing when there is no delete handler", async () => {
    render(
      <ConfirmProvider>
        <AttachmentsSection attachments={[attachment]} />
      </ConfirmProvider>,
    );
    await clickBin();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("N-65: download without a handler still uses the authenticated request", () => {
  it("does not open the bare storage URL", async () => {
    const open = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(
      <ConfirmProvider>
        <AttachmentsSection attachments={[attachment]} />
      </ConfirmProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Download file" }));
    });
    // The request fails in the test environment; no anchor to the raw URL may be clicked first.
    expect(open.mock.instances.some((a) => (a as HTMLAnchorElement).href === attachment.url)).toBe(false);
    open.mockRestore();
  });
});
