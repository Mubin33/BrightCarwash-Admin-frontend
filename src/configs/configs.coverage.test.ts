import { describe, it, expect, afterEach, vi } from "vitest";
import { KANBAN_STAGES } from "./kanban.config";
import { APP_CONFIG } from "./app.config";

afterEach(() => vi.unstubAllEnvs());

describe("KANBAN_STAGES", () => {
  it("defines the four stages in pipeline order with unique ids", () => {
    expect(KANBAN_STAGES.map((s) => s.id)).toEqual(["new", "contracted", "converted", "lost"]);
    expect(new Set(KANBAN_STAGES.map((s) => s.id)).size).toBe(4);
    expect(KANBAN_STAGES.map((s) => s.title)).toEqual(["New", "Contracted", "Converted", "Lost"]);
  });

  it("keeps border colour, tailwind classes and icon consistent per stage", () => {
    for (const s of KANBAN_STAGES) {
      expect(s.borderColor).toMatch(/^#[0-9A-F]{6}$/);
      expect(s.stageColor).toBe(`bg-[${s.borderColor}]`);
      expect(s.stageTextColor).toBe(`text-[${s.borderColor}]`);
      expect(s.icon).toMatch(/^kanban-/);
    }
  });
});

describe("APP_CONFIG", () => {
  it("has static defaults", () => {
    expect(APP_CONFIG.MOCK_DELAY_MS).toBe(400);
    expect(APP_CONFIG.DASHBOARD_MOCK).toBe(false);
  });

  it("enables mock mode only outside production and only when explicitly 'true'", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "true");
    expect(APP_CONFIG.MOCK_MODE).toBe(true);
    vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "1");
    expect(APP_CONFIG.MOCK_MODE).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "");
    expect(APP_CONFIG.MOCK_MODE).toBe(false);
  });

  it("never enables mock mode in production, even if the flag is set", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "true");
    expect(APP_CONFIG.MOCK_MODE).toBe(false);
  });

  it("reads each URL from its env var and defaults to an empty string", () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.example.com");
    vi.stubEnv("NEXT_PUBLIC_STORAGE_URL", "https://cdn.example.com");
    vi.stubEnv("NEXT_PUBLIC_AI_BASE_URL", "https://ai.example.com");
    vi.stubEnv("NEXT_PUBLIC_SOCKET_URL", "wss://ws.example.com");
    expect(APP_CONFIG.API_BASE_URL).toBe("https://api.example.com");
    expect(APP_CONFIG.STORAGE_URL).toBe("https://cdn.example.com");
    expect(APP_CONFIG.AI_BASE_URL).toBe("https://ai.example.com");
    expect(APP_CONFIG.SOCKET_URL).toBe("wss://ws.example.com");

    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_STORAGE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_AI_BASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SOCKET_URL", "");
    expect(APP_CONFIG.API_BASE_URL).toBe("");
    expect(APP_CONFIG.STORAGE_URL).toBe("");
    expect(APP_CONFIG.AI_BASE_URL).toBe("");
    expect(APP_CONFIG.SOCKET_URL).toBe("");
  });
});
