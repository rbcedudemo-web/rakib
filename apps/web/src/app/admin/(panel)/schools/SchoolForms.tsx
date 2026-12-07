"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { Button, Card } from "@/components/ui";
import { addSchoolAccount, saveSchool, setSchoolAccountActive } from "@/lib/school/actions";

export const input = "w-full rounded-[10px] border border-neutral-300 bg-white px-3 py-2 text-base focus:border-primary-600 focus:outline-none";

function Err({ k }: { k: MessageKey | null }) {
  const { t } = useT();
  return k ? <p role="alert" className="text-sm font-semibold text-accent-700">{t(k)}</p> : null;
}

/** RBC admin: add a school, or edit one (initial given). */
export function SchoolForm({ initial }: { initial?: { id: string; name: string; district: string | null; is_registered: boolean } }) {
  const { t } = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initial?.name ?? "");
  const [district, setDistrict] = useState(initial?.district ?? "");
  const [registered, setRegistered] = useState(initial?.is_registered ?? true);
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return initial
      ? <Button type="button" variant="ghost" onClick={() => setOpen(true)}>{t("school.admin.edit")}</Button>
      : <Button type="button" onClick={() => setOpen(true)}>+ {t("school.admin.add")}</Button>;
  return (
    <Card className="space-y-3">
      <label className="block space-y-1 text-sm font-semibold text-neutral-800">
        {t("school.admin.name")}
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={150} className={input} />
      </label>
      <label className="block space-y-1 text-sm font-semibold text-neutral-800">
        {t("school.admin.district")}
        <input value={district} onChange={(e) => setDistrict(e.target.value)} maxLength={60} className={input} />
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm text-neutral-800">
        <input type="checkbox" className="h-5 w-5 accent-primary-600" checked={registered} onChange={(e) => setRegistered(e.target.checked)} />
        {t("school.admin.registered")}
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending} onClick={() => start(async () => {
          const r = await saveSchool({ id: initial?.id, name, district, registered });
          if (!r.ok) { setError(r.error); return; }
          setError(null); setOpen(false); if (!initial) { setName(""); setDistrict(""); }
          router.refresh();
        })}>{t("settings.save")}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{t("school.cancel")}</Button>
      </div>
      <Err k={error} />
    </Card>
  );
}

/** Add an account by name and mobile: RBC admin (schoolId) adds a school admin; a school admin adds a teacher. */
export function AddAccount({ schoolId, label }: { schoolId?: string; label: string }) {
  const { t } = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<MessageKey | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <span className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" onClick={() => { setOpen(true); setDone(false); }}>+ {label}</Button>
        {done && <span role="status" className="text-sm font-semibold text-primary-700">{t("school.accountAdded")}</span>}
      </span>
    );
  return (
    <div className="space-y-2 rounded-[10px] border border-neutral-200 p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder={t("school.account.name")} className={input} />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder={t("admin.teachers.phone")} className={input} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending} onClick={() => start(async () => {
          const r = await addSchoolAccount({ schoolId, name, phone });
          if (!r.ok) { setError(r.error); return; }
          setError(null); setName(""); setPhone(""); setOpen(false); setDone(true);
          router.refresh();
        })}>{t("settings.save")}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{t("school.cancel")}</Button>
      </div>
      <Err k={error} />
    </div>
  );
}

export function AccountActive({ id, active }: { id: string; active: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button type="button" variant="ghost" disabled={pending}
      onClick={() => start(async () => { await setSchoolAccountActive(id, !active); router.refresh(); })}>
      {t(active ? "school.account.off" : "school.account.on")}
    </Button>
  );
}

/** RBC admin: the school's short letters used in generated school IDs (e.g. RHS). */
export function SchoolCodeForm({ schoolId, code }: { schoolId: string; code: string | null }) {
  const { t } = useT();
  const router = useRouter();
  const [value, setValue] = useState(code ?? "");
  const [error, setError] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => {
      e.preventDefault(); setError(null); setSaved(false);
      start(async () => {
        const { setSchoolCode } = await import("@/lib/school/foundation-actions");
        const r = await setSchoolCode(schoolId, value);
        if (!r.ok) return setError(r.error);
        setSaved(true); router.refresh();
      });
    }}>
      <label className="text-sm text-neutral-700" htmlFor={`code-${schoolId}`}>{t("school.admin.code")}</label>
      <input id={`code-${schoolId}`} value={value} onChange={(e) => setValue(e.target.value.toUpperCase())} maxLength={6} placeholder="RHS" className={`${input} w-28 uppercase`} />
      <Button type="submit" variant="secondary" disabled={pending}>{t("school.save")}</Button>
      {saved && <span className="text-sm text-primary-700">✓</span>}
      <Err k={error} />
    </form>
  );
}
