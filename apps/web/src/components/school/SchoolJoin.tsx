"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, Clock, IdCard, ListOrdered, XCircle } from "lucide-react";
import { toBanglaDigits, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { requestSchoolMatch } from "@/lib/school/foundation-actions";
import { Button } from "@/components/ui";

export interface MySchool {
  school_id: string | null; name: string | null; registered: boolean;
  status: "approved" | "pending" | "rejected" | null;
  section: string | null; roll: number | null; school_code: string | null;
  request: { status: "pending" | "approved" | "rejected"; section: string | null; roll: number | null; how: string | null } | null;
  sections: { id: string; name: string }[];
}

const input = "h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-500";

/**
 * The student's link to their school: joined (section and roll), waiting for the school,
 * or the form: the school ID from the school's list (joins at once) or section + roll.
 */
export function SchoolJoin({ school }: { school: MySchool }) {
  const { t, locale } = useT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  const [mode, setMode] = useState<"code" | "roll">("code");
  const [code, setCode] = useState("");
  const [section, setSection] = useState(school.sections[0]?.id ?? "");
  const [roll, setRoll] = useState("");
  const [err, setErr] = useState<MessageKey | null>(null);
  const [edit, setEdit] = useState(false);
  const [pending, start] = useTransition();

  if (!school.registered) return null;
  if (school.status === "approved")
    return (
      <p className="flex flex-wrap items-center gap-2 rounded-[10px] bg-primary-50 px-3 py-2 text-sm text-primary-800">
        <CircleCheck aria-hidden="true" className="h-4 w-4" />
        {t("school.join.linked")}
        {school.section && <b>{t("school.join.sectionRoll", { section: school.section, roll: num(school.roll ?? 0) })}</b>}
        {school.school_code && <span className="text-primary-700">· {school.school_code}</span>}
      </p>
    );
  const waiting = school.status === "pending" && school.request?.status === "pending" && school.request.roll !== null;
  if (waiting && !edit)
    return (
      <div className="space-y-2 rounded-[10px] bg-highlight-100 px-3 py-2 text-sm text-[#6b4a00]">
        <p className="flex items-center gap-2"><Clock aria-hidden="true" className="h-4 w-4" />
          {t("school.join.waiting", { section: school.request!.section ?? "", roll: num(school.request!.roll ?? 0) })}</p>
        <button type="button" onClick={() => setEdit(true)} className="font-semibold underline">{t("school.join.change")}</button>
      </div>
    );
  if (school.status !== "pending")
    return school.request?.status === "rejected" ? (
      <p className="flex items-center gap-2 rounded-[10px] bg-accent-50 px-3 py-2 text-sm text-accent-700"><XCircle aria-hidden="true" className="h-4 w-4" />{t("school.join.rejected")}</p>
    ) : null;

  return (
    <form className="space-y-3 rounded-[12px] border border-primary-100 bg-primary-50/40 p-3" onSubmit={(e) => {
      e.preventDefault();
      setErr(null);
      start(async () => {
        const r = await requestSchoolMatch(mode === "code" ? { code } : { sectionId: section, roll: Number(roll.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))) });
        if (!r.ok) return setErr(r.error);
        setEdit(false);
        router.refresh();
      });
    }}>
      <p className="text-sm font-semibold text-neutral-900">{t("school.join.title")}</p>
      <div className="grid grid-cols-2 gap-2" role="tablist">
        {(["code", "roll"] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-2 text-sm font-semibold ${mode === m ? "bg-primary-600 text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200"}`}>
            {m === "code" ? <IdCard aria-hidden="true" className="h-4 w-4" /> : <ListOrdered aria-hidden="true" className="h-4 w-4" />}
            {t(m === "code" ? "school.join.byCode" : "school.join.byRoll")}
          </button>
        ))}
      </div>
      {mode === "code" ? (
        <label className="block space-y-1 text-sm">
          <span className="text-neutral-700">{t("school.join.codeLabel")}</span>
          <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={40} required placeholder="RHS-27-09ক-12" className={input} />
          <span className="block text-xs text-neutral-500">{t("school.join.codeNote")}</span>
        </label>
      ) : school.sections.length === 0 ? (
        <p className="text-sm text-neutral-600">{t("school.join.noSections")}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-sm"><span className="text-neutral-700">{t("school.section")}</span>
            <select value={section} onChange={(e) => setSection(e.target.value)} className={input}>
              {school.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm"><span className="text-neutral-700">{t("school.roll")}</span>
            <input value={roll} onChange={(e) => setRoll(e.target.value)} inputMode="numeric" maxLength={4} required className={input} />
          </label>
          <p className="col-span-2 text-xs text-neutral-500">{t("school.join.rollNote")}</p>
        </div>
      )}
      <Button type="submit" disabled={pending || (mode === "roll" && school.sections.length === 0)}>{t("school.join.send")}</Button>
      {err && <p role="alert" className="text-sm text-accent-700">{t(err)}</p>}
    </form>
  );
}
