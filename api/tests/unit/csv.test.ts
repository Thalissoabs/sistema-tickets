import { describe, expect, it } from "vitest";
import { csvEscape, toCsv } from "../../src/domain/csv.js";

describe("CSV formatting", () => {
  it("leaves simple values untouched", () => {
    expect(csvEscape("TK-0001")).toBe("TK-0001");
    expect(csvEscape(42)).toBe("42");
    expect(csvEscape(null)).toBe("");
  });

  it("quotes commas, quotes and newlines", () => {
    expect(csvEscape("Printer, floor 2")).toBe('"Printer, floor 2"');
    expect(csvEscape('He said "hello"')).toBe('"He said ""hello"""');
    expect(csvEscape("line1\nline2")).toBe('"line1\nline2"');
  });

  it("neutralises spreadsheet formulas", () => {
    expect(csvEscape("=HYPERLINK(\"http://evil\")")).toBe(`"'=HYPERLINK(""http://evil"")"`);
    expect(csvEscape("+1")).toBe("'+1");
    expect(csvEscape("-1")).toBe("'-1");
    expect(csvEscape("@cmd")).toBe("'@cmd");
  });

  it("builds CRLF rows with a trailing newline", () => {
    expect(toCsv(["a", "b"], [["1", "2"]])).toBe("a,b\r\n1,2\r\n");
  });
});
