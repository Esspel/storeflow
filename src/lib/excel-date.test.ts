import { describe, it, expect } from "vitest";
import { excelSerialToIsoDate } from "./excel-date";

describe("excelSerialToIsoDate", () => {
  it("textdatum YYYY-MM-DD bevaras", () => {
    expect(excelSerialToIsoDate("2026-08-26")).toBe("2026-08-26");
  });

  it("ogiltigt textdatum (31 feb) ger null", () => {
    expect(excelSerialToIsoDate("2026-02-31")).toBeNull();
  });

  it("numeriskt serialdatum konverteras", () => {
    // 46260 = 2026-08-26 i Excel 1900-systemet (verifierat mot XLSX SSF)
    expect(excelSerialToIsoDate(46260)).toBe("2026-08-26");
    expect(excelSerialToIsoDate("46260")).toBe("2026-08-26");
  });

  it("Date-objekt använder lokala komponenter", () => {
    expect(excelSerialToIsoDate(new Date(2026, 7, 26))).toBe("2026-08-26");
  });

  it("tomt/ogiltigt ger null", () => {
    expect(excelSerialToIsoDate("")).toBeNull();
    expect(excelSerialToIsoDate(null)).toBeNull();
    expect(excelSerialToIsoDate("inte ett datum")).toBeNull();
  });
});
