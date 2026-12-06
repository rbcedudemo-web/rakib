"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { Button } from "@/components/ui";
import { buySchoolAiPackage } from "@/lib/school/bank-actions";

/** "কিনুন": asks once, then the demo payment adds the credits. */
export function BuyPackage({ code }: { code: string }) {
  const { t } = useT();
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey } | null>(null);
  const [pending, start] = useTransition();
  const buy = () => start(async () => {
    const r = await buySchoolAiPackage(code);
    setSure(false);
    setMsg(r.ok ? { ok: true, key: "school.ai.bought" } : { ok: false, key: r.error });
    if (r.ok) router.refresh();
  });
  return (
    <div className="space-y-2">
      {sure ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={pending} onClick={buy}>{pending ? t("admin.form.saving") : t("school.ai.payNow")}</Button>
          <Button type="button" variant="secondary" disabled={pending} onClick={() => setSure(false)}>{t("school.cancel")}</Button>
        </div>
      ) : (
        <Button type="button" onClick={() => { setMsg(null); setSure(true); }}>{t("school.ai.buy")}</Button>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm font-semibold text-primary-700" : "text-sm font-semibold text-accent-700"}>{t(msg.key)}</p>}
    </div>
  );
}
