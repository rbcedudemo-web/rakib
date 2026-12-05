"use client";

import { useState, useTransition } from "react";
import type { MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { demoBuy } from "@/lib/account/actions";
import { Button } from "@/components/ui";

/** Demo payment: a pretend bKash/Nagad step, then the package switches on. */
export function BuyButton({ kind, price, active }: { kind: "subjects" | "live" | "ssc_prep" | "hsc_prep"; price: string; active: boolean }) {
  const { t } = useT();
  const [step, setStep] = useState<"idle" | "confirm">("idle");
  const [error, setError] = useState<MessageKey | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  if (step === "confirm")
    return (
      <div className="space-y-2 rounded-[10px] border border-primary-200 bg-primary-50 p-3 text-sm">
        <p className="font-semibold text-neutral-900">{t("pay.confirm", { price })}</p>
        <p className="text-neutral-600">{t("pay.demoNote")}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={pending} onClick={() => start(async () => {
            setError(null);
            const r = await demoBuy(kind);
            if (r.ok) { setDone(true); setStep("idle"); } else setError(r.error);
          })}>{t("pay.payNow")}</Button>
          <Button type="button" variant="ghost" disabled={pending} onClick={() => setStep("idle")}>{t("admin.qbank.cancel")}</Button>
        </div>
        {error && <p role="alert" className="font-semibold text-accent-700">{t(error)}</p>}
      </div>
    );
  return (
    <div className="space-y-1">
      <Button type="button" variant={active ? "secondary" : "primary"} onClick={() => setStep("confirm")}>
        {active ? t("pay.extend") : t("pay.buy")}
      </Button>
      {done && <p role="status" className="text-sm font-semibold text-primary-700">{t("pay.done")}</p>}
    </div>
  );
}
