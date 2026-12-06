"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { optionLetter, parseQuestionText, toBanglaDigits, type ImportBlock, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";
import { Badge, Button, Card } from "@/components/ui";
import { pickInput, SubjectPicker, type SubjectPick, type PickChapter, type PickSubject } from "@/components/school/SubjectPicker";
import { deleteSchoolQuestion, importSchoolQuestions, saveSchoolQuestion, type QuestionInput } from "@/lib/school/bank-actions";
import type { BankQuestion } from "@/lib/school/types";

const label = "block space-y-1 text-sm font-semibold text-neutral-800";

function Msg({ m }: { m: { ok: boolean; key: MessageKey; n?: number } | null }) {
  const { t, locale } = useT();
  if (!m) return null;
  const n = m.n === undefined ? "" : locale === "bn" ? toBanglaDigits(m.n) : String(m.n);
  return <p role={m.ok ? "status" : "alert"} className={cn("text-sm font-semibold", m.ok ? "text-primary-700" : "text-accent-700")}>{t(m.key, { n })}</p>;
}

type Filter = { classId: number; subjectId: string; chapterId: string; q: string };

export function BankClient({ subjects, chapters, filter, questions }: {
  subjects: PickSubject[]; chapters: PickChapter[]; filter: Filter; questions: BankQuestion[];
}) {
  const { t, locale } = useT();
  const router = useRouter();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [q, setQ] = useState(filter.q);
  const [open, setOpen] = useState<null | "add" | "import">(null);
  const [editing, setEditing] = useState<string | null>(null);
  const go = (f: Filter) => {
    const p = new URLSearchParams({ class: String(f.classId) });
    if (f.subjectId) p.set("subject", f.subjectId);
    if (f.chapterId) p.set("chapter", f.chapterId);
    if (f.q.trim()) p.set("q", f.q.trim());
    router.push(`/school/questions?${p.toString()}`);
  };
  const pick: SubjectPick = { classId: filter.classId, subjectId: filter.subjectId, chapterId: filter.chapterId };
  const mcq = questions.filter((x) => x.type === "mcq").length;

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <SubjectPicker subjects={subjects} chapters={chapters} value={pick} all onChange={(v) => go({ ...v, q })} />
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); go({ ...pick, q }); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} placeholder={t("school.bank.searchPlaceholder")} className={pickInput} />
          <Button type="submit" variant="secondary">{t("school.bank.search")}</Button>
        </form>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => setOpen(open === "add" ? null : "add")}>+ {t("school.bank.add")}</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(open === "import" ? null : "import")}>📄 {t("school.bank.import")}</Button>
      </div>
      {open === "add" && (
        <QuestionForm subjects={subjects} chapters={chapters} start={pick} onDone={() => { setOpen(null); router.refresh(); }} onCancel={() => setOpen(null)} />
      )}
      {open === "import" && (
        <ImportForm subjects={subjects} chapters={chapters} start={pick} onDone={() => router.refresh()} onCancel={() => setOpen(null)} />
      )}

      <p className="text-sm font-semibold text-neutral-700">
        {t("school.bank.count", { mcq: num(mcq), written: num(questions.length - mcq) })}
      </p>
      {questions.length === 0 ? (
        <Card className="text-neutral-600">{t("school.bank.empty")}</Card>
      ) : (
        <ul className="space-y-2">
          {questions.map((x) => (
            <li key={x.id}>
              {editing === x.id ? (
                <QuestionForm subjects={subjects} chapters={chapters} question={x}
                  start={{ classId: x.class_id ?? filter.classId, subjectId: x.subject_id, chapterId: x.chapter_id ?? "" }}
                  onDone={() => { setEditing(null); router.refresh(); }} onCancel={() => setEditing(null)} />
              ) : (
                <QuestionCard q={x} onEdit={() => setEditing(x.id)} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One question with its answer, as a teacher sees it. Used in the bank and the homework form. */
export function QuestionBody({ q }: { q: Pick<BankQuestion, "type" | "prompt" | "options" | "correct_index" | "model_answer" | "rubric" | "explanation" | "language"> }) {
  const { t } = useT();
  return (
    <div className="space-y-1 text-sm">
      <p className="whitespace-pre-line font-semibold text-neutral-900">{q.prompt}</p>
      {q.options && (
        <ul className="grid gap-0.5 sm:grid-cols-2">
          {q.options.map((o, i) => (
            <li key={i} className={q.correct_index === i ? "font-semibold text-primary-700" : "text-neutral-700"}>
              {optionLetter(i, q.language)}) {o} {q.correct_index === i && "✓"}
            </li>
          ))}
        </ul>
      )}
      {q.model_answer && (
        <details className="rounded-lg bg-primary-50 px-2 py-1 text-xs text-neutral-800">
          <summary className="cursor-pointer font-semibold">{t("admin.qbank.field.modelAnswer")} ({t("school.bank.teacherOnly")})</summary>
          <p className="mt-1 whitespace-pre-line">{q.model_answer}</p>
          {q.rubric && <p className="mt-1 whitespace-pre-line"><b>{t("admin.qbank.field.rubric")}:</b> {q.rubric}</p>}
        </details>
      )}
      {q.explanation && <p className="text-xs text-neutral-600">💡 {q.explanation}</p>}
    </div>
  );
}

function QuestionCard({ q, onEdit }: { q: BankQuestion; onEdit: () => void }) {
  const { t, locale } = useT();
  const router = useRouter();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey } | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge tone={q.type === "mcq" ? "gray" : "amber"}>{t(q.type === "mcq" ? "admin.qbank.type.mcq" : "admin.qbank.type.written")}</Badge>
        <span className="font-semibold text-primary-700">{[q.subject, q.chapter].filter(Boolean).join(" · ")}</span>
        <span className="text-neutral-500">{t("school.bank.marksN", { n: num(Number(q.marks)) })}</span>
        {q.writer && <span className="text-neutral-500">✍ {q.writer}</span>}
      </div>
      <QuestionBody q={q} />
      {q.can_edit && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" onClick={onEdit}>{t("school.bank.edit")}</Button>
          {!sure ? (
            <Button type="button" variant="ghost" onClick={() => setSure(true)}>{t("school.hw.delete")}</Button>
          ) : (
            <>
              <span className="text-sm text-accent-700">{t("school.bank.deleteSure")}</span>
              <Button type="button" variant="danger" disabled={pending} onClick={() => start(async () => {
                const r = await deleteSchoolQuestion(q.id);
                if (r.ok) router.refresh(); else setMsg({ ok: false, key: r.error });
              })}>{t("school.hw.delete")}</Button>
              <Button type="button" variant="ghost" onClick={() => setSure(false)}>{t("school.cancel")}</Button>
            </>
          )}
        </div>
      )}
      <Msg m={msg} />
    </Card>
  );
}

/** Chapter: one from the list, or typed when the subject has none that fits. */
function ChapterText({ show, value, onChange }: { show: boolean; value: string; onChange: (v: string) => void }) {
  const { t } = useT();
  if (!show) return null;
  return (
    <label className={label}>{t("school.bank.chapterTyped")}
      <input value={value} onChange={(e) => onChange(e.target.value)} maxLength={150} className={pickInput} />
    </label>
  );
}

function QuestionForm({ subjects, chapters, start: initial, question, onDone, onCancel }: {
  subjects: PickSubject[]; chapters: PickChapter[]; start: SubjectPick; question?: BankQuestion; onDone: () => void; onCancel: () => void;
}) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [pick, setPick] = useState<SubjectPick>(initial);
  const [chapter, setChapter] = useState(question && !question.chapter_id ? question.chapter ?? "" : "");
  const [type, setType] = useState<"mcq" | "written">(question?.type ?? "mcq");
  const [lang, setLang] = useState<"bn" | "en">(question?.language ?? (locale === "en" ? "en" : "bn"));
  const [prompt, setPrompt] = useState(question?.prompt ?? "");
  const [options, setOptions] = useState<string[]>(question?.options ?? ["", "", "", ""]);
  const [correct, setCorrect] = useState(String(question?.correct_index ?? 0));
  const [explanation, setExplanation] = useState(question?.explanation ?? "");
  const [modelAnswer, setModelAnswer] = useState(question?.model_answer ?? "");
  const [rubric, setRubric] = useState(question?.rubric ?? "");
  const [marks, setMarks] = useState(String(question?.type === "written" ? question.marks : 10));
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey } | null>(null);
  const [pending, run] = useTransition();
  const save = () => run(async () => {
    if (!pick.subjectId) { setMsg({ ok: false, key: "school.error.subject" }); return; }
    const input: QuestionInput = {
      classId: pick.classId, subjectId: pick.subjectId, chapterId: pick.chapterId || null, chapter: pick.chapterId ? "" : chapter,
      type, prompt, language: lang, explanation,
      ...(type === "mcq" ? { options, correctIndex: Number(correct) } : { modelAnswer, rubric, marks: Number(marks) }),
    };
    const r = await saveSchoolQuestion(question?.id ?? null, input);
    if (!r.ok) { setMsg({ ok: false, key: r.error }); return; }
    onDone();
  });
  return (
    <Card className="space-y-3 border-primary-600">
      <h2 className="text-lg font-bold text-neutral-900">{t(question ? "school.bank.edit" : "school.bank.add")}</h2>
      <SubjectPicker subjects={subjects} chapters={chapters} value={pick} onChange={setPick} />
      <ChapterText show={!!pick.subjectId && !pick.chapterId} value={chapter} onChange={setChapter} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>{t("admin.qbank.field.type")}
          <select value={type} onChange={(e) => setType(e.target.value as "mcq" | "written")} className={pickInput}>
            <option value="mcq">{t("admin.qbank.type.mcq")}</option>
            <option value="written">{t("school.bank.typeWritten")}</option>
          </select>
        </label>
        <label className={label}>{t("school.bank.language")}
          <select value={lang} onChange={(e) => setLang(e.target.value as "bn" | "en")} className={pickInput}>
            <option value="bn">বাংলা</option>
            <option value="en">English</option>
          </select>
        </label>
      </div>
      <label className={label}>{t("admin.qbank.field.prompt")}
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={type === "written" ? 6 : 3} maxLength={3000} className={pickInput} />
      </label>
      {type === "mcq" ? (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            {options.map((o, i) => (
              <label key={i} className={label}>{t("admin.qbank.field.option", { n: optionLetter(i, lang) })}
                <input value={o} maxLength={300} className={pickInput}
                  onChange={(e) => setOptions((list) => list.map((x, j) => (j === i ? e.target.value : x)))} />
              </label>
            ))}
          </div>
          <label className={label}>{t("admin.qbank.field.correct")}
            <select value={correct} onChange={(e) => setCorrect(e.target.value)} className={pickInput}>
              {options.map((_, i) => <option key={i} value={i}>{optionLetter(i, lang)}</option>)}
            </select>
          </label>
        </>
      ) : (
        <>
          <label className={label}>{t("admin.qbank.field.modelAnswer")} ({t("school.bank.teacherOnly")})
            <textarea value={modelAnswer} onChange={(e) => setModelAnswer(e.target.value)} rows={5} maxLength={4000} className={pickInput} />
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={cn(label, "sm:col-span-2")}>{t("admin.qbank.field.rubric")}
              <input value={rubric} onChange={(e) => setRubric(e.target.value)} maxLength={4000} placeholder={t("school.bank.rubricExample")} className={pickInput} />
            </label>
            <label className={label}>{t("school.hw.total")}
              <input type="number" min={0.5} max={100} step="0.5" value={marks} onChange={(e) => setMarks(e.target.value)} className={pickInput} />
            </label>
          </div>
        </>
      )}
      <label className={label}>{t("school.bank.explanation")}
        <input value={explanation} onChange={(e) => setExplanation(e.target.value)} maxLength={4000} className={pickInput} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending} onClick={save}>{pending ? t("admin.form.saving") : t("school.bank.save")}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>{t("school.cancel")}</Button>
      </div>
      {type === "mcq" && <p className="text-xs text-neutral-500">{t("school.bank.mcqMarks", { n: num(1) })}</p>}
      <Msg m={msg} />
    </Card>
  );
}

/** Many questions from a Word file or pasted text: the same format as the RBC admin's question import. */
function ImportForm({ subjects, chapters, start: initial, onDone, onCancel }: {
  subjects: PickSubject[]; chapters: PickChapter[]; start: SubjectPick; onDone: () => void; onCancel: () => void;
}) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [pick, setPick] = useState<SubjectPick>(initial);
  const [chapter, setChapter] = useState("");
  const [lang, setLang] = useState<"bn" | "en">(locale === "en" ? "en" : "bn");
  const [text, setText] = useState("");
  const [blocks, setBlocks] = useState<ImportBlock[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey; n?: number } | null>(null);
  const [pending, run] = useTransition();
  const good = (blocks ?? []).filter((b) => b.question);
  const goodMcq = good.filter((b) => b.type === "mcq").length;

  const readWord = async (file: File | undefined) => {
    if (!file) return;
    setMsg(null);
    try {
      const mammoth = await import("mammoth");
      const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      setText(value);
      setBlocks(parseQuestionText(value));
    } catch {
      setMsg({ ok: false, key: "admin.import.error.word" });
    }
  };
  const save = () => run(async () => {
    if (!pick.subjectId) { setMsg({ ok: false, key: "school.error.subject" }); return; }
    const r = await importSchoolQuestions(
      { classId: pick.classId, subjectId: pick.subjectId, chapterId: pick.chapterId || null, chapter: pick.chapterId ? "" : chapter, language: lang },
      good.map((b) => ({
        type: b.question!.type, prompt: b.question!.prompt, options: b.question!.options ?? [], correctIndex: b.question!.correctIndex ?? 0,
        explanation: b.question!.explanation ?? "", modelAnswer: b.question!.modelAnswer ?? "", rubric: b.question!.rubric ?? "",
      })),
    );
    if (!r.ok) { setMsg({ ok: false, key: r.error }); return; }
    setMsg({ ok: true, key: "school.bank.imported", n: r.count ?? 0 });
    setBlocks(null);
    setText("");
    onDone();
  });

  return (
    <Card className="space-y-3 border-primary-600">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-neutral-900">{t("school.bank.import")}</h2>
        <button type="button" className="text-sm font-semibold text-neutral-600 hover:underline" onClick={onCancel}>{t("school.cancel")}</button>
      </div>
      <p className="text-sm text-neutral-700">{t("school.bank.importNote")}</p>
      <SubjectPicker subjects={subjects} chapters={chapters} value={pick} onChange={setPick} />
      <ChapterText show={!!pick.subjectId && !pick.chapterId} value={chapter} onChange={setChapter} />
      <label className={cn(label, "max-w-xs")}>{t("school.bank.language")}
        <select value={lang} onChange={(e) => setLang(e.target.value as "bn" | "en")} className={pickInput}>
          <option value="bn">বাংলা</option>
          <option value="en">English</option>
        </select>
      </label>
      <p className="text-sm text-neutral-700">{t("admin.import.textHint")}</p>
      <p className="text-xs text-neutral-600">{t(lang === "en" ? "admin.import.rulesEn" : "admin.import.rules")} {t("admin.import.rulesWritten")}</p>
      <label className="inline-flex min-h-11 cursor-pointer items-center rounded-[10px] border border-primary-600 px-4 text-sm font-semibold text-primary-700 hover:bg-primary-50">
        📄 {t("admin.import.word")}
        <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only"
          onChange={(e) => { void readWord(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <textarea className={pickInput} rows={8} value={text} aria-label={t("admin.import.tab.text")}
        onChange={(e) => { setText(e.target.value); setBlocks(null); }} />
      <Button type="button" variant="secondary" disabled={!text.trim()} onClick={() => setBlocks(parseQuestionText(text))}>{t("admin.import.check")}</Button>
      {blocks && (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-neutral-800">
            {t("admin.import.summary2", { mcq: num(goodMcq), written: num(good.length - goodMcq), bad: num(blocks.length - good.length) })}
          </p>
          <ol className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
            {blocks.map((b) => (
              <li key={b.index} className={cn("rounded-[10px] border p-2 text-sm", b.error ? "border-accent-600 bg-accent-50" : "border-neutral-200")}>
                <p className="whitespace-pre-line font-semibold text-neutral-900">{num(b.index)}. {b.prompt || "—"}</p>
                {b.error && <p className="mt-1 font-semibold text-accent-700">⚠ {t(`admin.import.error.${b.error}` as MessageKey)}</p>}
              </li>
            ))}
          </ol>
          <Button type="button" disabled={pending || good.length === 0} onClick={save}>
            {pending ? t("admin.form.saving") : t("admin.import.save", { n: num(good.length) })}
          </Button>
        </div>
      )}
      <Msg m={msg} />
    </Card>
  );
}
