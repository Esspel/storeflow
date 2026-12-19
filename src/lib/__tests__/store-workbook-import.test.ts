import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { parseStoreWorkbook } from "../store-workbook-import";

function makeWorkbookBuffer(rows: unknown[][]): ArrayBuffer {
  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Butiker");
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

describe("parseStoreWorkbook", () => {
  it("reads store rows from XLSX and ignores empty rows", () => {
    const result = parseStoreWorkbook(
      makeWorkbookBuffer([
        ["Butik / Enhet", "Butiks nr"],
        ["Butik A", 1234],
        ["", ""],
      ]),
    );

    expect(result.error).toBeUndefined();
    expect(result.rows).toEqual([{ "Butik / Enhet": "Butik A", "Butiks nr": "1234" }]);
  });

  it("rejects workbooks without a store name column", () => {
    const result = parseStoreWorkbook(makeWorkbookBuffer([["Butiks nr"], [1234]]));

    expect(result.rows).toEqual([]);
    expect(result.error).toContain("Saknad obligatorisk kolumn");
  });
});
