"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, FileSpreadsheet, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import { formatBdPhone, parseRoster, splitPasted, toBanglaDigits, type MessageKey, type RosterParse } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { decideSchoolJoin, deleteRosterRow, importRoster, setRosterGroup, type RosterImportResult } from "@/lib/school/foundation-actions";
import { saveRosterRow } from "@/lib/school/import-actions";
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

export interface SectionOption { id: string; class_id: number; name: string; group_code: string | null }
export interface RosterEdit { id: string; section_id: string; roll: number; name: string; group_code: string | null; phones: string[] }
const field = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-500";

/** One student by hand: add a new one, or (with `row`) change one already on the list. */
export function RosterRowForm({ sections, row }: { sections: SectionOption[]; row?: RosterEdit }) {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState(row?.section_id ?? sections[0]?.id ?? "");
  const [roll, setRoll] = useState(row ? String(row.roll) : "");
  const [name, setName] = useState(row?.name ?? "");
  const [group, setGroup] = useState(row?.group_code ?? "");
  const [phones, setPhones] = useState<string[]>(() => [0, 1, 2].map((i) => (row?.phones[i] ? formatBdPhone(row.phones[i]!) : "")));
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  const sec = sections.find((x) => x.id === section);
  const takesGroups = !!sec && sec.class_id >= 9 && !sec.group_code;

  if (!open)
    return row ? (
      <button type="button" onClick={() => setOpen(true)} aria-label={t("school.roster.edit")} title={t("school.roster.edit")}
        className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-primary-50 hover:text-primary-700"><Pencil className="h-4 w-4" /></button>
    ) : (
      <Button type="button" onClick={() => setOpen(true)} disabled={sections.length === 0}><Plus aria-hidden="true" className="h-4 w-4" />{t("school.roster.addOne")}</Button>
    );

  const save = () => start(async () => {
    setErr(null);
    const r = await saveRosterRow({ id: row?.id ?? null, sectionId: section, roll: Number(roll.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))), name: name.trim(),
      group: takesGroups ? group || null : null, phones });
    if (!r.ok) return setErr(r.error);
    setOpen(false);
    if (!row) { setRoll(""); setName(""); setGroup(""); setPhones(["", "", ""]); }
    router.refresh();
  });

  const form = (
    <div className="space-y-3 rounded-[14px] border border-primary-200 bg-white p-4 text-left shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold text-neutral-900">{t(row ? "school.roster.edit" : "school.roster.addOne")}</h3>
        <button type="button" onClick={() => setOpen(false)} aria-label={t("shell.close")} className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-neutral-100"><X className="h-5 w-5" /></button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-sm font-semibold text-neutral-800">{t("school.roster.col.class")}
          <select value={section} onChange={(e) => setSection(e.target.value)} className={`mt-1 ${field}`}>
            {sections.map((x) => <option key={x.id} value={x.id}>{t("class.label")} {num(x.class_id)} · {x.name}</option>)}
          </select></label>
        <label className="block text-sm font-semibold text-neutral-800">{t("school.roster.col.roll")}
          <input value={roll} onChange={(e) => setRoll(e.target.value)} inputMode="numeric" className={`mt-1 ${field}`} /></label>
        <label className="block text-sm font-semibold text-neutral-800 lg:col-span-2">{t("school.roster.col.name")}
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={`mt-1 ${field}`} /></label>
        {takesGroups && (
          <label className="block text-sm font-semibold text-neutral-800">{t("school.group")}
            <select value={group} onChange={(e) => setGroup(e.target.value)} className={`mt-1 ${field}`}>
              <option value="">{t("school.group.unknown")}</option>
              {(["science", "commerce", "arts"] as const).map((g) => <option key={g} value={g}>{t(`group.${g}`)}</option>)}
            </select></label>
        )}
        {phones.map((ph, i) => (
          <label key={i} className="block text-sm font-semibold text-neutral-800">{t("school.roster.phoneN", { n: num(i + 1) })}
            <input value={ph} onChange={(e) => setPhones(phones.map((x, j) => (j === i ? e.target.value : x)))} inputMode="tel" placeholder="01XXXXXXXXX" className={`mt-1 ${field}`} /></label>
        ))}
      </div>
      <p className="text-xs text-neutral-500">{t(row ? "school.roster.editNote" : "school.roster.addNote")}</p>
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
      <Button type="button" disabled={pending || !section || !roll.trim() || !name.trim()} onClick={save}><Check aria-hidden="true" className="h-4 w-4" />{t("school.import.save")}</Button>
    </div>
  );
  if (!row) return form;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-neutral-900/40 p-4 pt-20" role="dialog" aria-modal="true"
      onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="w-full max-w-3xl">{form}</div>
    </div>
  );
}
