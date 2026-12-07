import { describe, it, expect } from "vitest";
import { apiErrorText } from "./api-error";
import { isCoreStageName } from "./stage-rules";

describe("apiErrorText", () => {
  it("prefers the server message", () => {
    expect(apiErrorText({ response: { data: { message: "Bad dates" } } }, "x")).toBe("Bad dates");
  });
  it("reads the first DRF field error", () => {
    expect(apiErrorText({ response: { data: { image: ["Too big"] } } }, "x")).toBe("Too big");
  });
  it("falls back to the Error message, then the default", () => {
    expect(apiErrorText(new Error("boom"), "x")).toBe("boom");
    expect(apiErrorText({}, "fallback")).toBe("fallback");
  });
});

describe("isCoreStageName", () => {
  it("matches the stages the backend will not rename or delete", () => {
    expect(isCoreStageName(" New ")).toBe(true);
    expect(isCoreStageName("quote")).toBe(true);
    expect(isCoreStageName("Google")).toBe(false);
    expect(isCoreStageName(undefined)).toBe(false);
  });
});
