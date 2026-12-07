// @vitest-environment jsdom
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { toast } from "react-toastify";
import { RecoveryCodesPanel, copyToClipboard } from "./RecoveryCodesPanel";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

const CODES = ["aaaaa-bbbbb-ccccc-ddddd", "eeeee-fffff-ggggg-hhhhh"];

function renderPanel(props: Partial<React.ComponentProps<typeof RecoveryCodesPanel>> = {}) {
  const onContinue = vi.fn();
  render(<RecoveryCodesPanel codes={CODES} continueLabel="Go on" onContinue={onContinue} {...props} />);
  return { onContinue };
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("copyToClipboard", () => {
  it("writes the text and reports success", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copyToClipboard("x")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("x");
  });

  it("returns false without a clipboard API", async () => {
    vi.stubGlobal("navigator", {});
    expect(await copyToClipboard("x")).toBe(false);
  });

  it("returns false when navigator is undefined", async () => {
    vi.stubGlobal("navigator", undefined);
    expect(await copyToClipboard("x")).toBe(false);
  });

  it("returns false when the write is rejected", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    expect(await copyToClipboard("x")).toBe(false);
  });
});

describe("RecoveryCodesPanel", () => {
  it("renders every code and focuses the heading", () => {
    renderPanel();
    CODES.forEach((c) => expect(screen.getByText(c)).toBeDefined());
    const heading = screen.getByRole("heading", { name: "Save Your Recovery Codes" });
    expect(document.activeElement).toBe(heading);
  });

  it("gates the continue button behind the saved checkbox", () => {
    const { onContinue } = renderPanel();
    const go = screen.getByRole("button", { name: "Go on" }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/I have saved these recovery codes/));
    expect(go.disabled).toBe(false);
    fireEvent.click(go);
    expect(onContinue).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText(/I have saved these recovery codes/));
    expect(go.disabled).toBe(true);
  });

  it("Copy All writes the codes, shows Copied and resets after 2 seconds", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderPanel();
    vi.useFakeTimers({ shouldAdvanceTime: true });

    fireEvent.click(screen.getByRole("button", { name: /Copy All/ }));
    expect(await screen.findByText("Copied")).toBeDefined();
    expect(writeText).toHaveBeenCalledWith(CODES.join("\n"));
    expect(toast.info).toHaveBeenCalledWith("Recovery codes copied to clipboard");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(screen.getByText("Copy All")).toBeDefined();
  });

  it("Copy All reports a failed copy and does not show Copied", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("no")) } });
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: /Copy All/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Could not copy the codes. Use Download instead."));
    expect(screen.queryByText("Copied")).toBeNull();
  });

  describe("Download", () => {
    function stubDownload() {
      const blobs: Blob[] = [];
      const createObjectURL = vi.fn((b: Blob) => {
        blobs.push(b);
        return "blob:codes";
      });
      const revokeObjectURL = vi.fn();
      Object.assign(URL, { createObjectURL, revokeObjectURL });
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
      return { blobs, createObjectURL, revokeObjectURL, click };
    }

    it("builds a text file with the account, saves it and revokes the URL", async () => {
      const { blobs, createObjectURL, revokeObjectURL, click } = stubDownload();
      renderPanel({ email: "jane@example.com" });

      fireEvent.click(screen.getByRole("button", { name: /Download/ }));

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(click).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:codes");
      expect(toast.success).toHaveBeenCalledWith("Recovery codes downloaded");
      expect(document.querySelector("a[download]")).toBeNull();
      expect(blobs[0].type).toBe("text/plain;charset=utf-8");
      const text = await blobs[0].text();
      expect(text).toContain("Account: jane@example.com");
      CODES.forEach((c) => expect(text).toContain(c));
    });

    it("falls back to Staff Member without an email", async () => {
      const { blobs } = stubDownload();
      renderPanel();
      fireEvent.click(screen.getByRole("button", { name: /Download/ }));
      expect(await blobs[0].text()).toContain("Account: Staff Member");
    });
  });
});

describe("RecoveryCodesPanel contrast (#176)", () => {
  it("shows the instruction in the muted-on-dark token, not the old grey", () => {
    renderPanel();
    const hint = screen.getByText(/Save Your Recovery Codes/).nextElementSibling as HTMLElement;
    expect(hint.className).toContain("text-muted-on-dark");
    expect(hint.className).not.toContain("#777980");
  });
});
