"use client";

import { useState, useTransition } from "react";
import type { MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { Button } from "@/components/ui";
import { addNotice, deleteNotice, setNoticeActive } from "./actions";

const input = "w-full rounded-[10px] border border-neutral-300 px-3 py-2 text-base focus:border-primary-500";

export function NewNoticeForm() {
  const { t } = useT();
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      const el = e.currentTarget;
      const f = new FormData(el);
      const v = (k: string) => String(f.get(k) ?? "");
      start(async () => {
        const r = await addNotice({ titleBn: v("title_bn"), bodyBn: v("body_bn"), titleEn: v("title_en"), bodyEn: v("body_en") });
        setMsg(r.ok ? { ok: true, key: "notice.admin.added" } : { ok: false, key: r.error });
        if (r.ok) el.reset();
      });
    }}>
      <label className="block text-sm font-semibold text-neutral-700">{t("notice.admin.titleBn")}
        <input name="title_bn" required maxLength={150} className={`${input} mt-1`} />
      </label>
      <label className="block text-sm font-semibold text-neutral-700">{t("notice.admin.bodyBn")}
        <textarea name="body_bn" required maxLength={2000} rows={3} className={`${input} mt-1`} />
      </label>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold text-neutral-600">{t("notice.admin.english")}</summary>
        <div className="mt-2 space-y-3">
          <input name="title_en" maxLength={150} placeholder="Title (English)" className={input} />
          <textarea name="body_en" maxLength={2000} rows={3} placeholder="Notice (English)" className={input} />
        </div>
      </details>
      <Button type="submit" disabled={pending}>{t("notice.admin.publish")}</Button>
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm font-semibold text-primary-700" : "text-sm font-semibold text-accent-700"}>{t(msg.key)}</p>}
    </form>
  );
}

export function NoticeRowActions({ id, active }: { id: string; active: boolean }) {
  const { t } = useT();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="secondary" disabled={pending} onClick={() => start(async () => { await setNoticeActive(id, !active); })}>
        {active ? t("notice.admin.hide") : t("notice.admin.show")}
      </Button>
      {confirm ? (
        <>
          <Button type="button" variant="danger" disabled={pending} onClick={() => start(async () => { await deleteNotice(id); })}>{t("notice.admin.deleteSure")}</Button>
          <Button type="button" variant="ghost" onClick={() => setConfirm(false)}>{t("admin.qbank.cancel")}</Button>
        </>
      ) : (
        <Button type="button" variant="ghost" onClick={() => setConfirm(true)}>{t("notice.admin.delete")}</Button>
      )}
    </div>
  );
}
