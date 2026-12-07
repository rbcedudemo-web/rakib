"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { askLeave, decideLeave, saveStaffAttendance, type StaffStatus } from "@/lib/school/school-life-actions";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-500";
export interface StaffRow { id: string; name: string | null; status: StaffStatus; marked: boolean; present_days: number; on_leave: boolean }
const STATUS: { v: StaffStatus; k: MessageKey; on: string }[] = [
  { v: "present", k: "school.att.present", on: "bg-primary-600 text-white" },
  { v: "late", k: "school.att.late", on: "bg-highlight-400 text-neutral-900" },
  { v: "absent", k: "school.att.absent", on: "bg-accent-600 text-white" },
  { v: "leave", k: "school.att.leave", on: "bg-[#6d3fc0] text-white" },
];

/** Today's teacher attendance, taken by the head teacher. */
export function StaffSheet({ rows, canEdit }: { rows: StaffRow[]; canEdit: boolean }) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [marks, setMarks] = useState<StaffRow[]>(rows.map((r) => ({ ...r, status: r.on_leave && !r.marked ? "leave" : r.status })));
  const [err, setErr] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault(); setErr(null); setSaved(false);
      start(async () => {
        const r = await saveStaffAttendance(null, marks.map((m) => ({ teacher_id: m.id, status: m.status })));
        if (!r.ok) return setErr(r.error);
        setSaved(true); router.refresh();
      });
    }}>
      <ul className="divide-y divide-neutral-100">
        {marks.map((m, i) => (
          <li key={m.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="min-w-0 basis-full sm:basis-auto sm:flex-1">
              <b className="block text-neutral-900">{m.name ?? "—"}</b>
              <span className="text-xs text-neutral-500">{t("school.staff.monthDays", { n: num(m.present_days) })}{m.on_leave ? ` · ${t("school.staff.onLeave")}` : ""}</span>
            </span>
            <span className="flex flex-wrap gap-1">
              {STATUS.map((s) => (
                <button key={s.v} type="button" disabled={!canEdit} aria-pressed={m.status === s.v}
                  onClick={() => setMarks((x) => x.map((y, j) => (j === i ? { ...y, status: s.v } : y)))}
                  className={cn("min-h-9 rounded-[8px] px-3 text-sm font-semibold", m.status === s.v ? s.on : "bg-neutral-100 text-neutral-700", !canEdit && "opacity-60")}>
                  {t(s.k)}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {canEdit ? (
        <div className="flex items-center gap-2">
          <Button type="submit" disabled={pending}>{t("school.save")}</Button>
          {saved && <span className="text-sm text-primary-700">✓</span>}
        </div>
      ) : <p className="text-sm text-neutral-600">{t("school.staff.onlyAdmin")}</p>}
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
    </form>
  );
}

export function LeaveForm() {
  const { t } = useT();
  const router = useRouter();
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-3 sm:grid-cols-4 sm:items-end" onSubmit={(e) => {
      e.preventDefault(); setErr(null);
      start(async () => {
        const r = await askLeave(starts, ends, reason);
        if (!r.ok) return setErr(r.error);
        setStarts(""); setEnds(""); setReason("");
        router.refresh();
      });
    }}>
      <label className="block text-sm text-neutral-700">{t("school.cal.from")}
        <input type="date" value={starts} onChange={(e) => { setStarts(e.target.value); if (!ends) setEnds(e.target.value); }} required className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm text-neutral-700">{t("school.cal.to")}
        <input type="date" value={ends} min={starts || undefined} onChange={(e) => setEnds(e.target.value)} required className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm text-neutral-700">{t("school.staff.reason")}
        <input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={2} maxLength={300} className={`mt-1 ${input}`} />
      </label>
      <Button type="submit" disabled={pending}>{t("school.staff.askLeave")}</Button>
      {err && <p role="alert" className="text-sm text-accent-700 sm:col-span-4">{t(err)}</p>}
    </form>
  );
}

export function LeaveDecision({ leaveId }: { leaveId: string }) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (ok: boolean) => start(async () => { await decideLeave(leaveId, ok); router.refresh(); });
  return (
    <span className="flex gap-1">
      <Button type="button" disabled={pending} onClick={() => go(true)}>{t("school.staff.approve")}</Button>
      <Button type="button" variant="ghost" disabled={pending} onClick={() => go(false)}>{t("school.staff.refuse")}</Button>
    </span>
  );
}
