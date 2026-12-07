"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { promoteSchool } from "@/lib/school/promotion-actions";
import { Button } from "@/components/ui";

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-500";
export interface PromoStudent { id: string; class_id: number; section: string; roll: number; name: string }

/** Pick who stays back, name the new year, confirm twice. */
export function PromotionForm({ students, suggestName, suggestStart, suggestEnd }: {
  students: PromoStudent[]; suggestName: string; suggestStart: string; suggestEnd: string;
}) {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [name, setName] = useState(suggestName);
  const [starts, setStarts] = useState(suggestStart);
  const [ends, setEnds] = useState(suggestEnd);
  const [hold, setHold] = useState<Set<string>>(new Set());
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState<MessageKey | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [filter, setFilter] = useState("");
  const shown = students.filter((s) => !filter || s.name.includes(filter) || String(s.roll) === filter);

  return (
    <div className="space-y-4">
      <details className="rounded-[12px] border border-neutral-200 p-3">
        <summary className="cursor-pointer font-semibold text-neutral-900">{t("school.promo.holdTitle")} {hold.size > 0 && `(${num(hold.size)})`}</summary>
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="🔍" className={`mt-3 ${input}`} />
        <ul className="mt-2 max-h-80 divide-y divide-neutral-100 overflow-y-auto">
          {shown.map((s) => (
            <li key={s.id}>
              <label className="flex items-center gap-3 py-2 text-sm">
                <input type="checkbox" className="h-4 w-4" checked={hold.has(s.id)}
                  onChange={(e) => setHold((h) => { const n = new Set(h); if (e.target.checked) n.add(s.id); else n.delete(s.id); return n; })} />
                <span className="w-24 shrink-0 text-neutral-500">{t("class.label")} {num(s.class_id)} · {s.section}</span>
                <span className="w-8 shrink-0 tabular-nums text-neutral-700">{num(s.roll)}</span>
                <span className="min-w-0 flex-1 truncate text-neutral-900">{s.name}</span>
              </label>
            </li>
          ))}
        </ul>
      </details>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm text-neutral-700">{t("school.promo.newYear")}
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} className={`mt-1 ${input}`} />
        </label>
        <label className="block text-sm text-neutral-700">{t("school.cal.from")}
          <input type="date" value={starts} onChange={(e) => setStarts(e.target.value)} className={`mt-1 ${input}`} />
        </label>
        <label className="block text-sm text-neutral-700">{t("school.cal.to")}
          <input type="date" value={ends} onChange={(e) => setEnds(e.target.value)} className={`mt-1 ${input}`} />
        </label>
      </div>
      <p className="rounded-[10px] bg-highlight-100 p-3 text-sm text-[#7a5300]">⚠️ {t("school.promo.warn")}</p>
      {!sure ? (
        <Button type="button" onClick={() => setSure(true)}>{t("school.promo.go")}</Button>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="danger" disabled={pending} onClick={() => start(async () => {
            setErr(null);
            const r = await promoteSchool(name, starts, ends, [...hold]);
            if (!r.ok) { setErr(r.error); setSure(false); return; }
            setDone(t("school.promo.done", { moved: num(r.data.moved), held: num(r.data.held), finished: num(r.data.finished) }));
            router.refresh();
          })}>{t("school.promo.sure")}</Button>
          <Button type="button" variant="ghost" onClick={() => setSure(false)}>✕</Button>
        </div>
      )}
      {done && <p role="status" className="rounded-[10px] bg-primary-50 p-3 text-sm font-semibold text-primary-700">✓ {done}</p>}
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
    </div>
  );
}
