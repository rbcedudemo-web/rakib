"use client";

import { useState, useTransition } from "react";
import type { MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { Button } from "@/components/ui";
import { decideClassRequest } from "./actions";

export function DecideButtons({ id }: { id: string }) {
  const { t } = useT();
  const [note, setNote] = useState("");
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  const decide = (approve: boolean) => start(async () => {
    const r = await decideClassRequest(id, approve, note);
    setError(r.ok ? null : r.error);
  });
  return (
    <div className="space-y-2">
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={t("classReq.note")}
        className="h-10 w-full rounded-[10px] border border-neutral-300 px-3 text-sm focus:border-primary-500" />
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending} onClick={() => decide(true)}>{t("classReq.approve")}</Button>
        <Button type="button" variant="danger" disabled={pending} onClick={() => decide(false)}>{t("classReq.reject")}</Button>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-accent-700">{t(error)}</p>}
    </div>
  );
}
