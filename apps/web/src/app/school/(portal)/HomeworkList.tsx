import Link from "next/link";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import type { HomeworkRow } from "@/lib/school/types";
import { Badge } from "@/components/ui";

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

/** Homework cards: class, subject, title, due time, submitted and marked counts. */
export function HomeworkList({ rows, locale, t }: { rows: HomeworkRow[]; locale: string; t: T }) {
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  return (
    <ul className="space-y-2">
      {rows.map((h) => {
        const open = new Date(h.due_at).getTime() > Date.now();
        const toMark = Math.max(0, h.submitted - h.marked);
        return (
          <li key={h.id}>
            <Link href={`/school/homework/${h.id}`} className="block rounded-[14px] border border-neutral-200 bg-white p-4 hover:border-primary-600">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-primary-700">{t("class.label")} {num(h.class_id)} · {h.subject}</span>
                <span className="flex gap-1.5">
                  {toMark > 0 && <Badge tone="amber">{t("school.hw.toMarkN", { n: num(toMark) })}</Badge>}
                  {open ? <Badge tone="green">{t("school.hw.open")}</Badge> : <Badge tone="gray">{t("school.hw.closed")}</Badge>}
                </span>
              </div>
              <div className="mt-1 font-semibold text-neutral-900">{h.title}</div>
              <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-neutral-600">
                <span>{t("school.hw.due")}: {when.format(new Date(h.due_at))}</span>
                <span>{t("school.hw.submittedOf", { n: num(h.submitted), total: num(h.students) })}</span>
                <span>{t("school.hw.markedN", { n: num(h.marked) })}</span>
                {h.teacher_name && <span>{h.teacher_name}</span>}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
