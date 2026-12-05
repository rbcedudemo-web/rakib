"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n-client";

export interface HeaderNotice {
  id: string;
  title: string;
  body: string;
  date: string;
}

const SEEN_KEY = "rb_notice_seen";

function readSeen(): string | null {
  try { return window.localStorage.getItem(SEEN_KEY); } catch { return null; }
}
function writeSeen(id: string) {
  try { window.localStorage.setItem(SEEN_KEY, id); } catch { /* private mode: the popup may show again */ }
}

/** Bell icon in the header. A new notice opens the popup once; the bell opens it any time. */
export function NoticeBell({ notices }: { notices: HeaderNotice[] }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [unseen, setUnseen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const latest = notices[0]?.id;

  useEffect(() => {
    if (!latest) return;
    if (readSeen() !== latest) {
      setUnseen(true);
      setOpen(true);
    }
  }, [latest]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  function close() {
    setOpen(false);
    if (latest) { writeSeen(latest); setUnseen(false); }
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" aria-label={t("nav.notice")} aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}
        className="relative flex h-10 w-10 items-center justify-center rounded-full hover:bg-neutral-100">
        <span aria-hidden="true" className="text-xl">🔔</span>
        {unseen && <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-accent-600" aria-hidden="true" />}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30 bg-black/30" aria-hidden="true" onClick={close} />
          <div role="dialog" aria-modal="true" aria-label={t("nav.notice")}
            className="fixed inset-x-4 top-20 z-40 mx-auto max-h-[70vh] max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold text-neutral-900">🔔 {t("nav.notice")}</h2>
              <button type="button" onClick={close} aria-label={t("notice.close")} className="flex h-9 w-9 items-center justify-center rounded-full text-xl hover:bg-neutral-100">×</button>
            </div>
            {notices.length === 0 ? (
              <p className="text-sm text-neutral-500">{t("notice.empty")}</p>
            ) : (
              <ul className="space-y-3">
                {notices.map((n) => (
                  <li key={n.id} className="rounded-xl border border-neutral-200 p-3">
                    <div className="text-xs text-neutral-500">{n.date}</div>
                    <div className="font-semibold text-neutral-900">{n.title}</div>
                    <p className="mt-1 whitespace-pre-line text-sm text-neutral-700">{n.body}</p>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/notice" onClick={close} className="mt-4 block text-center text-sm font-semibold text-primary-700 underline">{t("notice.all")}</Link>
          </div>
        </>
      )}
    </div>
  );
}
