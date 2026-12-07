// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Guards .github/workflows/ci.yml: the two gates added for the Grand Global review (X-14) must stay
// in the workflow, run in the right order, and point at scripts that exist.
const root = process.cwd();
const ci = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { scripts: Record<string, string> };

const at = (needle: string) => ci.indexOf(needle);

describe("ci.yml gates", () => {
  it("runs the skipped-test gate, with its self-test first, before the unit tests", () => {
    expect(at("check-skipped-tests.mjs --self-test")).toBeGreaterThan(-1);
    expect(at("node .github/scripts/check-skipped-tests.mjs\n")).toBeGreaterThan(at("--self-test"));
    expect(at("check-skipped-tests.mjs")).toBeLessThan(at("pnpm test\n"));
  });

  it("runs the critical-module coverage gate after the unit tests and before the build", () => {
    const gate = at("pnpm run test:coverage:critical");
    expect(gate).toBeGreaterThan(at("pnpm test\n"));
    expect(gate).toBeLessThan(at("pnpm run build"));
  });

  it("points at scripts that exist", () => {
    expect(pkg.scripts["test:coverage:critical"]).toBeTruthy();
    expect(() => readFileSync(join(root, ".github/scripts/check-skipped-tests.mjs"), "utf8")).not.toThrow();
  });

  it("still runs lint and typecheck before the tests and the build", () => {
    const lint = at("pnpm run lint");
    const typecheck = at("npx tsc --noEmit");
    expect(lint).toBeGreaterThan(-1);
    expect(typecheck).toBeGreaterThan(lint);
    expect(typecheck).toBeLessThan(at("pnpm test\n"));
  });

  it("runs the browser journeys in their own job, with axe as a blocking check", () => {
    const job = ci.slice(at("\n  e2e:"));
    expect(job.length).toBeGreaterThan(0);
    expect(job).toContain("playwright install --with-deps chromium");
    expect(job).toContain("pnpm run test:e2e");
    expect(job).not.toContain("E2E_AXE_REPORT_ONLY");
    expect(job).toContain("actions/upload-artifact@");
    expect(pkg.scripts["test:e2e"]).toContain("playwright.e2e.config.ts");
  });
});
