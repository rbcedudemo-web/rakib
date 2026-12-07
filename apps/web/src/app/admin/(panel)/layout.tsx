import type { ReactNode } from "react";
import { requireRole } from "@/lib/auth/guards";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { PortalShell, type ShellGroup } from "@/components/shell/PortalShell";
import { ShellTop } from "@/components/shell/ShellTop";

export const metadata = { robots: { index: false } };

/** Every admin page: admin only, inside the portal frame (icon menu on the left, drawer on phones). */
export default async function AdminPanelLayout({ children }: { children: ReactNode }) {
  const { profile } = await requireRole("admin");
  const { t, locale } = await getT();
  const supabase = await createClient();
  const [marking, classReq] = await Promise.all([
    supabase.rpc("marking_pending_count").then((r) => Number(r.data ?? 0)),
    supabase.rpc("class_requests_pending_count").then((r) => Number(r.data ?? 0)),
  ]);
  const groups: ShellGroup[] = [
    { label: t("admin.group.daily"), items: [
      { href: "/admin", label: t("admin.nav.dashboard"), icon: "dashboard", exact: true },
      { href: "/admin/marking", label: t("admin.nav.marking"), icon: "marking", badge: marking },
      { href: "/admin/class-requests", label: t("admin.nav.classRequests"), icon: "classChange", badge: classReq },
      { href: "/admin/tutor", label: t("admin.nav.tutor"), icon: "tutor" },
    ] },
    { label: t("admin.group.study"), items: [
      { href: "/admin/lessons", label: t("admin.nav.lessons"), icon: "video" },
      { href: "/admin/subjects", label: t("admin.nav.subjects"), icon: "subjects" },
      { href: "/admin/live", label: t("admin.nav.live"), icon: "live" },
      { href: "/admin/results", label: t("admin.nav.results"), icon: "results" },
    ] },
    { label: t("admin.group.people"), items: [
      { href: "/admin/students", label: t("admin.nav.students"), icon: "students" },
      { href: "/admin/teachers", label: t("admin.nav.teachers"), icon: "teachers" },
      { href: "/admin/schools", label: t("admin.nav.schools"), icon: "schools" },
    ] },
    { label: t("admin.group.contact"), items: [
      { href: "/admin/notices", label: t("admin.nav.notices"), icon: "notice" },
      { href: "/admin/messages", label: t("admin.nav.messages"), icon: "messages" },
    ] },
    { label: t("admin.group.setup"), items: [
      { href: "/admin/settings", label: t("admin.nav.settings"), icon: "settings" },
      { href: "/admin/site", label: t("admin.nav.site"), icon: "site" },
    ] },
  ];
  return (
    <PortalShell storageKey="admin" brand={{ title: t("admin.brand"), subtitle: t("admin.brandNote"), icon: "home" }} groups={groups}
      top={<ShellTop title={t("admin.title")} who={profile.full_name ?? undefined} locale={locale} />}>
      {children}
    </PortalShell>
  );
}
