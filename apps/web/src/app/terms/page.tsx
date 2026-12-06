import { getT } from "@/lib/i18n-server";
import { loadSiteContent } from "@/lib/site/content";
import { textBlocks } from "@/lib/site/text";
import { ComingSoon } from "@/components/ComingSoon";
import { Card } from "@/components/ui";

export const metadata = { title: "Terms" };

/** ব্যবহারের নিয়ম: the text the RBC admin writes at /admin/site. */
export default async function TermsPage() {
  const [{ t }, content] = await Promise.all([getT(), loadSiteContent()]);
  if (!content.terms) return <ComingSoon titleKey="nav.terms" />;
  return (
    <main className="page max-w-3xl py-8">
      <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("nav.terms")}</h1>
      <Card className="mt-5 space-y-3">
        {textBlocks(content.terms).map((b, i) =>
          b.kind === "h"
            ? <h2 key={i} className="pt-2 text-lg font-bold text-neutral-900 first:pt-0">{b.text}</h2>
            : <p key={i} className="whitespace-pre-line leading-relaxed text-neutral-700">{b.text}</p>)}
      </Card>
    </main>
  );
}
