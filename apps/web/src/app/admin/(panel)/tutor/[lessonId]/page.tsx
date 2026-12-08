import { notFound } from "next/navigation";
import { isUuid } from "@rupshi/shared";
import { TutorBankLesson } from "@/components/tutor/TutorBank";

export const metadata = { title: "AI Tutor answers" };

export default async function AdminTutorBankLessonPage({ params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  if (!isUuid(lessonId)) notFound();
  return <main><TutorBankLesson lessonId={lessonId} backPath="/admin/tutor" bulk /></main>;
}
