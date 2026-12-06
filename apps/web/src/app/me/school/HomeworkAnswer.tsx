"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { shrinkPhoto } from "@/lib/photo";
import { Button } from "@/components/ui";
import { submitHomework } from "@/lib/school/actions";

const MAX_PHOTOS = 4;
const MAX_BYTES = 5 * 1024 * 1024;

/** A student's answer to one homework: text and/or up to 4 photos of the exercise book. */
export function HomeworkAnswer({ homeworkId, studentId, text: initialText, paths: initialPaths }: {
  homeworkId: string; studentId: string; text: string; paths: string[];
}) {
  const { t } = useT();
  const router = useRouter();
  const [text, setText] = useState(initialText);
  const [paths, setPaths] = useState<string[]>(initialPaths);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!initialPaths.length) return;
    void createBrowserSupabase().storage.from("answer-sheets").createSignedUrls(initialPaths, 3600).then(({ data }) => {
      const map: Record<string, string> = {};
      for (const d of data ?? []) if (d.path && d.signedUrl) map[d.path] = d.signedUrl;
      setUrls((m) => ({ ...m, ...map }));
    });
  }, [initialPaths]);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const room = MAX_PHOTOS - paths.length;
    if (room <= 0) { setMsg({ ok: false, key: "exam.error.tooManyPhotos" }); return; }
    setUploading(true);
    const supabase = createBrowserSupabase();
    const added: string[] = [];
    const local: Record<string, string> = {};
    try {
      for (const file of Array.from(files).slice(0, room)) {
        const blob = await shrinkPhoto(file);
        if (blob.size > MAX_BYTES) { setMsg({ ok: false, key: "exam.photo.tooBig" }); continue; }
        const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
        const path = `${studentId}/hw-${homeworkId}/${Date.now()}-${added.length}.${ext}`;
        const { error } = await supabase.storage.from("answer-sheets").upload(path, blob, { contentType: blob.type || "image/jpeg" });
        if (error) { setMsg({ ok: false, key: "exam.photo.failed" }); continue; }
        added.push(path);
        local[path] = URL.createObjectURL(blob);
      }
    } finally {
      setUploading(false);
    }
    setUrls((m) => ({ ...m, ...local }));
    setPaths((p) => [...p, ...added]);
  }

  return (
    <div className="space-y-3">
      <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={5000} rows={5} placeholder={t("school.my.textPlaceholder")}
        className="w-full rounded-[10px] border border-neutral-300 bg-white px-3 py-2 text-base focus:border-primary-600 focus:outline-none" />
      {paths.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {paths.map((p) => (
            <div key={p} className="relative">
              {urls[p] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={urls[p]} alt={t("school.hw.photo")} className="aspect-[3/4] w-full rounded-lg border border-neutral-200 object-cover" />
              ) : <div className="aspect-[3/4] w-full rounded-lg bg-neutral-100" />}
              <button type="button" onClick={() => setPaths((list) => list.filter((x) => x !== p))}
                className="absolute right-1 top-1 rounded-full bg-white/90 px-2 text-sm font-bold text-accent-700 shadow">✕</button>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {paths.length < MAX_PHOTOS && (
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded-[10px] border border-primary-600 bg-white px-4 text-sm font-semibold text-primary-700 hover:bg-primary-50">
            📷 {uploading ? t("school.my.uploading") : t("school.my.addPhoto")}
            <input type="file" accept="image/*" capture="environment" multiple className="sr-only" disabled={uploading} onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
          </label>
        )}
        <Button type="button" disabled={pending || uploading} onClick={() => start(async () => {
          const r = await submitHomework(homeworkId, text, paths);
          setMsg(r.ok ? { ok: true, key: "school.my.sent" } : { ok: false, key: r.error });
          if (r.ok) router.refresh();
        })}>{t("school.my.submit")}</Button>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm font-semibold text-primary-700" : "text-sm font-semibold text-accent-700"}>{t(msg.key)}</p>}
    </div>
  );
}
