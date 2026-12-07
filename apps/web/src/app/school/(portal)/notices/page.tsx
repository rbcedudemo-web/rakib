import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { PageTitle } from "@/components/shell/PortalShell";
import { Panel } from "@/components/shell/Tiles";
import { DeleteNotice, NoticeForm } from "./NoticeForms";
import { BulkBar, BulkCheck, BulkProvider } from "@/components/school/Bulk";

export const metadata = { title: "Notices" };

interface Notice {
  id: string; title: string; body: string; class_id: number | null; section_id: string | null;
  section: string | null; for_staff: boolean; pinned: boolean; by: string | null; created_at: string;
}

/** The school's own notice board, for students or for the teachers. */
export default async function NoticesPage() {
  const { t, locale } = await getT();
  const admin = (await getSession())?.profile.role === "school_admin";
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const [{ data }, { data: setup }] = await Promise.all([
    supabase.rpc("school_notices_list"),
    supabase.rpc("school_setup"),
  ]);
  const list = (data ?? []) as Notice[];
  const sections = ((setup as { sections?: { id: string; class_id: number; name: string }[] } | null)?.sections ?? []);
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });

  return (
    <main className="space-y-5">
      <PageTitle icon="notice" title={t("school.nav.notices")} note={t("school.notice.note")} />
      <Panel icon="notice" title={t("school.notice.send")}><NoticeForm sections={sections} /></Panel>
      <Panel icon="messages" title={t("school.notice.list")}>
        {list.length === 0 ? (
          <p className="text-sm text-neutral-600">{t("school.notice.none")}</p>
        ) : (
          <BulkProvider kind="notice" ids={admin ? list.map((n) => n.id) : []}>
          {admin && <div className="mb-2"><BulkBar /></div>}
          <ul className="space-y-2">
            {list.map((n) => (
              <li key={n.id} className="flex flex-wrap items-start gap-3 rounded-[12px] border border-neutral-200 p-3">
                {admin && <span className="pt-0.5"><BulkCheck id={n.id} label={n.title} /></span>}
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <b className="text-neutral-900">{n.title}</b>
                    {n.pinned && <span className="rounded-full bg-highlight-100 px-2.5 py-0.5 text-xs font-semibold text-[#7a5300]">📌</span>}
                    <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-neutral-700">
                      {n.for_staff ? t("school.notice.staffOnly")
                        : n.section ? `${t("school.section")} ${n.section}`
                        : n.class_id ? `${t("class.label")} ${num(n.class_id)}`
                        : t("school.notice.everyone")}
                    </span>
                  </span>
                  <span className="mt-1 block whitespace-pre-wrap text-sm text-neutral-800">{n.body}</span>
                  <span className="mt-1 block text-xs text-neutral-500">{n.by ?? ""} · {when.format(new Date(n.created_at))}</span>
                </span>
                <DeleteNotice noticeId={n.id} />
              </li>
            ))}
          </ul>
          </BulkProvider>
        )}
      </Panel>
    </main>
  );
}
