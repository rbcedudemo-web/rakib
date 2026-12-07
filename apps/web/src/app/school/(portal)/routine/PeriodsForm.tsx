"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { savePeriods, seedPeriods, type PeriodInput, type Shift } from "@/lib/school/routine-actions";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui";

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-2 text-base focus:border-primary-500";
const hhmm = (t: string) => t.slice(0, 5);

/** The school's period times (the rows of the routine grid). The page gives it a key made of the periods, so it starts afresh when they change on the server. */
type PeriodRow = { id: string; number: number; starts_at: string; ends_at: string; is_break: boolean; name: string | null; shift?: string | null };

/** With two shifts: one tab per shift (and one for sections without a shift), each with its own period times. */
export function PeriodsPanel({ allPeriods, shifts, shared, initial }: { allPeriods: PeriodRow[]; shifts: Shift[]; shared: boolean; initial: Shift | null }) {
  const { t } = useT();
  const tabs: (Shift | null)[] = [...(["morning", "day"] as Shift[]).filter((x) => shifts.includes(x)), ...(shared ? [null] : [])];
  const [tab, setTab] = useState<Shift | null>(tabs.includes(initial) ? initial : tabs[0] ?? null);
  const list = (s: Shift | null) => allPeriods.filter((p) => (p.shift ?? null) === s);
  if (shifts.length === 0) return <PeriodsForm key={key(list(null))} periods={list(null)} />;
  return (
    <div className="space-y-3">
      <nav className="flex flex-wrap gap-1 rounded-[12px] border border-neutral-200 bg-white p-1">
        {tabs.map((x) => (
          <button key={x ?? "shared"} type="button" onClick={() => setTab(x)} aria-pressed={tab === x}
            className={cn("flex min-h-10 items-center rounded-[9px] px-4 text-sm font-semibold", tab === x ? "bg-primary-600 text-white" : "text-neutral-700 hover:bg-neutral-100")}>
            {x ? t(`school.shift.${x}`) : t("school.shift.shared")}
          </button>
        ))}
      </nav>
      <PeriodsForm key={`${tab}:${key(list(tab))}`} periods={list(tab)} shift={tab} />
    </div>
  );
}
const key = (p: PeriodRow[]) => p.map((x) => `${x.id}-${x.starts_at}-${x.ends_at}-${x.is_break}`).join("|");

export function PeriodsForm({ periods, shift = null }: { periods: PeriodRow[]; shift?: Shift | null }) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [rows, setRows] = useState<PeriodInput[]>(periods.map((p) => ({ number: p.number, starts_at: hhmm(p.starts_at), ends_at: hhmm(p.ends_at), is_break: p.is_break, name: p.name })));
  const [err, setErr] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const set = (i: number, patch: Partial<PeriodInput>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  if (rows.length === 0)
    return (
      <div className="space-y-2">
        <p className="text-sm text-neutral-600">{t(shift ? "school.periods.noneShift" : "school.periods.none")}</p>
        <Button type="button" disabled={pending} onClick={() => start(async () => { const r = await seedPeriods(shift); if (!r.ok) setErr(r.error); else router.refresh(); })}>{t(shift ? `school.periods.seed.${shift}` : "school.periods.seed")}</Button>
        {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
      </div>
    );
  return (
    <form className="space-y-2" onSubmit={(e) => {
      e.preventDefault(); setErr(null); setSaved(false);
      start(async () => { const r = await savePeriods(rows.map((x, i) => ({ ...x, number: i + 1 })), shift); if (!r.ok) return setErr(r.error); setSaved(true); router.refresh(); });
    }}>
      <p className="text-sm text-neutral-600">{shift ? t(`school.periods.shiftNote.${shift}`) : t("school.periods.note")}</p>
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={i} className="grid grid-cols-[48px_1fr_1fr_auto_auto] items-center gap-2">
            <span className="text-sm font-semibold text-neutral-700">{num(i + 1)}</span>
            <input type="time" value={r.starts_at} onChange={(e) => set(i, { starts_at: e.target.value })} required className={input} aria-label={t("school.periods.from")} />
            <input type="time" value={r.ends_at} onChange={(e) => set(i, { ends_at: e.target.value })} required className={input} aria-label={t("school.periods.to")} />
            <label className="flex items-center gap-1.5 whitespace-nowrap text-sm">
              <input type="checkbox" checked={r.is_break} onChange={(e) => set(i, { is_break: e.target.checked, name: e.target.checked ? r.name || "টিফিন" : null })} className="h-4 w-4" />
              {t("school.routine.break")}
            </label>
            <button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} aria-label={t("school.delete")} className="flex h-9 w-9 items-center justify-center rounded-lg text-accent-700 hover:bg-accent-50"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        {rows.length < 12 && <Button type="button" variant="ghost" onClick={() => setRows((x) => [...x, { number: x.length + 1, starts_at: x.at(-1)?.ends_at ?? "10:00", ends_at: "00:00", is_break: false, name: null }])}><Plus aria-hidden="true" className="h-4 w-4" />{t("school.periods.add")}</Button>}
        <Button type="submit" disabled={pending}>{t("school.save")}</Button>
        {saved && <span className="text-sm text-primary-700">✓</span>}
      </div>
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
    </form>
  );
}
