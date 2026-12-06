"use client";

import { useState, useTransition } from "react";
import {
  parseQuestionText, splitImportSections, subjectKey, toBanglaDigits, type ImportBlock, type MessageKey,
} from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";
import { Button, Card } from "@/components/ui";
import { pickInput, SubjectPicker, useSubjectLabels, type PickSubject, type SubjectPick } from "@/components/school/SubjectPicker";
import { importSchoolQuestions } from "@/lib/school/bank-actions";

const label = "block space-y-1 text-sm font-semibold text-neutral-800";

interface Section {
  classId: number;
  subjectId: string | null; // null: the subject named in the file was not found
  subjectName: string;
  chapter: string;
  blocks: ImportBlock[];
}

/**
 * Many questions from a Word file or pasted text. The file may name the class, subject and
 * chapter itself ("শ্রেণি: ৯", "বিষয়: …", "অধ্যায়: …", many chapters in one file); what it does
 * not name comes from the form. Questions are written as in the RBC admin's import.
 */
export function ImportForm({ subjects, start: initial, onDone, onCancel }: {
  subjects: PickSubject[]; start: SubjectPick; onDone: () => void; onCancel: () => void;
}) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const subjectsOf = useSubjectLabels(subjects);
  const [pick, setPick] = useState<SubjectPick>(initial);
  const [lang, setLang] = useState<"bn" | "en">(locale === "en" ? "en" : "bn");
  const [text, setText] = useState("");
  const [sections, setSections] = useState<Section[] | null>(null);
  const [demo, setDemo] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey; n?: number } | null>(null);
  const [pending, run] = useTransition();

  const check = (value: string) => {
    setMsg(null);
    setSections(splitImportSections(value).map((sec) => {
      const classId = sec.classLevel ?? pick.classId;
      const list = subjectsOf(classId);
      const found = sec.subject ? list.find((x) => subjectKey(x.name) === subjectKey(sec.subject!)) : null;
      const subjectId = sec.subject ? found?.id ?? null : pick.subjectId || null;
      return {
        classId,
        subjectId,
        subjectName: sec.subject ?? list.find((x) => x.id === pick.subjectId)?.name ?? "",
        chapter: sec.chapter ?? pick.chapter,
        blocks: parseQuestionText(sec.text),
      };
    }));
  };
  const readWord = async (file: File | undefined) => {
    if (!file) return;
    setMsg(null);
    try {
      const mammoth = await import("mammoth");
      const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      setText(value);
      check(value);
    } catch {
      setMsg({ ok: false, key: "admin.import.error.word" });
    }
  };
  const ready = (sections ?? []).filter((s) => s.subjectId && s.blocks.some((b) => b.question));
  const goodCount = ready.reduce((n, s) => n + s.blocks.filter((b) => b.question).length, 0);
  const save = () => run(async () => {
    let saved = 0;
    for (const s of ready) {
      const r = await importSchoolQuestions(
        { classId: s.classId, subjectId: s.subjectId!, chapterId: null, chapter: s.chapter, language: lang },
        s.blocks.filter((b) => b.question).map((b) => ({
          type: b.question!.type, prompt: b.question!.prompt, options: b.question!.options ?? [], correctIndex: b.question!.correctIndex ?? 0,
          explanation: b.question!.explanation ?? "", modelAnswer: b.question!.modelAnswer ?? "", rubric: b.question!.rubric ?? "",
        })),
      );
      if (!r.ok) { setMsg({ ok: false, key: r.error }); if (saved) onDone(); return; }
      saved += r.count ?? 0;
    }
    setMsg({ ok: true, key: "school.bank.imported", n: saved });
    setSections(null);
    setText("");
    onDone();
  });
  const showMsg = msg && (() => {
    const n = msg.n === undefined ? "" : num(msg.n);
    return <p role={msg.ok ? "status" : "alert"} className={cn("text-sm font-semibold", msg.ok ? "text-primary-700" : "text-accent-700")}>{t(msg.key, { n })}</p>;
  })();

  return (
    <Card className="space-y-3 border-primary-600">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-neutral-900">{t("school.bank.import")}</h2>
        <button type="button" className="text-sm font-semibold text-neutral-600 hover:underline" onClick={onCancel}>{t("school.cancel")}</button>
      </div>
      <p className="text-sm text-neutral-700">{t("school.bank.importNote2")}</p>
      <SubjectPicker subjects={subjects} value={pick} onChange={setPick} />
      <label className={cn(label, "max-w-xs")}>{t("school.bank.language")}
        <select value={lang} onChange={(e) => setLang(e.target.value as "bn" | "en")} className={pickInput}>
          <option value="bn">বাংলা</option>
          <option value="en">English</option>
        </select>
      </label>

      <div className="space-y-2 rounded-[10px] bg-neutral-50 p-3">
        <p className="text-xs text-neutral-700">{t("school.bank.fileRules")} {t(lang === "en" ? "admin.import.rulesEn" : "admin.import.rules")} {t("admin.import.rulesWritten")}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setDemo(!demo)} aria-expanded={demo}
            className="inline-flex min-h-11 items-center rounded-[10px] border border-primary-600 bg-white px-4 text-sm font-semibold text-primary-700 hover:bg-primary-50">
            🖼 {t(demo ? "school.bank.demoHide" : "school.bank.demoShow")}
          </button>
          <a href="/samples/school-question-sample.docx" download
            className="inline-flex min-h-11 items-center rounded-[10px] border border-primary-600 bg-white px-4 text-sm font-semibold text-primary-700 hover:bg-primary-50">
            ⬇ {t("school.bank.sampleDownload")}
          </a>
        </div>
        {demo && <WordDemo />}
      </div>

      <label className="inline-flex min-h-11 cursor-pointer items-center rounded-[10px] border border-primary-600 px-4 text-sm font-semibold text-primary-700 hover:bg-primary-50">
        📄 {t("admin.import.word")}
        <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only"
          onChange={(e) => { void readWord(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <textarea className={pickInput} rows={8} value={text} aria-label={t("admin.import.tab.text")}
        onChange={(e) => { setText(e.target.value); setSections(null); }} />
      <Button type="button" variant="secondary" disabled={!text.trim()} onClick={() => check(text)}>{t("admin.import.check")}</Button>

      {sections && (
        <div className="space-y-3">
          {sections.length === 0 && <p className="text-sm text-accent-700">{t("school.bank.nothingFound")}</p>}
          {sections.map((sec, k) => {
            const good = sec.blocks.filter((b) => b.question);
            const mcq = good.filter((b) => b.type === "mcq").length;
            return (
              <div key={k} className={cn("space-y-2 rounded-[10px] border p-3", sec.subjectId ? "border-neutral-200" : "border-accent-600 bg-accent-50")}>
                <p className="text-sm font-bold text-neutral-900">
                  {t("class.label")} {num(sec.classId)} · {sec.subjectName || "—"} · {sec.chapter || t("school.bank.noChapter")}
                </p>
                {!sec.subjectId && (
                  <p className="text-sm font-semibold text-accent-700">
                    ⚠ {sec.subjectName ? t("school.bank.subjectNotFound", { name: sec.subjectName }) : t("school.error.subject")}
                  </p>
                )}
                <p className="text-sm text-neutral-700">
                  {t("admin.import.summary2", { mcq: num(mcq), written: num(good.length - mcq), bad: num(sec.blocks.length - good.length) })}
                </p>
                <ol className="max-h-[40vh] space-y-1 overflow-y-auto pr-1">
                  {sec.blocks.map((b) => (
                    <li key={b.index} className={cn("rounded-lg border p-2 text-sm", b.error ? "border-accent-600 bg-accent-50" : "border-neutral-200")}>
                      <p className="line-clamp-2 whitespace-pre-line text-neutral-900">{num(b.index)}. {b.prompt || "—"}</p>
                      {b.error && <p className="font-semibold text-accent-700">⚠ {t(`admin.import.error.${b.error}` as MessageKey)}</p>}
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
          <Button type="button" disabled={pending || goodCount === 0} onClick={save}>
            {pending ? t("admin.form.saving") : t("admin.import.save", { n: num(goodCount) })}
          </Button>
        </div>
      )}
      {showMsg}
    </Card>
  );
}

/** A drawn Word page showing how to lay out the file, with numbered notes. */
function WordDemo() {
  const { t } = useT();
  const pin = (n: string) => (
    <span className="ml-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-600 text-xs font-bold text-white">{n}</span>
  );
  const line = (n: string | null, text: string, cls = "") => (
    <div className={cn("flex items-start gap-1", cls)}>
      <span className="min-w-0 flex-1 whitespace-pre-wrap">{text}</span>
      {n && pin(n)}
    </div>
  );
  return (
    <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr]">
      <div className="rounded-lg border border-neutral-300 bg-white p-4 font-[inherit] text-sm leading-relaxed text-neutral-900 shadow-sm">
        <p className="mb-2 text-xs text-neutral-400">📄 Word</p>
        {line("১", "শ্রেণি: ৯", "font-bold")}
        {line("২", "বিষয়: বাংলা ১ম পত্র", "font-bold")}
        {line("৩", "অধ্যায়: প্রথম অধ্যায়: উচ্চারণ", "font-bold")}
        <div className="h-2" />
        {line(null, "বহুনির্বাচনি প্রশ্ন", "font-bold text-primary-700")}
        {line("৪", "১. 'পদ্ম' শব্দের উচ্চারণ কোনটি?")}
        {line(null, "ক) পদ্‌মো\nখ) পদ্দোঁ\nগ) পোদ্‌মো\nঘ) পদমো")}
        {line("৫", "উত্তর: খ")}
        {line(null, "ব্যাখ্যা: শব্দের মাঝে ম-ফলা আগের বর্ণকে দ্বিত্ব করে।", "text-neutral-600")}
        <div className="h-2" />
        {line("৬", "সৃজনশীল প্রশ্ন", "font-bold text-accent-700")}
        {line(null, "১. উদ্দীপক: রাফি 'স্মরণ' ও 'পদ্ম' শব্দ দুটি জোরে পড়ছিল।\nক. ম-ফলা কাকে বলে?\nখ. …  গ. …  ঘ. …")}
        {line("৭", "উত্তর:\nক. ব্যঞ্জনবর্ণের সাথে যুক্ত ম-কে ম-ফলা বলে।\nখ. …")}
        {line("৮", "নম্বর দেওয়ার নিয়ম: ক-১, খ-২, গ-৩, ঘ-৪", "text-neutral-600")}
        <div className="h-2" />
        {line("৯", "অধ্যায়: দ্বিতীয় অধ্যায়", "font-bold")}
        {line(null, "বহুনির্বাচনি প্রশ্ন\n১. …\nসৃজনশীল প্রশ্ন\n১. …", "text-neutral-500")}
      </div>
      <ol className="space-y-2 text-sm text-neutral-800">
        {(["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9"] as const).map((k, i) => (
          <li key={k} className="flex gap-2">
            {pin(toBanglaDigits(i + 1))}
            <span>{t(`school.bank.demo.${k}` as MessageKey)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
