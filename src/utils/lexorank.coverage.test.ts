import { describe, it, expect } from "vitest";
import { getLexoRankBetween, generateInitialRank, compareLexoRanks } from "./lexorank";

describe("getLexoRankBetween - numeric ranks", () => {
  it("returns the default step for an empty column", () => {
    expect(getLexoRankBetween(null, null)).toBe("000000065536");
  });

  it("places before the first item at half its value", () => {
    expect(getLexoRankBetween(null, "000000065536")).toBe("000000032768");
  });

  it("appends after the last item with a fixed step", () => {
    expect(getLexoRankBetween("000000065536", null)).toBe("000000131072");
  });

  it("returns the midpoint between two numeric ranks and stays strictly between", () => {
    const r = getLexoRankBetween("000000000010", "000000000020");
    expect(r).toBe("000000000015");
    expect(compareLexoRanks("000000000010", r)).toBeLessThan(0);
    expect(compareLexoRanks(r, "000000000020")).toBeLessThan(0);
  });

  it("falls through to the alphanumeric path when adjacent numeric ranks leave no gap", () => {
    const r = getLexoRankBetween("000000000010", "000000000011");
    expect(r.startsWith("0|")).toBe(true);
    expect(r.endsWith(":")).toBe(true);
  });
});

describe("getLexoRankBetween - alphanumeric ranks", () => {
  it("mid-point between two keys with a gap", () => {
    expect(getLexoRankBetween("0|a:", "0|e:")).toBe("0|c:");
  });

  it("strips the bucket prefix and trailing colon on both sides", () => {
    expect(getLexoRankBetween("1|a:", "2|e:")).toBe("0|c:");
  });

  it("before the first item generates a key lower than it", () => {
    const r = getLexoRankBetween(null, "0|m:");
    expect(r).toBe("0|b:");
    expect(r < "0|m:").toBe(true);
  });

  it("after the last item increments the last character", () => {
    expect(getLexoRankBetween("0|a:", null)).toBe("0|b:");
  });

  it("after a key ending in the max character extends it with the mid character", () => {
    expect(getLexoRankBetween("0|az:", null)).toBe("0|azi:");
  });

  it("copies identical leading characters before splitting", () => {
    expect(getLexoRankBetween("0|aa:", "0|ae:")).toBe("0|ac:");
  });

  it("treats a shorter previous key as padded with the minimum character", () => {
    const r = getLexoRankBetween("0|a:", "0|ab:");
    expect(r).toBe("0|a5:");
  });

  it("adjacent characters descend into the remainder of the previous key", () => {
    expect(getLexoRankBetween("0|ab:", "0|ac:")).toBe("0|abi:");
    const r = getLexoRankBetween("0|ab:", "0|ac:");
    expect("0|ab:" < r && r < "0|ac:").toBe(true);
  });

  it("adjacent characters with a longer previous key recurse against the maximum", () => {
    const r = getLexoRankBetween("0|abz:", "0|ac:");
    expect(r).toBe("0|abzh:");
  });

  it("mixes numeric and alphanumeric inputs through the fallback", () => {
    const r = getLexoRankBetween("000000000010", "0|z:");
    expect(r.startsWith("0|")).toBe(true);
  });
});

describe("generateInitialRank", () => {
  it("spaces ranks by 65536 as zero-padded 12-digit strings", () => {
    expect(generateInitialRank(0)).toBe("000000065536");
    expect(generateInitialRank(1)).toBe("000000131072");
    expect(generateInitialRank(9)).toBe("000000655360");
    expect(generateInitialRank(3)).toHaveLength(12);
  });

  it("produces strictly ascending ranks", () => {
    const ranks = [0, 1, 2, 3, 4].map(generateInitialRank);
    expect([...ranks].sort()).toEqual(ranks);
  });
});

describe("compareLexoRanks", () => {
  it("compares two ranks lexicographically", () => {
    expect(compareLexoRanks("000000000001", "000000000002")).toBeLessThan(0);
    expect(compareLexoRanks("000000000002", "000000000001")).toBeGreaterThan(0);
    expect(compareLexoRanks("a", "a")).toBe(0);
  });

  it("sorts missing ranks last", () => {
    expect(compareLexoRanks("a", null)).toBe(-1);
    expect(compareLexoRanks("a", undefined)).toBe(-1);
    expect(compareLexoRanks(null, "a")).toBe(1);
    expect(compareLexoRanks(undefined, "a")).toBe(1);
    expect(compareLexoRanks(null, undefined)).toBe(0);
    expect(compareLexoRanks("", "")).toBe(0);
  });

  it("yields a stable ordering usable with Array.sort", () => {
    const sorted = ["c", null, "a", undefined, "b"].sort((x, y) => compareLexoRanks(x, y));
    expect(sorted.slice(0, 3)).toEqual(["a", "b", "c"]);
  });
});
