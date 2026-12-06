import Link from "next/link";
import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient, getSession } from "@/lib/supabase/server";
import { searchTerm } from "@/lib/site/text";
import { Badge, Button, Card } from "@/components/ui";

export const metadata = { title: "Search" };
export const dynamic = "force-dynamic";

interface LessonHit { id: string; title: string; subject_id: string; chapter: { title: string } | null; subject: { name_bn: string; name_en: string; class_id: number } | null }
interface SubjectHit { id: string; name_bn: string; name_en: string; class_id: number; group_code: string | null }
interface LiveHit { id: string; kind: string; title: string; starts_at: string }
interface NoticeHit { id: string; title_bn: string; title_en: string | null }

/**
 * Searches lessons and chapters (the database only returns lessons the person may see), subjects,
 * upcoming live classes and notices.
 */
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q: raw = "" } = await searchParams;
  const q = searchTerm(raw);
  const [{ t, locale }, session] = await Promise.all([getT(), getSession()]);
  const bn = locale === "bn";
  const num = (n: number) => (bn ? toBanglaDigits(n) : String(n));
  const profile = session?.profile;
  const isStudent = profile?.role === "student";

  let lessons: LessonHit[] = [], subjects: SubjectHit[] = [], live: LiveHit[] = [], notices: NoticeHit[] = [];
  if (q.length >= 2) {
    const supabase = await createClient();
    const like = `%${q}%`;
    const lessonSelect = "id, title, subject_id, chapter:chapters(title), subject:subjects(name_bn, name_en, class_id)";
    let subjectQuery = supabase.from("subjects").select("id, name_bn, name_en, class_id, group_code").eq("is_active", true)
      .or(`name_bn.ilike.${like},name_en.ilike.${like}`).order("class_id").limit(20);
    if (isStudent && profile.class_id) {
      subjectQuery = subjectQuery.eq("class_id", profile.class_id).eq("version", profile.version!);
    }
    const [byTitle, byChapter, s, l, n] = await Promise.all([
      session ? supabase.from("lessons").select(lessonSelect).eq("is_published", true).ilike("title", like).limit(30).returns<LessonHit[]>() : null,
      session
        ? supabase.from("chapters").select("id").ilike("title", like).limit(50).then(async ({ data: ch }) =>
            ch?.length
              ? supabase.from("lessons").select(lessonSelect).eq("is_published", true).in("chapter_id", ch.map((c) => c.id)).limit(30).returns<LessonHit[]>()
              : null)
        : null,
      subjectQuery.returns<SubjectHit[]>(),
      supabase.from("live_classes").select("id, kind, title, starts_at").ilike("title", like)
        .gte("starts_at", new Date(Date.now() - 2 * 3600_000).toISOString()).order("starts_at").limit(10).returns<LiveHit[]>(),
      supabase.from("notices").select("id, title_bn, title_en").eq("is_active", true)
        .or(`title_bn.ilike.${like},title_en.ilike.${like},body_bn.ilike.${like}`).order("published_at", { ascending: false }).limit(10).returns<NoticeHit[]>(),
    ]);
    const seen = new Set<string>();
    lessons = [...(byTitle?.data ?? []), ...(byChapter?.data ?? [])].filter((x) => !seen.has(x.id) && !!seen.add(x.id));
    // A student sees the common subjects and those of their own group only.
    subjects = (s.data ?? []).filter((x) => !isStudent || x.group_code === null || x.group_code === profile.group_code);
    live = l.data ?? [];
    notices = n.data ?? [];
  }
  const total = lessons.length + subjects.length + live.length + notices.length;
  const when = new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const subjectName = (s: { name_bn: string; name_en: string }) => (bn ? s.name_bn : s.name_en);
  const section = (title: string, children: React.ReactNode) => (
    <Card className="space-y-2">
      <h2 className="text-lg font-bold text-neutral-900">{title}</h2>
      <ul className="divide-y divide-neutral-100">{children}</ul>
    </Card>
  );
  const row = "flex flex-wrap items-center justify-between gap-2 py-2.5";

  return (
    <main className="page max-w-3xl space-y-5 py-8">
      <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("search.title")}</h1>
      <form action="/search" role="search" className="flex gap-2">
        <input type="search" name="q" defaultValue={raw} maxLength={60} placeholder={t("header.search")} aria-label={t("header.search")}
          className="min-h-11 min-w-0 flex-1 rounded-[10px] border border-neutral-300 bg-white px-3 text-base focus:border-primary-600 focus:outline-none" />
        <Button type="submit">{t("search.button")}</Button>
      </form>
      {q.length < 2 ? (
        <p className="text-neutral-600">{t("search.hint")}</p>
      ) : total === 0 ? (
        <Card className="text-neutral-600">{t("search.none", { q })}</Card>
      ) : (
        <>
          <p className="text-sm text-neutral-600">{t("search.count", { n: num(total), q })}</p>
          {lessons.length > 0 && section(t("search.lessons"), lessons.map((l) => (
            <li key={l.id} className={row}>
              <Link href={`/learn/${l.subject_id}/${l.id}`} className="min-w-0 font-semibold text-primary-700 hover:underline">{l.title}</Link>
              <span className="text-sm text-neutral-500">
                {[l.subject && `${subjectName(l.subject)} · ${t("class.label")} ${num(l.subject.class_id)}`, l.chapter?.title].filter(Boolean).join(" · ")}
              </span>
            </li>
          )))}
          {subjects.length > 0 && section(t("search.subjects"), subjects.map((s) => (
            <li key={s.id} className={row}>
              {isStudent
                ? <Link href={`/learn/${s.id}`} className="font-semibold text-primary-700 hover:underline">{subjectName(s)}</Link>
                : <span className="font-semibold text-neutral-900">{subjectName(s)}</span>}
              <Badge tone="gray">{t("class.label")} {num(s.class_id)}</Badge>
            </li>
          )))}
          {live.length > 0 && section(t("search.live"), live.map((x) => (
            <li key={x.id} className={row}>
              <Link href={x.kind === "live" ? "/live" : "/live/prep"} className="font-semibold text-primary-700 hover:underline">{x.title}</Link>
              <span className="text-sm text-neutral-500">{when.format(new Date(x.starts_at))}</span>
            </li>
          )))}
          {notices.length > 0 && section(t("search.notices"), notices.map((x) => (
            <li key={x.id} className={row}>
              <Link href="/notice" className="font-semibold text-primary-700 hover:underline">{(!bn && x.title_en) || x.title_bn}</Link>
            </li>
          )))}
        </>
      )}
      {!session && q.length >= 2 && <p className="text-sm text-neutral-500">{t("search.loginHint")}</p>}
    </main>
  );
}
