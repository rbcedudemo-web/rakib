"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { HeaderUser } from "@/components/Header";
import type { HeaderNotice } from "@/components/NoticeBell";

/** The signed-in user and the newest notices, read once in the root layout and shared with the portal top bar. */
interface SiteChrome { user: HeaderUser | null; notices: HeaderNotice[] }
const Ctx = createContext<SiteChrome>({ user: null, notices: [] });

export function SiteChromeProvider({ user, notices, children }: SiteChrome & { children: ReactNode }) {
  return <Ctx.Provider value={{ user, notices }}>{children}</Ctx.Provider>;
}

export const useSiteChrome = () => useContext(Ctx);
