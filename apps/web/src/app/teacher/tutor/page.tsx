import { requireRole } from "@/lib/auth/guards";
import { TutorBankIndex } from "@/components/tutor/TutorBank";

export const metadata = { title: "AI Tutor answers" };

export default async function TeacherTutorBankPage() {
  await requireRole("teacher");
  return <main className="page py-6"><TutorBankIndex basePath="/teacher/tutor" /></main>;
}
