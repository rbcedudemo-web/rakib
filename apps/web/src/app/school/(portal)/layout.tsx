import type { ReactNode } from "react";
import { requireSchoolStaff } from "@/lib/auth/guards";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { PortalShell, type ShellGroup } from "@/components/shell/PortalShell";
import { ShellTop } from "@/components/shell/ShellTop";
import { SchoolSide } from "@/components/school/SchoolSide";

/** The school LMS portal ("আমার স্কুল"): school admin and school teachers of one school. */
export default async function SchoolLayout({ children }: { children: ReactNode }) {
  const { profile } = await requireSchoolStaff();
  const { t, locale } = await getT();
  const supabase = await createClient();
  const [{ data: school }, { data: ov }, { data: setup }] = await Promise.all([
    supabase.from("schools").select("name").eq("id", profile.school_id!).maybeSingle<{ name: string }>(),
    supabase.rpc("school_overview"),
    supabase.rpc("school_setup"),
  ]);
  const joinWaiting = Number((setup as { pending?: number } | null)?.pending ?? 0);
  const toMark = Number((ov as { to_mark?: number } | null)?.to_mark ?? 0);
  const admin = profile.role === "school_admin";
  const groups: ShellGroup[] = [
    { label: t("school.group.daily"), items: [
      { href: "/school", label: t("school.nav.dashboard"), icon: "dashboard", exact: true },
      { href: "/school/routine", label: t("school.nav.routine"), icon: "routine" },
      { href: "/school/attendance", label: t("school.nav.attendance"), icon: "attendance" },
      { href: "/school/homework", label: t("school.nav.homework"), icon: "homework", badge: toMark },
      { href: "/school/calendar", label: t("school.nav.calendar"), icon: "calendar" },
    ] },
    { label: t("school.group.people"), items: [
      { href: "/school/students", label: t("school.nav.students"), icon: "students", badge: joinWaiting },
      ...(admin ? [{ href: "/school/teachers", label: t("school.nav.teachers"), icon: "teachers" as const }] : []),
      { href: "/school/staff", label: t("school.nav.staff"), icon: "today" },
    ] },
    { label: t("school.group.study"), items: [
      { href: "/school/questions", label: t("school.nav.bank"), icon: "bank" },
      { href: "/school/syllabus", label: t("school.nav.syllabus"), icon: "syllabus" },
    ] },
    { label: t("school.group.exam"), items: [
      { href: "/school/exams", label: t("school.nav.exams"), icon: "exams" },
      { href: "/school/print", label: t("school.nav.print"), icon: "print" },
    ] },
    { label: t("school.group.contact"), items: [
      { href: "/school/notices", label: t("school.nav.notices"), icon: "notice" },
      ...(admin ? [{ href: "/school/sms", label: t("school.nav.sms"), icon: "sms" as const }] : []),
    ] },
    { label: t("school.group.admin"), items: [
      { href: "/school/sections", label: t("school.nav.sections"), icon: "sections" },
      ...(admin ? [
        { href: "/school/promotion", label: t("school.nav.promotion"), icon: "promotion" as const },
        { href: "/school/log", label: t("school.nav.log"), icon: "log" as const },
      ] : []),
    ] },
    { label: t("school.group.ai"), items: [
      { href: "/school/ai", label: t("school.nav.ai"), icon: "ai" },
    ] },
  ];
  return (
    <PortalShell storageKey="school" brand={{ title: t("home.lms"), subtitle: school?.name ?? "", icon: "schools" }} groups={groups}
      side={<SchoolSide t={t} locale={locale} joinWaiting={joinWaiting} toMark={toMark} admin={admin} />}
      top={<ShellTop title={school?.name ?? t("home.lms")} who={`${t(admin ? "role.school_admin" : "role.school_teacher")} · ${profile.full_name ?? ""}`} locale={locale} />}>
      {children}
    </PortalShell>
  );
}
