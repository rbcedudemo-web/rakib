import { notFound } from "next/navigation";
import { getT } from "@/lib/i18n-server";
import { loadReportTable, reportKind } from "@/lib/reports/table";
import { PrintButton } from "./PrintButton";

export const metadata = { title: "Results (PDF)" };
export const dynamic = "force-dynamic";

/** A plain page of results made for printing or "Save as PDF". */
export default async function ReportPrintPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const params = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string"));
  const kind = reportKind(params);
  const table = kind && (await loadReportTable(kind));
  if (!table) notFound();
  const { t } = await getT();
  return (
    <main className="mx-auto max-w-5xl space-y-4 bg-white p-4 text-neutral-900 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-primary-700">{t("app.name")}</p>
          <h1 className="text-xl font-bold sm:text-2xl">{table.title}</h1>
          <p className="text-sm text-neutral-600">{table.subtitle}</p>
        </div>
        <PrintButton label={`🖨 ${t("report.print")}`} />
      </div>
      {table.rows.length === 0 ? (
        <p className="text-neutral-600">{t("results.empty")}</p>
      ) : (
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr>{table.header.map((h) => <th key={h} className="border border-neutral-300 bg-neutral-100 px-2 py-1.5 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i} className="break-inside-avoid">
                  {r.map((c, j) => <td key={j} className="border border-neutral-300 px-2 py-1.5 align-top">{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-neutral-500">{t("report.printHint")}</p>
    </main>
  );
}
