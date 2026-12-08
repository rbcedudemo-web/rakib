"use client";

import { createContext, useContext, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Trash2, X } from "lucide-react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { bulkAct, clearRoutineWeek, type BulkAction, type BulkKind, type BulkResult } from "@/lib/school/bulk-actions";
import { Button } from "@/components/ui";

type Act = (action: BulkAction, ids: string[]) => Promise<BulkResult>;
interface Ctx { kind: string; act: Act; all: string[]; picked: Set<string>; toggle: (id: string) => void; setAll: (on: boolean) => void; clear: () => void }
const BulkCtx = createContext<Ctx | null>(null);
const box = "h-5 w-5 shrink-0 cursor-pointer rounded border-neutral-400 accent-primary-600";

/** Wraps a school list whose lines can be ticked; `ids` are all the lines on the page. */
export function BulkProvider({ kind, ids, children }: { kind: BulkKind; ids: string[]; children: ReactNode }) {
  return <BulkRoot kind={kind} ids={ids} act={(a, list) => bulkAct(kind, a, list)}>{children}</BulkRoot>;
}

/** Any tickable list: `act` runs the chosen action on the ticked ids (used by the school portal and the RBC admin). */
export function BulkRoot({ kind, ids, act, children }: { kind: string; ids: string[]; act: Act; children: ReactNode }) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <BulkCtx.Provider value={{ kind, act, all: ids, picked, toggle, setAll: (on) => setPicked(on ? new Set(ids) : new Set()), clear: () => setPicked(new Set()) }}>
      {children}
    </BulkCtx.Provider>
  );
}

export function BulkCheck({ id, label }: { id: string; label?: string }) {
  const c = useContext(BulkCtx)!;
  const { t } = useT();
  return <input type="checkbox" className={box} checked={c.picked.has(id)} onChange={() => c.toggle(id)} aria-label={label ?? t("school.bulk.pick")} />;
}

/** "Select all" tick plus, once something is ticked, the action bar. Labels and the delete warning can be changed per list. */
export function BulkBar({ actions = ["delete"], onLabel = "school.account.on", offLabel = "school.account.off", warn }: {
  actions?: BulkAction[]; onLabel?: MessageKey; offLabel?: MessageKey; warn?: MessageKey;
}) {
  const c = useContext(BulkCtx)!;
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  const n = c.picked.size;
  const allOn = n > 0 && n === c.all.length;
  const run = (a: BulkAction) => start(async () => {
    setErr(null); setMsg(null);
    const r = await c.act(a, [...c.picked]);
    setSure(false);
    if (!r.ok) return setErr(r.error);
    setMsg(t(r.failed ? "school.bulk.doneSome" : "school.bulk.done", { n: num(r.done), failed: num(r.failed) }));
    c.clear(); router.refresh();
  });
  if (c.all.length === 0) return null;
  return (
    <div className="z-10 space-y-2 md:sticky md:top-20">
      <div className={`flex flex-wrap items-center gap-2 rounded-[12px] border px-3 py-2 ${n ? "border-primary-300 bg-primary-50 shadow-sm" : "border-neutral-200 bg-white"}`}>
        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-semibold text-neutral-800">
          <input type="checkbox" className={box} checked={allOn} onChange={(e) => c.setAll(e.target.checked)} />
          {n ? t("school.bulk.picked", { n: num(n) }) : t("school.bulk.all", { n: num(c.all.length) })}
        </label>
        {n > 0 && (
          <span className="ml-auto flex flex-wrap items-center gap-2">
            {actions.includes("off") && <Button type="button" variant="secondary" disabled={pending} onClick={() => run("off")}>{t(offLabel)}</Button>}
            {actions.includes("on") && <Button type="button" variant="secondary" disabled={pending} onClick={() => run("on")}>{t(onLabel)}</Button>}
            {actions.includes("delete") && (sure ? (
              <span className="flex items-center gap-2">
                <Button type="button" variant="danger" disabled={pending} onClick={() => run("delete")}>
                  <Trash2 aria-hidden="true" className="h-4 w-4" />{t("school.bulk.sure", { n: num(n) })}</Button>
                <button type="button" onClick={() => setSure(false)} aria-label={t("shell.close")} className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white"><X className="h-4 w-4" /></button>
              </span>
            ) : (
              <Button type="button" variant="ghost" disabled={pending} onClick={() => setSure(true)} className="text-accent-700">
                <Trash2 aria-hidden="true" className="h-4 w-4" />{t("school.bulk.delete")}</Button>
            ))}
          </span>
        )}
      </div>
      {sure && (warn ?? (c.kind === "teachers" ? "school.bulk.teacherWarn" : null)) && <p className="text-xs text-accent-700">{t((warn ?? "school.bulk.teacherWarn") as MessageKey)}</p>}
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
      {msg && <p role="status" className="text-sm text-primary-800">{msg}</p>}
    </div>
  );
}

/** One teacher deleted for good (with a second press to confirm). */
export function TeacherDelete({ id }: { id: string }) {
  const { t } = useT();
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  if (!sure)
    return <button type="button" onClick={() => setSure(true)} aria-label={t("school.bulk.deleteOne")} title={t("school.bulk.deleteOne")}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-500 hover:bg-accent-50 hover:text-accent-700"><Trash2 className="h-4 w-4" /></button>;
  return (
    <span className="flex items-center gap-1">
      <button type="button" disabled={pending} className="rounded-lg bg-accent-600 px-2.5 py-1.5 text-xs font-semibold text-white"
        onClick={() => start(async () => { const r = await bulkAct("teachers", "delete", [id]); if (!r.ok) setErr(r.error); else router.refresh(); })}>
        {t("school.bulk.deleteOneSure")}</button>
      <button type="button" onClick={() => setSure(false)} aria-label={t("shell.close")} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-neutral-100"><X className="h-4 w-4" /></button>
      {err && <span role="alert" className="text-xs text-accent-700">{t(err)}</span>}
    </span>
  );
}

/** Empty this section's whole week of routine. */
export function ClearWeek({ sectionId }: { sectionId: string }) {
  const { t } = useT();
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  if (!sure) return <Button type="button" variant="ghost" className="text-accent-700" onClick={() => setSure(true)}><Trash2 aria-hidden="true" className="h-4 w-4" />{t("school.bulk.clearWeek")}</Button>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-accent-700">{t("school.bulk.clearWeekWarn")}</span>
      <Button type="button" variant="danger" disabled={pending}
        onClick={() => start(async () => { await clearRoutineWeek(sectionId); setSure(false); router.refresh(); })}>{t("school.bulk.clearWeekSure")}</Button>
      <Button type="button" variant="ghost" onClick={() => setSure(false)}>{t("school.bulk.cancel")}</Button>
    </span>
  );
}
