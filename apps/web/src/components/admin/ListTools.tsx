import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { toBanglaDigits, type Locale } from "@rupshi/shared";
import { cn } from "@/lib/cn";

export const PAGE_SIZE = 50;

/** "+ New ..." button that opens the add form below it (no JavaScript needed). */
export function NewToggle({ label, open, children }: { label: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group rounded-card border border-neutral-200 bg-white open:shadow-sm">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-card px-4 py-2 font-semibold text-primary-700 hover:bg-primary-50 [&::-webkit-details-marker]:hidden">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-600 text-white transition-transform group-open:rotate-45">
          <Plus aria-hidden="true" className="h-4 w-4" />
        </span>
        {label}
      </summary>
      <div className="border-t border-neutral-100 p-4">{children}</div>
    </details>
  );
}

/** Which page of a long list is shown: 50 lines a page. */
export function pageOf(total: number, raw: string | undefined) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(raw ?? "1", 10) || 1));
  return { page, pages, from: (page - 1) * PAGE_SIZE, to: Math.min(total, page * PAGE_SIZE) };
}

/** Previous / next page links with "21-40 of 312". */
export function Pager({ page, pages, from, to, total, href, locale, label }: {
  page: number; pages: number; from: number; to: number; total: number; href: (p: number) => string; locale: Locale;
  label: { prev: string; next: string; range: string };
}) {
  if (pages <= 1) return null;
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const btn = "flex h-10 items-center gap-1 rounded-[10px] border border-neutral-300 bg-white px-3 text-sm font-semibold text-neutral-700 hover:bg-primary-50";
  return (
    <nav className="flex flex-wrap items-center justify-between gap-2" aria-label={label.range}>
      <span className="text-sm text-neutral-600">{label.range.replace("{from}", num(from + 1)).replace("{to}", num(to)).replace("{n}", num(total))}</span>
      <span className="flex gap-2">
        {page > 1 ? <Link href={href(page - 1)} className={btn}><ChevronLeft aria-hidden="true" className="h-4 w-4" />{label.prev}</Link>
          : <span className={cn(btn, "opacity-40")}><ChevronLeft aria-hidden="true" className="h-4 w-4" />{label.prev}</span>}
        {page < pages ? <Link href={href(page + 1)} className={btn}>{label.next}<ChevronRight aria-hidden="true" className="h-4 w-4" /></Link>
          : <span className={cn(btn, "opacity-40")}>{label.next}<ChevronRight aria-hidden="true" className="h-4 w-4" /></span>}
      </span>
    </nav>
  );
}
