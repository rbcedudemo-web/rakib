import { type MessageKey } from "@rupshi/shared";
import { Card } from "@/components/ui";

export interface MyNotices {
  notices: { id: string; title: string; body: string; pinned: boolean; created_at: string }[];
  calendar: { starts_on: string; ends_on: string; title: string; kind: "holiday" | "exam" | "event" }[];
}
type T = (k: MessageKey, v?: Record<string, string | number>) => string;

/** The school's notices for this student, and the coming holidays and events. */
export function MySchoolNotices({ data, t, locale }: { data: MyNotices; t: T; locale: string }) {
  const fmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const date = (s: string) => fmt.format(new Date(`${s.slice(0, 10)}T00:00:00Z`));
  const kind: Record<string, MessageKey> = { holiday: "school.cal.holiday", exam: "school.cal.exam", event: "school.cal.event" };
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="space-y-2">
        <h2 className="text-lg font-bold text-neutral-900">📢 {t("me.school.notices")}</h2>
        {data.notices.length === 0 ? <p className="text-sm text-neutral-600">{t("me.school.noNotices")}</p> : (
          <ul className="space-y-2">
            {data.notices.slice(0, 6).map((n) => (
              <li key={n.id} className="rounded-[10px] border border-neutral-200 p-2.5">
                <b className="text-neutral-900">{n.pinned ? "📌 " : ""}{n.title}</b>
                <p className="mt-0.5 whitespace-pre-wrap text-sm text-neutral-700">{n.body}</p>
                <p className="mt-0.5 text-xs text-neutral-500">{date(n.created_at)}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="space-y-2">
        <h2 className="text-lg font-bold text-neutral-900">🗓️ {t("me.school.holidays")}</h2>
        {data.calendar.length === 0 ? <p className="text-sm text-neutral-600">{t("school.cal.none")}</p> : (
          <ul className="divide-y divide-neutral-100 text-sm">
            {data.calendar.slice(0, 8).map((c, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 py-2">
                <b className="flex-1 text-neutral-900">{c.title}</b>
                <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-neutral-700">{t(kind[c.kind] ?? "school.cal.event")}</span>
                <span className="text-neutral-600">{date(c.starts_on)}{c.starts_on !== c.ends_on ? ` – ${date(c.ends_on)}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
