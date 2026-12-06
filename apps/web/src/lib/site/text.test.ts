import { describe, expect, it } from "vitest";
import { safeGroupLink, searchTerm, textBlocks } from "./text";

describe("site text", () => {
  it("splits headings and paragraphs", () => {
    expect(textBlocks("# ১. সাধারণ\nপ্রথম লাইন\nদ্বিতীয় লাইন\n\nনতুন অনুচ্ছেদ")).toEqual([
      { kind: "h", text: "১. সাধারণ" },
      { kind: "p", text: "প্রথম লাইন\nদ্বিতীয় লাইন" },
      { kind: "p", text: "নতুন অনুচ্ছেদ" },
    ]);
  });
  it("cleans a search term for the database filter", () => {
    expect(searchTerm("  ম ফলা, (নিয়ম)%  ")).toBe("ম ফলা নিয়ম");
  });
  it("allows only group links", () => {
    expect(safeGroupLink("https://www.facebook.com/groups/x")).toBe("https://www.facebook.com/groups/x");
    expect(safeGroupLink("https://chat.whatsapp.com/abc")).toBe("https://chat.whatsapp.com/abc");
    expect(safeGroupLink("javascript:alert(1)")).toBeNull();
    expect(safeGroupLink("https://facebook.com.evil.io/x")).toBeNull();
  });
});
