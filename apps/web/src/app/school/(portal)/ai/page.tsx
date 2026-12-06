import { toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { Card } from "@/components/ui";
import { loadSchoolAi } from "@/lib/school/bank-actions";
import { BuyPackage } from "./BuyPackage";

export const metadata = { title: "AI marking" };

/**
 * Optional AI marking for the school's written homework answers. Teachers mark by hand for free;
 * "AI দিয়ে দেখাও" uses one credit per answer from a package the school buys (demo payment).
 */
export default async function SchoolAiPage() {
  const { t, locale } = await getT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" });
  const ai = await loadSchoolAi();
  if (!ai) return <p className="text-accent-700">{t("school.error.server")}</p>;
  return (
    <main className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-neutral-900">🤖 {t("school.ai.pageTitle")}</h1>
        <p className="text-sm text-neutral-700">{t("school.ai.pageNote")}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="space-y-1">
          <p className="text-sm font-semibold text-neutral-600">{t("school.ai.creditsLeft")}</p>
          <p className="text-3xl font-bold text-primary-700">{num(ai.credits)}</p>
        </Card>
        <Card className="space-y-1">
          <p className="text-sm font-semibold text-neutral-600">{t("school.ai.used")}</p>
          <p className="text-3xl font-bold text-neutral-900">{num(ai.used)}</p>
        </Card>
      </div>
      <Card className="space-y-3">
        <h2 className="text-lg font-bold text-neutral-900">{t("school.ai.packages")}</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {ai.packages.map((p) => (
            <div key={p.code} className="space-y-2 rounded-[10px] border border-neutral-200 p-3">
              <p className="text-lg font-bold text-neutral-900">{t("school.ai.packageName", { n: num(p.credits) })}</p>
              <p className="text-2xl font-bold text-primary-700">৳{num(p.price)}</p>
              <p className="text-xs text-neutral-600">{t("school.ai.perAnswer", { n: num(Math.round((p.price / p.credits) * 10) / 10) })}</p>
              <BuyPackage code={p.code} />
            </div>
          ))}
        </div>
        <p className="text-xs text-neutral-600">{t("school.ai.demoPay")}</p>
      </Card>
      {ai.purchases.length > 0 && (
        <Card className="space-y-2">
          <h2 className="text-lg font-bold text-neutral-900">{t("school.ai.history")}</h2>
          <ul className="divide-y divide-neutral-200 text-sm">
            {ai.purchases.map((b, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{t("school.ai.packageName", { n: num(b.credits) })} · ৳{num(b.price)}{b.status === "demo_paid" ? ` (${t("school.ai.demo")})` : ""}</span>
                <span className="text-neutral-600">{b.by ?? ""} · {when.format(new Date(b.at))}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </main>
  );
}
