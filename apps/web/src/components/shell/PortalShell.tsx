"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ExternalLink, Menu, PanelLeftClose, PanelLeftOpen, Search, X } from "lucide-react";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";
import { useSiteChrome } from "@/lib/site-chrome";
import { ProfileMenu } from "../Header";
import { LanguageToggle } from "../LanguageToggle";
import { LogoMark } from "../Logo";
import { NoticeBell } from "../NoticeBell";
import { SHELL_ICONS, type ShellIconName } from "./icons";

export interface ShellItem { href: string; label: string; icon: ShellIconName; badge?: number; exact?: boolean }
export interface ShellGroup { label?: string; items: ShellItem[] }

/**
 * The portal frame used by the RBC admin, the school LMS and the RBC teacher portal:
 * a deep green menu on the left with an icon beside every item, folding down to icons only
 * (remembered per portal), and a drawer on phones. The menu's right edge can be
 * dragged to make it wider or narrower (also remembered). On very wide screens an
 * optional right column (`side`) fills the space beside the page.
 * The menu runs the full height of the window; the public site header and footer are hidden
 * on these pages (see globals.css) and the top bar carries search, language, notices and profile.
 */
const MIN_W = 220, MAX_W = 380, DEFAULT_W = 256;
export function PortalShell({ brand, groups, storageKey, top, side, search, children }: {
  brand: { title: string; subtitle?: string; icon: ShellIconName; href?: string };
  /** optional search box in the top bar: a GET form to `action` with field `q` */
  search?: { action: string; placeholder: string };
  groups: ShellGroup[];
  storageKey: string;
  top?: ReactNode;
  side?: ReactNode;
  children: ReactNode;
}) {
  const { t, locale } = useT();
  const { user, notices } = useSiteChrome();
  const path = usePathname();
  const [mini, setMini] = useState(false);
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState(DEFAULT_W);
  const drag = useRef<{ x: number; w: number } | null>(null);
  useEffect(() => {
    try {
      setMini(localStorage.getItem(`shell.${storageKey}.mini`) === "1");
      const w = Number(localStorage.getItem(`shell.${storageKey}.width`));
      if (w >= MIN_W && w <= MAX_W) setWidth(w);
    } catch { /* private mode */ }
  }, [storageKey]);
  const saveWidth = (w: number) => { try { localStorage.setItem(`shell.${storageKey}.width`, String(w)); } catch { /* private mode */ } };
  const clamp = (w: number) => Math.min(MAX_W, Math.max(MIN_W, Math.round(w)));
  const onDragStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, w: width };
  };
  const onDragMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current) setWidth(clamp(drag.current.w + e.clientX - drag.current.x));
  };
  const onDragEnd = () => { if (drag.current) { drag.current = null; saveWidth(width); } };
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
                  ? <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-accent-600 ring-2 ring-[#053d2e]" />
                  : <span className="min-w-6 rounded-full bg-accent-600 px-2 text-center text-xs font-bold leading-6 text-white">{num(i.badge)}</span>)}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  // the RBC mark sits exactly in the middle of a white tile, with the same white margin on every side
  const brandBlock = (compact: boolean) => (
    <Link href={brand.href ?? all[0]?.href ?? "/"} className={cn("flex items-center gap-3 rounded-xl px-1 py-1", compact && "justify-center px-0")} aria-label={t("app.org")}>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-white p-1.5 shadow-sm"><LogoMark size={36} /></span>
      {!compact && (
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[15px] font-bold text-white">{t("app.org")}</span>
          <span className="mt-0.5 block truncate text-xs text-primary-200">{[brand.title, brand.subtitle].filter(Boolean).join(" · ")}</span>
        </span>
      )}
    </Link>
  );

  return (
    <div className="shell-root flex min-h-dvh bg-[#f3f6f5]">
      <div className="shell-aside sticky top-0 hidden h-dvh shrink-0 lg:block">
        <aside className="relative flex h-full flex-col overflow-y-auto bg-[#053d2e] p-3 transition-[width] duration-150"
          style={{ width: mini ? 76 : width }}>
          <div className="mb-2 border-b border-white/10 pb-3">{brandBlock(mini)}</div>
          {nav(mini)}
          <button type="button" onClick={toggle}
            className={cn("mt-auto flex min-h-11 shrink-0 items-center gap-3 rounded-[10px] border border-white/15 px-3 text-sm text-primary-100 hover:bg-white/10", mini && "justify-center px-0")}
            aria-label={mini ? t("shell.expand") : t("shell.collapse")}>
            {mini ? <PanelLeftOpen aria-hidden="true" className="h-5 w-5" /> : <PanelLeftClose aria-hidden="true" className="h-5 w-5" />}
            {!mini && t("shell.collapse")}
          </button>
        </aside>
        {!mini && (
          <div role="separator" aria-orientation="vertical" aria-label={t("shell.resize")} title={t("shell.resize")}
            aria-valuemin={MIN_W} aria-valuemax={MAX_W} aria-valuenow={width} tabIndex={0}
            onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={onDragEnd} onPointerCancel={onDragEnd}
            onDoubleClick={() => { setWidth(DEFAULT_W); saveWidth(DEFAULT_W); }}
            onKeyDown={(e) => {
              if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
              e.preventDefault();
              const w = clamp(width + (e.key === "ArrowRight" ? 16 : -16));
              setWidth(w); saveWidth(w);
            }}
            className="group absolute inset-y-6 -right-2.5 z-10 flex w-4 cursor-col-resize items-center justify-center touch-none">
            <span className="h-14 w-1.5 rounded-full bg-neutral-300 transition-colors group-hover:bg-primary-500 group-focus-visible:bg-primary-500" />
          </div>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label={brand.title}>
          <button type="button" aria-label={t("shell.close")} className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-[#053d2e] p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
            <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-3">{brandBlock(false)}
              <button type="button" onClick={() => setOpen(false)} aria-label={t("shell.close")} className="flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10"><X className="h-5 w-5" /></button>
            </div>
            {nav(false)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="shell-top sticky top-0 z-20 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-neutral-200 bg-white/95 px-4 py-2.5 backdrop-blur sm:px-6">
          <button type="button" onClick={() => setOpen(true)} aria-label={t("shell.menu")}
            className="flex h-10 items-center gap-2 rounded-[10px] bg-primary-50 px-3 text-sm font-semibold text-primary-700 lg:hidden">
            <Menu aria-hidden="true" className="h-5 w-5" /><span className="hidden sm:inline">{t("shell.menu")}</span>
          </button>
          {top}
          {search && (
            <form action={search.action} role="search" className="order-last w-full min-w-0 md:order-none md:w-auto md:max-w-md md:flex-1">
              <label className="relative block">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input name="q" type="search" placeholder={search.placeholder} aria-label={search.placeholder}
                  className="h-10 w-full rounded-full border border-neutral-300 bg-neutral-50 pl-10 pr-4 text-sm placeholder:text-neutral-400 focus:border-primary-500 focus:bg-white" />
              </label>
            </form>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <a href="/" target="_blank" rel="noopener" title={t("shell.viewSite")}
              className="flex h-10 items-center gap-2 rounded-full border border-primary-200 px-3 text-sm font-semibold text-primary-700 hover:bg-primary-50">
              <ExternalLink aria-hidden="true" className="h-4 w-4" /><span className="hidden sm:inline">{t("shell.viewSite")}</span>
            </a>
            <LanguageToggle />
            <NoticeBell notices={notices} />
            {user && <ProfileMenu user={user} />}
          </div>
        </header>
        <div className="flex min-w-0 flex-1">
          <div className="shell-body mx-auto w-full min-w-0 max-w-[1680px] flex-1 p-4 sm:p-6">{children}</div>
          {side && (
            <aside className="shell-side hidden w-80 shrink-0 border-l border-neutral-200 bg-white/60 p-4 2xl:block">
              <div className="sticky top-20 space-y-4">{side}</div>
            </aside>
          )}
        </div>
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
