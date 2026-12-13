import { describe, it, expect } from "vitest";
import { parseCSV, parseCSVLine, csvEscape } from "./csv";

describe("csv", () => {
  it("parseCSV hanterar inbäddad radbrytning i citerat fält", () => {
    const text = 'a;b\n"x\ny";z\n';
    expect(parseCSV(text)).toEqual([
      ["a", "b"],
      ["x\ny", "z"],
    ]);
  });

  it("parseCSV hanterar BOM, \\r\\n och \"\"-escape", () => {
    const text = "﻿a;b\r\n\"x\"\"y\";2\r\n";
    expect(parseCSV(text)).toEqual([
      ["a", "b"],
      ['x"y', "2"],
    ]);
  });

  it("parseCSV hoppar över tomma rader och #-kommentarer", () => {
    const text = "# kommentar\na;b\n\nc;d\n";
    expect(parseCSV(text)).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("round-trip: csvEscape -> parseCSVLine", () => {
    const line = ["a;b", 'x"y', "=formula"].map(csvEscape).join(";");
    expect(parseCSVLine(line)).toEqual(["a;b", 'x"y', "'=formula"]);
  });
});
