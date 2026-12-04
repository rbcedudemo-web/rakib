import { notFound } from "next/navigation";
import { isUuid } from "@rupshi/shared";
import { requireRole } from "@/lib/auth/guards";
import { TutorBankLesson } from "@/components/tutor/TutorBank";

export const metadata = { title: "AI Tutor answers" };

export default async function TeacherTutorBankLessonPage({ params }: { params: Promise<{ lessonId: string }> }) {
  await requireRole("teacher");
  const { lessonId } = await params;
  if (!isUuid(lessonId)) notFound();
  return <main className="page max-w-4xl py-6"><TutorBankLesson lessonId={lessonId} backPath="/teacher/tutor" /></main>;
}
