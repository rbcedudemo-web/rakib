"use client";

import { useState, useTransition } from "react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";
import { Button, Card } from "@/components/ui";
import type { PackageRow, SettingRow } from "@/lib/admin/students";
import { saveSettings } from "@/lib/admin/students-actions";

const SECTIONS: { title: MessageKey; keys: string[]; packages?: boolean; warning?: MessageKey }[] = [
  { title: "admin.settings.section.access", keys: ["invite_only"] },
  { title: "admin.settings.section.packages", keys: ["subjects_paid", "subjects_price_bdt"], packages: true },
  { title: "admin.settings.section.limits", keys: ["exam_attempts_per_day", "tutor_daily_limit", "max_devices"] },
  { title: "admin.settings.section.lessons", keys: ["unlock_percent", "default_mcq_count", "default_written_count", "default_exam_minutes", "max_answer_images"] },
  { title: "admin.settings.section.class", keys: ["class_down_tries", "class_block_days"] },
  { title: "admin.settings.section.keep", keys: ["photo_keep_days", "report_keep_days"], warning: "admin.settings.keepWarning" },
];
const PRICE_MAX = 100000;
const input = "min-h-11 w-32 rounded-[10px] border bg-white px-3 text-sm focus:border-primary-600 focus:outline-none";

export function SettingsForm({ settings, packages }: { settings: SettingRow[]; packages: PackageRow[] }) {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const byKey = new Map(settings.map((s) => [s.key, s]));
  const [values, setValues] = useState<Record<string, string | boolean>>(
    Object.fromEntries(settings.map((s) => [s.key, s.kind === "bool" ? s.value === true : String(s.value)])),
  );
  const [prices, setPrices] = useState<Record<string, string>>(Object.fromEntries(packages.map((p) => [p.id, String(p.price)])));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const intOk = (v: string, min: number, max: number) => /^\d+$/.test(v.trim()) && Number(v) >= min && Number(v) <= max;
  const bad = new Set<string>([
    ...settings.filter((s) => s.kind === "int" && !intOk(String(values[s.key]), s.min ?? 0, s.max ?? 0)).map((s) => s.key),
    ...packages.filter((p) => !intOk(prices[p.id] ?? "", 0, PRICE_MAX)).map((p) => p.id),
  ]);

  const numberField = (id: string, label: string, value: string, min: number, max: number, onChange: (v: string) => void) => (
    <label key={id} className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 py-3 first:border-t-0">
      <span className="min-w-0 flex-1 text-sm text-neutral-800">
        <span className="block font-semibold">{label}</span>
        <span className="block text-xs text-neutral-500">{t("admin.settings.range", { min: num(min), max: num(max) })}</span>
      </span>
      <input inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={bad.has(id)}
        className={cn(input, bad.has(id) ? "border-accent-600" : "border-neutral-300")} />
    </label>
  );

  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      setMsg(null);
      if (bad.size) return setMsg({ ok: false, text: t("admin.settings.error.value") });
      const out: Record<string, boolean | number> = {};
      for (const s of settings) out[s.key] = s.kind === "bool" ? values[s.key] === true : Number(values[s.key]);
      const priceOut = Object.fromEntries(packages.map((p) => [p.id, Number(prices[p.id])]));
      start(async () => {
        const r = await saveSettings(out, priceOut);
        setMsg(r.ok ? { ok: true, text: t("admin.settings.saved") } : { ok: false, text: t(r.error) });
      });
    }}>
      {SECTIONS.map((sec) => (
        <Card key={sec.title}>
          <h2 className="mb-1 text-lg font-bold text-neutral-900">{t(sec.title)}</h2>
          {sec.warning && <p className="mb-2 rounded-lg bg-highlight-100 px-3 py-2 text-sm text-[#7a5300]">{t(sec.warning)}</p>}
          {sec.keys.map((k) => {
            const s = byKey.get(k);
            if (!s) return null;
            const label = t(`admin.settings.key.${k}` as MessageKey);
            if (s.kind === "bool") {
              const on = values[k] === true;
              return (
                <div key={k} className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 py-3 first:border-t-0">
                  <span className="min-w-0 flex-1 text-sm text-neutral-800">
                    <span className="block font-semibold">{label}</span>
                    <span className="block text-xs text-neutral-500">{t(on ? "admin.settings.paidOn" : "admin.settings.paidOff")}</span>
                  </span>
                  <button type="button" role="switch" aria-checked={on} aria-label={label}
                    onClick={() => setValues((v) => ({ ...v, [k]: !on }))}
                    className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-primary-600" : "bg-neutral-300")}>
                    <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", on ? "left-6" : "left-1")} />
                  </button>
                </div>
              );
            }
            return numberField(k, label, String(values[k]), s.min ?? 0, s.max ?? 0, (v) => setValues((x) => ({ ...x, [k]: v })));
          })}
          {sec.packages && packages.map((p) =>
            numberField(p.id, t("admin.settings.packagePrice", { name: locale === "bn" ? p.name_bn : p.name_en }), prices[p.id] ?? "", 0, PRICE_MAX,
              (v) => setPrices((x) => ({ ...x, [p.id]: v }))))}
        </Card>
      ))}
      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-neutral-200 bg-white/95 py-3">
        <Button type="submit" disabled={pending}>{t("admin.settings.save")}</Button>
        {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm font-semibold text-primary-700" : "text-sm font-semibold text-accent-700"}>{msg.text}</p>}
      </div>
    </form>
  );
}
