"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { deleteNotice, saveNotice } from "@/lib/school/school-life-actions";
import { Button } from "@/components/ui";

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-500";

/** A notice for the whole school, one section, or the teachers only. */
export function NoticeForm({ sections }: { sections: { id: string; class_id: number; name: string }[] }) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [who, setWho] = useState("all");
  const [pinned, setPinned] = useState(false);
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault(); setErr(null);
      start(async () => {
        const r = await saveNotice({
          title, body, pinned,
          forStaff: who === "staff",
          sectionId: who !== "all" && who !== "staff" ? who : null,
        });
        if (!r.ok) return setErr(r.error);
        setTitle(""); setBody(""); setPinned(false);
        router.refresh();
      });
    }}>
      <label className="block text-sm text-neutral-700">{t("school.notice.title")}
        <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} maxLength={120} className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm text-neutral-700">{t("school.notice.body")}
        <textarea value={body} onChange={(e) => setBody(e.target.value)} required maxLength={4000} rows={4}
          className="mt-1 w-full rounded-[10px] border border-neutral-300 bg-white p-3 text-base focus:border-primary-500" />
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block text-sm text-neutral-700">{t("school.notice.forWhom")}
          <select value={who} onChange={(e) => setWho(e.target.value)} className={`mt-1 ${input}`}>
            <option value="all">{t("school.notice.everyone")}</option>
            <option value="staff">{t("school.notice.staffOnly")}</option>
            {sections.map((s) => <option key={s.id} value={s.id}>{t("class.label")} {num(s.class_id)} · {s.name}</option>)}
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm text-neutral-700">
          <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="h-4 w-4" />
          {t("school.notice.pinned")}
        </label>
        <Button type="submit" disabled={pending}>{t("school.notice.send")}</Button>
      </div>
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
    </form>
  );
}

export function DeleteNotice({ noticeId }: { noticeId: string }) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label={t("school.delete")}
      onClick={() => start(async () => { await deleteNotice(noticeId); router.refresh(); })}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-accent-700 hover:bg-accent-50">
      <Trash2 aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}
