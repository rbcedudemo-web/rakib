import Link from "next/link";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/cn";
import { Badge, Card } from "@/components/ui";
import { AdminBulk, BulkBar, BulkCheck } from "@/components/admin/AdminBulk";
import { DecideButtons } from "./DecideButtons";

export const metadata = { title: "Class change requests" };

interface Row {
  id: string; student_name: string | null; student_code: string | null; phone: string | null;
  from_class: number; to_class: number; version: string; group_code: string | null;
  status: "pending" | "approved" | "rejected"; note: string | null; created_at: string;
  decided_at: string | null; decided_by_name: string | null;
}

export default async function ClassRequestsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const tab = show === "decided" ? "decided" : "pending";
  const { t, locale } = await getT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data } = await supabase.rpc("class_requests", { p_status: tab });
  const rows = (data ?? []) as Row[];
  const dateFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka",
  });
  const tabLink = (key: "pending" | "decided", label: MessageKey) => (
    <Link href={key === "pending" ? "/admin/class-requests" : "/admin/class-requests?show=decided"}
      className={cn("rounded-[10px] px-3 py-2 text-sm font-semibold", tab === key ? "bg-primary-600 text-white" : "bg-white text-neutral-700 hover:bg-primary-50")}>
      {t(label)}
    </Link>
  );
  return (
    <main className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("classReq.title")}</h1>
        <p className="mt-1 text-sm text-neutral-600">{t("classReq.intro")}</p>
      </div>
      <div className="flex gap-2">{tabLink("pending", "classReq.pending")}{tabLink("decided", "classReq.decided")}</div>
      <AdminBulk kind="class_requests" ids={rows.map((r) => r.id)}>
      <BulkBar />
      <ul className="mt-3 space-y-3">
        {rows.map((r) => (
          <li key={r.id}>
            <Card className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start gap-3">
                  <span className="pt-0.5"><BulkCheck id={r.id} label={r.student_name ?? undefined} /></span>
                  <div>
                  <div className="font-bold text-neutral-900">{r.student_name || "?"}</div>
                  <div className="text-xs text-neutral-500">{[r.student_code, r.phone].filter(Boolean).join(" · ")}</div>
                  </div>
                </div>
                {r.status !== "pending" && (
                  <Badge tone={r.status === "approved" ? "green" : "red"}>{t(r.status === "approved" ? "classReq.approved" : "classReq.rejected")}</Badge>
                )}
              </div>
              <p className="text-neutral-800">
                {t("classReq.change", { from: num(r.from_class), to: num(r.to_class) })} · {t(`version.${r.version}` as MessageKey)}
                {r.group_code ? ` · ${t(`group.${r.group_code}` as MessageKey)}` : ""}
              </p>
              <p className="text-xs text-neutral-500">
                {t("classReq.asked", { date: dateFmt.format(new Date(r.created_at)) })}
                {r.decided_at && <> · {t("classReq.decidedBy", { date: dateFmt.format(new Date(r.decided_at)), name: r.decided_by_name ?? "" })}</>}
                {r.note && <> · {r.note}</>}
              </p>
              {r.status === "pending" && <DecideButtons id={r.id} />}
            </Card>
          </li>
        ))}
        {!rows.length && <li className="text-sm text-neutral-500">{t(tab === "pending" ? "classReq.none" : "classReq.noneDecided")}</li>}
      </ul>
      </AdminBulk>
    </main>
  );
}
