"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Reloads the page data every few seconds for a while (used while AI marks an answer sheet). */
export function AutoRefresh({ everyMs = 5000, forMs = 120_000 }: { everyMs?: number; forMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const started = Date.now();
    const id = window.setInterval(() => {
      if (Date.now() - started > forMs) window.clearInterval(id);
      else router.refresh();
    }, everyMs);
    return () => window.clearInterval(id);
  }, [router, everyMs, forMs]);
  return null;
}
