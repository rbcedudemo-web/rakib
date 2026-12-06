"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { optionLetter, toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { shrinkPhoto } from "@/lib/photo";
import { Button } from "@/components/ui";
import { submitHomeworkAnswers } from "@/lib/school/bank-actions";
import type { MyHomeworkItem } from "@/lib/school/types";

const MAX_PHOTOS = 4;
const MAX_BYTES = 5 * 1024 * 1024;

type Answer = { choice: number | null; text: string; paths: string[] };

/**
 * A homework with questions: MCQs are ticked (marked at once when sent), written questions are
 * typed and/or photographed (marked by AI, checked by the teacher). Sent once.
 */
export function HomeworkQuestions({ homeworkId, studentId, items }: { homeworkId: string; studentId: string; items: MyHomeworkItem[] }) {
  const { t, locale } = useT();
  const router = useRouter();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [answers, setAnswers] = useState<Record<string, Answer>>(() =>
    Object.fromEntries(items.map((i) => [i.id, { choice: null, text: "", paths: [] }])));
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey } | null>(null);
  const [pending, start] = useTransition();
  const set = (id: string, a: Partial<Answer>) => setAnswers((m) => ({ ...m, [id]: { ...m[id]!, ...a } }));
  const missing = items.filter((i) => {
    const a = answers[i.id]!;
    return i.type === "mcq" ? a.choice === null : !a.text.trim() && a.paths.length === 0;
  }).length;

  async function addPhotos(itemId: string, files: FileList | null) {
    if (!files?.length) return;
    const have = answers[itemId]!.paths.length;
    if (have >= MAX_PHOTOS) { setMsg({ ok: false, key: "exam.error.tooManyPhotos" }); return; }
    setUploading(itemId);
    const supabase = createBrowserSupabase();
    const added: string[] = [];
    const local: Record<string, string> = {};
    try {
      for (const file of Array.from(files).slice(0, MAX_PHOTOS - have)) {
        const blob = await shrinkPhoto(file);
        if (blob.size > MAX_BYTES) { setMsg({ ok: false, key: "exam.photo.tooBig" }); continue; }
        const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
        const path = `${studentId}/hw-${homeworkId}/${itemId.slice(0, 8)}-${Date.now()}-${added.length}.${ext}`;
        const { error } = await supabase.storage.from("answer-sheets").upload(path, blob, { contentType: blob.type || "image/jpeg" });
        if (error) { setMsg({ ok: false, key: "exam.photo.failed" }); continue; }
        added.push(path);
        local[path] = URL.createObjectURL(blob);
      }
    } finally {
      setUploading(null);
    }
    setUrls((m) => ({ ...m, ...local }));
    setAnswers((m) => ({ ...m, [itemId]: { ...m[itemId]!, paths: [...m[itemId]!.paths, ...added] } }));
  }

  const send = () => start(async () => {
    const r = await submitHomeworkAnswers(homeworkId, items.map((i) => {
      const a = answers[i.id]!;
      return { itemId: i.id, choice: a.choice, text: a.text, paths: a.paths };
    }));
    setSure(false);
    setMsg(r.ok ? { ok: true, key: "school.my.sentQuestions" } : { ok: false, key: r.error });
    if (r.ok) router.refresh();
  });

  return (
    <div className="space-y-3">
      <ol className="space-y-3">
        {items.map((it, i) => {
          const a = answers[it.id]!;
          return (
            <li key={it.id} className="space-y-2 rounded-[10px] border border-neutral-200 p-3">
              <p className="whitespace-pre-line font-semibold text-neutral-900">
                {num(i + 1)}. {it.prompt} <span className="text-xs font-normal text-neutral-500">({t("school.bank.marksN", { n: num(Number(it.marks)) })})</span>
              </p>
              {it.type === "mcq" ? (
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
                  {(it.options ?? []).map((o, j) => (
                    <label key={j} className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border px-3 py-2 text-sm",
                      a.choice === j ? "border-primary-600 bg-primary-50 font-semibold" : "border-neutral-200")}>
                      <input type="radio" name={`q-${it.id}`} checked={a.choice === j} onChange={() => set(it.id, { choice: j })} className="h-4 w-4" />
                      {optionLetter(j, it.language)}) {o}
                    </label>
                  ))}
                </div>
              ) : (
                <>
                  <textarea value={a.text} onChange={(e) => set(it.id, { text: e.target.value })} maxLength={5000} rows={4}
                    placeholder={t("school.my.textPlaceholder")}
                    className="w-full rounded-[10px] border border-neutral-300 bg-white px-3 py-2 text-base focus:border-primary-600 focus:outline-none" />
                  {a.paths.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {a.paths.map((p) => (
                        <div key={p} className="relative">
                          {urls[p] ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={urls[p]} alt={t("school.hw.photo")} className="aspect-[3/4] w-full rounded-lg border border-neutral-200 object-cover" />
                          ) : <div className="aspect-[3/4] w-full rounded-lg bg-neutral-100" />}
                          <button type="button" onClick={() => set(it.id, { paths: a.paths.filter((x) => x !== p) })}
                            className="absolute right-1 top-1 rounded-full bg-white/90 px-2 text-sm font-bold text-accent-700 shadow">✕</button>
                        </div>
                      ))}
                    </div>
                  )}
                  {a.paths.length < MAX_PHOTOS && (
                    <label className="inline-flex min-h-11 cursor-pointer items-center rounded-[10px] border border-primary-600 bg-white px-4 text-sm font-semibold text-primary-700 hover:bg-primary-50">
                      📷 {uploading === it.id ? t("school.my.uploading") : t("school.my.addPhoto")}
                      <input type="file" accept="image/*" capture="environment" multiple className="sr-only" disabled={uploading !== null}
                        onChange={(e) => { void addPhotos(it.id, e.target.files); e.target.value = ""; }} />
                    </label>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-neutral-600">{t("school.my.onceNote")}</p>
      {!sure ? (
        <Button type="button" disabled={pending || uploading !== null} onClick={() => (missing > 0 ? setSure(true) : send())}>{t("school.my.submit")}</Button>
      ) : (
        <div className="flex flex-wrap items-center gap-2 rounded-[10px] bg-highlight-100 p-3">
          <span className="text-sm font-semibold text-[#7a5300]">{t("school.my.missingN", { n: num(missing) })}</span>
          <Button type="button" disabled={pending} onClick={send}>{t("school.my.sendAnyway")}</Button>
          <Button type="button" variant="ghost" onClick={() => setSure(false)}>{t("school.my.goBack")}</Button>
        </div>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm font-semibold text-primary-700" : "text-sm font-semibold text-accent-700"}>{t(msg.key)}</p>}
    </div>
  );
}
