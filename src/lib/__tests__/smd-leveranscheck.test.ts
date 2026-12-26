import { describe, expect, it } from "vitest";
import { applySmdScanCount, getKfpPerDfp } from "../smd-leveranscheck";

describe("getKfpPerDfp", () => {
  it("uses an explicit KFP quantity from the order unit", () => {
    expect(getKfpPerDfp("Förpackning (12 KFP)")).toBe(12);
    expect(getKfpPerDfp("2,5 KFP")).toBe(2.5);
  });

  it("does not invent a conversion when the order unit omits it", () => {
    expect(getKfpPerDfp("DFP")).toBeNull();
    expect(getKfpPerDfp("")).toBeNull();
  });

  it("rejects a zero or invalid KFP quantity", () => {
    expect(getKfpPerDfp("0 KFP")).toBeNull();
  });
});

describe("applySmdScanCount", () => {
  it("adds to or replaces the total for the scanned unit only", () => {
    const current = { dfp: 2, kfp: 4 };
    expect(applySmdScanCount(current, "kfp", "add", 3)).toEqual({ dfp: 2, kfp: 7 });
    expect(applySmdScanCount(current, "dfp", "set", 5)).toEqual({ dfp: 5, kfp: 4 });
  });

  it("rejects invalid counts and adding zero", () => {
    expect(() => applySmdScanCount({ dfp: 0, kfp: 0 }, "dfp", "add", 0)).toThrow();
    expect(() => applySmdScanCount({ dfp: 0, kfp: 0 }, "kfp", "set", -1)).toThrow();
    expect(() => applySmdScanCount({ dfp: 0, kfp: 0 }, "kfp", "set", 1.5)).toThrow();
  });
});
