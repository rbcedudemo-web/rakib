import { describe, expect, it } from "vitest";
import { parseRoster, splitPasted } from "./rosterImport";

describe("parseRoster", () => {
  it("reads Bangla headers in any order with up to 3 guardian numbers", () => {
    const r = parseRoster([
      ["ছাত্র-ছাত্রীর তালিকা"],
      ["রোল", "নাম", "শ্রেণি", "শাখা", "বিভাগ", "অভিভাবকের মোবাইল ১", "অভিভাবকের মোবাইল ২", "স্কুল আইডি"],
      ["১", "তানিয়া", "৯", "ক", "বিজ্ঞান", "01711-000001", "01811000001", ""],
      [2, "রাফি", 9, "ক", "ব্যবসায় শিক্ষা", "", "", "RHS-27-09ক-2"],
      ["", "", "", "", "", "", "", ""],
      ["৩", "", "৯", "ক"],
      ["4", "x", "5", "ক"],
    ]);
    expect(r.missing).toEqual([]);
    expect(r.rows).toEqual([
      { class: 9, section: "ক", roll: 1, name: "তানিয়া", group: "science", phones: ["01711-000001", "01811000001"] },
      { class: 9, section: "ক", roll: 2, name: "রাফি", code: "RHS-27-09ক-2", group: "commerce", phones: [] },
    ]);
    expect(r.problems).toEqual([{ line: 6, reason: "name" }, { line: 7, reason: "class" }]);
  });
  it("reads English headers and pasted cells", () => {
    const r = parseRoster(splitPasted("Class\tSection\tRoll\tName\tGuardian phone\n10\tB\t12\tSumi\t01911000002\n"));
    expect(r.rows).toEqual([{ class: 10, section: "B", roll: 12, name: "Sumi", phones: ["01911000002"] }]);
  });
  it("reads the shift column", () => {
    const r = parseRoster([["শ্রেণি", "শাখা", "রোল", "শিক্ষার্থীর নাম", "শিফট"], ["৬", "বালিকা", "১", "নুসরাত", "প্রভাতি"], ["৬", "বালক", "১", "রাফি", "দিবা"], ["7", "B", "2", "Sumi", ""]]);
    expect(r.rows.map((x) => x.shift)).toEqual(["morning", "day", undefined]);
  });
  it("says which columns are missing", () => {
    expect(parseRoster([["শ্রেণি", "রোল"], ["9", "1"]]).missing).toEqual(["section", "name"]);
    expect(parseRoster([["a", "b"]]).missing.length).toBe(4);
  });
});
