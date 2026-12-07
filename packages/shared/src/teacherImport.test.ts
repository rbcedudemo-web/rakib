import { describe, expect, it } from "vitest";
import { parseTeachers } from "./teacherImport";

describe("parseTeachers", () => {
  it("reads the demo teacher list with Bangla headers and keeps the password", () => {
    const r = parseTeachers([
      ["রূপসী উচ্চ বিদ্যালয়: শিক্ষক তালিকা"],
      [],
      ["কোড", "নাম", "পদবি", "শিফট", "যে বিষয় পড়ান", "শ্রেণি শিক্ষক", "মোবাইল (লগইন)", "পাসওয়ার্ড"],
      ["M1", "রিনা পারভীন", "সহকারী শিক্ষক", "প্রভাতি", "বাংলা", "৬ক", "01711-000102", "Rupshi@2027"],
      ["M2", "আব্দুল করিম", "সহকারী শিক্ষক", "প্রভাতি", "বাংলা", "", "০১৭১১০০০১০৩", ""],
    ]);
    expect(r.missing).toEqual([]);
    expect(r.rows).toEqual([
      { line: 4, name: "রিনা পারভীন", phone: "8801711000102", password: "Rupshi@2027", designation: "সহকারী শিক্ষক" },
      { line: 5, name: "আব্দুল করিম", phone: "8801711000103", designation: "সহকারী শিক্ষক" },
    ]);
  });
  it("reports bad and repeated numbers and a missing column", () => {
    const r = parseTeachers([["Name", "Mobile"], ["A", "123"], ["B", "01811000001"], ["C", "01811000001"], ["", "01811000002"]]);
    expect(r.rows.map((x) => x.name)).toEqual(["B"]);
    expect(r.problems).toEqual([{ line: 2, reason: "phone" }, { line: 4, reason: "duplicate" }, { line: 5, reason: "name" }]);
    expect(parseTeachers([["নাম", "বিষয়"]]).missing).toEqual(["name", "phone"]);
  });
});
