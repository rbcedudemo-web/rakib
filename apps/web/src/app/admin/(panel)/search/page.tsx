import Link from "next/link";
import { formatBdPhone, toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { studentFilter, type AdminStudentRow } from "@/lib/admin/students";
import { Card } from "@/components/ui";
import { PageTitle } from "@/components/shell/PortalShell";
import { Panel } from "@/components/shell/Tiles";

export const metadata = { title: "Search" };
export const dynamic = "force-dynamic";

/** The admin top bar's search: students, teachers, lessons and schools at once. */
export default async function AdminSearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q: raw } = await searchParams;
  const q = studentFilter(new URLSearchParams({ q: raw ?? "" })).q;
  const { t, locale } = await getT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const like = `%${q.replace(/[%_\\,()]/g, " ")}%`;
  const supabase = await createClient();
  const [students, teachers, lessons, schools] = q.length < 2 ? [[], [], [], []] : await Promise.all([
    supabase.rpc("admin_students", { p_class: null, p_search: q }).then((r) => ((r.data ?? []) as AdminStudentRow[]).slice(0, 20)),
    supabase.from("profiles").select("id, full_name, phone").eq("role", "teacher").or(`full_name.ilike.${like},phone.ilike.${like}`).limit(20)
      .then((r) => r.data ?? []),
    supabase.from("lessons").select("id, title, subject:subjects(class_id, name_bn, name_en)").ilike("title", like).limit(20)
      .returns<{ id: string; title: string; subject: { class_id: number; name_bn: string; name_en: string } | null }[]>().then((r) => r.data ?? []),
    supabase.from("schools").select("id, name, district").ilike("name", like).limit(20).then((r) => r.data ?? []),
  ]);
  const total = students.length + teachers.length + lessons.length + schools.length;
  const row = "flex flex-wrap items-baseline gap-x-2 py-2 text-sm";
  return (
    <main className="space-y-5">
      <PageTitle icon="search" title={t("admin.search.title")} note={q ? t("admin.search.found", { q, n: num(total) }) : t("admin.search.hint")} />
      {q.length >= 2 && total === 0 && <Card className="text-neutral-600">{t("admin.search.none")}</Card>}
      <div className="grid gap-5 lg:grid-cols-2">
        {students.length > 0 && (
          <Panel icon="students" title={t("admin.nav.students")} action={<Link href={`/admin/students?q=${encodeURIComponent(q)}`} className="text-sm font-semibold text-primary-700 hover:underline">{t("admin.dash.all")} →</Link>}>
            <ul className="divide-y divide-neutral-100">
              {students.map((s) => (
                <li key={s.id} className={row}><b className="text-neutral-900">{s.name ?? "—"}</b>
                  <span className="text-neutral-500">{[s.code, s.phone ? formatBdPhone(s.phone) : null, s.class_id ? `${t("class.label")} ${num(s.class_id)}` : null].filter(Boolean).join(" · ")}</span></li>
              ))}
            </ul>
          </Panel>
        )}
        {teachers.length > 0 && (
          <Panel icon="teachers" title={t("admin.nav.teachers")} action={<Link href="/admin/teachers" className="text-sm font-semibold text-primary-700 hover:underline">{t("admin.dash.all")} →</Link>}>
            <ul className="divide-y divide-neutral-100">
              {teachers.map((x) => <li key={x.id} className={row}><b className="text-neutral-900">{x.full_name ?? "—"}</b><span className="text-neutral-500">{x.phone ? formatBdPhone(x.phone) : ""}</span></li>)}
            </ul>
          </Panel>
        )}
        {lessons.length > 0 && (
          <Panel icon="video" title={t("admin.nav.lessons")}>
            <ul className="divide-y divide-neutral-100">
              {lessons.map((l) => (
                <li key={l.id} className={row}><Link href={`/admin/lessons/${l.id}`} className="font-semibold text-primary-700 hover:underline">{l.title}</Link>
                  {l.subject && <span className="text-neutral-500">{t("class.label")} {num(l.subject.class_id)} · {locale === "bn" ? l.subject.name_bn : l.subject.name_en}</span>}</li>
              ))}
            </ul>
          </Panel>
        )}
        {schools.length > 0 && (
          <Panel icon="schools" title={t("admin.nav.schools")} action={<Link href="/admin/schools" className="text-sm font-semibold text-primary-700 hover:underline">{t("admin.dash.all")} →</Link>}>
            <ul className="divide-y divide-neutral-100">
              {schools.map((s) => <li key={s.id} className={row}><b className="text-neutral-900">{s.name}</b><span className="text-neutral-500">{s.district ?? ""}</span></li>)}
            </ul>
          </Panel>
        )}
      </div>
    </main>
  );
}
