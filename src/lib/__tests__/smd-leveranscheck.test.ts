import { describe, expect, it } from "vitest";
import { applySmdScanCount, getKfpPerDfp, getSmdDeliveryStatus } from "../smd-leveranscheck";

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

describe("getSmdDeliveryStatus", () => {
  it("flags items SMD marked as not delivered, including scanned items", () => {
    expect(
      getSmdDeliveryStatus({
        notDelivered: true,
        expectedDfp: 0,
        scannedDfp: 0,
        scannedKfp: 0,
        kfpPerDfp: null,
      }),
    ).toBe("Ej levererad enligt SMD");
    expect(
      getSmdDeliveryStatus({
        notDelivered: true,
        expectedDfp: 0,
        scannedDfp: 0,
        scannedKfp: 1,
        kfpPerDfp: null,
      }),
    ).toBe("Avvikelse: hittad trots ej levererad");
  });

  it("does not mark a row as matching when KFP conversion is missing", () => {
    expect(
      getSmdDeliveryStatus({
        notDelivered: false,
        expectedDfp: 1,
        scannedDfp: 1,
        scannedKfp: 1,
        kfpPerDfp: null,
      }),
    ).toBe("Omräkning saknas");
  });
});
