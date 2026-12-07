import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { SHELL_ICONS, type ShellIconName } from "./icons";

/** Five working hues for icon chips, the same set as the LMS draft. */
export type Hue = "green" | "blue" | "amber" | "rose" | "violet";
const HUES: Record<Hue, string> = {
  green: "bg-primary-50 text-primary-700",
  blue: "bg-[#e6eefc] text-[#2563c9]",
  amber: "bg-highlight-100 text-[#9a5b00]",
  rose: "bg-accent-50 text-accent-700",
  violet: "bg-[#efe8fb] text-[#6d3fc0]",
};

export function IconChip({ icon, hue = "green", size = "md" }: { icon: ShellIconName; hue?: Hue; size?: "md" | "lg" }) {
  const Icon = SHELL_ICONS[icon];
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-xl", HUES[hue], size === "lg" ? "h-12 w-12" : "h-10 w-10")}>
      <Icon aria-hidden="true" className={size === "lg" ? "h-6 w-6" : "h-5 w-5"} />
    </span>
  );
}

/** A number card: icon chip, big number, label, optional link and progress bar. */
export function StatTile({ icon, hue, value, label, href, more, pct }: {
  icon: ShellIconName; hue?: Hue; value: ReactNode; label: string; href?: string; more?: string; pct?: number;
}) {
  const body = (
    <>
      <IconChip icon={icon} hue={hue} />
      <div className="mt-3 text-[26px] font-bold leading-none tabular-nums text-neutral-900">{value}</div>
      <div className="mt-1 text-sm text-neutral-600">{label}</div>
      {pct !== undefined && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-primary-600" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>
      )}
      {more && <div className="mt-2 text-[13px] font-semibold text-primary-700">{more} →</div>}
    </>
  );
  const cls = "block rounded-[14px] border border-neutral-200 bg-white p-4 transition-colors";
  return href ? <Link href={href} className={cn(cls, "hover:border-primary-600")}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** A card that opens a part of the portal: icon, title, one line, optional badge. */
export function ActionTile({ icon, hue, title, note, href, badge }: {
  icon: ShellIconName; hue?: Hue; title: string; note?: string; href: string; badge?: ReactNode;
}) {
  return (
    <Link href={href} className="flex items-start gap-3 rounded-[14px] border border-neutral-200 bg-white p-4 transition-colors hover:border-primary-600">
      <IconChip icon={icon} hue={hue} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 font-semibold text-neutral-900">{title}{badge}</span>
        {note && <span className="mt-0.5 block text-sm text-neutral-600">{note}</span>}
      </span>
    </Link>
  );
}

/** A white panel with an icon heading. */
export function Panel({ icon, title, action, children, className }: { icon?: ShellIconName; title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  const Icon = icon ? SHELL_ICONS[icon] : null;
  return (
    <section className={cn("rounded-[14px] border border-neutral-200 bg-white p-4 sm:p-5", className)}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {Icon && <Icon aria-hidden="true" className="h-5 w-5 text-primary-700" />}
        <h2 className="flex-1 text-lg font-bold text-neutral-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
