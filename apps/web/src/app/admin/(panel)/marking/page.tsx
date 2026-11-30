import { ReviewQueue } from "@/components/marking/ReviewQueue";

export const metadata = { title: "Review scripts" };
// "AI দিয়ে দেখাও" waits for AI to read the photos.
export const maxDuration = 60;

export default async function AdminMarkingPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  return <main><ReviewQueue basePath="/admin/marking" tab={tab === "marked" ? "marked" : "pending"} /></main>;
}
