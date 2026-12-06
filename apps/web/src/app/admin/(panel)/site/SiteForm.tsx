"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { CLASS_LEVELS, toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { Button, Card } from "@/components/ui";
import { saveSiteContent } from "@/lib/site/actions";

const input = "w-full rounded-[10px] border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-primary-600 focus:outline-none";

export function SiteForm({ initial }: { initial: Record<string, string | undefined> }) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(initial).map(([k, x]) => [k, x ?? ""])));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const field = (key: string, label: MessageKey | string, opts: { rows?: number; placeholder?: string; type?: string } = {}) => (
    <label key={key} className="block text-sm font-semibold text-neutral-700">
      {label.includes(".") ? t(label as MessageKey) : label}
      {opts.rows
        ? <textarea rows={opts.rows} value={v[key] ?? ""} placeholder={opts.placeholder} onChange={(e) => setV((x) => ({ ...x, [key]: e.target.value }))} className={`${input} mt-1 font-normal`} />
        : <input type={opts.type ?? "text"} value={v[key] ?? ""} placeholder={opts.placeholder} onChange={(e) => setV((x) => ({ ...x, [key]: e.target.value }))} className={`${input} mt-1 font-normal`} />}
    </label>
  );
  const keys = ["terms", "contact_phone", "contact_whatsapp", "contact_email", "contact_address", "contact_hours", "community_url", "community_note",
    ...CLASS_LEVELS.map((c) => `community_url_${c}`)];

  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      setMsg(null);
      start(async () => {
        const r = await saveSiteContent(Object.fromEntries(keys.map((k) => [k, v[k] ?? ""])));
        setMsg(r.ok ? { ok: true, text: t("admin.settings.saved") } : { ok: false, text: t(r.error) });
      });
    }}>
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-neutral-900">{t("nav.terms")}</h2>
          <Link href="/terms" target="_blank" className="text-sm font-semibold text-primary-700 hover:underline">{t("admin.site.view")} ↗</Link>
        </div>
        <p className="text-xs text-neutral-500">{t("admin.site.termsHint")}</p>
        {field("terms", "nav.terms", { rows: 14 })}
      </Card>
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-neutral-900">{t("nav.contact")}</h2>
          <Link href="/contact" target="_blank" className="text-sm font-semibold text-primary-700 hover:underline">{t("admin.site.view")} ↗</Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {field("contact_phone", "contact.phone", { type: "tel" })}
          {field("contact_whatsapp", "contact.whatsapp", { type: "tel" })}
          {field("contact_email", "contact.email", { type: "email" })}
          {field("contact_hours", "contact.hours")}
        </div>
        {field("contact_address", "contact.address", { rows: 3 })}
      </Card>
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-neutral-900">{t("nav.community")}</h2>
          <Link href="/community" target="_blank" className="text-sm font-semibold text-primary-700 hover:underline">{t("admin.site.view")} ↗</Link>
        </div>
        <p className="text-xs text-neutral-500">{t("admin.site.communityHint")}</p>
        {field("community_url", "admin.site.communityAll", { type: "url", placeholder: "https://www.facebook.com/groups/…" })}
        <details className="rounded-[10px] border border-neutral-200 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-neutral-800">{t("admin.site.communityPerClass")}</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {CLASS_LEVELS.map((c) => field(`community_url_${c}`, `${t("class.label")} ${num(c)}`, { type: "url", placeholder: "https://www.facebook.com/groups/…" }))}
          </div>
        </details>
        {field("community_note", "community.rules", { rows: 5 })}
      </Card>
      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-neutral-200 bg-white/95 py-3">
        <Button type="submit" disabled={pending}>{t("admin.settings.save")}</Button>
        {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm font-semibold text-primary-700" : "text-sm font-semibold text-accent-700"}>{msg.text}</p>}
      </div>
    </form>
  );
}
