import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { accessibleTextColor, contrastRatio } from "./contrast";
import "@/app/globals.css";

describe("contrastRatio", () => {
  it("is 21 for black on white and 1 for identical colours", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777980", "#777980")).toBeCloseTo(1, 5);
  });
});

describe("accessibleTextColor", () => {
  it.each(["#0098E8", "#FFAF00", "#FF6B00", "#FF4345", "#777980", "#f5a623", "#006F1F"])(
    "makes %s readable on its own 12% tint",
    (hex) => {
      const out = accessibleTextColor(hex);
      const tint = [1, 3, 5].map((i) => Math.round(255 * 0.88 + parseInt(hex.slice(i, i + 2), 16) * 0.12));
      const bg = `#${tint.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
      expect(contrastRatio(out, bg)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("keeps a colour that already passes", () => {
    expect(accessibleTextColor("#006F1F")).toBe("#006f1f");
  });

  it("returns non-hex values untouched", () => {
    expect(accessibleTextColor("red")).toBe("red");
    expect(accessibleTextColor("#fff")).toBe("#fff");
    expect(accessibleTextColor("#336699", "white")).toBe("#336699");
  });

  it("falls back to black when no darker shade reaches the ratio", () => {
    expect(accessibleTextColor("#ffffff", "#000000", 0, 22)).toBe("#000000");
  });
});

describe("theme text tokens (globals.css)", () => {
  const css = readFileSync(path.resolve(import.meta.dirname, "../app/globals.css"), "utf8");
  const token = (name: string) => css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1] as string;

  it("text-muted reads at 4.5:1 on white and on the grey table header", () => {
    expect(token("muted")).toBeTruthy();
    expect(contrastRatio(token("muted"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("muted"), "#e8e8e9")).toBeGreaterThanOrEqual(4.5);
  });

  it("text-muted-on-dark reads at 4.5:1 on the navy sidebar", () => {
    expect(contrastRatio(token("muted-on-dark"), "#0b1220")).toBeGreaterThanOrEqual(4.5);
  });
});
