// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const h = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  exportToExcel: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  push: vi.fn(),
  to: null as string | null,
  sendEmail: vi.fn(),
  validateAttachment: vi.fn(),
}));

vi.mock("@/lib/api-fetch", () => ({ apiFetch: (...a: unknown[]) => h.apiFetch(...a) }));
vi.mock("@/lib/excel-export", () => ({ exportToExcel: (...a: unknown[]) => h.exportToExcel(...a) }));
vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push }),
  useSearchParams: () => ({ get: (k: string) => (k === "to" ? h.to : null) }),
}));
vi.mock("@/lib/file-validation", () => ({
  validateAttachmentFile: (f: File) => h.validateAttachment(f),
}));
vi.mock("@/services/email-list.api", () => ({
  useSendEmailMutation: () => [h.sendEmail, { isLoading: false }],
}));

import { useExportCSV } from "./useExportCSV";
import { useExportExcel } from "./useExportExcel";
import { useComposeEmail } from "./useComposeEmail";

let click: ReturnType<typeof vi.fn>;
let created: HTMLAnchorElement[];

function mockResponse(opts: { ok?: boolean; status?: number; disp?: string | null }) {
  return {
    ok: opts.ok ?? true,
    status: opts.status ?? 200,
    blob: vi.fn().mockResolvedValue(new Blob(["x"])),
    headers: { get: (k: string) => (k === "Content-Disposition" ? (opts.disp ?? null) : null) },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.to = null;
  sessionStorage.clear();
  click = vi.fn();
  created = [];
  const realCreate = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
    const el = realCreate(tag);
    if (tag === "a") {
      (el as HTMLAnchorElement).click = click as never;
      created.push(el as HTMLAnchorElement);
    }
    return el;
  }) as never);
  (window.URL as any).createObjectURL = vi.fn(() => "blob:fake");
  (window.URL as any).revokeObjectURL = vi.fn();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("useExportCSV", () => {
  it("requests the CSV with search/status params and downloads using the server filename", async () => {
    h.apiFetch.mockResolvedValue(mockResponse({ disp: 'attachment; filename="pay-2026.csv"' }));
    const { result } = renderHook(() => useExportCSV());
    await act(async () => {
      await result.current.exportCSV("bob", "PAID");
    });
    expect(h.apiFetch).toHaveBeenCalledWith(expect.stringContaining("/payment-transaction/export/csv?search=bob&status=PAID"));
    expect(created[0].download).toBe("pay-2026.csv");
    expect(created[0].href).toContain("blob:fake");
    expect(click).toHaveBeenCalledTimes(1);
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith("blob:fake");
    expect(document.body.contains(created[0])).toBe(false);
  });

  it("omits empty filters and defaults the filename without a Content-Disposition header", async () => {
    h.apiFetch.mockResolvedValue(mockResponse({ disp: null }));
    const { result } = renderHook(() => useExportCSV());
    await act(async () => {
      await result.current.exportCSV();
    });
    const url = h.apiFetch.mock.calls[0][0] as string;
    expect(url.endsWith("/payment-transaction/export/csv?")).toBe(true);
    expect(created[0].download).toBe("payments-export.csv");
  });

  it("falls back to the default filename when the header has no filename", async () => {
    h.apiFetch.mockResolvedValue(mockResponse({ disp: "inline" }));
    const { result } = renderHook(() => useExportCSV());
    await act(async () => {
      await result.current.exportCSV("x");
    });
    expect(created[0].download).toBe("payments-export.csv");
  });

  it("supports an unquoted filename", async () => {
    h.apiFetch.mockResolvedValue(mockResponse({ disp: "attachment; filename=plain.csv" }));
    const { result } = renderHook(() => useExportCSV());
    await act(async () => {
      await result.current.exportCSV(undefined, "FAILED");
    });
    expect(created[0].download).toBe("plain.csv");
  });

  it("throws and downloads nothing when the server responds with an error", async () => {
    h.apiFetch.mockResolvedValue(mockResponse({ ok: false, status: 403 }));
    const { result } = renderHook(() => useExportCSV());
    await expect(result.current.exportCSV("x")).rejects.toThrow("CSV export failed");
    expect(click).not.toHaveBeenCalled();
  });
});

describe("useExportExcel", () => {
  const columns = [{ key: "id", header: "ID" }];
  const rows = [
    { id: "1", name: "A" },
    { id: "2", name: "B" },
  ];

  it("exports all rows client-side and announces the count", async () => {
    const { result } = renderHook(() => useExportExcel({ data: rows, columns, filename: "leads" }));
    await act(async () => {
      await result.current.handleExport();
    });
    expect(h.exportToExcel).toHaveBeenCalledWith(rows, columns, "leads", "xlsx");
    expect(h.toast.success).toHaveBeenCalledWith("Exported 2 leads");
  });

  it("exports only selected ids, and all rows when the selection is empty", async () => {
    const { result } = renderHook(() =>
      useExportExcel({ data: rows, columns, filename: "leads", format: "csv" }),
    );
    await act(async () => {
      await result.current.handleExport(new Set(["2"]));
    });
    expect(h.exportToExcel).toHaveBeenLastCalledWith([rows[1]], columns, "leads", "csv");
    await act(async () => {
      await result.current.handleExport(new Set());
    });
    expect(h.exportToExcel).toHaveBeenLastCalledWith(rows, columns, "leads", "csv");
  });

  it("warns and exports nothing when there is no data (or nothing matches the selection)", async () => {
    const { result } = renderHook(() => useExportExcel({ data: rows, columns, filename: "leads" }));
    await act(async () => {
      await result.current.handleExport(new Set(["zzz"]));
    });
    expect(h.toast.warning).toHaveBeenCalledWith("No data to export");
    expect(h.exportToExcel).not.toHaveBeenCalled();
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("formats amounts in rows that have both amount and currency", async () => {
    const data = [
      { id: "1", amount: 500, currency: "USD" },
      { id: "2", amount: 5 },
    ];
    const { result } = renderHook(() => useExportExcel({ data, columns, filename: "payments" }));
    await act(async () => {
      await result.current.handleExport();
    });
    const sent = h.exportToExcel.mock.calls[0][0];
    // Amounts are dollars since #121 (they were cents).
    expect(sent[0]).toEqual({ id: "1", amount: "$500.00", currency: "USD" });
    expect(sent[1]).toEqual({ id: "2", amount: 5 });
  });

  it("downloads the server file when an endpoint is given, skipping empty params", async () => {
    h.apiFetch.mockResolvedValue(mockResponse({ disp: 'attachment; filename="srv.xlsx"' }));
    const { result } = renderHook(() =>
      useExportExcel({
        data: rows,
        columns,
        filename: "leads",
        endpoint: "/leads/export",
        params: { search: "bob", status: undefined, empty: "" },
      }),
    );
    await act(async () => {
      await result.current.handleExport();
    });
    expect(h.apiFetch).toHaveBeenCalledWith(expect.stringMatching(/\/leads\/export\?search=bob$/));
    expect(created[0].download).toBe("srv.xlsx");
    expect(click).toHaveBeenCalled();
    expect(h.exportToExcel).not.toHaveBeenCalled();
    expect(window.URL.revokeObjectURL).toHaveBeenCalled();
  });

  it("names the server file after the report when no header filename, with no params", async () => {
    h.apiFetch.mockResolvedValue(mockResponse({ disp: null }));
    const { result } = renderHook(() =>
      useExportExcel({ data: rows, columns, filename: "leads", endpoint: "/leads/export" }),
    );
    await act(async () => {
      await result.current.handleExport();
    });
    expect(created[0].download).toBe("leads.xlsx");
  });

  // A-28: a failed server export must not quietly become a file of the rows on screen
  // (10 rows for payments) reported as a success.
  it.each([403, 500])("reports an error and builds no file when the server replies %i", async (status) => {
    h.apiFetch.mockResolvedValue(mockResponse({ ok: false, status }));
    const { result } = renderHook(() =>
      useExportExcel({ data: rows, columns, filename: "leads", endpoint: "/leads/export" }),
    );
    await act(async () => {
      await expect(result.current.handleExport()).rejects.toThrow(`Excel export failed (server status ${status})`);
    });
    expect(click).not.toHaveBeenCalled();
    expect(h.exportToExcel).not.toHaveBeenCalled();
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("reports an error and builds no file when the server cannot be reached", async () => {
    h.apiFetch.mockRejectedValue(new Error("network"));
    const { result } = renderHook(() =>
      useExportExcel({ data: rows, columns, filename: "leads", endpoint: "/leads/export" }),
    );
    await act(async () => {
      await expect(result.current.handleExport()).rejects.toThrow("Excel export failed: the server could not be reached");
    });
    expect(click).not.toHaveBeenCalled();
    expect(h.exportToExcel).not.toHaveBeenCalled();
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("exports exactly the selected rows instead of the server's filtered list", async () => {
    const { result } = renderHook(() =>
      useExportExcel({ data: rows, columns, filename: "leads", endpoint: "/leads/export" }),
    );
    await act(async () => {
      await result.current.handleExport(new Set(["2"]));
    });
    // The server export takes no row IDs, so it would return every matching row.
    expect(h.apiFetch).not.toHaveBeenCalled();
    expect(h.exportToExcel).toHaveBeenCalledWith([rows[1]], columns, "leads", "xlsx");
    expect(h.toast.success).toHaveBeenCalledWith("Exported 1 leads");
  });
});

describe("useComposeEmail", () => {
  const file = (name: string) => new File(["x"], name);
  const fileList = (...fs: File[]) => fs as unknown as FileList;

  function fill(result: { current: ReturnType<typeof useComposeEmail> }, over: Record<string, string> = {}) {
    const values = { to: "a@example.com", subject: "Hello", body: "<p>Hi</p>", ...over };
    act(() => {
      for (const [k, v] of Object.entries(values)) result.current.updateField(k as never, v as never);
    });
  }

  it("starts empty, with the recipient from the URL", () => {
    h.to = "url@example.com";
    const { result } = renderHook(() => useComposeEmail());
    expect(result.current.form.to).toBe("url@example.com");
    expect(result.current.form.files).toEqual([]);
    expect(result.current.isSending).toBe(false);
  });

  it("prefers (and consumes) a recipient stored in sessionStorage", () => {
    h.to = "url@example.com";
    sessionStorage.setItem("compose_email_recipient", "stored@example.com");
    const { result } = renderHook(() => useComposeEmail());
    expect(result.current.form.to).toBe("stored@example.com");
    expect(sessionStorage.getItem("compose_email_recipient")).toBeNull();
  });

  it("defaults the recipient to empty", () => {
    const { result } = renderHook(() => useComposeEmail());
    expect(result.current.form.to).toBe("");
  });

  it("toggles CC/BCC and updates fields", () => {
    const { result } = renderHook(() => useComposeEmail());
    act(() => result.current.toggleCcBcc());
    expect(result.current.form.showCcBcc).toBe(true);
    act(() => result.current.toggleCcBcc());
    expect(result.current.form.showCcBcc).toBe(false);
  });

  it("adds valid files, removes by index, and rejects the whole batch on an invalid file", () => {
    h.validateAttachment.mockImplementation((f: File) =>
      f.name === "bad.exe" ? { isValid: false, error: "Type not allowed" } : { isValid: true },
    );
    const { result } = renderHook(() => useComposeEmail());
    const a = file("a.pdf");
    const b = file("b.pdf");
    act(() => result.current.addFiles(fileList(a, b)));
    expect(result.current.form.files).toEqual([a, b]);

    act(() => result.current.addFiles(fileList(file("c.pdf"), file("bad.exe"))));
    expect(result.current.form.files).toEqual([a, b]);
    expect(h.toast.error).toHaveBeenCalledWith("Type not allowed");

    act(() => result.current.removeFile(0));
    expect(result.current.form.files).toEqual([b]);
  });

  it("uses a generic message when the validator gives none", () => {
    h.validateAttachment.mockReturnValue({ isValid: false });
    const { result } = renderHook(() => useComposeEmail());
    act(() => result.current.addFiles(fileList(file("x.bin"))));
    expect(h.toast.error).toHaveBeenCalledWith("Invalid file: x.bin");
  });

  it.each([
    [{ to: "" }, "Please enter a recipient email address"],
    [{ to: "   " }, "Please enter a recipient email address"],
    [{ to: "not-an-email" }, "Please enter a valid email address"],
    [{ cc: "ok@example.com, bad" }, "Please enter a valid CC email address"],
    [{ bcc: "bad;ok@example.com" }, "Please enter a valid BCC email address"],
    [{ subject: "  " }, "Please enter a subject"],
    [{ body: "" }, "Please enter email body"],
    [{ body: "<p></p>" }, "Please enter email body"],
  ])("blocks sending when %j", async (over, message) => {
    const { result } = renderHook(() => useComposeEmail());
    fill(result, over as Record<string, string>);
    await act(async () => {
      await result.current.handleSend();
    });
    expect(h.toast.warning).toHaveBeenCalledWith(message);
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(h.push).not.toHaveBeenCalled();
  });

  it("sends a trimmed payload with parsed CC/BCC lists and attachments, then navigates", async () => {
    h.validateAttachment.mockReturnValue({ isValid: true });
    h.sendEmail.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    const { result } = renderHook(() => useComposeEmail());
    const att = file("a.pdf");
    fill(result, { to: " a@example.com ", cc: "c1@example.com; c2@example.com", bcc: "b@example.com" });
    act(() => result.current.addFiles(fileList(att)));
    await act(async () => {
      await result.current.handleSend();
    });
    expect(h.sendEmail).toHaveBeenCalledWith({
      to: "a@example.com",
      cc: ["c1@example.com", "c2@example.com"],
      bcc: ["b@example.com"],
      subject: "Hello",
      body: "<p>Hi</p>",
      files: [att],
    });
    expect(h.toast.success).toHaveBeenCalledWith("Email sent successfully!");
    expect(h.push).toHaveBeenCalledWith("/marketing/email-list");
  });

  it("omits empty cc/bcc/files from the payload", async () => {
    h.sendEmail.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    const { result } = renderHook(() => useComposeEmail());
    fill(result, { cc: "   " });
    await act(async () => {
      await result.current.handleSend();
    });
    expect(h.sendEmail).toHaveBeenCalledWith({
      to: "a@example.com",
      cc: undefined,
      bcc: undefined,
      subject: "Hello",
      body: "<p>Hi</p>",
      files: undefined,
    });
  });

  it("shows the server message, or a default, when sending fails, and does not navigate", async () => {
    const { result } = renderHook(() => useComposeEmail());
    fill(result);
    h.sendEmail.mockReturnValue({ unwrap: () => Promise.reject({ data: { message: "Quota exceeded" } }) });
    await act(async () => {
      await result.current.handleSend();
    });
    expect(h.toast.error).toHaveBeenLastCalledWith("Quota exceeded");
    h.sendEmail.mockReturnValue({ unwrap: () => Promise.reject({}) });
    await act(async () => {
      await result.current.handleSend();
    });
    expect(h.toast.error).toHaveBeenLastCalledWith("Failed to send email");
    expect(h.push).not.toHaveBeenCalled();
  });
});
