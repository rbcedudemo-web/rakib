"use client";

import { useState, useTransition } from "react";
import { CLASS_LEVELS, toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { Button } from "@/components/ui";
import { deleteLiveClass, liveRecordings, saveLiveClass, type LiveInput } from "./actions";
import type { Recording } from "@/lib/live/hms";

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-sm focus:border-primary-500";

export interface LiveRow { id: string; kind: string; class_id: number | null; title: string; starts_at: string; duration_minutes: number; hms_room_id: string | null; teacher_id: string | null; teacher_name: string | null }
export interface TeacherOption { id: string; full_name: string | null; phone: string | null }

/** "2026-12-10T19:00" in Dhaka time, for a datetime-local box. */
function dhakaLocal(iso: string) {
  const d = new Date(new Date(iso).getTime() + 6 * 3600_000);
  return d.toISOString().slice(0, 16);
}

export function LiveForm({ row, teachers, onDone }: { row?: LiveRow; teachers: TeacherOption[]; onDone?: () => void }) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      const el = e.currentTarget;
      const f = new FormData(el);
      const v = (k: string) => String(f.get(k) ?? "");
      const data: LiveInput = { kind: v("kind"), classId: v("class"), title: v("title"), startsLocal: v("starts"), minutes: Number(v("minutes")), teacherId: v("teacher") };
      start(async () => {
        const r = await saveLiveClass(row?.id ?? null, data);
        setMsg(r.ok ? { ok: true, key: "live.admin.saved" } : { ok: false, key: r.error });
        if (r.ok) { if (!row) el.reset(); onDone?.(); }
      });
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold text-neutral-700">{t("live.admin.kind")}
          <select name="kind" defaultValue={row?.kind ?? "live"} className={input}>
            <option value="live">{t("nav.live.classes")}</option>
            <option value="ssc_prep">{t("live.kind.ssc")}</option>
            <option value="hsc_prep">{t("live.kind.hsc")}</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold text-neutral-700">{t("admin.filter.class")}
          <select name="class" defaultValue={row?.class_id == null ? "" : String(row.class_id)} className={input}>
            <option value="">{t("live.allClasses")}</option>
            {CLASS_LEVELS.map((c) => <option key={c} value={c}>{num(c)}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold text-neutral-700 sm:col-span-2">{t("live.admin.title")}
          <input name="title" required maxLength={150} defaultValue={row?.title} className={input} />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-neutral-700 sm:col-span-2">{t("live.admin.teacher")}
          <select name="teacher" defaultValue={row?.teacher_id ?? ""} className={input}>
            <option value="">{t("live.admin.noTeacher")}</option>
            {teachers.map((x) => <option key={x.id} value={x.id}>{x.full_name ?? x.phone}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold text-neutral-700">{t("live.admin.starts")}
          <input name="starts" type="datetime-local" required defaultValue={row ? dhakaLocal(row.starts_at) : undefined} className={input} />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-neutral-700">{t("live.admin.minutes")}
          <input name="minutes" type="number" min={5} max={600} required defaultValue={row?.duration_minutes ?? 60} className={input} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>{row ? t("admin.subjects.saveChanges") : t("live.admin.add")}</Button>
        {row && <Button type="button" variant="ghost" onClick={onDone}>{t("admin.qbank.cancel")}</Button>}
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm font-semibold text-primary-700" : "text-sm font-semibold text-accent-700"}>{t(msg.key)}</p>}
    </form>
  );
}

export function LiveRowActions({ row, teachers }: { row: LiveRow; teachers: TeacherOption[] }) {
  const { t } = useT();
  const [mode, setMode] = useState<"idle" | "edit" | "delete">("idle");
  const [pending, start] = useTransition();
  if (mode === "edit") return <div className="mt-3 rounded-card border border-primary-200 bg-primary-50 p-3"><LiveForm row={row} teachers={teachers} onDone={() => setMode("idle")} /></div>;
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="secondary" onClick={() => setMode("edit")}>✎ {t("live.admin.edit")}</Button>
      {mode === "delete" ? (
        <>
          <Button type="button" variant="danger" disabled={pending} onClick={() => start(async () => { await deleteLiveClass(row.id); })}>{t("notice.admin.deleteSure")}</Button>
          <Button type="button" variant="ghost" onClick={() => setMode("idle")}>{t("admin.qbank.cancel")}</Button>
        </>
      ) : (
        <Button type="button" variant="ghost" onClick={() => setMode("delete")}>{t("notice.admin.delete")}</Button>
      )}
    </div>
  );
}

/** Admin only: the class recordings kept in 100ms (download links last one hour). */
export function RecordingsButton({ id }: { id: string }) {
  const { t } = useT();
  const [list, setList] = useState<Recording[] | null>(null);
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <Button type="button" variant="secondary" disabled={pending} onClick={() => start(async () => {
        const r = await liveRecordings(id);
        if (r.ok) { setList(r.list); setErr(null); } else setErr(r.error);
      })}>🎞 {t("live.admin.recordings")}</Button>
      {err && <p role="alert" className="text-sm font-semibold text-accent-700">{t(err)}</p>}
      {list && (list.length ? (
        <ul className="space-y-1 text-sm">
          {list.map((r) => (
            <li key={r.id}>
              {r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary-700 hover:underline">{new Date(r.createdAt).toLocaleString()} ↓</a> : new Date(r.createdAt).toLocaleString()}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-neutral-500">{t("live.admin.noRecordings")}</p>)}
    </div>
  );
}
