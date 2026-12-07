import Link from "next/link";
import { formatBdPhone, toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import type { SchoolStudentRow } from "@/lib/school/types";
import { Badge, Card } from "@/components/ui";
import { DownloadButtons } from "@/components/reports/StudentReport";
import { PageTitle } from "@/components/shell/PortalShell";
import { cn } from "@/lib/cn";
import { BulkBar, BulkCheck, BulkProvider } from "@/components/school/Bulk";
import { JoinDecision, RosterDelete, RosterGroup, RosterImport, RosterRowForm, type SectionOption } from "./StudentForms";

export const metadata = { title: "Students" };

type Tab = "list" | "requests" | "import" | "results";
interface RosterRow { id: string; section_id: string; class_id: number; section: string; roll: number; name: string; school_code: string; phones: string[]; student_id: string | null; student_name: string | null; student_code: string | null; mixed: boolean; group_code: string | null }
interface JoinRow { student_id: string; name: string | null; student_code: string | null; class_id: number; section: string | null; roll: number | null; created_at: string; roster: { id: string; name: string; school_code: string } | null }

/** Students of the school: the list from Excel (who is linked), join requests, Excel upload, homework results. */
export default async function SchoolStudents({ searchParams }: { searchParams: Promise<{ tab?: string; section?: string }> }) {
  const sp = await searchParams;
  const { t, locale } = await getT();
  const admin = (await getSession())?.profile.role === "school_admin";
  const supabase = await createClient();
  const { data: setup } = await supabase.rpc("school_setup");
  const pending = Number((setup as { pending?: number } | null)?.pending ?? 0);
  const tabs: { k: Tab; label: string }[] = [
    { k: "list", label: t("school.students.tab.list") },
    { k: "requests", label: t("school.students.tab.requests") },
    ...(admin ? [{ k: "import" as Tab, label: t("school.students.tab.import") }] : []),
    { k: "results", label: t("school.students.tab.results") },
  ];
  const tab: Tab = tabs.some((x) => x.k === sp.tab) ? (sp.tab as Tab) : "list";
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  return (
    <main className="space-y-4">
      <PageTitle icon="students" title={t("school.students.title")} note={t("school.students.pageNote")} />
      <nav className="flex gap-1 overflow-x-auto rounded-[12px] border border-neutral-200 bg-white p-1" aria-label={t("school.students.title")}>
        {tabs.map((x) => (
          <Link key={x.k} href={`/school/students?tab=${x.k}`} aria-current={tab === x.k ? "page" : undefined}
            className={cn("flex min-h-10 shrink-0 items-center gap-2 rounded-[9px] px-4 text-sm font-semibold", tab === x.k ? "bg-primary-600 text-white" : "text-neutral-700 hover:bg-neutral-100")}>
            {x.label}{x.k === "requests" && pending > 0 && <span className={cn("rounded-full px-2 text-xs", tab === x.k ? "bg-white text-primary-800" : "bg-highlight-500 text-neutral-900")}>{num(pending)}</span>}
          </Link>
        ))}
      </nav>
      {tab === "list" && <ListTab section={sp.section} admin={admin} />}
      {tab === "requests" && <RequestsTab />}
      {tab === "import" && admin && <ImportTab />}
      {tab === "results" && <ResultsTab />}
    </main>
  );
}

async function ListTab({ section, admin }: { section?: string; admin: boolean }) {
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const [{ data }, { data: setup }] = await Promise.all([supabase.rpc("school_roster_list"), admin ? supabase.rpc("school_setup") : Promise.resolve({ data: null })]);
  const all = (data ?? []) as RosterRow[];
  const allSections = ((setup as { sections?: SectionOption[] } | null)?.sections ?? []).map((x) => ({ id: x.id, class_id: x.class_id, name: x.name, group_code: x.group_code }));
  const addBox = admin && allSections.length > 0 ? <RosterRowForm sections={allSections} /> : null;
  const sections = [...new Map(all.map((r) => [r.section_id, { id: r.section_id, label: `${num(r.class_id)} ${r.section}` }])).values()];
  const rows = section ? all.filter((r) => r.section_id === section) : all;
  const withGroup = rows.some((r) => r.class_id >= 9);
  const linked = rows.filter((r) => r.student_id).length;
  if (all.length === 0) return <div className="space-y-3"><Card className="text-neutral-600">{t(admin ? "school.roster.emptyAdmin" : "school.roster.empty")}</Card>{addBox}</div>;
  return (
    <div className="space-y-3">
      {addBox}
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/school/students?tab=list" className={cn("rounded-full px-3 py-1 text-sm font-semibold", !section ? "bg-primary-600 text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200")}>{t("school.roster.all")}</Link>
        {sections.map((s) => (
          <Link key={s.id} href={`/school/students?tab=list&section=${s.id}`} className={cn("rounded-full px-3 py-1 text-sm font-semibold", section === s.id ? "bg-primary-600 text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200")}>{s.label}</Link>
        ))}
        <span className="ml-auto text-sm text-neutral-600">{t("school.section.linked", { n: num(linked), total: num(rows.length) })}</span>
      </div>
      <BulkProvider kind="roster" ids={admin ? rows.map((r) => r.id) : []}>
      {admin && <BulkBar />}
      <div className="overflow-x-auto rounded-[14px] border border-neutral-200 bg-white">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="bg-neutral-50 text-xs text-neutral-600"><tr>
            {admin && <th className="w-8 px-3 py-2" />}
            <th className="px-3 py-2 font-semibold">{t("school.roster.col.class")}</th>
            <th className="px-3 py-2 font-semibold">{t("school.roster.col.roll")}</th>
            <th className="px-3 py-2 font-semibold">{t("school.roster.col.name")}</th>
            {withGroup && <th className="px-3 py-2 font-semibold">{t("school.group")}</th>}
            <th className="px-3 py-2 font-semibold">{t("school.roster.col.code")}</th>
            {admin && <th className="px-3 py-2 font-semibold">{t("school.roster.col.phone")}</th>}
            <th className="px-3 py-2 font-semibold">{t("school.roster.col.app")}</th>
            {admin && <th className="px-3 py-2" />}
          </tr></thead>
          <tbody className="divide-y divide-neutral-100">
            {rows.map((r) => (
              <tr key={r.id}>
                {admin && <td className="px-3 py-2"><BulkCheck id={r.id} label={r.name} /></td>}
                <td className="px-3 py-2">{num(r.class_id)} {r.section}</td>
                <td className="px-3 py-2 tabular-nums">{num(r.roll)}</td>
                <td className="px-3 py-2 font-semibold text-neutral-900">{r.name}</td>
                {withGroup && <td className="px-3 py-2">{r.class_id < 9 ? "—" : admin && r.mixed ? <RosterGroup id={r.id} value={r.group_code} />
                  : r.group_code ? t(`group.${r.group_code as "science" | "commerce" | "arts"}`) : <span className="text-neutral-400">{t("school.group.unknown")}</span>}</td>}
                <td className="px-3 py-2 text-neutral-600">{r.school_code}</td>
                {admin && <td className="px-3 py-2 text-neutral-600">{r.phones.map((p) => formatBdPhone(p)).join(", ")}</td>}
                <td className="px-3 py-2">{r.student_id ? <Badge tone="green">{t("school.roster.linked")}{r.student_code ? ` · ${r.student_code}` : ""}</Badge> : <Badge tone="gray">{t("school.roster.notYet")}</Badge>}</td>
                {admin && <td className="px-2 py-1"><span className="flex items-center gap-1"><RosterRowForm sections={allSections} row={{ id: r.id, section_id: r.section_id, roll: r.roll, name: r.name, group_code: r.group_code, phones: r.phones }} /><RosterDelete id={r.id} /></span></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </BulkProvider>
    </div>
  );
}

async function RequestsTab() {
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  const { data } = await (await createClient()).rpc("school_join_list");
  const rows = (data ?? []) as JoinRow[];
  return (
    <div className="space-y-3">
      <p className="text-sm text-neutral-600">{t("school.join.listNote")}</p>
      {rows.length === 0 ? <Card className="text-neutral-600">{t("school.join.none")}</Card> : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.student_id} className="flex flex-wrap items-center gap-3 rounded-[14px] border border-neutral-200 bg-white p-4">
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-neutral-900">{r.name ?? "—"} <span className="text-sm font-normal text-neutral-500">{r.student_code}</span></div>
                <div className="text-sm text-neutral-600">
                  {t("class.label")} {num(r.class_id)}
                  {r.section ? ` · ${t("school.join.sectionRoll", { section: r.section, roll: num(r.roll ?? 0) })}` : ` · ${t("school.join.noRollYet")}`}
                  {" · "}{when.format(new Date(r.created_at))}
                </div>
                {r.section && (r.roster
                  ? <p className="mt-1 text-sm text-primary-700">✓ {t("school.join.onList", { name: r.roster.name })}</p>
                  : <p className="mt-1 text-sm text-[#9a5b00]">{t("school.join.notOnList")}</p>)}
              </div>
              <JoinDecision studentId={r.student_id} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

async function ImportTab() {
  const { t } = await getT();
  const { data } = await (await createClient()).rpc("school_setup");
  const hasYear = !!(data as { year?: unknown } | null)?.year;
  return (
    <div className="space-y-3">
      <p className="text-sm text-neutral-600">{t("school.roster.note")}</p>
      {hasYear ? <RosterImport /> : <Card className="text-neutral-700">{t("school.roster.needYear")} <Link href="/school/sections" className="font-semibold text-primary-700 underline">{t("school.nav.sections")}</Link></Card>}
    </div>
  );
}

async function ResultsTab() {
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data } = await supabase.rpc("school_students");
  const rows = (data ?? []) as SchoolStudentRow[];
  const th = "px-3 py-2 font-semibold";
  const td = "px-3 py-2";
  return (
    <main className="space-y-4">
      <p className="text-sm text-neutral-600">{t("school.students.note")}</p>
      {rows.length > 0 && <DownloadButtons query="?school=1" t={t} />}
      {rows.length === 0 ? (
        <Card className="text-neutral-600">{t("school.students.empty")}</Card>
      ) : (
        <div className="overflow-x-auto rounded-card border border-neutral-200 bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-neutral-50 text-neutral-600">
              <tr>
                <th className={th}>{t("report.col.student")}</th>
                <th className={th}>{t("class.label")}</th>
                <th className={th}>{t("school.students.submitted")}</th>
                <th className={th}>{t("school.students.avg")}</th>
                <th className={th}>{t("admin.teachers.phone")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className={td}><div className="font-semibold text-neutral-900">{s.name ?? "—"}</div>{s.code && <div className="text-xs text-neutral-500">{s.code}</div>}</td>
                  <td className={td}>{num(s.class_id)}{s.version ? ` · ${t(`version.${s.version}` as MessageKey)}` : ""}</td>
                  <td className={`${td} tabular-nums`}>{num(s.submitted)} / {num(s.given)}</td>
                  <td className={`${td} font-bold tabular-nums`}>{s.avg_percent === null ? "–" : `${num(s.avg_percent)}%`}</td>
                  <td className={td}>{s.phone ? formatBdPhone(s.phone) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
