import type { Locale } from "@rupshi/shared";
import { DateStrip } from "./DateStrip";

/** The top bar inside a portal: whose portal it is, then today's date. */
export function ShellTop({ title, who, locale }: { title: string; who?: string; locale: Locale }) {
  return (
    <>
      <div className="min-w-0">
        <div className="truncate text-[17px] font-bold text-neutral-900">{title}</div>
        {who && <div className="truncate text-xs text-neutral-500">{who}</div>}
      </div>
      <DateStrip locale={locale} className="sm:ml-auto" />
    </>
  );
}
