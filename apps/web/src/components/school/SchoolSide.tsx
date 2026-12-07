import Link from "next/link";
import { dhakaDay, toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { createClient } from "@/lib/supabase/server";
import { IconChip, type Hue } from "@/components/shell/Tiles";
import type { ShellIconName } from "@/components/shell/icons";

interface CalRow { id: string; starts_on: string; ends_on: string; title: string; kind: "holiday" | "exam" | "event"; days: number }
interface NoticeRow { id: string; title: string; pinned: boolean; created_at: string }
interface AttToday { holiday: string | null; sections: { marked: number }[] }

/**
 * The right-hand column of the school portal on very wide screens: what is still
 * waiting today, the coming holidays and exams, and the latest notices.
 */
export async function SchoolSide({ t, locale, joinWaiting, toMark, admin }: {
  t: (k: MessageKey, v?: Record<string, string | number>) => string; locale: string; joinWaiting: number; toMark: number; admin: boolean;
}) {
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const { y, m, d } = dhakaDay();
  const iso = (dt: Date) => dt.toISOString().slice(0, 10);
  const today = new Date(Date.UTC(y, m - 1, d));
  const until = new Date(today); until.setUTCDate(until.getUTCDate() + 60);
  const supabase = await createClient();
  const [{ data: cal }, { data: notices }, { data: att }] = await Promise.all([
    supabase.rpc("school_calendar_list", { p_from: iso(today), p_to: iso(until) }),
    supabase.rpc("school_notices_list"),
    supabase.rpc("school_attendance_today"),
  ]);
  const coming = ((cal ?? []) as CalRow[]).slice(0, 4);
  const latest = ((notices ?? []) as NoticeRow[]).slice(0, 3);
  const a = (att ?? { holiday: null, sections: [] }) as AttToday;
  const notTaken = a.holiday ? 0 : a.sections.filter((s) => s.marked === 0).length;
  const fmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const day = (s: string) => fmt.format(new Date(s + "T00:00:00Z"));

  const todo: { icon: ShellIconName; hue: Hue; text: string; href: string }[] = [];
  if (notTaken > 0) todo.push({ icon: "attendance", hue: "rose", text: t("school.side.attNotTaken", { n: num(notTaken) }), href: "/school/attendance" });
  if (toMark > 0) todo.push({ icon: "homework", hue: "amber", text: t("school.side.toMark", { n: num(toMark) }), href: "/school/homework" });
  if (joinWaiting > 0) todo.push({ icon: "students", hue: "blue", text: t("school.side.joinWaiting", { n: num(joinWaiting) }), href: "/school/students?tab=requests" });
  const KIND: Record<CalRow["kind"], { hue: Hue; icon: ShellIconName }> = {
    holiday: { hue: "amber", icon: "calendar" }, exam: { hue: "violet", icon: "exams" }, event: { hue: "green", icon: "today" },
  };

  const box = "rounded-[14px] border border-neutral-200 bg-white p-4";
  const head = (k: MessageKey, href?: string) => (
    <div className="mb-2 flex items-center justify-between">
      <h2 className="text-sm font-bold text-neutral-900">{t(k)}</h2>
      {href && <Link href={href} className="text-xs font-semibold text-primary-700">{t("school.side.all")} →</Link>}
    </div>
  );
  return (
    <>
      <section className={box}>
        {head("school.side.todo")}
        {todo.length === 0 ? <p className="text-sm text-primary-700">✓ {t("school.side.allDone")}</p> : (
          <ul className="space-y-2">
            {todo.map((x) => (
              <li key={x.href}>
                <Link href={x.href} className="flex items-center gap-3 rounded-[10px] p-1 hover:bg-neutral-50">
                  <IconChip icon={x.icon} hue={x.hue} />
                  <span className="text-sm font-semibold text-neutral-800">{x.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={box}>
        {head("school.side.coming", "/school/calendar")}
        {coming.length === 0 ? <p className="text-sm text-neutral-600">{t("school.side.nothingComing")}</p> : (
          <ul className="space-y-2">
            {coming.map((c) => (
              <li key={c.id} className="flex items-center gap-3">
                <IconChip icon={KIND[c.kind].icon} hue={KIND[c.kind].hue} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-neutral-900" title={c.title}>{c.title}</span>
                  <span className="block text-xs text-neutral-500">{day(c.starts_on)}{c.days > 1 ? ` – ${day(c.ends_on)}` : ""}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={box}>
        {head("school.side.notices", "/school/notices")}
        {latest.length === 0 ? <p className="text-sm text-neutral-600">{t("school.side.noNotices")}</p> : (
          <ul className="divide-y divide-neutral-100">
            {latest.map((n) => (
              <li key={n.id} className="py-2 first:pt-0 last:pb-0">
                <span className="block text-sm font-semibold text-neutral-900">{n.pinned ? "📌 " : ""}{n.title}</span>
                <span className="block text-xs text-neutral-500">{day(n.created_at.slice(0, 10))}</span>
              </li>
            ))}
          </ul>
        )}
        {admin && <Link href="/school/notices" className="mt-3 block text-xs font-semibold text-primary-700">+ {t("school.side.newNotice")}</Link>}
      </section>
    </>
  );
}
