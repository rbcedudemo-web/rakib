import type { Locale } from "@rupshi/shared";
import { DateStrip } from "./DateStrip";

/** The top bar inside a portal: whose portal it is, then today's date (wide screens only; pages may show it themselves). */
export function ShellTop({ title, who, locale, date = true }: { title: string; who?: string; locale: Locale; date?: boolean }) {
  return (
    <>
      {/* on phones the page's own title says where you are, so the bar keeps room for its buttons */}
      <div className="hidden min-w-0 sm:block">
        <div className="truncate text-[17px] font-bold text-neutral-900">{title}</div>
        {who && <div className="truncate text-xs text-neutral-500">{who}</div>}
      </div>
      {date && <DateStrip locale={locale} className="hidden xl:flex" />}
    </>
  );
}
