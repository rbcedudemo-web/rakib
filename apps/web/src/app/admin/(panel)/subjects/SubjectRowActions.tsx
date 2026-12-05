"use client";

import { useState, useTransition } from "react";
import { GROUPS, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { Button } from "@/components/ui";
import { deleteSubject, moveSubject, updateSubject } from "./actions";

const input = "h-10 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-sm focus:border-primary-500";
const small = "flex h-9 min-w-9 items-center justify-center rounded-lg border border-neutral-300 bg-white px-2 text-sm font-semibold text-neutral-700 hover:border-primary-500 disabled:opacity-40";

export function SubjectRowActions({ id, nameBn, nameEn, group, showGroup, first, last, lessons }: {
  id: string; nameBn: string; nameEn: string; group: string | null; showGroup: boolean; first: boolean; last: boolean; lessons: number;
}) {
  const { t } = useT();
  const [mode, setMode] = useState<"idle" | "edit" | "delete">("idle");
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: MessageKey }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.ok) after?.(); else setError(r.error ?? "admin.subjects.error.failed");
    });

  if (mode === "edit")
    return (
      <form className="grid min-w-[240px] gap-2" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(() => updateSubject(id, { nameBn: String(f.get("name_bn") ?? ""), nameEn: String(f.get("name_en") ?? ""), group: String(f.get("group") ?? "") }), () => setMode("idle"));
      }}>
        <input name="name_bn" defaultValue={nameBn} required maxLength={100} aria-label={t("admin.subjects.nameBn")} placeholder={t("admin.subjects.nameBn")} className={input} />
        <input name="name_en" defaultValue={nameEn === nameBn ? "" : nameEn} maxLength={100} aria-label={t("admin.subjects.nameEn")} placeholder={t("admin.subjects.nameEn")} className={input} />
        {showGroup && (
          <select name="group" defaultValue={group ?? ""} aria-label={t("onboard.group")} className={input}>
            <option value="">{t("admin.subjects.compulsory")}</option>
            {GROUPS.map((g) => <option key={g} value={g}>{t(`group.${g}`)}</option>)}
          </select>
        )}
        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>{t("admin.subjects.saveChanges")}</Button>
          <Button type="button" variant="ghost" onClick={() => { setMode("idle"); setError(null); }}>{t("admin.qbank.cancel")}</Button>
        </div>
        {error && <p role="alert" className="text-xs font-semibold text-accent-700">{t(error)}</p>}
      </form>
    );

  if (mode === "delete")
    return (
      <div className="grid min-w-[220px] gap-2 text-sm">
        {lessons > 0 ? (
          <p className="text-accent-700">{t("admin.subjects.error.hasLessons")}</p>
        ) : (
          <>
            <p className="font-semibold text-neutral-800">{t("admin.subjects.deleteSure", { name: nameBn })}</p>
            <div className="flex gap-2">
              <Button type="button" variant="danger" disabled={pending} onClick={() => run(() => deleteSubject(id))}>{t("admin.subjects.deleteYes")}</Button>
              <Button type="button" variant="ghost" onClick={() => setMode("idle")}>{t("admin.qbank.cancel")}</Button>
            </div>
          </>
        )}
        {lessons > 0 && <Button type="button" variant="ghost" onClick={() => setMode("idle")}>{t("admin.qbank.cancel")}</Button>}
        {error && <p role="alert" className="text-xs font-semibold text-accent-700">{t(error)}</p>}
      </div>
    );

  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" className={small} disabled={pending || first} onClick={() => run(() => moveSubject(id, "up"))} aria-label={t("admin.subjects.up")} title={t("admin.subjects.up")}>↑</button>
        <button type="button" className={small} disabled={pending || last} onClick={() => run(() => moveSubject(id, "down"))} aria-label={t("admin.subjects.down")} title={t("admin.subjects.down")}>↓</button>
        <button type="button" className={small} disabled={pending} onClick={() => setMode("edit")}>✎ {t("admin.subjects.edit")}</button>
        <button type="button" className={`${small} text-accent-700`} disabled={pending} onClick={() => setMode("delete")}>{t("admin.subjects.delete")}</button>
      </div>
      {error && <p role="alert" className="text-xs font-semibold text-accent-700">{t(error)}</p>}
    </div>
  );
}
