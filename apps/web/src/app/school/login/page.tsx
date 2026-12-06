import Link from "next/link";
import { redirect } from "next/navigation";
import { getT } from "@/lib/i18n-server";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient, getSession, homePathFor } from "@/lib/supabase/server";
import { Card } from "@/components/ui";
import { LoginForm } from "@/app/login/LoginForm";

export const metadata = { title: "School login" };
export const dynamic = "force-dynamic";

/** Login for school admins and school teachers: pick the school, then mobile/email + password. */
export default async function SchoolLoginPage() {
  const session = await getSession();
  if (session) redirect(homePathFor(session.profile));
  const { t } = await getT();
  const { data: schools } = isSupabaseConfigured
    ? await (await createClient()).from("schools").select("id, name").eq("is_registered", true).order("name").returns<{ id: string; name: string }[]>()
    : { data: [] };
  return (
    <main className="page flex justify-center py-10 sm:py-16">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <p className="text-3xl" aria-hidden="true">🏫</p>
        <h1 className="mt-2 text-2xl font-bold text-neutral-900">{t("login.school.title")}</h1>
        <p className="mb-6 mt-1 text-neutral-600">{t("login.school.subtitle")}</p>
        <LoginForm configured={isSupabaseConfigured} schools={schools ?? []} />
        <p className="mt-6 border-t border-neutral-100 pt-4 text-center text-sm text-neutral-600">
          {t("login.school.studentHint")}{" "}
          <Link href="/login" className="font-semibold text-primary-700 hover:underline">{t("login.school.studentLink")}</Link>
        </p>
      </Card>
    </main>
  );
}
