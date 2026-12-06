import { NextResponse, type NextRequest } from "next/server";
import { loadReportTable, reportKind } from "@/lib/reports/table";
import { toCsv } from "@/lib/reports/csv";

export const dynamic = "force-dynamic";

/** Results as an Excel-readable CSV file. Same choices as the print page. */
export async function GET(request: NextRequest) {
  const kind = reportKind(request.nextUrl.searchParams);
  const table = kind && (await loadReportTable(kind));
  if (!table) return new NextResponse("Not allowed", { status: 403 });
  return new NextResponse(toCsv([table.header, ...table.rows]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${table.file}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
