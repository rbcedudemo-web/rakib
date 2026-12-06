import Link from "next/link";
import { redirect } from "next/navigation";
import { getT } from "@/lib/i18n-server";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient, getSession, homePathFor } from "@/lib/supabase/server";
import { Card } from "@/components/ui";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Login" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ out?: string }> }) {
  const { out } = await searchParams;
  const session = await getSession();
  if (session) redirect(homePathFor(session.profile));
  const { t } = await getT();
  // Read with the public setting_int function: the visitor is not signed in yet.
  const { data: maxDevices } = isSupabaseConfigured
    ? await (await createClient()).rpc("setting_int", { p_key: "max_devices", p_default: 2 })
    : { data: 2 };
  return (
    <main className="page flex justify-center py-10 sm:py-16">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <h1 className="text-2xl font-bold text-neutral-900">{t("login.title")}</h1>
        <p className="mb-6 mt-1 text-neutral-600">{t("login.subtitle")}</p>
        <LoginForm configured={isSupabaseConfigured} signedOut={out === "device" ? "device" : null} maxDevices={Number(maxDevices) || 2} />
        <p className="mt-6 border-t border-neutral-100 pt-4 text-center text-sm text-neutral-600">
          {t("login.school.hint")}{" "}
          <Link href="/school/login" className="font-semibold text-primary-700 hover:underline">{t("login.school.link")}</Link>
        </p>
      </Card>
    </main>
  );
}
