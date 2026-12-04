import { TutorBankIndex } from "@/components/tutor/TutorBank";

export const metadata = { title: "AI Tutor answers" };

export default function AdminTutorBankPage() {
  return <main><TutorBankIndex basePath="/admin/tutor" /></main>;
}
