"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { toBanglaDigits } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui";
import { loginAction, type LoginState } from "./actions";

const input = "h-12 w-full rounded-[10px] border border-neutral-300 px-4 text-base focus:border-primary-500";
const label = "mb-1 block text-sm font-semibold text-neutral-700";

export function LoginForm({ configured, signedOut, maxDevices = 2, schools }: {
  configured: boolean; signedOut?: "device" | "blocked" | null; maxDevices?: number;
  /** Given on the school login page: the person first picks their school. */
  schools?: { id: string; name: string }[];
}) {
  const { t, locale } = useT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, { mode: "password" });
  const [shownMode, setMode] = useState<"password" | "code">(state.mode);
  const [editingId, setEditingId] = useState(false);
  useEffect(() => {
    setMode(state.mode);
    setEditingId(false);
  }, [state]);
  const onCodeStep = shownMode === "code" && state.mode === "code" && state.step === "code" && !editingId;
  const showError = state.error && state.mode === shownMode && !editingId;
  const [schoolId, setSchoolId] = useState("");

  const tab = (m: "password" | "code", text: string) => (
    <button type="button" role="tab" aria-selected={shownMode === m}
      onClick={() => { setMode(m); setEditingId(true); }}
      className={cn("min-h-11 flex-1 rounded-[10px] px-2 text-sm font-semibold",
        shownMode === m ? "bg-white text-primary-700 shadow-sm" : "text-neutral-600")}>
      {text}
    </button>
  );

  return (
    <div className="space-y-4">
      {signedOut === "device" && (
        <p className="rounded-lg bg-highlight-100 px-3 py-2 text-sm text-[#7a5300]">{t("login.signedOutDevice", { n: num(maxDevices) })}</p>
      )}
      <div role="tablist" className="flex gap-1 rounded-xl bg-neutral-100 p-1">
        {tab("password", t("login.tab.password"))}
        {tab("code", t("login.tab.code"))}
      </div>

      <form
        action={action}
        className="space-y-4"
      >
        {!configured && (
          <p className="rounded-lg bg-highlight-100 px-3 py-2 text-sm text-[#7a5300]">{t("login.notConfigured")}</p>
        )}
        <input type="hidden" name="mode" value={shownMode} />
        {schools && (
          <label className="block">
            <input type="hidden" name="portal" value="school" />
            <span className={label}>{t("login.school.pick")}</span>
            <select name="school" value={schoolId} onChange={(e) => setSchoolId(e.target.value)} required className={`${input} bg-white`}>
              <option value="" disabled>{t("login.school.choose")}</option>
              {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        )}

        {onCodeStep ? (
          <>
            <input type="hidden" name="step" value="code" />
            <input type="hidden" name="id" value={state.id} />
            <p className="text-sm text-neutral-600">
              {t("login.codeSentTo")}: <strong className="text-neutral-900">{state.id}</strong>{" "}
              <button type="button" className="font-semibold text-primary-700 underline" onClick={() => setEditingId(true)}>
                {t("login.changeNumber")}
              </button>
            </p>
            <label className="block">
              <span className={label}>{t("login.code")}</span>
              <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus
                className="h-12 w-full rounded-[10px] border border-neutral-300 px-4 text-center text-2xl tracking-[0.5em] focus:border-primary-500" />
            </label>
            <p className="rounded-lg bg-primary-50 px-3 py-2 text-sm text-primary-800">{t("login.demoHint")}</p>
            <label className="block">
              <span className={label}>{t("login.newPassword")}</span>
              <input name="password" type="password" autoComplete="new-password" required minLength={8} className={input} />
            </label>
            <label className="block">
              <span className={label}>{t("login.confirmPassword")}</span>
              <input name="confirm" type="password" autoComplete="new-password" required minLength={8} className={input} />
            </label>
            <p className="text-xs text-neutral-500">{t("login.passwordRule")}</p>
          </>
        ) : (
          <>
            <label className="block">
              <span className={label}>{t("login.id")}</span>
              <input name="id" type="text" inputMode="email" autoComplete="username" placeholder={t("login.idPlaceholder")}
                defaultValue={state.id ?? ""} required autoFocus className={input} />
            </label>
            {shownMode === "password" && (
              <label className="block">
                <span className={label}>{t("login.password")}</span>
                <input name="password" type="password" autoComplete="current-password" required className={input} />
              </label>
            )}
            {shownMode === "code" && <p className="text-sm text-neutral-600">{t("login.codeExplain")}</p>}
          </>
        )}

        {showError && (
          <div role="alert" className="space-y-2 text-sm font-semibold text-accent-700">
            <p>{t(state.error!, { n: num(state.devices?.length || maxDevices) })}</p>
            {state.devices && (
              <>
                <ul className="list-disc pl-5 font-normal text-neutral-700">
                  {state.devices.map((d, i) => <li key={i}>{d}</li>)}
                </ul>
                <label className="flex items-start gap-2 font-normal text-neutral-800">
                  <input type="checkbox" name="replace" value="1" className="mt-1 h-4 w-4" />
                  <span>{t("login.replaceDevice")}</span>
                </label>
              </>
            )}
          </div>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={pending || !configured}>
          {shownMode === "password" ? t("header.login") : onCodeStep ? t("login.savePassword") : t("login.sendCode")}
        </Button>

        {shownMode === "password" && (
          <p className="text-center text-sm">
            <button type="button" className="font-semibold text-primary-700 underline" onClick={() => { setMode("code"); setEditingId(true); }}>
              {t("login.forgot")}
            </button>
          </p>
        )}
        <p className="text-center text-sm">
          <Link href="/admin/login" className="text-neutral-500 underline hover:text-primary-700">{t("login.adminLink")}</Link>
        </p>
      </form>
    </div>
  );
}
