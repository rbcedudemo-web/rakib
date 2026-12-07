"use client";

import { useRouter } from "next/navigation";
import { toBanglaDigits } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";

/** Picks the class-section; the page reloads for that section. */
export function SectionPicker({ sections, value, basePath, extra = "" }: {
  sections: { id: string; class_id: number; name: string; shift?: string | null }[]; value: string; basePath: string; extra?: string;
}) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm text-neutral-700">
      {t("school.section")}
      <select value={value} onChange={(e) => router.push(`${basePath}?section=${e.target.value}${extra}`)}
        className="h-11 rounded-[10px] border border-neutral-300 bg-white px-3 text-base">
        {sections.map((s) => <option key={s.id} value={s.id}>{t("class.label")} {num(s.class_id)} · {s.name}{s.shift === "morning" || s.shift === "day" ? ` (${t(`school.shift.${s.shift}`)})` : ""}</option>)}
      </select>
    </label>
  );
}
