"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { deviceLabel, isOtpShape, isUuid, parseLoginId, passwordProblem, type LoginId, type MessageKey } from "@rupshi/shared";
import { isSupabaseConfigured } from "@/lib/env";
import { AttemptLimiter, internalEmailFor, verifyDemoCode } from "@/lib/auth/demo-otp";
import { decideDevice, DEVICE_COOKIE, DEVICE_COOKIE_MAX_AGE, isDeviceId, newDeviceId, type DeviceRow } from "@/lib/auth/devices";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, homePathFor, type Profile } from "@/lib/supabase/server";

/**
 * Login (Rakib, 2 Dec): mobile number OR email + password.
 * New account or forgotten password: a 6-digit code to that number/email, then a new password.
 * Demo: no SMS or email is sent; the code is 123456.
 */
export interface LoginState {
  mode: "password" | "code";
  step?: "id" | "code";
  id?: string;
  error?: MessageKey;
  /** filled when the student is already signed in on 2 devices */
  devices?: string[];
}

const codeLimiter = new AttemptLimiter();
const passwordLimiter = new AttemptLimiter(8, 10 * 60 * 1000);

type Admin = ReturnType<typeof createAdminClient>;

interface Account { id: string; role: string; is_active: boolean; school_id?: string | null }

async function findAccount(admin: Admin, id: LoginId): Promise<Account | null> {
  const { data, error } = await admin
    .from("profiles")
    .select("id, role, is_active, school_id")
    .eq(id.kind === "phone" ? "phone" : "email", id.value)
    .limit(1)
    .maybeSingle<Account>();
  if (error) throw error;
  return data;
}

/** The address Supabase signs this account in with (phone users have an internal one). */
async function authEmailOf(admin: Admin, account: Account, id: LoginId): Promise<string> {
  const { data, error } = await admin.auth.admin.getUserById(account.id);
  if (error) throw error;
  if (data.user.email) return data.user.email;
  const email = id.kind === "phone" ? internalEmailFor(id.value) : id.value;
  const { error: updateError } = await admin.auth.admin.updateUserById(account.id, { email, email_confirm: true });
  if (updateError) throw updateError;
  return email;
}

/** Registers this browser as one of the student's devices; refuses a 3rd one. */
async function claimDevice(admin: Admin, userId: string, role: string, replaceOldest: boolean): Promise<{ ok: true } | { ok: false; devices: string[] }> {
  const jar = await cookies();
  let deviceId = jar.get(DEVICE_COOKIE)?.value;
  if (!isDeviceId(deviceId)) deviceId = newDeviceId();
  jar.set(DEVICE_COOKIE, deviceId, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: DEVICE_COOKIE_MAX_AGE });
  if (role !== "student") return { ok: true };

  const label = deviceLabel((await headers()).get("user-agent") ?? "");
  const [{ data: rows }, { data: setting }] = await Promise.all([
    admin.from("user_devices").select("id, device_id, label, last_seen_at").eq("user_id", userId),
    admin.from("settings").select("value").eq("key", "max_devices").maybeSingle(),
  ]);
  const max = Number(setting?.value) > 0 ? Number(setting!.value) : 2;
  const decision = decideDevice((rows ?? []) as DeviceRow[], deviceId, max, replaceOldest);
  if (decision.kind === "full") return { ok: false, devices: decision.devices.map((d) => d.label ?? "?") };
  if (decision.kind === "known") {
    await admin.from("user_devices").update({ last_seen_at: new Date().toISOString(), label }).eq("id", decision.rowId);
  } else {
    if (decision.remove.length) await admin.from("user_devices").delete().in("id", decision.remove);
    const { error } = await admin.from("user_devices").insert({ user_id: userId, device_id: deviceId, label });
    if (error) throw error;
  }
  return { ok: true };
}

/** Signs in with the password, then applies the device rule. Returns the page to open or an error. */
async function signIn(admin: Admin, account: Account, id: LoginId, password: string, replaceOldest: boolean):
  Promise<{ to: string } | { error: MessageKey; devices?: string[] }> {
  const email = await authEmailOf(admin, account, id);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: "login.error.password" };
  const device = await claimDevice(admin, data.user.id, account.role, replaceOldest);
  if (!device.ok) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "login.error.devices", devices: device.devices };
  }
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", data.user.id).single<Profile>();
  return { to: profile ? homePathFor(profile) : "/onboarding" };
}

export async function loginAction(prev: LoginState, form: FormData): Promise<LoginState> {
  const mode = form.get("mode") === "code" ? "code" : "password";
  if (!isSupabaseConfigured) return { mode, error: "login.notConfigured" };
  const rawId = String(form.get("id") ?? "");
  const id = parseLoginId(rawId);
  if (!id) return { mode, step: "id", id: rawId, error: "login.error.id" };
  const replaceOldest = form.get("replace") === "1";
  // The school login page (/school/login) sends the chosen school; the main page sends none.
  const schoolPortal = form.get("portal") === "school";
  const schoolId = String(form.get("school") ?? "");
  if (schoolPortal && !isUuid(schoolId)) return { mode, step: mode === "code" ? "id" : undefined, id: rawId, error: "login.error.pickSchool" };
  const admin = createAdminClient();
  /** School accounts sign in only on the school page, and only for their own school. */
  const portalError = (account: Account | null): MessageKey | null => {
    const isSchool = account?.role === "school_admin" || account?.role === "school_teacher";
    if (schoolPortal) {
      if (!account) return "login.error.noAccount";
      return isSchool && account.school_id === schoolId ? null : "login.error.notThisSchool";
    }
    return isSchool ? "login.error.useSchoolLogin" : null;
  };

  let result: { to: string } | { error: MessageKey; devices?: string[] };
  try {
    if (mode === "password") {
      if (passwordLimiter.isBlocked(id.value)) return { mode, id: rawId, error: "login.error.tooMany" };
      const password = String(form.get("password") ?? "");
      const account = await findAccount(admin, id);
      if (!account || !password) {
        passwordLimiter.fail(id.value);
        return { mode, id: rawId, error: account ? "login.error.password" : "login.error.noAccount" };
      }
      const wrongPage = portalError(account);
      if (wrongPage) return { mode, id: rawId, error: wrongPage };
      if (!account.is_active) return { mode, id: rawId, error: "login.error.inactive" };
      result = await signIn(admin, account, id, password, replaceOldest);
      if ("error" in result && result.error === "login.error.password") passwordLimiter.fail(id.value);
    } else {
      // Step 1: "send" the code (nothing is sent in the demo).
      if (form.get("step") !== "code") return { mode, step: "code", id: rawId };
      // Step 2: code + new password.
      if (codeLimiter.isBlocked(id.value)) return { mode, step: "code", id: rawId, error: "login.error.tooMany" };
      const code = String(form.get("code") ?? "").trim();
      if (!isOtpShape(code) || !verifyDemoCode(code)) {
        codeLimiter.fail(id.value);
        return { mode, step: "code", id: rawId, error: "login.error.code" };
      }
      const password = String(form.get("password") ?? "");
      const problem = passwordProblem(password, String(form.get("confirm") ?? ""));
      if (problem) return { mode, step: "code", id: rawId, error: `login.error.pw.${problem}` as MessageKey };
      codeLimiter.reset(id.value);

      let account = await findAccount(admin, id);
      if (account && account.role === "admin") return { mode, step: "code", id: rawId, error: "login.error.adminCode" };
      const wrongPage = portalError(account);
      if (wrongPage) return { mode, step: "id", id: rawId, error: wrongPage };
      if (account && !account.is_active) return { mode, step: "id", id: rawId, error: "login.error.inactive" };
      if (!account) {
        // Investor demo: with "invite only" on, only accounts an admin made can sign in.
        const { data: inv } = await admin.from("settings").select("value").eq("key", "invite_only").maybeSingle<{ value: unknown }>();
        if (inv?.value === true || inv?.value === "true") return { mode, step: "id", id: rawId, error: "login.error.inviteOnly" };
        // A new number or email always becomes a student. Teachers and admins are added by an admin.
        const { data, error } = await admin.auth.admin.createUser({
          ...(id.kind === "phone" ? { phone: id.value, phone_confirm: true, email: internalEmailFor(id.value) } : { email: id.value }),
          email_confirm: true,
          password,
          app_metadata: { role: "student" },
        });
        if (error || !data.user) throw error ?? new Error("createUser returned no user");
        account = { id: data.user.id, role: "student", is_active: true };
      } else {
        const { error } = await admin.auth.admin.updateUserById(account.id, { password });
        if (error) throw error;
      }
      result = await signIn(admin, account, id, password, replaceOldest);
    }
  } catch (error) {
    console.error("login failed", error);
    return { mode, step: prev.step, id: rawId, error: "login.error.server" };
  }
  if ("error" in result) return { mode: "password", id: rawId, error: result.error, devices: result.devices };
  redirect(result.to);
}
