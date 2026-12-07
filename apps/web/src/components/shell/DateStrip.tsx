import { CalendarDays } from "lucide-react";
import { BANGLA_MONTHS, BANGLA_WEEKDAYS, dhakaDay, toBanglaDate, toBanglaDigits, type Locale } from "@rupshi/shared";

/** Today in Bangladesh: weekday, Bangla date (বঙ্গাব্দ) and English date, side by side. */
export function DateStrip({ locale, className = "" }: { locale: Locale; className?: string }) {
  const { y, m, d, weekday } = dhakaDay();
  const b = toBanglaDate(y, m, d);
  const bangla = `${toBanglaDigits(b.day)} ${BANGLA_MONTHS[b.month]} ${toBanglaDigits(b.year)} বঙ্গাব্দ`;
  const greg = new Date(Date.UTC(y, m - 1, d, 6));
  const english = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(greg);
  const day = locale === "bn" ? BANGLA_WEEKDAYS[weekday] : new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(greg);
  return (
    <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-neutral-600 ${className}`}>
      <CalendarDays aria-hidden="true" className="h-4 w-4 text-primary-600" />
      <b className="font-semibold text-neutral-900">{day}</b>
      <span>{bangla}</span>
      <span aria-hidden="true" className="h-4 w-px bg-neutral-300" />
      <span>{english}</span>
    </p>
  );
}
