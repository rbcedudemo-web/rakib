"use client";

import { useState, useTransition } from "react";
import { toBanglaDigits } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";
import { addStudentLogin, clearStudentDevices, setStudentActive } from "@/lib/admin/students-actions";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";

/** On/off switch for a student's account. Off: cannot sign in, signed out everywhere. */
export function StudentActive({ studentId, active }: { studentId: string; active: boolean }) {
  const { t } = useT();
  const [on, setOn] = useState(active);
  const [pending, start] = useTransition();
  return (
    <button type="button" role="switch" aria-checked={on} disabled={pending}
      title={t(on ? "admin.action.turnOff" : "admin.action.turnOn")}
      onClick={() => start(async () => { const next = !on; setOn(next); const r = await setStudentActive(studentId, next); if (!r.ok) setOn(!next); })}
      className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50", on ? "bg-primary-600" : "bg-neutral-300")}>
      <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", on ? "left-6" : "left-1")} />
      <span className="sr-only">{t(on ? "admin.action.turnOff" : "admin.action.turnOn")}</span>
    </button>
  );
}

/** Signs the student out of all devices (e.g. a lost phone), so they can sign in on a new one. */
export function ClearDevices({ studentId, count }: { studentId: string; count: number }) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [left, setLeft] = useState(count);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (left === 0) return <span className="text-xs text-neutral-500">{msg ?? t("admin.students.noDevices")}</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={pending}
        onClick={() => start(async () => {
          const r = await clearStudentDevices(studentId);
          if (r.ok) { setLeft(0); setMsg(t("admin.students.clearDone", { n: num(r.n ?? 0) })); } else setMsg(t(r.error));
        })}
        className="min-h-9 rounded-[10px] border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
        {t("admin.students.clearDevices", { n: num(left) })}
      </button>
      {msg && <span role="status" className="text-xs text-accent-700">{msg}</span>}
    </span>
  );
}

/** Investor demo: make a student login by hand (name, mobile or email, password). */
export function AddStudentLogin() {
  const { t } = useT();
  const router = useRouter();
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const input = "min-h-11 w-full rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-600 focus:outline-none";
  return (
    <form className="grid gap-2 sm:grid-cols-[1.2fr_1fr_1fr_auto] sm:items-end" onSubmit={(e) => {
      e.preventDefault(); setMsg(null);
      start(async () => {
        const r = await addStudentLogin({ name, id, password });
        if (!r.ok) return setMsg({ ok: false, text: t(r.error) });
        setMsg({ ok: true, text: t("admin.students.add.done", { id }) });
        setName(""); setId(""); setPassword(""); router.refresh();
      });
    }}>
      <label className="text-sm font-semibold text-neutral-700"><span className="mb-1 block">{t("admin.students.add.name")}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} className={input} /></label>
      <label className="text-sm font-semibold text-neutral-700"><span className="mb-1 block">{t("admin.students.add.id")}</span>
        <input value={id} onChange={(e) => setId(e.target.value)} required maxLength={120} inputMode="email" autoComplete="off" className={input} /></label>
      <label className="text-sm font-semibold text-neutral-700"><span className="mb-1 block">{t("admin.students.add.password")}</span>
        <input value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} maxLength={72} autoComplete="new-password" className={input} /></label>
      <Button type="submit" disabled={pending}>{t("admin.students.add.submit")}</Button>
      {msg && <p role={msg.ok ? "status" : "alert"} className={cn("text-sm sm:col-span-4", msg.ok ? "text-primary-700" : "text-accent-700")}>{msg.text}</p>}
    </form>
  );
}
