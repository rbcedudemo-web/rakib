import Link from "next/link";
import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import type { HomeworkRow } from "@/lib/school/types";
import { Badge, Card } from "@/components/ui";
import { loadCatalog } from "@/lib/admin/catalog";
import { HomeworkBuilder } from "./HomeworkBuilder";

export const metadata = { title: "My School" };

interface Overview { students: number; homework: number; submissions: number; to_mark: number; teachers: unknown[] }

export default async function SchoolHome() {
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  const supabase = await createClient();
  const [{ data: ov }, { data: hw }, catalog] = await Promise.all([supabase.rpc("school_overview"), supabase.rpc("school_homework"), loadCatalog()]);
  const o = (ov ?? {}) as Overview;
  const rows = (hw ?? []) as HomeworkRow[];
  const stats = [
    { k: "school.stat.students" as const, v: o.students ?? 0 },
    { k: "school.stat.teachers" as const, v: (o.teachers ?? []).length },
    { k: "school.stat.homework" as const, v: o.homework ?? 0 },
    { k: "school.stat.toMark" as const, v: o.to_mark ?? 0 },
  ];
  return (
    <main className="space-y-5">
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.k} className="p-4 text-center">
            <div className="text-2xl font-bold text-primary-700">{num(s.v)}</div>
            <div className="mt-1 text-xs text-neutral-600 sm:text-sm">{t(s.k)}</div>
          </Card>
        ))}
      </section>
      <section id="homework" className="space-y-3">
        <h1 className="text-xl font-bold text-neutral-900">{t("school.hw.title.list")}</h1>
        <HomeworkBuilder subjects={catalog.subjects.filter((s) => s.is_active)} chapters={catalog.chapters} />
        {rows.length === 0 ? (
          <Card className="text-neutral-600">{t("school.hw.empty")}</Card>
        ) : (
          <ul className="space-y-2">
            {rows.map((h) => {
              const open = new Date(h.due_at).getTime() > Date.now();
              return (
                <li key={h.id}>
                  <Link href={`/school/homework/${h.id}`} className="block rounded-card border border-neutral-200 bg-white p-4 shadow-sm hover:border-primary-600">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-primary-700">{t("class.label")} {num(h.class_id)} · {h.subject}</span>
                      {open ? <Badge tone="green">{t("school.hw.open")}</Badge> : <Badge tone="gray">{t("school.hw.closed")}</Badge>}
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
        )}
      </section>
    </main>
  );
}
