"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Upload } from "lucide-react";
import { formatBdPhone, parseTeachers, splitPasted, toBanglaDigits, type MessageKey, type TeacherParse } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { importTeachers, type TeacherImportResult } from "@/lib/school/actions";
import { Button } from "@/components/ui";

/** The teacher list from Excel (or copied cells) -> preview -> one account per teacher. */
export function TeacherImport() {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [parsed, setParsed] = useState<TeacherParse | null>(null);
  const [paste, setPaste] = useState("");
  const [result, setResult] = useState<TeacherImportResult | null>(null);
  const [err, setErr] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr(null); setResult(null);
    try {
      const { readSheet } = await import("read-excel-file/browser");
      setParsed(parseTeachers((await readSheet(f)) as unknown[][]));
    } catch {
      setErr("school.roster.err.file");
    }
  };

  if (!open)
    return (
      <span className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" onClick={() => setOpen(true)}><FileSpreadsheet aria-hidden="true" className="h-4 w-4" />{t("school.teachers.import.open")}</Button>
        {result && <span role="status" className="text-sm font-semibold text-primary-700">{t("school.teachers.import.done", { n: num(result.added) })}</span>}
      </span>
    );
  return (
    <div className="space-y-4 rounded-[14px] border border-neutral-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-neutral-900">{t("school.teachers.import.title")}</h2>
        <Button type="button" variant="ghost" onClick={() => { setOpen(false); setParsed(null); }}>{t("school.cancel")}</Button>
      </div>
      <p className="text-sm text-neutral-600">{t("school.teachers.import.note")}</p>
      <div className="grid gap-3 lg:grid-cols-2">
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-primary-200 bg-primary-50/40 p-6 text-center hover:border-primary-500">
          <FileSpreadsheet aria-hidden="true" className="h-8 w-8 text-primary-700" />
          <span className="font-semibold text-neutral-900">{t("school.roster.pickFile")}</span>
          <span className="text-xs text-neutral-600">{t("school.teachers.import.cols")}</span>
          <input type="file" accept=".xlsx" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <div className="space-y-2">
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={5} placeholder={t("school.roster.pastePlaceholder")}
            className="w-full rounded-[10px] border border-neutral-300 bg-white p-3 text-sm focus:border-primary-500" />
          <Button type="button" variant="secondary" disabled={!paste.trim()} onClick={() => { setResult(null); setParsed(parseTeachers(splitPasted(paste))); }}>{t("school.roster.check")}</Button>
        </div>
      </div>
      <a href="/samples/school-teacher-list.xlsx" download className="inline-flex items-center gap-2 text-sm font-semibold text-primary-700 hover:underline">
        <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />{t("school.teachers.import.sample")}</a>
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}

      {parsed && (parsed.missing.length > 0 ? (
        <p role="alert" className="rounded-[10px] bg-accent-50 p-3 text-sm text-accent-700">{t("school.teachers.import.missing")}</p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-neutral-800">{t("school.teachers.import.ready", { n: num(parsed.rows.length) })}
            {parsed.problems.length > 0 && <span className="text-accent-700"> {t("school.roster.skipped", { lines: parsed.problems.map((p) => num(p.line)).join(", ") })}</span>}</p>
          <div className="max-h-72 overflow-auto rounded-lg border border-neutral-100">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead className="sticky top-0 bg-neutral-50 text-xs text-neutral-600"><tr>
                <th className="px-3 py-2 font-semibold">{t("school.account.name")}</th>
                <th className="px-3 py-2 font-semibold">{t("admin.teachers.phone")}</th>
                <th className="px-3 py-2 font-semibold">{t("school.teachers.import.designation")}</th>
                <th className="px-3 py-2 font-semibold">{t("school.teachers.import.password")}</th>
              </tr></thead>
              <tbody className="divide-y divide-neutral-100">
                {parsed.rows.map((r) => (
                  <tr key={r.line}>
                    <td className="px-3 py-1.5 font-semibold">{r.name}</td>
                    <td className="px-3 py-1.5 tabular-nums text-neutral-700">{formatBdPhone(r.phone)}</td>
                    <td className="px-3 py-1.5 text-neutral-600">{r.designation ?? "—"}</td>
                    <td className="px-3 py-1.5 text-neutral-600">{r.password ? t("school.teachers.import.pwGiven") : t("school.teachers.import.pwCode")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button type="button" disabled={pending || parsed.rows.length === 0} onClick={() => start(async () => {
            setErr(null);
            const r = await importTeachers(parsed.rows.map(({ line, name, phone, password }) => ({ line, name, phone, password })));
            if (!r.ok) return setErr(r.error);
            setResult(r.data); setParsed(null); setPaste("");
            if (r.data.problems.length === 0) setOpen(false);
            router.refresh();
          })}><Upload aria-hidden="true" className="h-4 w-4" />{pending ? t("school.teachers.import.working") : t("school.teachers.import.save", { n: num(parsed.rows.length) })}</Button>
        </div>
      ))}

      {result && (
        <div role="status" className="space-y-1 rounded-[10px] bg-primary-50 p-3 text-sm text-primary-800">
          <p>{t("school.teachers.import.done", { n: num(result.added) })}</p>
          {result.problems.length > 0 && (
            <ul className="list-disc pl-5 text-accent-700">
              {result.problems.map((p) => <li key={p.line}>{t("school.teachers.import.lineErr", { line: num(p.line) })} {t(p.error)}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
