"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import type { MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { deletePaper, savePaper } from "@/lib/school/exam-actions";
import { Button } from "@/components/ui";

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-500";

/** One subject of this exam for this section: full and pass marks, and when it is held. */
export function PaperForm({ examId, sectionId, mixed = false }: { examId: string; sectionId: string; mixed?: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const [subject, setSubject] = useState("");
  const [full, setFull] = useState(100);
  const [pass, setPass] = useState(33);
  const [onDate, setOnDate] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [room, setRoom] = useState("");
  const [group, setGroup] = useState<"" | "science" | "commerce" | "arts">("");
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-3 sm:grid-cols-6 sm:items-end" onSubmit={(e) => {
      e.preventDefault(); setErr(null);
      start(async () => {
        const r = await savePaper({ examId, sectionId, subject, full, pass, onDate: onDate || null, startsAt: startsAt || null, room: room || null, group: mixed && group ? group : null });
        if (!r.ok) return setErr(r.error);
        setSubject(""); setRoom("");
        router.refresh();
      });
    }}>
      <label className="block text-sm text-neutral-700 sm:col-span-2">{t("school.exam.subject")}
        <input value={subject} onChange={(e) => setSubject(e.target.value)} required maxLength={60} className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm text-neutral-700">{t("school.exam.fullMarks")}
        <input type="number" value={full} onChange={(e) => setFull(Number(e.target.value))} min={1} max={200} required className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm text-neutral-700">{t("school.exam.passMarks")}
        <input type="number" value={pass} onChange={(e) => setPass(Number(e.target.value))} min={0} max={full} required className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm text-neutral-700">{t("school.exam.onDate")}
        <input type="date" value={onDate} onChange={(e) => setOnDate(e.target.value)} className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm text-neutral-700">{t("school.exam.startsAt")}
        <input type="time" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={`mt-1 ${input}`} />
      </label>
      {mixed && (
        <label className="block text-sm text-neutral-700 sm:col-span-2">{t("school.exam.forGroup")}
          <select value={group} onChange={(e) => setGroup(e.target.value as typeof group)} className={`mt-1 ${input}`}>
            <option value="">{t("school.exam.allGroups")}</option>
            {(["science", "commerce", "arts"] as const).map((g) => <option key={g} value={g}>{t(`group.${g}`)}</option>)}
          </select>
        </label>
      )}
      <label className="block text-sm text-neutral-700 sm:col-span-2">{t("school.exam.room")}
        <input value={room} onChange={(e) => setRoom(e.target.value)} maxLength={20} className={`mt-1 ${input}`} />
      </label>
      <Button type="submit" disabled={pending} className="sm:col-span-2">{t("school.exam.addPaper")}</Button>
      {err && <p role="alert" className="text-sm text-accent-700 sm:col-span-6">{t(err)}</p>}
    </form>
  );
}

export function DeletePaper({ paperId }: { paperId: string }) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label={t("school.delete")}
      onClick={() => start(async () => { await deletePaper(paperId); router.refresh(); })}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-accent-700 hover:bg-accent-50">
      <Trash2 aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}
