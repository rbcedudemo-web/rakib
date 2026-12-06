import { redirect } from "next/navigation";
import { getSession } from "@/lib/supabase/server";
import { StudentReport } from "@/components/reports/StudentReport";

export const metadata = { title: "Reports" };

/** Students see their own results (My Durshikkhon and My School parts); teachers and admins go to the results of their subjects. */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ part?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { profile } = session;
  if (profile.role === "admin") redirect("/admin/results");
  if (profile.role === "teacher") redirect("/teacher/students");
  if (profile.role === "school_admin" || profile.role === "school_teacher") redirect("/school/students");
  if (!profile.enrolled_at) redirect("/onboarding");
  const { part } = await searchParams;
  return <StudentReport part={part === "school" ? "school" : "rbc"} schoolName={profile.school_name ?? null} />;
}
