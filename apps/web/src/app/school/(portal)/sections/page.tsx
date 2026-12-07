import { toBanglaDigits, type Group } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { Badge } from "@/components/ui";
import { PageTitle } from "@/components/shell/PortalShell";
import { Panel } from "@/components/shell/Tiles";
import { SectionActions, SectionForm, YearForm, type SectionRow, type Teacher } from "./SectionForms";

export const metadata = { title: "Classes & sections" };

interface Setup { code: string | null; year: { id: string; name: string; starts_on: string; ends_on: string } | null; sections: SectionRow[]; teachers: Teacher[] }

/** Academic year and the sections of each class, with class teacher and how many students are linked. */
export default async function SectionsPage() {
  const { t, locale } = await getT();
  const admin = (await getSession())?.profile.role === "school_admin";
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const day = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const { data } = await (await createClient()).rpc("school_setup");
  const s = (data ?? { sections: [], teachers: [] }) as Setup;
  const byClass = new Map<number, SectionRow[]>();
  for (const r of s.sections) byClass.set(r.class_id, [...(byClass.get(r.class_id) ?? []), r]);

  return (
    <main className="space-y-5">
      <PageTitle icon="sections" title={t("school.nav.sections")} note={t("school.sections.note")} />
      <Panel icon="calendar" title={t("school.year.title")}>
        {s.year ? (
          <p className="mb-3 text-neutral-800"><b className="text-lg">{num(s.year.name)}</b>
            <span className="text-sm text-neutral-600"> · {day.format(new Date(s.year.starts_on))} – {day.format(new Date(s.year.ends_on))}</span></p>
        ) : <p className="mb-3 text-sm text-neutral-600">{t("school.year.none")}</p>}
        {admin && <YearForm hasYear={!!s.year} />}
      </Panel>

      {s.year && admin && (
        <Panel icon="sections" title={t("school.section.add")}>
          <SectionForm teachers={s.teachers} />
          <p className="mt-2 text-xs text-neutral-500">{t("school.section.addNote")}</p>
          <p className="mt-1 text-xs text-neutral-500">{t("school.shift.note")}</p>
        </Panel>
      )}

      {s.year && (byClass.size === 0 ? (
        <p className="rounded-[14px] border border-dashed border-neutral-300 bg-white p-5 text-sm text-neutral-600">{t("school.section.empty")}</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {[...byClass.entries()].map(([c, rows]) => (
            <Panel key={c} icon="students" title={`${t("class.label")} ${num(c)}`}
              action={<Badge tone="gray">{t("school.section.countN", { n: num(rows.length) })}</Badge>}>
              <ul className="divide-y divide-neutral-100">
                {rows.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                    <span className="flex h-9 min-w-9 items-center justify-center rounded-lg bg-primary-50 px-2 font-bold text-primary-800">{r.name}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-neutral-900">{r.class_teacher ?? t("school.classTeacher.none")}</span>
                      <span className="block text-xs text-neutral-500">
                        {r.shift === "morning" || r.shift === "day" ? <><b className="font-semibold text-primary-700">{t(`school.shift.${r.shift}`)}</b> · </> : null}
                        {r.group_code ? <>{t(`group.${r.group_code as Group}`)} · </> : r.class_id >= 9 ? <>{t("school.group.mixedShort")} · </> : null}
                        {t("school.section.linked", { n: num(r.matched), total: num(r.roster) })}
                      </span>
                    </span>
                    {admin && <SectionActions row={r} teachers={s.teachers} />}
                  </li>
                ))}
              </ul>
            </Panel>
          ))}
        </div>
      ))}
    </main>
  );
}
