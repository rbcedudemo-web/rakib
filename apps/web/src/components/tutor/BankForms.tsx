"use client";

import { useState, useTransition } from "react";
import type { MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { addBankEntry, deleteBankEntry, updateBankEntry } from "@/lib/tutor/bankActions";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui";

const input = "w-full rounded-[10px] border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-primary-600 focus:outline-none";
const small = "inline-flex min-h-9 items-center justify-center rounded-lg border px-2.5 text-xs font-semibold transition-colors disabled:opacity-40";

export function AddBankEntry({ lessonId }: { lessonId: string }) {
  const { t } = useT();
  const [q, setQ] = useState("");
  const [a, setA] = useState("");
  const [error, setError] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  return (
    <form className="space-y-2" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        setError(null);
        const r = await addBankEntry(lessonId, q, a);
        if (r.ok) { setQ(""); setA(""); setSaved(true); } else setError(r.error);
      });
    }}>
      <label className="block text-sm">
        <span className="font-semibold text-neutral-700">{t("bank.question")}</span>
        <input className={cn(input, "mt-1")} value={q} maxLength={1000} onChange={(e) => { setQ(e.target.value); setSaved(false); }} />
      </label>
      <label className="block text-sm">
        <span className="font-semibold text-neutral-700">{t("bank.answer")}</span>
        <textarea rows={4} className={cn(input, "mt-1")} value={a} maxLength={6000} onChange={(e) => { setA(e.target.value); setSaved(false); }} />
      </label>
      {error && <p role="alert" className="text-sm font-semibold text-accent-700">{t(error)}</p>}
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={pending}>{t(pending ? "admin.form.saving" : "bank.add")}</Button>
        {saved && <span role="status" className="text-sm text-primary-700">{t("bank.added")}</span>}
      </div>
    </form>
  );
}

export function BankEntryActions({ lessonId, id, question, answer, approved }: {
  lessonId: string; id: string; question: string; answer: string; approved: boolean;
}) {
  const { t } = useT();
  const [editing, setEditing] = useState(false);
  const [q, setQ] = useState(question);
  const [a, setA] = useState(answer);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: MessageKey }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? "bank.error.notAllowed");
      else setEditing(false);
    });

  if (editing)
    return (
      <div className="space-y-2">
        <input aria-label={t("bank.question")} className={input} value={q} maxLength={1000} onChange={(e) => setQ(e.target.value)} />
        <textarea aria-label={t("bank.answer")} rows={5} className={input} value={a} maxLength={6000} onChange={(e) => setA(e.target.value)} />
        {error && <p role="alert" className="text-sm font-semibold text-accent-700">{t(error)}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={pending} onClick={() => run(() => updateBankEntry(lessonId, id, { question: q, answer: a, approved: true }))}>
            {t("bank.saveApprove")}
          </Button>
          <Button type="button" variant="ghost" disabled={pending} onClick={() => setEditing(false)}>{t("admin.qbank.cancel")}</Button>
        </div>
      </div>
    );

  return (
    <div className="flex flex-wrap gap-1.5" aria-busy={pending}>
      {!approved && (
        <button type="button" disabled={pending} className={cn(small, "border-primary-600 bg-primary-600 text-white hover:bg-primary-700")}
          onClick={() => run(() => updateBankEntry(lessonId, id, { approved: true }))}>{t("bank.approve")}</button>
      )}
      <button type="button" className={cn(small, "border-primary-600 text-primary-700 hover:bg-primary-50")} onClick={() => setEditing(true)}>
        {t("admin.action.edit")}
      </button>
      {approved && (
        <button type="button" disabled={pending} className={cn(small, "border-neutral-300 text-neutral-700 hover:bg-neutral-50")}
          onClick={() => run(() => updateBankEntry(lessonId, id, { approved: false }))}>{t("bank.unapprove")}</button>
      )}
      <button type="button" disabled={pending}
        onClick={() => (confirming ? run(() => deleteBankEntry(lessonId, id)) : setConfirming(true))}
        onBlur={() => setConfirming(false)}
        className={cn(small, confirming ? "border-accent-600 bg-accent-600 text-white" : "border-accent-100 text-accent-700 hover:bg-accent-50")}>
        {t(confirming ? "admin.action.confirmDelete" : "admin.action.delete")}
      </button>
      {error && <p role="alert" className="w-full text-sm font-semibold text-accent-700">{t(error)}</p>}
    </div>
  );
}
