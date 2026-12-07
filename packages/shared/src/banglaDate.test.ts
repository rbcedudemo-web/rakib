import { describe, expect, it } from "vitest";
import { dhakaDay, toBanglaDate } from "./banglaDate";

describe("toBanglaDate", () => {
  it("starts the year on 14 April", () => {
    expect(toBanglaDate(2026, 4, 14)).toEqual({ day: 1, month: 0, year: 1433 });
    expect(toBanglaDate(2026, 4, 13)).toEqual({ day: 30, month: 11, year: 1432 });
  });
  it("matches known dates", () => {
    expect(toBanglaDate(2026, 12, 7)).toEqual({ day: 22, month: 7, year: 1433 });
    expect(toBanglaDate(2026, 12, 16)).toEqual({ day: 1, month: 8, year: 1433 });
    expect(toBanglaDate(2027, 2, 21)).toEqual({ day: 8, month: 10, year: 1433 });
    expect(toBanglaDate(2026, 3, 26)).toEqual({ day: 12, month: 11, year: 1432 });
  });
  it("gives Falgun 30 days in a leap year", () => {
    // 1430: Falgun starts 14 Feb 2024 (leap), so 14 Mar 2024 is Falgun 30, 15 Mar is Chaitra 1
    expect(toBanglaDate(2024, 3, 14)).toEqual({ day: 30, month: 10, year: 1430 });
    expect(toBanglaDate(2024, 3, 15)).toEqual({ day: 1, month: 11, year: 1430 });
  });
});

describe("dhakaDay", () => {
  it("uses Bangladesh time", () => {
    expect(dhakaDay(new Date("2026-12-06T19:00:00Z"))).toEqual({ y: 2026, m: 12, d: 7, weekday: 1 });
  });
});
