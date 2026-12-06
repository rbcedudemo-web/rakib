"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { optionLetter, toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { appendSpoken, VoiceButton } from "@/components/VoiceInput";
import { cn } from "@/lib/cn";
import { Badge, Button, Card } from "@/components/ui";
import { pickInput, SubjectPicker, type SubjectPick, type PickSubject } from "@/components/school/SubjectPicker";
import { deleteSchoolQuestion, saveSchoolQuestion, type QuestionInput } from "@/lib/school/bank-actions";
import type { BankQuestion } from "@/lib/school/types";
import { ImportForm } from "./ImportForm";

const label = "block space-y-1 text-sm font-semibold text-neutral-800";

function Msg({ m }: { m: { ok: boolean; key: MessageKey; n?: number } | null }) {
  const { t, locale } = useT();
  if (!m) return null;
  const n = m.n === undefined ? "" : locale === "bn" ? toBanglaDigits(m.n) : String(m.n);
  return <p role={m.ok ? "status" : "alert"} className={cn("text-sm font-semibold", m.ok ? "text-primary-700" : "text-accent-700")}>{t(m.key, { n })}</p>;
}

type Filter = { classId: number; subjectId: string; chapter: string; q: string };

export function BankClient({ subjects, filter, questions }: {
  subjects: PickSubject[]; filter: Filter; questions: BankQuestion[];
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
    if (f.chapter.trim()) p.set("chapter", f.chapter.trim());
    if (f.q.trim()) p.set("q", f.q.trim());
    router.push(`/school/questions?${p.toString()}`);
  };
  const [pick, setPick] = useState<SubjectPick>({ classId: filter.classId, subjectId: filter.subjectId, chapter: filter.chapter });
  const mcq = questions.filter((x) => x.type === "mcq").length;

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <SubjectPicker subjects={subjects} value={pick} all
          onChange={(v) => { setPick(v); if (v.classId !== pick.classId || v.subjectId !== pick.subjectId) go({ ...v, q }); }}
          onPickChapter={(name) => go({ ...pick, chapter: name, q })} />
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
        <QuestionForm subjects={subjects} start={pick} onDone={() => { setOpen(null); router.refresh(); }} onCancel={() => setOpen(null)} />
      )}
      {open === "import" && (
        <ImportForm subjects={subjects} start={pick} onDone={() => router.refresh()} onCancel={() => setOpen(null)} />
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
                <QuestionForm subjects={subjects} question={x}
                  start={{ classId: x.class_id ?? filter.classId, subjectId: x.subject_id, chapter: x.chapter ?? "" }}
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

function QuestionForm({ subjects, start: initial, question, onDone, onCancel }: {
  subjects: PickSubject[]; start: SubjectPick; question?: BankQuestion; onDone: () => void; onCancel: () => void;
}) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [pick, setPick] = useState<SubjectPick>(initial);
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
      classId: pick.classId, subjectId: pick.subjectId, chapterId: null, chapter: pick.chapter,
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
      <SubjectPicker subjects={subjects} value={pick} onChange={setPick} />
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
      <label className={label}><span className="flex flex-wrap items-center justify-between gap-2">{t("admin.qbank.field.prompt")}
          <VoiceButton lang={lang} onText={(x) => setPrompt((v) => appendSpoken(v, x).slice(0, 3000))} /></span>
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
          <label className={label}><span className="flex flex-wrap items-center justify-between gap-2">{t("admin.qbank.field.modelAnswer")} ({t("school.bank.teacherOnly")})
          <VoiceButton lang={lang} onText={(x) => setModelAnswer((v) => appendSpoken(v, x).slice(0, 4000))} /></span>
            <textarea value={modelAnswer} onChange={(e) => setModelAnswer(e.target.value)} rows={5} maxLength={4000} className={pickInput} />
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={cn(label, "sm:col-span-2")}><span className="flex flex-wrap items-center justify-between gap-2">{t("admin.qbank.field.rubric")}
          <VoiceButton lang={lang} onText={(x) => setRubric((v) => appendSpoken(v, x).slice(0, 4000))} /></span>
              <input value={rubric} onChange={(e) => setRubric(e.target.value)} maxLength={4000} placeholder={t("school.bank.rubricExample")} className={pickInput} />
            </label>
            <label className={label}>{t("school.hw.total")}
              <input type="number" min={0.5} max={100} step="0.5" value={marks} onChange={(e) => setMarks(e.target.value)} className={pickInput} />
            </label>
          </div>
        </>
      )}
      <label className={label}><span className="flex flex-wrap items-center justify-between gap-2">{t("school.bank.explanation")}
          <VoiceButton lang={lang} onText={(x) => setExplanation((v) => appendSpoken(v, x).slice(0, 4000))} /></span>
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

