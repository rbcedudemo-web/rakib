import { toBanglaDigits, type Locale, type MessageKey } from "@rupshi/shared";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface MyRoutine {
  section: { class_id: number; name: string } | null;
  periods: { id: string; number: number; starts_at: string; ends_at: string; is_break: boolean; name: string | null }[];
  cells: { weekday: number; period_id: string; subject: string; teacher: string | null; room: string | null }[];
  attendance: { date: string; status: "present" | "absent" | "late" | "leave" }[];
  holidays: { starts_on: string; ends_on: string; title: string }[];
}

const WEEKDAYS = [6, 0, 1, 2, 3, 4];
const DAY_KEYS: MessageKey[] = ["day.sun", "day.mon", "day.tue", "day.wed", "day.thu", "day.fri", "day.sat"];
const hhmm = (t: string) => t.slice(0, 5);
type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

/** What a student sees of their school: class routine, own attendance, coming holidays. */
export function MySchoolRoutine({ r, t, locale, todayWeekday }: { r: MyRoutine; t: T; locale: Locale; todayWeekday: number }) {
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  if (!r.section) return null;
  const at = (d: number, p: string) => r.cells.find((c) => c.weekday === d && c.period_id === p);
  const present = r.attendance.filter((a) => a.status === "present" || a.status === "late").length;
  const dayFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const today = r.periods.map((p) => ({ p, c: at(todayWeekday, p.id) })).filter((x) => x.c);

  return (
    <div className="space-y-4">
      <section className="rounded-[14px] border border-neutral-200 bg-white p-4">
        <h2 className="mb-2 text-lg font-bold text-neutral-900">{t("school.my.today")}</h2>
        {todayWeekday === 5 ? <p className="text-sm text-neutral-600">{t("school.routine.weeklyOff")}</p>
          : today.length === 0 ? <p className="text-sm text-neutral-600">{t("school.routine.noClasses")}</p> : (
          <ul className="divide-y divide-neutral-100">
            {today.map(({ p, c }) => (
              <li key={p.id} className="flex items-center gap-3 py-2">
                <span className="w-24 shrink-0 text-sm font-semibold tabular-nums text-neutral-700">{hhmm(p.starts_at)}–{hhmm(p.ends_at)}</span>
                <span className="min-w-0 flex-1"><b className="block text-neutral-900">{c!.subject}</b>
                  <span className="block text-sm text-neutral-600">{c!.teacher ?? ""}{c!.room ? ` · ${c!.room}` : ""}</span></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-[14px] border border-neutral-200 bg-white p-4">
        <h2 className="mb-2 text-lg font-bold text-neutral-900">{t("school.my.routine", { section: r.section.name, cls: num(r.section.class_id) })}</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-separate border-spacing-1 text-sm">
            <thead><tr><th /> {WEEKDAYS.map((d) => <th key={d} className="pb-1 text-xs font-semibold text-neutral-600">{t(DAY_KEYS[d])}</th>)}</tr></thead>
            <tbody>
              {r.periods.filter((p) => !p.is_break).map((p) => (
                <tr key={p.id}>
                  <th scope="row" className="whitespace-nowrap rounded-lg bg-neutral-50 px-2 py-1 text-left text-xs font-semibold text-neutral-700">{hhmm(p.starts_at)}</th>
                  {WEEKDAYS.map((d) => {
                    const c = at(d, p.id);
                    return <td key={d} className={cn("rounded-lg px-2 py-1 align-top", c ? "bg-primary-50/60" : "bg-neutral-50", d === todayWeekday && "ring-1 ring-primary-500")}>
                      {c && <><span className="block font-semibold text-neutral-900">{c.subject}</span><span className="block text-xs text-neutral-600">{c.teacher ?? ""}</span></>}
                    </td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-[14px] border border-neutral-200 bg-white p-4">
        <h2 className="mb-1 text-lg font-bold text-neutral-900">{t("school.my.attendance")}</h2>
        <p className="mb-2 text-sm text-neutral-600">{t("school.my.attendanceNote", { n: num(present), total: num(r.attendance.length) })}</p>
        <ul className="flex flex-wrap gap-1.5">
          {r.attendance.slice(0, 30).reverse().map((a) => (
            <li key={a.date} title={`${dayFmt.format(new Date(a.date + "T00:00:00Z"))} · ${t(`school.att.${a.status}` as MessageKey)}`}
              className={cn("flex h-9 w-12 flex-col items-center justify-center rounded-lg text-[11px] font-semibold",
                a.status === "present" ? "bg-primary-100 text-primary-800" : a.status === "absent" ? "bg-accent-100 text-accent-700"
                  : a.status === "late" ? "bg-highlight-100 text-[#7a5300]" : "bg-[#efe8fb] text-[#6d3fc0]")}>
              <span>{dayFmt.format(new Date(a.date + "T00:00:00Z"))}</span>
            </li>
          ))}
        </ul>
        {r.attendance.length === 0 && <p className="text-sm text-neutral-500">{t("school.my.attendanceEmpty")}</p>}
      </section>

      {r.holidays.length > 0 && (
        <section className="rounded-[14px] border border-neutral-200 bg-white p-4">
          <h2 className="mb-2 text-lg font-bold text-neutral-900">{t("school.my.holidays")}</h2>
          <ul className="space-y-1.5">
            {r.holidays.map((h) => (
              <li key={h.starts_on} className="flex flex-wrap items-center gap-2 text-sm">
                <Badge tone="amber">{dayFmt.format(new Date(h.starts_on + "T00:00:00Z"))}{h.ends_on !== h.starts_on && ` – ${dayFmt.format(new Date(h.ends_on + "T00:00:00Z"))}`}</Badge>
                <span className="text-neutral-800">{h.title}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
