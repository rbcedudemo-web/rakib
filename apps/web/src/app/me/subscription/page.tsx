import { boardExamFor, toBanglaDigits, type ClassLevel, type MessageKey } from "@rupshi/shared";
import { requireRole } from "@/lib/auth/guards";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, Card } from "@/components/ui";
import { BuyButton } from "./BuyButton";

export const metadata = { title: "Packages" };

type Kind = "subjects" | "live" | "ssc_prep" | "hsc_prep";

export default async function SubscriptionPage() {
  const { profile } = await requireRole("student");
  const { t, locale } = await getT();
  const num = (n: number | string) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const [{ data: pk }, { data: packages }] = await Promise.all([
    supabase.rpc("my_packages"),
    supabase.from("packages").select("service, name_bn, name_en, price_bdt").eq("is_active", true).order("sort"),
  ]);
  const mine = (pk ?? {}) as Partial<Record<Kind, string | null>> & { subjects_price?: number };
  const board = boardExamFor(profile.class_id as ClassLevel);
  const dateFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" });

  const rows: { kind: Kind; name: string; price: number; what: MessageKey }[] = [
    { kind: "subjects", name: t("pay.subjects.name", { n: num(profile.class_id!) }), price: Number(mine.subjects_price ?? 200), what: "pay.subjects.what" },
    ...(packages ?? [])
      .filter((p) => p.service === "live" || (board && p.service === `${board}_prep`))
      .map((p) => ({
        kind: p.service as Kind,
        name: locale === "bn" ? p.name_bn : p.name_en,
        price: p.price_bdt as number,
        what: (p.service === "live" ? "pay.live.what" : "pay.prep.what") as MessageKey,
      })),
  ];

  return (
    <main className="page max-w-3xl space-y-5 py-8">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("pay.title")}</h1>
        <p className="mt-1 text-neutral-600">{t("pay.intro")}</p>
      </div>
      <ul className="space-y-3">
        {rows.map((r) => {
          const until = mine[r.kind];
          return (
            <li key={r.kind}>
              <Card className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-neutral-900">{r.name}</h2>
                    {until ? <Badge tone="green">{t("pay.activeUntil", { date: dateFmt.format(new Date(`${until}T12:00:00+06:00`)) })}</Badge> : <Badge tone="gray">{t("pay.notActive")}</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-neutral-600">{t(r.what)}</p>
                  <p className="mt-2 text-xl font-bold text-primary-700">৳{num(r.price)} <span className="text-sm font-normal text-neutral-500">{t("pay.perMonth")}</span></p>
                </div>
                <BuyButton kind={r.kind} price={`৳${num(r.price)}`} active={!!until} />
              </Card>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-neutral-500">{t("pay.classNote")}</p>
    </main>
  );
}
