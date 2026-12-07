"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import type { MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { deleteCalendar, saveCalendar, type CalendarKind } from "@/lib/school/school-life-actions";
import { Button } from "@/components/ui";

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-500";

/** A holiday, an exam week or an event on the school's year. */
export function CalendarForm() {
  const { t } = useT();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  const [kind, setKind] = useState<CalendarKind>("holiday");
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-3 sm:grid-cols-5 sm:items-end" onSubmit={(e) => {
      e.preventDefault(); setErr(null);
      start(async () => {
        const r = await saveCalendar({ title, starts, ends, kind });
        if (!r.ok) return setErr(r.error);
        setTitle(""); setStarts(""); setEnds("");
        router.refresh();
      });
    }}>
      <label className="block text-sm text-neutral-700 sm:col-span-2">{t("school.cal.what")}
        <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} maxLength={120} className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm text-neutral-700">{t("school.cal.from")}
        <input type="date" value={starts} onChange={(e) => { setStarts(e.target.value); if (!ends) setEnds(e.target.value); }} required className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm text-neutral-700">{t("school.cal.to")}
        <input type="date" value={ends} min={starts || undefined} onChange={(e) => setEnds(e.target.value)} required className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm text-neutral-700">{t("school.cal.kind")}
        <select value={kind} onChange={(e) => setKind(e.target.value as CalendarKind)} className={`mt-1 ${input}`}>
          <option value="holiday">{t("school.cal.holiday")}</option>
          <option value="exam">{t("school.cal.exam")}</option>
          <option value="event">{t("school.cal.event")}</option>
        </select>
      </label>
      <Button type="submit" disabled={pending} className="sm:col-span-2">{t("school.cal.add")}</Button>
      {err && <p role="alert" className="text-sm text-accent-700 sm:col-span-5">{t(err)}</p>}
    </form>
  );
}

export function DeleteEntry({ entryId }: { entryId: string }) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label={t("school.delete")}
      onClick={() => start(async () => { await deleteCalendar(entryId); router.refresh(); })}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-accent-700 hover:bg-accent-50">
      <Trash2 aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}
