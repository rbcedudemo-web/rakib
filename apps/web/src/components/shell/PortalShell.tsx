"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";
import { SHELL_ICONS, type ShellIconName } from "./icons";

export interface ShellItem { href: string; label: string; icon: ShellIconName; badge?: number; exact?: boolean }
export interface ShellGroup { label?: string; items: ShellItem[] }

/**
 * The portal frame used by the RBC admin, the school LMS and the RBC teacher portal:
 * a deep green menu on the left with an icon beside every item, folding down to icons only
 * (remembered per portal), and a drawer on phones.
 */
export function PortalShell({ brand, groups, storageKey, top, children }: {
  brand: { title: string; subtitle?: string; icon: ShellIconName };
  groups: ShellGroup[];
  storageKey: string;
  top?: ReactNode;
  children: ReactNode;
}) {
  const { t, locale } = useT();
  const path = usePathname();
  const [mini, setMini] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try { setMini(localStorage.getItem(`shell.${storageKey}.mini`) === "1"); } catch { /* private mode */ }
  }, [storageKey]);
  useEffect(() => setOpen(false), [path]);
  const toggle = () => {
    setMini((v) => {
      try { localStorage.setItem(`shell.${storageKey}.mini`, v ? "0" : "1"); } catch { /* private mode */ }
      return !v;
    });
  };
  const all = groups.flatMap((g) => g.items);
  const best = all
    .filter((i) => (i.exact ? path === i.href : path === i.href || path.startsWith(i.href + "/")))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const num = (n: number) => (locale === "bn" ? String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]) : String(n));
  const BrandIcon = SHELL_ICONS[brand.icon];

  const nav = (compact: boolean) => (
    <nav aria-label={brand.title} className="flex flex-col gap-0.5">
      {groups.map((g, gi) => (
        <div key={gi} className="flex flex-col gap-0.5">
          {g.label && !compact && <div className="px-3 pb-1 pt-3 text-xs font-medium text-primary-200/80">{g.label}</div>}
          {g.label && compact && gi > 0 && <div className="mx-3 my-2 h-px bg-white/10" />}
          {g.items.map((i) => {
            const Icon = SHELL_ICONS[i.icon];
            const on = best?.href === i.href;
            return (
              <Link key={i.href} href={i.href} title={compact ? i.label : undefined} aria-current={on ? "page" : undefined}
                className={cn(
                  "relative flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] transition-colors",
                  compact && "justify-center px-0",
                  on ? "bg-white font-bold text-primary-900" : "text-primary-50/90 hover:bg-white/10",
                )}>
                <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
                {!compact && <span className="min-w-0 flex-1 truncate">{i.label}</span>}
                {!!i.badge && (compact
                  ? <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-highlight-500" />
                  : <span className={cn("rounded-full px-2 text-xs font-bold", on ? "bg-highlight-100 text-[#7a5300]" : "bg-highlight-500 text-neutral-900")}>{num(i.badge)}</span>)}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const brandBlock = (compact: boolean) => (
    <div className={cn("flex items-center gap-3 px-1 pb-3", compact && "justify-center")}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-primary-800"><BrandIcon aria-hidden="true" className="h-5 w-5" /></span>
      {!compact && <span className="min-w-0"><span className="block truncate font-bold text-white">{brand.title}</span>{brand.subtitle && <span className="block truncate text-xs text-primary-200">{brand.subtitle}</span>}</span>}
    </div>
  );

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] bg-[#f3f6f5]">
      <aside className={cn(
        "shell-aside sticky top-16 hidden h-[calc(100dvh-4rem)] shrink-0 flex-col overflow-y-auto bg-[#053d2e] p-3 transition-[width] lg:flex",
        mini ? "w-[76px]" : "w-64",
      )}>
        {brandBlock(mini)}
        {nav(mini)}
        <button type="button" onClick={toggle}
          className={cn("mt-auto flex min-h-11 items-center gap-3 rounded-[10px] border border-white/15 px-3 text-sm text-primary-100 hover:bg-white/10", mini && "justify-center px-0")}
          aria-label={mini ? t("shell.expand") : t("shell.collapse")}>
          {mini ? <PanelLeftOpen aria-hidden="true" className="h-5 w-5" /> : <PanelLeftClose aria-hidden="true" className="h-5 w-5" />}
          {!mini && t("shell.collapse")}
        </button>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label={brand.title}>
          <button type="button" aria-label={t("shell.close")} className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-[#053d2e] p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
            <div className="flex items-start justify-between">{brandBlock(false)}
              <button type="button" onClick={() => setOpen(false)} aria-label={t("shell.close")} className="flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10"><X className="h-5 w-5" /></button>
            </div>
            {nav(false)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="shell-top flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-neutral-200 bg-white px-4 py-3 sm:px-6">
          <button type="button" onClick={() => setOpen(true)} className="flex h-10 items-center gap-2 rounded-[10px] bg-primary-50 px-3 text-sm font-semibold text-primary-700 lg:hidden">
            <Menu aria-hidden="true" className="h-5 w-5" />{t("shell.menu")}
          </button>
          {top}
        </div>
        <div className="shell-body w-full max-w-[1300px] p-4 sm:p-6">{children}</div>
      </div>
    </div>
  );
}

/** Page title with a coloured icon tile, used at the top of portal pages. */
export function PageTitle({ icon, title, note, action }: { icon: ShellIconName; title: string; note?: string; action?: ReactNode }) {
  const Icon = SHELL_ICONS[icon];
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-700"><Icon aria-hidden="true" className="h-5 w-5" /></span>
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-bold leading-tight text-neutral-900">{title}</h1>
        {note && <p className="mt-0.5 text-sm text-neutral-600">{note}</p>}
      </div>
      {action}
    </div>
  );
}
