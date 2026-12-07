// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const flags = vi.hoisted(() => ({ mock: false, dash: false }));

vi.mock("@/lib/axios-instance", () => ({
  default: {
    get: vi.fn(),
  },
}));

vi.mock("@/configs/app.config", () => ({
  APP_CONFIG: {
    get MOCK_MODE() {
      return flags.mock;
    },
    get DASHBOARD_MOCK() {
      return flags.dash;
    },
    MOCK_DELAY_MS: 0,
  },
}));

import axiosInstance from "@/lib/axios-instance";
import { getSavedTemplates, getCampaignTemplates } from "./template.service";
import { mockSavedTemplates } from "@/mocks/template.mock";

const get = vi.mocked(axiosInstance.get);
const apiTemplate = { id: "t1", name: "Welcome", emailBody: { subject: "Hi", htmlContent: "<p>x</p>" } };

// F-15: templates are server data. The production path must use the API and never touch
// browser storage; the mock path returns the static mock list and ignores storage too.
describe("template.service - server persistence, no browser storage", () => {
  let getItem: ReturnType<typeof vi.spyOn>;
  let setItem: ReturnType<typeof vi.spyOn>;
  let removeItem: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    flags.mock = false;
    flags.dash = false;
    localStorage.clear();
    getItem = vi.spyOn(Storage.prototype, "getItem");
    setItem = vi.spyOn(Storage.prototype, "setItem");
    removeItem = vi.spyOn(Storage.prototype, "removeItem");
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const expectStorageUntouched = () => {
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
  };

  it("production: getSavedTemplates loads from the API and never reads or writes localStorage", async () => {
    get.mockResolvedValue({ data: { success: true, message: "", data: [apiTemplate], meta: {} } });
    const out = await getSavedTemplates();
    expect(get).toHaveBeenCalledWith("/admin/templates?isArchived=false&limit=100");
    expect(out).toEqual([expect.objectContaining({ id: "t1", html: "<p>x</p>", subject: "Hi" })]);
    expectStorageUntouched();
  });

  it("production: a stale savedTemplates entry in localStorage is ignored", async () => {
    localStorage.setItem("savedTemplates", JSON.stringify([{ id: "local-only" }]));
    getItem.mockClear();
    setItem.mockClear();
    get.mockResolvedValue({ data: { success: true, message: "", data: [], meta: {} } });
    expect(await getSavedTemplates()).toEqual([]);
    expectStorageUntouched();
    expect(localStorage.getItem("savedTemplates")).toBe(JSON.stringify([{ id: "local-only" }]));
  });

  it("production: an API failure returns [] without falling back to localStorage", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    get.mockRejectedValue(new Error("down"));
    expect(await getSavedTemplates()).toEqual([]);
    expect(await getCampaignTemplates()).toEqual([]);
    expectStorageUntouched();
    spy.mockRestore();
  });

  it("production build ignores the mock flags and still uses the API", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      flags.mock = true;
      get.mockResolvedValue({ data: { success: true, message: "", data: [], meta: {} } });
      await getSavedTemplates();
      expect(get).toHaveBeenCalledTimes(1);
      expectStorageUntouched();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("mock mode returns only the static mock templates and does not use localStorage", async () => {
    flags.mock = true;
    localStorage.setItem("savedTemplates", "{corrupted_json_string...");
    getItem.mockClear();
    setItem.mockClear();
    const out = await getSavedTemplates();
    expect(out).toEqual(mockSavedTemplates);
    expect(out).not.toBe(mockSavedTemplates);
    expect(get).not.toHaveBeenCalled();
    expectStorageUntouched();
  });
});
