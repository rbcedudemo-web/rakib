"use client";

import { useState, useTransition } from "react";
import { GROUPS, needsGroup, toBanglaDigits, VERSIONS, type ClassLevel, type MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { changePassword, removeDevice, requestClassChange } from "@/lib/account/actions";
import { setMySchool } from "@/lib/school/actions";
import { Button } from "@/components/ui";

const input = "h-11 w-full rounded-[10px] border border-neutral-300 px-3 text-base focus:border-primary-500";

function Msg({ ok, text }: { ok: boolean; text: string }) {
  return <p role={ok ? "status" : "alert"} className={ok ? "text-sm font-semibold text-primary-700" : "text-sm font-semibold text-accent-700"}>{text}</p>;
}

/** The school: pick one from the LMS list, or "Others" and type the name (not on the LMS). */
export function SchoolForm({ schools, initialId, initialName }: { schools: { id: string; name: string }[]; initialId: string | null; initialName: string }) {
  const { t } = useT();
  const [choice, setChoice] = useState(initialId ?? (initialName ? "other" : ""));
  const [name, setName] = useState(initialId ? "" : initialName);
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="space-y-2" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        const r = await setMySchool(choice && choice !== "other" ? choice : null, choice === "other" ? name : "");
        setMsg(r.ok ? { ok: true, key: "settings.saved" } : { ok: false, key: r.error });
      });
    }}>
      <select value={choice} onChange={(e) => setChoice(e.target.value)} className={input} aria-label={t("settings.school")}>
        <option value="">{t("school.pick")}</option>
        {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        <option value="other">{t("school.other")}</option>
      </select>
      {choice === "other" && (
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder={t("settings.schoolPlaceholder")} className={input} />
      )}
      <Button type="submit" disabled={pending}>{t("settings.save")}</Button>
      {msg && <Msg ok={msg.ok} text={t(msg.key)} />}
    </form>
  );
}

export interface ClassStatus {
  pending?: { to_class: number; created_at: string } | null;
  last?: { status: "approved" | "rejected"; to_class: number; note?: string | null } | null;
  blocked_until?: string | null;
  tries_left?: number;
}

export function ClassChangeForm({ current, currentVersion, currentGroup, status, higher, tries, blockDays }: {
  current: number; currentVersion: string; currentGroup: string; status: ClassStatus; higher: number[]; tries: number; blockDays: number;
}) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [classId, setClassId] = useState(String(current));
  const [version, setVersion] = useState(currentVersion);
  const [group, setGroup] = useState(currentGroup || "science");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const showGroup = needsGroup(Number(classId) as ClassLevel);

  if (status.pending)
    return <p className="rounded-lg bg-highlight-100 px-3 py-2 text-sm text-[#7a5300]">{t("settings.classPending", { n: num(status.pending.to_class) })}</p>;

  // All classes are shown (lower ones too): the server refuses a lower class and counts the try.
  const options = [6, 7, 8, 9, 10, 11, 12];
  return (
    <div className="space-y-3">
      {status.last && (
        <p className="text-sm text-neutral-600">
          {t(status.last.status === "approved" ? "settings.classLastApproved" : "settings.classLastRejected", { n: num(status.last.to_class) })}
          {status.last.note ? ` (${status.last.note})` : ""}
        </p>
      )}
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await requestClassChange({ classId: Number(classId), version, group: showGroup ? group : null });
          if (!r.ok) return setMsg({ ok: false, text: t(r.error) });
          if (r.status === "pending") setMsg({ ok: true, text: t("settings.classSent") });
          else if (r.status === "same") setMsg({ ok: true, text: t("settings.classSame") });
          else if (r.status === "warning") setMsg({ ok: false, text: t("settings.classWarning", { n: num(r.triesLeft ?? 0), days: num(blockDays) }) });
          else window.location.href = "/blocked";
        });
      }}>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm font-semibold text-neutral-700">{t("onboard.class")}
            <select value={classId} onChange={(e) => setClassId(e.target.value)} className={`${input} mt-1`}>
              {options.map((c) => <option key={c} value={c}>{num(c)}{c === current ? ` (${t("settings.now")})` : ""}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold text-neutral-700">{t("onboard.version")}
            <select value={version} onChange={(e) => setVersion(e.target.value)} className={`${input} mt-1`}>
              {VERSIONS.map((v) => <option key={v} value={v}>{t(`version.${v}`)}</option>)}
            </select>
          </label>
          {showGroup && (
            <label className="block text-sm font-semibold text-neutral-700">{t("onboard.group")}
              <select value={group} onChange={(e) => setGroup(e.target.value)} className={`${input} mt-1`}>
                {GROUPS.map((g) => <option key={g} value={g}>{t(`group.${g}`)}</option>)}
              </select>
            </label>
          )}
        </div>
        <p className="text-xs text-neutral-500">{t("settings.classRule", { n: num(status.tries_left ?? tries), tries: num(tries), days: num(blockDays) })}</p>
        {higher.length === 0 && <p className="text-xs text-neutral-500">{t("settings.classTop")}</p>}
        <Button type="submit" disabled={pending}>{t("settings.classSend")}</Button>
        {msg && <Msg ok={msg.ok} text={msg.text} />}
      </form>
    </div>
  );
}

export function DeviceList({ devices }: { devices: { id: string; label: string; lastSeen: string; mine: boolean }[] }) {
  const { t } = useT();
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  if (!devices.length) return <p className="text-sm text-neutral-500">{t("settings.noDevices")}</p>;
  return (
    <ul className="divide-y divide-neutral-100">
      {devices.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <div>
            <div className="font-semibold text-neutral-800">{d.label}{d.mine && <span className="ml-2 text-xs font-normal text-primary-700">({t("settings.thisDevice")})</span>}</div>
            <div className="text-xs text-neutral-500">{t("settings.lastSeen", { date: d.lastSeen })}</div>
          </div>
          {!d.mine && (
            <Button type="button" variant="ghost" disabled={pending} onClick={() => start(async () => {
              const r = await removeDevice(d.id);
              setError(r.ok ? null : r.error);
            })}>{t("settings.removeDevice")}</Button>
          )}
        </li>
      ))}
      {error && <li><Msg ok={false} text={t(error)} /></li>}
    </ul>
  );
}

export function PasswordForm() {
  const { t } = useT();
  const [msg, setMsg] = useState<{ ok: boolean; key: MessageKey } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="space-y-2" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const formEl = e.currentTarget;
      start(async () => {
        const r = await changePassword(String(f.get("password") ?? ""), String(f.get("confirm") ?? ""));
        setMsg(r.ok ? { ok: true, key: "settings.passwordSaved" } : { ok: false, key: r.error });
        if (r.ok) formEl.reset();
      });
    }}>
      <label className="block text-sm font-semibold text-neutral-700">{t("login.newPassword")}
        <input name="password" type="password" autoComplete="new-password" required minLength={8} className={`${input} mt-1`} />
      </label>
      <label className="block text-sm font-semibold text-neutral-700">{t("login.confirmPassword")}
        <input name="confirm" type="password" autoComplete="new-password" required minLength={8} className={`${input} mt-1`} />
      </label>
      <p className="text-xs text-neutral-500">{t("login.passwordRule")}</p>
      <Button type="submit" disabled={pending}>{t("settings.save")}</Button>
      {msg && <Msg ok={msg.ok} text={t(msg.key)} />}
    </form>
  );
}
