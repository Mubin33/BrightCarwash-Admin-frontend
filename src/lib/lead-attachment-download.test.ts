// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const apiFetchMock = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());
const toastSuccess = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-fetch", () => ({ apiFetch: apiFetchMock }));
vi.mock("react-toastify", () => ({ toast: { error: toastError, success: toastSuccess } }));

import { downloadLeadAttachment } from "./lead-attachment-download";

const attachment = {
  id: "a1",
  url: "https://api.example.com/storage/lead/quote.pdf",
  fileName: "quote.pdf",
};

let clicked: HTMLAnchorElement[];

beforeEach(() => {
  clicked = [];
  apiFetchMock.mockReset();
  toastError.mockReset();
  toastSuccess.mockReset();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(this);
  });
  window.URL.createObjectURL = vi.fn(() => "blob:x");
  window.URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

function res(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
}

describe("N-65: lead attachment download uses an authenticated request", () => {
  it("fetches through apiFetch and saves the blob without navigating to the storage URL", async () => {
    apiFetchMock.mockResolvedValue(res(200, "PDFDATA", { "Content-Disposition": 'attachment; filename="q.pdf"' }));
    await downloadLeadAttachment(attachment);
    expect(apiFetchMock).toHaveBeenCalledWith(attachment.url);
    expect(clicked).toHaveLength(1);
    expect(clicked[0].href).toBe("blob:x");
    expect(clicked[0].download).toBe("q.pdf");
    expect(toastSuccess).toHaveBeenCalled();
  });

  it("uses the stored file name without a Content-Disposition header", async () => {
    apiFetchMock.mockResolvedValue(res(200, "X"));
    await downloadLeadAttachment(attachment);
    expect(clicked[0].download).toBe("quote.pdf");
  });

  it.each([401, 403])("shows the server message on %s and never opens the bare URL", async (status) => {
    apiFetchMock.mockResolvedValue(res(status, { message: "You do not have access to the record this file belongs to." }));
    await downloadLeadAttachment(attachment);
    expect(toastError).toHaveBeenCalledWith("You do not have access to the record this file belongs to.");
    expect(clicked).toHaveLength(0);
  });

  it("falls back to a generic message when the error body is not JSON", async () => {
    apiFetchMock.mockResolvedValue(res(403, "<html>"));
    await downloadLeadAttachment(attachment);
    expect(toastError).toHaveBeenCalledWith("You do not have access to this file.");
    expect(clicked).toHaveLength(0);
  });

  it("reports other failures and network errors without a direct link", async () => {
    apiFetchMock.mockResolvedValueOnce(res(500, {}));
    await downloadLeadAttachment(attachment);
    expect(toastError).toHaveBeenLastCalledWith("Failed to download file");
    apiFetchMock.mockRejectedValueOnce(new Error("Network down"));
    await downloadLeadAttachment(attachment);
    expect(toastError).toHaveBeenLastCalledWith("Network down");
    apiFetchMock.mockRejectedValueOnce({});
    await downloadLeadAttachment(attachment);
    expect(toastError).toHaveBeenLastCalledWith("Failed to download file");
    expect(clicked).toHaveLength(0);
  });

  it("refuses an empty URL", async () => {
    await downloadLeadAttachment({ url: "", fileName: "x" });
    expect(toastError).toHaveBeenCalledWith("Download URL not found");
    expect(apiFetchMock).not.toHaveBeenCalled();
  });
});
