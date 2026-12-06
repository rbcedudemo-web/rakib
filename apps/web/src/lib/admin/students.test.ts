import { describe, expect, it } from "vitest";
import { studentFilter, studentQuery } from "./students";

describe("student list filter", () => {
  it("reads class and search from the URL", () => {
    expect(studentFilter(new URLSearchParams("class=9&q=%20Mim%20"))).toEqual({ classId: 9, q: "Mim" });
  });
  it("turns Bangla digits into 0-9", () => {
    expect(studentFilter(new URLSearchParams("q=০১৭১১")).q).toBe("01711");
  });
  it("ignores a class outside 6-12", () => {
    expect(studentFilter(new URLSearchParams("class=13")).classId).toBeNull();
    expect(studentFilter(new URLSearchParams("class=abc")).classId).toBeNull();
  });
  it("makes the download query", () => {
    expect(studentQuery({ classId: 10, q: "০১৭" })).toBe("?students=1&class=10&q=%E0%A7%A6%E0%A7%A7%E0%A7%AD");
    expect(studentQuery({ classId: null, q: "" })).toBe("?students=1");
  });
});
