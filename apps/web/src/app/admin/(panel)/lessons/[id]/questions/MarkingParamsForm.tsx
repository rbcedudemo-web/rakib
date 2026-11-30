"use client";

import { useState, useTransition } from "react";
import {
  MARKING_LIMITS, MARKING_STRICTNESS, markingParamsFromDb, markingParamsTotal, roundHalf, toBanglaDigits,
  type MarkingParams, type MarkingStrictness, type MessageKey,
} from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui";
import { saveMarkingParams } from "./actions";

const box = "rounded-[10px] border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-primary-600 focus:outline-none";
const input = `w-full ${box}`;

interface Row { text: string; marks: string }

/** A creative question's usual split, or one row for the whole answer. */
function startRows(max: number, t: (k: MessageKey) => string): Row[] {
  if (max === 10) {
    return [
      { text: t("rubric.default.k"), marks: "1" },
      { text: t("rubric.default.kh"), marks: "2" },
      { text: t("rubric.default.g"), marks: "3" },
      { text: t("rubric.default.gh"), marks: "4" },
    ];
  }
  return [{ text: t("rubric.default.main"), marks: String(max) }];
}

/**
 * "নম্বর দেওয়ার নিয়ম": the logic form an admin fills in for one written question.
 * AI marks the student's photo by these parts; a teacher can still change the marks.
 */
export function MarkingParamsForm({ lessonId, questionId, maxMarks, saved, onDone }: {
  lessonId: string; questionId: string; maxMarks: number; saved: unknown; onDone: () => void;
}) {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(String(n)) : String(n));
  const current = markingParamsFromDb(saved);
  const [rows, setRows] = useState<Row[]>(
    current ? current.points.map((p) => ({ text: p.text, marks: String(p.marks) })) : startRows(maxMarks, t),
  );
  const [partial, setPartial] = useState(current?.partial ?? true);
  const [language, setLanguage] = useState(String(current?.languageMarks ?? 0));
  const [strictness, setStrictness] = useState<MarkingStrictness>(current?.strictness ?? "normal");
  const [notes, setNotes] = useState(current?.notes ?? "");
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();

  const total = roundHalf(rows.reduce((s, r) => s + (Number(r.marks) || 0), 0) + (Number(language) || 0));
  const setRow = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = (clear = false) =>
    start(async () => {
      setError(null);
      const params: Partial<MarkingParams> | null = clear ? null : {
        points: rows.map((r) => ({ text: r.text, marks: Number(r.marks) })),
        partial,
        languageMarks: Number(language) || 0,
        strictness,
        notes,
      };
      const r = await saveMarkingParams(lessonId, questionId, params);
      if (r.ok) onDone();
      else setError(r.error);
    });

  return (
    <div className="space-y-3 rounded-[10px] border border-primary-200 bg-primary-50/40 p-3">
      <div>
        <p className="font-bold text-neutral-900">{t("rubric.title")}</p>
        <p className="text-xs text-neutral-600">{t("rubric.help", { max: num(maxMarks) })}</p>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-neutral-700">{t("rubric.points")}</legend>
        {rows.map((r, i) => (
          <div key={i} className="flex items-start gap-2">
            <span className="mt-2 w-5 shrink-0 text-right text-sm font-bold text-neutral-500">{num(i + 1)}.</span>
            <textarea aria-label={t("rubric.pointText")} rows={2} maxLength={MARKING_LIMITS.pointText} className={cn(box, "min-w-0 flex-1")}
              value={r.text} onChange={(e) => setRow(i, { text: e.target.value })} placeholder={t("rubric.pointPlaceholder")} />
            <input aria-label={t("rubric.pointMarks")} inputMode="decimal" className={cn(box, "w-20 shrink-0 text-center")}
              value={r.marks} onChange={(e) => setRow(i, { marks: e.target.value.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6)) })} />
            <button type="button" aria-label={t("rubric.remove")} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
              disabled={rows.length === 1} className="mt-1 min-h-9 min-w-9 rounded-lg text-lg text-neutral-500 hover:bg-neutral-100 disabled:opacity-30">×</button>
          </div>
        ))}
        {rows.length < MARKING_LIMITS.points && (
          <button type="button" onClick={() => setRows((rs) => [...rs, { text: "", marks: "" }])}
            className="text-sm font-semibold text-primary-700 hover:underline">{t("rubric.addPoint")}</button>
        )}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-semibold text-neutral-700">{t("rubric.language")}</span>
          <input inputMode="decimal" className={cn(input, "mt-1")} value={language}
            onChange={(e) => setLanguage(e.target.value.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6)))} />
          <span className="text-xs text-neutral-500">{t("rubric.languageHelp")}</span>
        </label>
        <label className="flex items-start gap-2 text-sm sm:mt-6">
          <input type="checkbox" className="mt-1 h-4 w-4" checked={partial} onChange={(e) => setPartial(e.target.checked)} />
          <span><span className="font-semibold text-neutral-700">{t("rubric.partial")}</span><br /><span className="text-xs text-neutral-500">{t("rubric.partialHelp")}</span></span>
        </label>
      </div>

      <fieldset>
        <legend className="text-sm font-semibold text-neutral-700">{t("rubric.strictness")}</legend>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {MARKING_STRICTNESS.map((s) => (
            <button key={s} type="button" aria-pressed={strictness === s} onClick={() => setStrictness(s)}
              className={cn("min-h-10 rounded-[10px] border px-3 text-sm font-semibold",
                strictness === s ? "border-primary-600 bg-primary-600 text-white" : "border-neutral-300 bg-white text-neutral-700")}>
              {t(`rubric.strict.${s}` as MessageKey)}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="block text-sm">
        <span className="font-semibold text-neutral-700">{t("rubric.notes")}</span>
        <textarea rows={2} maxLength={MARKING_LIMITS.notes} className={cn(input, "mt-1")} value={notes}
          onChange={(e) => setNotes(e.target.value)} placeholder={t("rubric.notesPlaceholder")} />
      </label>

      <p className={cn("text-sm font-bold", total === maxMarks ? "text-primary-700" : "text-accent-700")}>
        {t("rubric.total", { total: num(total), max: num(maxMarks) })}
      </p>
      {current && markingParamsTotal(current) !== maxMarks && (
        <p className="text-sm text-[#7a5300]">{t("rubric.maxChanged", { max: num(maxMarks) })}</p>
      )}
      {error && <p role="alert" className="text-sm font-semibold text-accent-700">{t(error)}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => save()} disabled={pending}>{t(pending ? "admin.form.saving" : "rubric.save")}</Button>
        <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>{t("admin.qbank.cancel")}</Button>
        {current && <Button type="button" variant="ghost" onClick={() => save(true)} disabled={pending}>{t("rubric.clear")}</Button>}
      </div>
    </div>
  );
}
