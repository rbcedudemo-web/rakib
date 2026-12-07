import { describe, expect, it } from "vitest";
import { parseCalendarRows, parseExamPapers, parseMarksSheet, parseRoutineBook, parseRoutineCell, toHhmm, toIsoDay } from "./schoolImports";

describe("dates and times", () => {
  it("reads the usual ways of writing them", () => {
    expect(toIsoDay("2027-06-14")).toBe("2027-06-14");
    expect(toIsoDay("১৪/০৬/২০২৭")).toBe("2027-06-14");
    expect(toIsoDay(new Date(Date.UTC(2027, 5, 14)))).toBe("2027-06-14");
    expect(toIsoDay(46552)).toBe("2027-06-14");
    expect(toIsoDay("31/02/2027")).toBeNull();
    expect(toHhmm("৮:৩০")).toBe("08:30");
    expect(toHhmm(0.5)).toBe("12:00");
  });
});

describe("routine", () => {
  it("reads a cell, a split group period and skips the tiffin", () => {
    expect(parseRoutineCell("বাংলা\nসাবিনা ইয়াসমিন\nকক্ষ ২০১")).toEqual([{ subject: "বাংলা", teacher: "সাবিনা ইয়াসমিন", room: "২০১" }]);
    expect(parseRoutineCell("বিজ্ঞান: পদার্থবিজ্ঞান\nকামাল\nকক্ষ ৩০১\nব্যবসায় শিক্ষা: হিসাববিজ্ঞান\nসাইফুল")).toEqual([
      { subject: "পদার্থবিজ্ঞান", teacher: "কামাল", room: "৩০১", group: "science" },
      { subject: "হিসাববিজ্ঞান", teacher: "সাইফুল", group: "commerce" },
    ]);
    expect(parseRoutineCell("টিফিন")).toEqual([]);
  });
  it("reads one sheet per section like the sample file", () => {
    const r = parseRoutineBook([
      { sheet: "নির্দেশনা", data: [["..."]] },
      { sheet: "৯-ক", data: [
        ["৯ শ্রেণি, ক শাখা"],
        ["দিন", "১ম ঘণ্টা", "২য় ঘণ্টা", "টিফিন", "৩য় ঘণ্টা"],
        ["শনিবার", "ইংরেজি\nশাহনাজ\nকক্ষ ২০১", "গণিত\nপ্রদীপ", "টিফিন", "বাংলা"],
        ["রবিবার", "", "বাংলা", "টিফিন", ""],
      ] },
    ]);
    expect(r.skipped).toEqual(["নির্দেশনা"]);
    expect(r.sections[0]).toMatchObject({ class: 9, section: "ক" });
    expect(r.sections[0]!.cells).toEqual([
      { weekday: 6, period: 1, subject: "ইংরেজি", teacher: "শাহনাজ", room: "২০১" },
      { weekday: 6, period: 2, subject: "গণিত", teacher: "প্রদীপ" },
      { weekday: 6, period: 3, subject: "বাংলা" },
      { weekday: 0, period: 2, subject: "বাংলা" },
    ]);
  });
});

describe("calendar, exam routine and marks", () => {
  it("reads the calendar sheet", () => {
    const r = parseCalendarRows([
      ["কী উপলক্ষে", "শুরু", "শেষ", "ধরন"],
      ["শহীদ দিবস", "2027-02-21", "2027-02-21", "ছুটি"],
      ["বার্ষিক ক্রীড়া", "2027-01-28", "", "অনুষ্ঠান"],
      ["ভুল", "2027-03-05", "2027-03-01", "ছুটি"],
    ]);
    expect(r.rows).toEqual([
      { line: 2, title: "শহীদ দিবস", starts: "2027-02-21", ends: "2027-02-21", kind: "holiday" },
      { line: 3, title: "বার্ষিক ক্রীড়া", starts: "2027-01-28", ends: "2027-01-28", kind: "event" },
    ]);
    expect(r.problems).toEqual([{ line: 4, reason: "date" }]);
  });
  it("reads the exam routine sheet", () => {
    const r = parseExamPapers([
      ["শ্রেণি", "শাখা", "বিষয়", "পূর্ণ নম্বর", "পাস নম্বর", "তারিখ", "সময়", "কক্ষ"],
      ["৬", "ক", "বাংলা", 100, 33, "2027-06-14", "08:00", "১০১"],
      ["৯", "বালক", "পদার্থবিজ্ঞান", 75, 25, "2027-06-15", "", ""],
    ]);
    expect(r.rows).toEqual([
      { line: 2, class: 6, section: "ক", subject: "বাংলা", full: 100, pass: 33, date: "2027-06-14", time: "08:00", room: "১০১" },
      { line: 3, class: 9, section: "বালক", subject: "পদার্থবিজ্ঞান", full: 75, pass: 25, date: "2027-06-15" },
    ]);
  });
  it("reads a marks sheet with an absent student", () => {
    const r = parseMarksSheet([
      ["রোল", "নাম", "বাংলা", "গণিত"],
      [1, "রিয়াদ", 49, "অ"],
      ["২", "সাদিয়া", "৭৩", ""],
    ]);
    expect(r.subjects).toEqual(["বাংলা", "গণিত"]);
    expect(r.marks).toEqual([
      { roll: 1, subject: "বাংলা", marks: 49, absent: false },
      { roll: 1, subject: "গণিত", marks: null, absent: true },
      { roll: 2, subject: "বাংলা", marks: 73, absent: false },
    ]);
  });
});
