import { CLASS_LEVELS, toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { getSession } from "@/lib/supabase/server";
import { loadSiteContent, type SiteKey } from "@/lib/site/content";
import { safeGroupLink, textBlocks } from "@/lib/site/text";
import { ComingSoon } from "@/components/ComingSoon";
import { buttonClass, Card } from "@/components/ui";

export const metadata = { title: "Community" };

/**
 * For now the community is a Facebook group (Rakib, 2 Dec: "maybe link a real FB group first"):
 * one group per class when the admin gives one, else the group for everyone.
 */
export default async function CommunityPage() {
  const [{ t, locale }, content, session] = await Promise.all([getT(), loadSiteContent(), getSession()]);
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const general = safeGroupLink(content.community_url);
  const classLink = (c: number) => safeGroupLink(content[`community_url_${c}` as SiteKey]) ?? general;
  const myClass = session?.profile.role === "student" ? session.profile.class_id : null;
  const perClass = CLASS_LEVELS.map((c) => ({ c, url: safeGroupLink(content[`community_url_${c}` as SiteKey]) })).filter((x) => x.url);
  if (!general && perClass.length === 0) return <ComingSoon titleKey="nav.community" />;

  const join = (url: string, label: string) => (
    <a href={url} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "lg")}>{label} ↗</a>
  );
  const mine = myClass ? classLink(myClass) : null;

  return (
    <main className="page max-w-3xl space-y-5 py-8">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("nav.community")}</h1>
        <p className="mt-1 text-neutral-600">{t("community.note")}</p>
      </div>
      {mine ? (
        <Card className="space-y-3 border-primary-100">
          <h2 className="text-lg font-bold text-neutral-900">{t("community.myClass", { n: num(myClass!) })}</h2>
          {join(mine, t("community.join"))}
        </Card>
      ) : (
        <Card className="space-y-3">
          {general && (
            <div className="space-y-2">
              <h2 className="text-lg font-bold text-neutral-900">{t("community.everyone")}</h2>
              {join(general, t("community.join"))}
            </div>
          )}
          {perClass.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2">
              {perClass.map(({ c, url }) => (
                <a key={c} href={url!} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}>
                  {t("class.label")} {num(c)} ↗
                </a>
              ))}
            </div>
          )}
        </Card>
      )}
      {content.community_note && (
        <Card className="space-y-2">
          <h2 className="text-lg font-bold text-neutral-900">{t("community.rules")}</h2>
          {textBlocks(content.community_note).map((b, i) =>
            b.kind === "h"
              ? <h3 key={i} className="font-bold text-neutral-900">{b.text}</h3>
              : <p key={i} className="whitespace-pre-line text-neutral-700">{b.text}</p>)}
        </Card>
      )}
    </main>
  );
}
