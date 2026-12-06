import Link from "next/link";
import type { ReactNode } from "react";
import type { MessageKey } from "@rupshi/shared";
import { requireSchoolStaff } from "@/lib/auth/guards";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";

/** The school LMS portal: school admin and school teachers of one school. */
export default async function SchoolLayout({ children }: { children: ReactNode }) {
  const { profile } = await requireSchoolStaff();
  const { t } = await getT();
  const supabase = await createClient();
  const { data: school } = await supabase.from("schools").select("name").eq("id", profile.school_id!).maybeSingle<{ name: string }>();
  const admin = profile.role === "school_admin";
  const items: { key: MessageKey; href: string }[] = [
    { key: "school.nav.dashboard", href: "/school" },
    { key: "school.nav.bank", href: "/school/questions" },
    { key: "school.nav.ai", href: "/school/ai" },
    { key: "school.nav.students", href: "/school/students" },
    ...(admin ? [{ key: "school.nav.teachers" as MessageKey, href: "/school/teachers" }, { key: "school.nav.sms" as MessageKey, href: "/school/sms" }] : []),
  ];
  return (
    <div className="page space-y-5 py-6">
      <div>
        <p className="text-sm font-semibold text-primary-700">{t(admin ? "role.school_admin" : "role.school_teacher")} · {profile.full_name}</p>
        <p className="text-2xl font-bold text-neutral-900 sm:text-3xl">🏫 {school?.name ?? ""}</p>
      </div>
      <nav aria-label={t("school.nav.label")} className="flex gap-2 overflow-x-auto pb-1">
        {items.map((i) => (
          <Link key={i.href} href={i.href} className="inline-flex min-h-11 shrink-0 items-center rounded-[10px] bg-white px-4 text-sm font-semibold text-neutral-800 ring-1 ring-neutral-200 hover:ring-primary-600">
            {t(i.key)}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
