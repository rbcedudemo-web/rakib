/**
 * Bangladesh's revised Bangla calendar (বঙ্গাব্দ), used since 1987 and revised in 2019:
 * the year starts on 14 April, Boishakh to Ashwin have 31 days, Kartik to Magh and Chaitra
 * 30, and Falgun 29 (30 when the Gregorian year it falls in is a leap year).
 */
export const BANGLA_MONTHS = [
  "বৈশাখ", "জ্যৈষ্ঠ", "আষাঢ়", "শ্রাবণ", "ভাদ্র", "আশ্বিন",
  "কার্তিক", "অগ্রহায়ণ", "পৌষ", "মাঘ", "ফাল্গুন", "চৈত্র",
] as const;

export const BANGLA_WEEKDAYS = ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"] as const;

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export interface BanglaDate { day: number; month: number; year: number }

/** The Bangla date of a calendar day given as year, month (1-12), day. */
export function toBanglaDate(y: number, m: number, d: number): BanglaDate {
  const start = Date.UTC(m > 4 || (m === 4 && d >= 14) ? y : y - 1, 3, 14);
  const startYear = new Date(start).getUTCFullYear();
  let days = Math.round((Date.UTC(y, m - 1, d) - start) / 86400000);
  const lengths = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, isLeap(startYear + 1) ? 30 : 29, 30];
  let month = 0;
  while (month < 11 && days >= (lengths[month] ?? 31)) days -= lengths[month++] ?? 31;
  return { day: days + 1, month, year: startYear - 593 };
}

/** Today's (or the given instant's) calendar day in Bangladesh time. */
export function dhakaDay(at: Date = new Date()): { y: number; m: number; d: number; weekday: number } {
  const t = new Date(at.getTime() + 6 * 3600000);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), weekday: t.getUTCDay() };
}
