"use client";

import { useState, useTransition } from "react";
import { GROUPS, needsGroup, toBanglaDigits, type ClassLevel, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { Button } from "@/components/ui";
import { addSubject } from "./actions";

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-sm focus:border-primary-500";

export function AddSubjectForm({ classId, version, versionLabel }: { classId: number; version: string; versionLabel: string }) {
  const { t, locale } = useT();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey } | null>(null);
  const [pending, start] = useTransition();
  const showGroup = needsGroup(classId as ClassLevel);
  const cls = locale === "bn" ? toBanglaDigits(classId) : String(classId);

  if (!open)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => { setOpen(true); setMsg(null); }}>+ {t("admin.subjects.add")}</Button>
        {msg?.ok && <span role="status" className="text-sm font-semibold text-primary-700">{t(msg.key)}</span>}
      </div>
    );

  return (
    <form className="basis-full space-y-3 rounded-card border border-primary-200 bg-primary-50 p-4" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const v = (k: string) => String(f.get(k) ?? "");
      start(async () => {
        const r = await addSubject({ classId, version, group: v("group"), nameBn: v("name_bn"), nameEn: v("name_en") });
        if (r.ok) { setOpen(false); setMsg({ ok: true, key: "admin.subjects.added" }); }
        else setMsg({ ok: false, key: r.error });
      });
    }}>
      <p className="font-semibold text-neutral-900">{t("admin.subjects.addFor", { class: cls, version: versionLabel })}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold text-neutral-700">{t("admin.subjects.nameBn")}
          <input name="name_bn" required maxLength={100} autoFocus className={input} />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-neutral-700">{t("admin.subjects.nameEn")}
          <input name="name_en" maxLength={100} className={input} />
        </label>
        {showGroup && (
          <label className="grid gap-1 text-sm font-semibold text-neutral-700">{t("onboard.group")}
            <select name="group" defaultValue="" className={input}>
              <option value="">{t("admin.subjects.compulsory")}</option>
              {GROUPS.map((g) => <option key={g} value={g}>{t(`group.${g}`)}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>{t("admin.subjects.save")}</Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>{t("admin.qbank.cancel")}</Button>
      </div>
      {msg && !msg.ok && <p role="alert" className="text-sm font-semibold text-accent-700">{t(msg.key)}</p>}
    </form>
  );
}
