"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, FileSpreadsheet, Trash2, Upload, X } from "lucide-react";
import { parseRoster, splitPasted, toBanglaDigits, type MessageKey, type RosterParse } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { decideSchoolJoin, deleteRosterRow, importRoster, setRosterGroup, type RosterImportResult } from "@/lib/school/foundation-actions";
import { Button } from "@/components/ui";

/** Excel file or copied cells -> preview -> save to the roster. */
export function RosterImport() {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [parsed, setParsed] = useState<RosterParse | null>(null);
  const [paste, setPaste] = useState("");
  const [result, setResult] = useState<RosterImportResult | null>(null);
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr(null); setResult(null);
    try {
      const { readSheet } = await import("read-excel-file/browser");
      setParsed(parseRoster((await readSheet(f)) as unknown[][]));
    } catch {
      setErr("school.roster.err.file");
    }
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-2">
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-primary-200 bg-primary-50/40 p-6 text-center hover:border-primary-500">
          <FileSpreadsheet aria-hidden="true" className="h-8 w-8 text-primary-700" />
          <span className="font-semibold text-neutral-900">{t("school.roster.pickFile")}</span>
          <span className="text-xs text-neutral-600">{t("school.roster.pickNote")}</span>
          <input type="file" accept=".xlsx" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <div className="space-y-2">
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={5} placeholder={t("school.roster.pastePlaceholder")}
            className="w-full rounded-[10px] border border-neutral-300 bg-white p-3 text-sm focus:border-primary-500" />
          <Button type="button" variant="secondary" disabled={!paste.trim()} onClick={() => { setResult(null); setParsed(parseRoster(splitPasted(paste))); }}>{t("school.roster.check")}</Button>
        </div>
      </div>
      <a href="/samples/school-student-list.xlsx" download className="inline-flex items-center gap-2 text-sm font-semibold text-primary-700 hover:underline">
        <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />{t("school.roster.sample")}</a>
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}

      {parsed && (parsed.missing.length > 0 ? (
        <p role="alert" className="rounded-[10px] bg-accent-50 p-3 text-sm text-accent-700">{t("school.roster.missing", { cols: parsed.missing.map((m) => t(`school.roster.col.${m}` as MessageKey)).join(", ") })}</p>
      ) : (
        <div className="space-y-3 rounded-[14px] border border-neutral-200 bg-white p-4">
          <p className="text-sm text-neutral-800">{t("school.roster.ready", { n: num(parsed.rows.length) })}
            {parsed.problems.length > 0 && <span className="text-accent-700"> {t("school.roster.skipped", { lines: parsed.problems.map((p) => num(p.line)).join(", ") })}</span>}</p>
          <div className="max-h-72 overflow-auto rounded-lg border border-neutral-100">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="sticky top-0 bg-neutral-50 text-xs text-neutral-600"><tr>
                {(["class", "section", "roll", "name", "code", "phone"] as const).map((c) => <th key={c} className="px-3 py-2 font-semibold">{t(`school.roster.col.${c}`)}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-neutral-100">
                {parsed.rows.slice(0, 200).map((r, i) => (
                  <tr key={i}><td className="px-3 py-1.5">{num(r.class)}</td><td className="px-3 py-1.5">{r.section}</td><td className="px-3 py-1.5">{num(r.roll)}</td>
                    <td className="px-3 py-1.5 font-semibold">{r.name}</td><td className="px-3 py-1.5 text-neutral-500">{r.code ?? t("school.roster.autoCode")}</td>
                    <td className="px-3 py-1.5 text-neutral-600">{r.phones.join(", ")}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button type="button" disabled={pending || parsed.rows.length === 0} onClick={() => start(async () => {
            setErr(null);
            const r = await importRoster(parsed.rows);
            if (!r.ok) return setErr(r.error);
            setResult(r.data!); setParsed(null); setPaste(""); router.refresh();
          })}><Upload aria-hidden="true" className="h-4 w-4" />{t("school.roster.save", { n: num(parsed.rows.length) })}</Button>
        </div>
      ))}

      {result && (
        <div role="status" className="space-y-1 rounded-[10px] bg-primary-50 p-3 text-sm text-primary-800">
          <p>{t("school.roster.done", { added: num(result.added), updated: num(result.updated), sections: num(result.sections_added) })}</p>
          {result.errors.length > 0 && (
            <ul className="text-accent-700">{result.errors.slice(0, 20).map((e) => <li key={e.row}>{t("school.roster.rowErr", { row: num(e.row) })} {t(e.error)}</li>)}</ul>
          )}
        </div>
      )}
    </div>
  );
}

export function JoinDecision({ studentId }: { studentId: string }) {
  const { t } = useT();
  const router = useRouter();
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  const go = (approve: boolean) => start(async () => { const r = await decideSchoolJoin(studentId, approve); if (!r.ok) setErr(r.error); else router.refresh(); });
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Button type="button" disabled={pending} onClick={() => go(true)}><Check aria-hidden="true" className="h-4 w-4" />{t("school.join.approve")}</Button>
      <Button type="button" variant="ghost" disabled={pending} onClick={() => go(false)}><X aria-hidden="true" className="h-4 w-4" />{t("school.join.reject")}</Button>
      {err && <span role="alert" className="text-sm text-accent-700">{t(err)}</span>}
    </span>
  );
}

export function RosterDelete({ id }: { id: string }) {
  const { t } = useT();
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  if (!sure) return <button type="button" onClick={() => setSure(true)} aria-label={t("school.delete")} title={t("school.delete")} className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-accent-50 hover:text-accent-700"><Trash2 className="h-4 w-4" /></button>;
  return <button type="button" disabled={pending} onClick={() => start(async () => { await deleteRosterRow(id); router.refresh(); })} className="rounded-lg bg-accent-600 px-2 py-1 text-xs font-semibold text-white">{t("school.roster.deleteSure")}</button>;
}

/** The group of one student in a mixed section (school admin). */
export function RosterGroup({ id, value }: { id: string; value: string | null }) {
  const { t } = useT();
  const router = useRouter();
  const [v, setV] = useState(value ?? "");
  const [pending, start] = useTransition();
  return (
    <select value={v} disabled={pending} aria-label={t("school.group")}
      onChange={(e) => { const g = e.target.value; setV(g); start(async () => { await setRosterGroup(id, g || null); router.refresh(); }); }}
      className="h-9 rounded-[8px] border border-neutral-300 bg-white px-2 text-sm">
      <option value="">{t("school.group.unknown")}</option>
      {(["science", "commerce", "arts"] as const).map((g) => <option key={g} value={g}>{t(`group.${g}`)}</option>)}
    </select>
  );
}
