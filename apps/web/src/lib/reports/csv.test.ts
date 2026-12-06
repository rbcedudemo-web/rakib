import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("report CSV", () => {
  it("starts with a BOM, quotes cells and doubles quotes", () => {
    const out = toCsv([["পাঠ", "নম্বর"], ['ম "ফলা"', 8]]);
    expect(out.startsWith("﻿")).toBe(true);
    expect(out).toContain('"পাঠ","নম্বর"\r\n');
    expect(out).toContain('"ম ""ফলা""","8"');
  });
  it("stops formulas and keeps empty cells", () => {
    expect(toCsv([["=SUM(A1)", null, "-5"]])).toBe('﻿"\'=SUM(A1)","","\'-5"\r\n');
  });
});
