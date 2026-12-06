"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { appendSpoken, VoiceButton } from "@/components/VoiceInput";
import { cn } from "@/lib/cn";
import { Badge, Button, Card } from "@/components/ui";
import { pickInput, SubjectPicker, useSubjectLabels, type PickSubject, type SubjectPick } from "@/components/school/SubjectPicker";
import { giveHomework, searchBanks, type HomeworkItemInput } from "@/lib/school/bank-actions";
import type { BankQuestion } from "@/lib/school/types";
import { QuestionBody } from "./questions/BankClient";

const label = "block space-y-1 text-sm font-semibold text-neutral-800";

/** "YYYY-MM-DDTHH:mm" in the browser's own time, for datetime-local. */
function localValue(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

type Picked = { key: string; source: "own" | "rbc" | "new"; q: Pick<BankQuestion, "id" | "type" | "prompt" | "options" | "correct_index" | "model_answer" | "rubric" | "explanation" | "language">; marks: string };

/**
 * New homework: class, subject and chapter from lists (the chapter fills the title), then
 * questions ticked from the school's own bank and the RBC bank, or typed. Without questions
 * it is the old kind: instructions only, full marks typed.
 */
export function HomeworkBuilder({ subjects }: { subjects: PickSubject[] }) {
  const { t, locale } = useT();
  const router = useRouter();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const subjectsOf = useSubjectLabels(subjects);
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<SubjectPick>({ classId: 9, subjectId: "", chapter: "" });
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [total, setTotal] = useState("10");
  const [due, setDue] = useState(() => localValue(new Date(Date.now() + 2 * 86_400_000)));
  const [picked, setPicked] = useState<Picked[]>([]);
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();

  const toggle = (source: "own" | "rbc", q: BankQuestion) => {
    const key = `${source}:${q.id}`;
    setPicked((list) => list.some((p) => p.key === key)
      ? list.filter((p) => p.key !== key)
      : [...list, { key, source, q, marks: String(q.type === "mcq" ? 1 : Number(q.marks) || 10) }]);
  };
  const sum = picked.reduce((s, p) => s + (Number(p.marks) || 0), 0);

  if (!open) return <Button type="button" onClick={() => setOpen(true)}>+ {t("school.hw.new")}</Button>;
  const subjectName = subjectsOf(pick.classId).find((s) => s.id === pick.subjectId)?.name ?? "";

  const give = () => start(async () => {
    const when = new Date(due);
    if (Number.isNaN(when.getTime())) { setError("school.error.due"); return; }
    if (!pick.subjectId) { setError("school.error.subject"); return; }
    const items: HomeworkItemInput[] = picked.map((p) => p.source === "new"
      ? { source: "new", prompt: p.q.prompt, modelAnswer: p.q.model_answer ?? "", marks: Number(p.marks) }
      : { source: p.source, id: p.q.id, marks: Number(p.marks) });
    const r = await giveHomework({
      classId: pick.classId, subjectId: pick.subjectId, subject: subjectName, chapter: pick.chapter,
      title, instructions, total: picked.length ? null : Number(total), due: when.toISOString(), items,
    });
    if (!r.ok) { setError(r.error); return; }
    setError(null); setOpen(false); setTitle(""); setInstructions(""); setPicked([]);
    router.refresh();
  });

  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-bold text-neutral-900">{t("school.hw.new")}</h2>
      <SubjectPicker subjects={subjects} value={pick} onChange={setPick} onPickChapter={(name) => setTitle(name)} />
      <label className={label}>{t("school.hw.title")}
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} placeholder={t("school.hw.titleHint")} className={pickInput} />
      </label>
      <label className={label}><span className="flex flex-wrap items-center justify-between gap-2">{t("school.hw.instructions")}
          <VoiceButton lang={"bn"} onText={(x) => setInstructions((v) => appendSpoken(v, x).slice(0, 4000))} /></span>
        <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={4000} rows={3} className={pickInput} />
      </label>

      {pick.subjectId ? (
        <div className="grid gap-3 lg:grid-cols-2">
          <BankPanel title="school.bank.mine" source="own" pick={pick} picked={picked} onToggle={toggle} />
          <BankPanel title="school.bank.rbc" source="rbc" pick={pick} picked={picked} onToggle={toggle} />
        </div>
      ) : (
        <p className="rounded-[10px] bg-neutral-50 p-3 text-sm text-neutral-600">{t("school.hw.pickSubjectFirst")}</p>
      )}
      <NewQuestion onAdd={(prompt, modelAnswer, marks) =>
        setPicked((list) => [...list, {
          key: `new:${Date.now()}`, source: "new", marks,
          q: { id: "", type: "written", prompt, options: null, correct_index: null, model_answer: modelAnswer || null, rubric: null, explanation: null, language: "bn" },
        }])} />

      <section className="space-y-2">
        <h3 className="font-bold text-neutral-900">{t("school.hw.chosen", { n: num(picked.length) })}</h3>
        {picked.length === 0 ? (
          <p className="text-sm text-neutral-600">{t("school.hw.noneChosen")}</p>
        ) : (
          <ol className="space-y-2">
            {picked.map((p, i) => (
              <li key={p.key} className="rounded-[10px] border border-neutral-200 p-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-neutral-900">{num(i + 1)}.</span>
                  <Badge tone={p.q.type === "mcq" ? "gray" : "amber"}>{t(p.q.type === "mcq" ? "admin.qbank.type.mcq" : "admin.qbank.type.written")}</Badge>
                  <span className="text-neutral-500">{t(p.source === "own" ? "school.bank.mine" : p.source === "rbc" ? "school.bank.rbc" : "school.hw.typed")}</span>
                  <label className="ml-auto flex items-center gap-1 font-semibold text-neutral-700">{t("school.hw.marks")}
                    <input type="number" min={0.5} max={100} step="0.5" value={p.marks} className="w-20 rounded-lg border border-neutral-300 px-2 py-1 text-sm"
                      onChange={(e) => setPicked((list) => list.map((x) => (x.key === p.key ? { ...x, marks: e.target.value } : x)))} />
                  </label>
                  <button type="button" className="font-bold text-accent-700" aria-label={t("school.hw.remove")}
                    onClick={() => setPicked((list) => list.filter((x) => x.key !== p.key))}>✕</button>
                </div>
                <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm text-neutral-800">{p.q.prompt}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        {picked.length ? (
          <p className="self-end text-sm font-semibold text-neutral-800">{t("school.hw.total")}: {num(sum)}</p>
        ) : (
          <label className={label}>{t("school.hw.total")}
            <input type="number" min={1} max={200} step="0.5" value={total} onChange={(e) => setTotal(e.target.value)} className={pickInput} />
          </label>
        )}
        <label className={label}>{t("school.hw.due")}
          <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className={pickInput} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending} onClick={give}>{t("school.hw.give")}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{t("school.cancel")}</Button>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-accent-700">{t(error)}</p>}
    </Card>
  );
}

/** One side of the form: questions of the chosen class, subject (and chapter), with a search box and ticks. */
function BankPanel({ title, source, pick, picked, onToggle }: {
  title: MessageKey; source: "own" | "rbc"; pick: SubjectPick; picked: Picked[]; onToggle: (s: "own" | "rbc", q: BankQuestion) => void;
}) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"" | "mcq" | "written">("");
  const chosen = picked.filter((p) => p.source === source).length;
  const [list, setList] = useState<BankQuestion[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const load = (text: string) => start(async () => {
    const r = await searchBanks({ classId: pick.classId, subjectId: pick.subjectId, chapter: pick.chapter, q: text });
    setFailed(!r);
    setList(r ? r[source] : []);
  });
  // A picked chapter loads at once; a typed one after a short pause.
  useEffect(() => {
    const id = window.setTimeout(() => load(q), 450);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick.classId, pick.subjectId, pick.chapter]);
  const all = list ?? [];
  const nMcq = all.filter((x) => x.type === "mcq").length;
  const shown = (list ?? []).filter((x) => !kind || x.type === kind);
  return (
    <div className="space-y-2 rounded-[10px] border border-neutral-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-neutral-900">{t(title)}</h3>
        {chosen > 0 && <Badge tone="green">{t("school.hw.tickedN", { n: num(chosen) })}</Badge>}
      </div>
      <div role="tablist" className="flex flex-wrap gap-1.5">
        {([["", "school.bank.allTypes", all.length], ["mcq", "admin.qbank.type.mcq", nMcq], ["written", "school.bank.typeWritten", all.length - nMcq]] as const).map(([k, key, n]) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
            className={cn("min-h-9 rounded-full border px-3 text-sm font-semibold",
              kind === k ? "border-primary-600 bg-primary-600 text-white" : "border-neutral-300 text-neutral-700 hover:bg-neutral-50")}>
            {t(key)} ({num(n)})
          </button>
        ))}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); load(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} placeholder={t("school.bank.searchPlaceholder")}
          className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm" />
        <Button type="submit" variant="secondary">{t("school.bank.search")}</Button>
      </form>
      {pending && <p className="text-sm text-neutral-500">{t("school.bank.loading")}</p>}
      {failed && <p className="text-sm text-accent-700">{t("school.error.server")}</p>}
      {!pending && list && shown.length === 0 && <p className="text-sm text-neutral-600">{t("school.bank.none")}</p>}
      <ul className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
        {shown.map((x) => {
          const on = picked.some((p) => p.key === `${source}:${x.id}`);
          return (
            <li key={x.id}>
              <label className={cn("flex cursor-pointer gap-2 rounded-[10px] border p-2", on ? "border-primary-600 bg-primary-50" : "border-neutral-200")}>
                <input type="checkbox" checked={on} onChange={() => onToggle(source, x)} className="mt-1 h-5 w-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap gap-2 text-xs">
                    <Badge tone={x.type === "mcq" ? "gray" : "amber"}>{t(x.type === "mcq" ? "admin.qbank.type.mcq" : "admin.qbank.type.written")}</Badge>
                    {(x.chapter || x.lesson) && <span className="text-neutral-500">{[x.chapter, x.lesson].filter(Boolean).join(" · ")}</span>}
                    {x.type === "written" && <span className="text-neutral-500">{t("school.bank.marksN", { n: num(Number(x.marks)) })}</span>}
                  </div>
                  <QuestionBody q={x} />
                </div>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A written question typed straight into the homework (not saved to the bank). */
function NewQuestion({ onAdd }: { onAdd: (prompt: string, modelAnswer: string, marks: string) => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [marks, setMarks] = useState("10");
  if (!open) return <Button type="button" variant="secondary" onClick={() => setOpen(true)}>✍ {t("school.hw.typeQuestion")}</Button>;
  return (
    <div className="space-y-2 rounded-[10px] border border-neutral-200 p-3">
      <label className={label}><span className="flex flex-wrap items-center justify-between gap-2">{t("school.hw.typeQuestion")}
          <VoiceButton lang={"bn"} onText={(x) => setPrompt((v) => appendSpoken(v, x).slice(0, 3000))} /></span>
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={4} maxLength={3000} className={pickInput} />
      </label>
      <label className={label}><span className="flex flex-wrap items-center justify-between gap-2">{t("school.hw.modelAnswerOptional")}
          <VoiceButton lang={"bn"} onText={(x) => setAnswer((v) => appendSpoken(v, x).slice(0, 4000))} /></span>
        <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={3} maxLength={4000} className={pickInput} />
      </label>
      <label className={cn(label, "max-w-[10rem]")}>{t("school.hw.marks")}
        <input type="number" min={0.5} max={100} step="0.5" value={marks} onChange={(e) => setMarks(e.target.value)} className={pickInput} />
      </label>
      <div className="flex gap-2">
        <Button type="button" disabled={!prompt.trim()} onClick={() => { onAdd(prompt.trim(), answer.trim(), marks); setPrompt(""); setAnswer(""); setOpen(false); }}>
          {t("school.hw.addQuestion")}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{t("school.cancel")}</Button>
      </div>
    </div>
  );
}
